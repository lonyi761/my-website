-- =====================================================================
-- 一般帳號可自行新增幫會
-- ・建立者自動取得該幫會的「可查看」與「可編輯」權限
-- ・幫會名稱可以重複；另配發幫會編碼（G0001、G0002…），只在總管理員控制台顯示，
--   方便指派權限時確認是哪一個幫會
-- 需先完成 security-step1.sql、security-step2.sql（使用 is_active_user、is_super_admin）。
-- 可整份一次執行；重複執行不會出錯。
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. 幫會編碼與建立者
-- ---------------------------------------------------------------------
create sequence if not exists public.guild_code_seq;

-- 下一個編碼：G0001…G9999，超過 4 位數時自動變長（G10000），不會截斷
create or replace function public.next_guild_code()
returns text language sql volatile security definer set search_path = public as $$
  select 'G' || lpad(n::text, greatest(4, length(n::text)), '0')
  from (select nextval('public.guild_code_seq') as n) s;
$$;

alter table public.guilds add column if not exists code text;
-- 指向登入帳號（auth.users），不指向 profiles：
-- 登入頁用 profiles.select('*, guilds(*)') 讀資料，若 guilds 也多一條指向 profiles 的關聯會變成兩條、查詢會報錯
alter table public.guilds add column if not exists created_by uuid references auth.users(id) on delete set null;

-- 既有幫會依建立時間補上編碼
do $$
declare r record;
begin
  for r in select id from public.guilds where code is null order by created_at, id loop
    update public.guilds set code = public.next_guild_code() where id = r.id;
  end loop;
end $$;

alter table public.guilds alter column code set default public.next_guild_code();
alter table public.guilds alter column code set not null;
create unique index if not exists guilds_code_key on public.guilds (code);

-- 幫會名稱允許重複：移除名稱上的唯一限制（若有）
do $$
declare r record;
begin
  for r in
    select c.conname
    from pg_constraint c
    where c.conrelid = 'public.guilds'::regclass and c.contype = 'u'
      and c.conkey = array[(select attnum from pg_attribute
                            where attrelid = 'public.guilds'::regclass and attname = 'name')]
  loop
    execute format('alter table public.guilds drop constraint %I', r.conname);
  end loop;
  for r in
    select i.indexrelid::regclass::text as idx
    from pg_index i
    where i.indrelid = 'public.guilds'::regclass and i.indisunique and not i.indisprimary
      and i.indkey::text = (select attnum::text from pg_attribute
                            where attrelid = 'public.guilds'::regclass and attname = 'name')
  loop
    execute format('drop index %s', r.idx);
  end loop;
end $$;

-- 編碼與建立者不可由網頁修改（有編輯權的人只能改幫會名稱）
create or replace function public.protect_guild_fields()
returns trigger language plpgsql as $$
begin
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;
  if new.code is distinct from old.code or new.created_by is distinct from old.created_by then
    raise exception '幫會編碼與建立者不可修改';
  end if;
  return new;
end;
$$;

drop trigger if exists protect_guild_fields on public.guilds;
create trigger protect_guild_fields
  before update on public.guilds
  for each row execute function public.protect_guild_fields();


-- ---------------------------------------------------------------------
-- 2. 新增幫會：建立後把幫會加入建立者的查看＋編輯權限
-- 一般帳號不能自己改 profiles 的權限欄位（protect_profile_fields 會擋），
-- 所以由這個函式（以資料庫擁有者身分執行）一次完成建立與授權。
-- ---------------------------------------------------------------------
create or replace function public.create_guild(guild_name text)
returns public.guilds
language plpgsql security definer set search_path = public as $$
declare
  clean text := btrim(coalesce(guild_name, ''));
  me public.profiles;
  g public.guilds;
begin
  if auth.uid() is null or not public.is_active_user() then
    raise exception '帳號已停權或已到期，無法新增幫會';
  end if;
  if clean = '' then
    raise exception '請輸入幫會名稱';
  end if;
  if char_length(clean) > 30 then
    raise exception '幫會名稱最多 30 個字';
  end if;

  select * into me from public.profiles where id = auth.uid();
  if not found then
    raise exception '找不到帳號資料';
  end if;

  -- 防止被大量建立：一般帳號最多建立 10 個幫會（總管理員不限）
  if me.role <> 'super_admin'
     and (select count(*) from public.guilds where created_by = auth.uid()) >= 10 then
    raise exception '每個帳號最多建立 10 個幫會，如需更多請聯繫總管理員';
  end if;

  insert into public.guilds (name, created_by) values (clean, auth.uid())
  returning * into g;

  -- 與控制台指派權限的寫法一致：查看清單為空時沿用舊欄位 guild_ids／guild_id
  update public.profiles p set
    view_guild_ids = array_append(
      case when coalesce(cardinality(p.view_guild_ids), 0) > 0 then p.view_guild_ids
           when coalesce(cardinality(p.guild_ids), 0) > 0 then p.guild_ids
           when p.guild_id is not null then array[p.guild_id]
           else '{}' end,
      g.id),
    edit_guild_ids = array_append(coalesce(p.edit_guild_ids, '{}'), g.id)
  where p.id = auth.uid();

  update public.profiles p set
    guild_ids = p.view_guild_ids,
    guild_id = coalesce(p.guild_id, g.id)
  where p.id = auth.uid();

  return g;
end;
$$;

revoke all on function public.create_guild(text) from public, anon;
grant execute on function public.create_guild(text) to authenticated;
revoke all on function public.next_guild_code() from public, anon;
grant execute on function public.next_guild_code() to authenticated;


-- ---------------------------------------------------------------------
-- 還原（萬一需要）：
-- drop function if exists public.create_guild(text);
-- drop trigger if exists protect_guild_fields on public.guilds;
-- （code、created_by 欄位保留無害；網頁的「+ 新增幫會」會改回只有總管理員能成功）
-- ---------------------------------------------------------------------

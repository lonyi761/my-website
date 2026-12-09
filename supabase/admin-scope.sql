-- =====================================================================
-- 總管理員「管理範圍」：可限定某位總管理員只看得到、只管得到指定的幫會
--
-- profiles.admin_guild_scope：
--   NULL  ＝ 全部幫會（含日後新增的幫會），與原本的總管理員完全相同
--   有值  ＝ 只限這些幫會（限定範圍的總管理員）
--
-- 限定範圍的總管理員：
--   ・仍可進入總管理員控制台
--   ・只看得到範圍內的幫會（成員、聯賽、戰備、數據都一樣），範圍外的幫會完全看不到
--   ・控制台只列出「有範圍內幫會」或「尚未指派任何幫會」的帳號；看不到其他總管理員
--   ・指派查看／編輯權限時，只能增減範圍內的幫會
--   ・帳號的角色、到期日、停權、刪除：只限所有幫會都在範圍內（或尚未指派）的帳號
--   ・不能指派／移除總管理員，也不能修改任何人的管理範圍
--   ・自己新增的幫會會自動加入自己的管理範圍
-- 任何人都不能從網頁修改自己的角色與管理範圍（避免把自己鎖在外面）。
--
-- 需先完成 security-step1.sql、security-step2.sql、guild-self-create.sql。
-- 可整份一次執行；重複執行不會出錯。
-- 執行後所有總管理員的範圍都是 NULL（全部幫會），網站行為不變，
-- 之後再到控制台的「總管理員範圍」分頁限定。
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. 管理範圍欄位
-- ---------------------------------------------------------------------
alter table public.profiles add column if not exists admin_guild_scope uuid[];
comment on column public.profiles.admin_guild_scope is
  '總管理員的管理範圍：NULL＝全部幫會（含日後新增）；有值＝只限這些幫會 id';


-- ---------------------------------------------------------------------
-- 2. 判斷函式
-- ---------------------------------------------------------------------

-- 帳號實際看得到的幫會：查看＋編輯＋舊欄位 guild_ids／guild_id（只算目前還存在的幫會）
-- 以資料庫擁有者身分讀取幫會表，不受目前登入者看得到哪些幫會影響
create or replace function public.profile_guild_access(v uuid[], e uuid[], gs uuid[], g uuid)
returns uuid[] language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(distinct x.id), '{}')
  from unnest(coalesce(v, '{}') || coalesce(e, '{}') || coalesce(gs, '{}')
              || case when g is null then '{}'::uuid[] else array[g] end) as x(id)
  where exists (select 1 from guilds where guilds.id = x.id);
$$;

-- 兩組幫會的差異（新增的＋移除的；只算目前還存在的幫會）
create or replace function public.guild_set_changes(a uuid[], b uuid[])
returns uuid[] language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(d.id), '{}')
  from (
    (select unnest(coalesce(a, '{}')) except select unnest(coalesce(b, '{}')))
    union
    (select unnest(coalesce(b, '{}')) except select unnest(coalesce(a, '{}')))
  ) as d(id)
  where exists (select 1 from guilds where guilds.id = d.id);
$$;

-- 管理「全部幫會」的總管理員
create or replace function public.is_full_super_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_active_user() and exists (
    select 1 from profiles p
    where p.id = auth.uid() and p.role = 'super_admin' and p.admin_guild_scope is null
  );
$$;

-- 目前登入者是總管理員，且這個幫會在其管理範圍內（用於刪除幫會）
create or replace function public.can_admin_guild(gid text)
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_active_user() and exists (
    select 1 from profiles p
    where p.id = auth.uid() and p.role = 'super_admin'
      and (p.admin_guild_scope is null or to_jsonb(p.admin_guild_scope) ? gid)
  );
$$;

-- 查看幫會：總管理員依管理範圍；其他帳號依被指派的查看／編輯權
create or replace function public.can_view_guild(gid text)
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_active_user() and exists (
    select 1 from profiles p
    where p.id = auth.uid() and (
      case when p.role = 'super_admin' then
        (p.admin_guild_scope is null or to_jsonb(p.admin_guild_scope) ? gid)
      else
        (coalesce(to_jsonb(p.view_guild_ids), '[]'::jsonb) ? gid
         or coalesce(to_jsonb(p.edit_guild_ids), '[]'::jsonb) ? gid
         or coalesce(to_jsonb(p.guild_ids), '[]'::jsonb) ? gid
         or p.guild_id::text = gid)
      end
    )
  );
$$;

-- 編輯幫會：總管理員依管理範圍；其他帳號依被指派的編輯權
create or replace function public.can_edit_guild(gid text)
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_active_user() and exists (
    select 1 from profiles p
    where p.id = auth.uid() and (
      case when p.role = 'super_admin' then
        (p.admin_guild_scope is null or to_jsonb(p.admin_guild_scope) ? gid)
      else
        coalesce(to_jsonb(p.edit_guild_ids), '[]'::jsonb) ? gid
      end
    )
  );
$$;

-- 至少可編輯一個幫會（用於跨幫會共用的職能、技能）
create or replace function public.has_any_edit_guild()
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_active_user() and exists (
    select 1 from profiles p
    where p.id = auth.uid() and (
      case when p.role = 'super_admin' then
        (p.admin_guild_scope is null or cardinality(p.admin_guild_scope) > 0)
      else
        jsonb_array_length(coalesce(to_jsonb(p.edit_guild_ids), '[]'::jsonb)) > 0
      end
    )
  );
$$;

-- 控制台看得到這個帳號嗎？
--   全部幫會的總管理員：全部
--   限定範圍的總管理員：自己；以及不是總管理員、且（沒有任何幫會 或 有範圍內幫會）的帳號
create or replace function public.admin_can_see_profile(target uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_full_super_admin() or (public.is_active_user() and exists (
    select 1
    from profiles me
    join profiles t on t.id = target
    cross join lateral (
      select public.profile_guild_access(t.view_guild_ids, t.edit_guild_ids, t.guild_ids, t.guild_id) as ids
    ) acc
    where me.id = auth.uid() and me.role = 'super_admin' and me.admin_guild_scope is not null
      and (
        t.id = me.id
        or (coalesce(t.role, 'member') <> 'super_admin'
            and (cardinality(acc.ids) = 0 or acc.ids && me.admin_guild_scope))
      )
  ));
$$;

-- 可以修改這個帳號的角色、到期日、停權，或刪除這個帳號嗎？
--   全部幫會的總管理員：全部
--   限定範圍的總管理員：不是自己、不是總管理員，且所有幫會都在範圍內（或尚未指派）的帳號
create or replace function public.admin_can_manage_account(target uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_full_super_admin() or (public.is_active_user() and exists (
    select 1
    from profiles me
    join profiles t on t.id = target
    where me.id = auth.uid() and me.role = 'super_admin' and me.admin_guild_scope is not null
      and t.id <> me.id
      and coalesce(t.role, 'member') <> 'super_admin'
      and public.profile_guild_access(t.view_guild_ids, t.edit_guild_ids, t.guild_ids, t.guild_id)
          <@ me.admin_guild_scope
  ));
$$;

revoke all on function public.profile_guild_access(uuid[], uuid[], uuid[], uuid) from public, anon;
revoke all on function public.guild_set_changes(uuid[], uuid[]) from public, anon;
revoke all on function public.is_full_super_admin() from public, anon;
revoke all on function public.can_admin_guild(text) from public, anon;
revoke all on function public.admin_can_see_profile(uuid) from public, anon;
revoke all on function public.admin_can_manage_account(uuid) from public, anon;
grant execute on function public.profile_guild_access(uuid[], uuid[], uuid[], uuid) to authenticated;
grant execute on function public.guild_set_changes(uuid[], uuid[]) to authenticated;
grant execute on function public.is_full_super_admin() to authenticated;
grant execute on function public.can_admin_guild(text) to authenticated;
grant execute on function public.admin_can_see_profile(uuid) to authenticated;
grant execute on function public.admin_can_manage_account(uuid) to authenticated;


-- ---------------------------------------------------------------------
-- 3. 欄位保護：誰可以改 profiles 的哪些欄位
-- 從 SQL Editor（postgres）、伺服器端（service_role）或資料庫函式內部的修改不受限制。
-- ---------------------------------------------------------------------
create or replace function public.protect_profile_fields()
returns trigger language plpgsql as $$
declare
  my_scope uuid[];
  changed uuid[];
begin
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;

  -- 任何人都不能從網頁修改自己的角色與管理範圍
  if tg_op = 'UPDATE' and new.id = auth.uid() then
    if new.role is distinct from old.role
       or new.admin_guild_scope is distinct from old.admin_guild_scope then
      raise exception '不能修改自己的角色或管理範圍';
    end if;
  end if;

  -- 管理「全部幫會」的總管理員：不受限制
  if public.is_full_super_admin() then
    return new;
  end if;

  -- 限定範圍的總管理員
  if public.is_super_admin() then
    if tg_op = 'INSERT' then
      raise exception '限定範圍的總管理員不能新增帳號資料';
    end if;

    if new.id is distinct from old.id
       or new.email is distinct from old.email
       or new.admin_guild_scope is distinct from old.admin_guild_scope then
      raise exception '只有管理「全部幫會」的總管理員可以修改管理範圍';
    end if;

    if new.role is distinct from old.role
       and (new.role = 'super_admin' or old.role = 'super_admin') then
      raise exception '只有管理「全部幫會」的總管理員可以指派或移除總管理員';
    end if;

    if (new.role is distinct from old.role
        or new.expire_at is distinct from old.expire_at
        or new.status is distinct from old.status)
       and not public.admin_can_manage_account(old.id) then
      raise exception '這個帳號也屬於你管理範圍以外的幫會，角色、到期日與停權只能由管理「全部幫會」的總管理員修改';
    end if;

    -- 查看／編輯權限只能增減範圍內的幫會
    select p.admin_guild_scope into my_scope from profiles p where p.id = auth.uid();
    changed := public.guild_set_changes(
                 public.profile_guild_access(old.view_guild_ids, old.edit_guild_ids, old.guild_ids, old.guild_id),
                 public.profile_guild_access(new.view_guild_ids, new.edit_guild_ids, new.guild_ids, new.guild_id))
               || public.guild_set_changes(old.edit_guild_ids, new.edit_guild_ids);
    if not (changed <@ coalesce(my_scope, '{}')) then
      raise exception '只能指派你管理範圍內的幫會';
    end if;

    return new;
  end if;

  -- 一般帳號：不得變更自己的角色、到期日、狀態、幫會授權與管理範圍
  if tg_op = 'INSERT' then
    if coalesce(new.role, 'member') <> 'member'
       or new.expire_at > now() + interval '8 days'
       or new.guild_id is not null
       or coalesce(to_jsonb(new.guild_ids), '[]'::jsonb) <> '[]'::jsonb
       or coalesce(to_jsonb(new.view_guild_ids), '[]'::jsonb) <> '[]'::jsonb
       or coalesce(to_jsonb(new.edit_guild_ids), '[]'::jsonb) <> '[]'::jsonb
       or new.admin_guild_scope is not null then
      raise exception '新帳號只能以一般幫眾、7 天試用建立';
    end if;
    return new;
  end if;

  if new.id is distinct from old.id
     or new.email is distinct from old.email
     or new.role is distinct from old.role
     or new.expire_at is distinct from old.expire_at
     or new.status is distinct from old.status
     or new.guild_id is distinct from old.guild_id
     or to_jsonb(new.guild_ids) is distinct from to_jsonb(old.guild_ids)
     or to_jsonb(new.view_guild_ids) is distinct from to_jsonb(old.view_guild_ids)
     or to_jsonb(new.edit_guild_ids) is distinct from to_jsonb(old.edit_guild_ids)
     or new.admin_guild_scope is distinct from old.admin_guild_scope then
    raise exception '只有總管理員可以修改角色、到期日、狀態與幫會權限';
  end if;
  return new;
end;
$$;

drop trigger if exists protect_profile_fields on public.profiles;
create trigger protect_profile_fields
  before insert or update on public.profiles
  for each row execute function public.protect_profile_fields();


-- ---------------------------------------------------------------------
-- 4. 資料列權限
-- ---------------------------------------------------------------------
drop policy if exists profiles_select on public.profiles;
drop policy if exists profiles_insert on public.profiles;
drop policy if exists profiles_update on public.profiles;
drop policy if exists profiles_delete on public.profiles;

create policy profiles_select on public.profiles for select to authenticated
  using (id = auth.uid() or public.admin_can_see_profile(id));
create policy profiles_insert on public.profiles for insert to authenticated
  with check (id = auth.uid() or public.is_full_super_admin());
-- 能改哪些欄位由上面的欄位保護把關（例如：限定範圍的總管理員把某人移出範圍內最後一個幫會後，
-- 這筆資料就不在他的範圍內了，但這次修改本身是允許的）
create policy profiles_update on public.profiles for update to authenticated
  using (id = auth.uid() or public.admin_can_see_profile(id))
  with check (id = auth.uid() or public.is_super_admin());
create policy profiles_delete on public.profiles for delete to authenticated
  using (public.admin_can_manage_account(id));

-- 直接新增幫會只限全部幫會的總管理員（網頁一律透過 create_guild）；刪除幫會依管理範圍
drop policy if exists guilds_insert on public.guilds;
drop policy if exists guilds_delete on public.guilds;
create policy guilds_insert on public.guilds for insert to authenticated
  with check (public.is_full_super_admin());
create policy guilds_delete on public.guilds for delete to authenticated
  using (public.can_admin_guild(id::text));


-- ---------------------------------------------------------------------
-- 5. 刪除帳號：限定範圍的總管理員只能刪除範圍內的帳號
-- ---------------------------------------------------------------------
create or replace function public.admin_delete_user(target uuid)
returns void language plpgsql security definer set search_path = public, auth as $$
begin
  if not public.is_super_admin() then
    raise exception '只有總管理員可以刪除帳號';
  end if;
  if target = auth.uid() then
    raise exception '不能刪除自己的帳號';
  end if;
  if not public.admin_can_manage_account(target) then
    raise exception '這個帳號是總管理員或屬於你管理範圍以外的幫會，只能由管理「全部幫會」的總管理員刪除';
  end if;
  delete from auth.users where id = target;
end;
$$;

revoke all on function public.admin_delete_user(uuid) from public, anon;
grant execute on function public.admin_delete_user(uuid) to authenticated;


-- ---------------------------------------------------------------------
-- 6. 新增幫會：限定範圍的總管理員新增的幫會，自動加入自己的管理範圍
-- （其餘與 guild-self-create.sql 相同）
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
    edit_guild_ids = array_append(coalesce(p.edit_guild_ids, '{}'), g.id),
    admin_guild_scope = case when p.role = 'super_admin' and p.admin_guild_scope is not null
                             then array_append(p.admin_guild_scope, g.id)
                             else p.admin_guild_scope end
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


-- ---------------------------------------------------------------------
-- 7. 刪除幫會時，一併從所有帳號的權限與管理範圍移除
-- （管理範圍只會變少，不會因為刪光而變成 NULL＝全部幫會）
-- ---------------------------------------------------------------------
create or replace function public.cleanup_deleted_guild()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  update profiles set
    view_guild_ids = array_remove(view_guild_ids, old.id),
    edit_guild_ids = array_remove(edit_guild_ids, old.id),
    guild_ids = array_remove(guild_ids, old.id),
    admin_guild_scope = array_remove(admin_guild_scope, old.id)
  where old.id = any(view_guild_ids)
     or old.id = any(edit_guild_ids)
     or old.id = any(guild_ids)
     or old.id = any(admin_guild_scope);
  return old;
end;
$$;

drop trigger if exists cleanup_deleted_guild on public.guilds;
create trigger cleanup_deleted_guild
  after delete on public.guilds
  for each row execute function public.cleanup_deleted_guild();

-- 清掉之前已刪除幫會留在帳號權限裡的編號（保留原本順序；NULL 維持 NULL）
update public.profiles p set
  view_guild_ids = case when p.view_guild_ids is null then null else array(
    select x.id from unnest(p.view_guild_ids) with ordinality as x(id, n)
    where exists (select 1 from public.guilds g where g.id = x.id) order by x.n) end,
  edit_guild_ids = case when p.edit_guild_ids is null then null else array(
    select x.id from unnest(p.edit_guild_ids) with ordinality as x(id, n)
    where exists (select 1 from public.guilds g where g.id = x.id) order by x.n) end,
  guild_ids = case when p.guild_ids is null then null else array(
    select x.id from unnest(p.guild_ids) with ordinality as x(id, n)
    where exists (select 1 from public.guilds g where g.id = x.id) order by x.n) end
where exists (
  select 1 from unnest(coalesce(p.view_guild_ids, '{}') || coalesce(p.edit_guild_ids, '{}')
                       || coalesce(p.guild_ids, '{}')) as x(id)
  where not exists (select 1 from public.guilds g where g.id = x.id)
);


-- ---------------------------------------------------------------------
-- 設定範例（也可以直接在控制台「總管理員範圍」分頁操作）：
-- 讓某位總管理員只管理 G0001～G0005
--   update public.profiles
--   set admin_guild_scope = array(select id from public.guilds
--                                 where code in ('G0001','G0002','G0003','G0004','G0005') order by code)
--   where username = '某位總管理員';
-- 改回管理全部幫會
--   update public.profiles set admin_guild_scope = null where username = '某位總管理員';
--
-- 還原（萬一需要）：把所有人的 admin_guild_scope 設回 NULL，網站行為即與執行前相同
--   update public.profiles set admin_guild_scope = null where admin_guild_scope is not null;
-- ---------------------------------------------------------------------

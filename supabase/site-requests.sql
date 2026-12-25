-- =====================================================================
-- 建議與申請：修改建議、幫會授權申請、贊助／開通登記
--
-- 誰能審核「幫會授權申請」：
--   ・幫會主（owner）：由總管理員指定；一般帳號新建的幫會，建立者自動是幫會主
--       可給查看、可給編輯、可拒絕；可指定／取消自己幫會的審核人
--   ・審核人（reviewer）：由幫會主指定；可給查看、可拒絕
--       幫會主另外勾選「可給編輯」才能給編輯；審核人不能再指定別人
--   ・總管理員：依管理範圍（admin_guild_scope）都能審核
--   幫會主必須仍有該幫會的編輯權；審核人必須仍有查看權（給編輯則需有編輯權）；
--   帳號停權或到期就自動失去資格。沒有可用審核者的幫會由總管理員處理。
--
-- 安全：
--   ・兩張新資料表都開 RLS，網頁不能直接新增／修改，一律透過下面的函式
--   ・授權只會「增加」申請的那一個幫會，不會動到角色、到期日、狀態或其他幫會
--   ・不能審核自己的申請；protect_profile_fields 與既有權限規則完全沒有改動
--   ・未登入者只能送出「修改建議」「贊助／開通」，讀不到任何內容，且有長度與次數限制
--
-- 需先完成 security-step1.sql、security-step2.sql、guild-self-create.sql、admin-scope.sql。
-- 可整份一次執行；重複執行不會出錯。
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. 資料表
-- 帳號一律指向 auth.users，不指向 profiles：登入頁用 profiles.select('*, guilds(*)')，
-- 若多一張同時指向 profiles 與 guilds 的表，關聯會變成兩條、登入會出錯
-- ---------------------------------------------------------------------
create table if not exists public.guild_managers (
  guild_id uuid not null references public.guilds(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('owner', 'reviewer')),
  can_grant_edit boolean not null default false,
  added_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (guild_id, user_id)
);

create table if not exists public.site_requests (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('suggestion', 'guild_access', 'sponsor')),
  user_id uuid references auth.users(id) on delete set null,
  is_guest boolean not null default false,
  applicant_name text not null default '',
  applicant_account text,
  contact text,
  subject text not null default '',
  content text not null default '',
  guild_id uuid references public.guilds(id) on delete set null,
  guild_name text,
  guild_code text,
  want_level text check (want_level in ('view', 'edit')),
  granted_level text check (granted_level in ('view', 'edit')),
  status text not null default 'pending'
    check (status in ('pending', 'processing', 'done', 'rejected', 'cancelled')),
  reply text not null default '',
  handled_by uuid references auth.users(id) on delete set null,
  handled_by_name text,
  handled_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists site_requests_user_idx on public.site_requests (user_id, created_at desc);
create index if not exists site_requests_guild_idx on public.site_requests (guild_id, status);
create index if not exists site_requests_created_idx on public.site_requests (created_at desc);
-- 同一個人對同一個幫會，同時只能有一筆待處理的申請
create unique index if not exists site_requests_one_pending
  on public.site_requests (user_id, guild_id)
  where kind = 'guild_access' and status = 'pending' and guild_id is not null;

-- 未登入送出的次數限制（只存連線位址的雜湊，超過一天就刪除）
create table if not exists public.guest_request_hits (
  id bigint generated always as identity primary key,
  source text not null,
  created_at timestamptz not null default now()
);

alter table public.guild_managers enable row level security;
alter table public.site_requests enable row level security;
alter table public.guest_request_hits enable row level security;


-- ---------------------------------------------------------------------
-- 2. 判斷函式
-- ---------------------------------------------------------------------

-- 某帳號目前可用，且有這個幫會的查看／編輯權（總管理員不算，他們另依管理範圍）
create or replace function public.account_has_guild(target uuid, gid uuid, need_edit boolean)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from profiles p
    where p.id = target
      and coalesce(p.role, 'member') <> 'super_admin'
      and coalesce(p.status, '') <> '已停權'
      and (p.expire_at is null or p.expire_at > now())
      and (coalesce(gid = any(p.edit_guild_ids), false)
           or (not need_edit and gid = any(
                 public.profile_guild_access(p.view_guild_ids, p.edit_guild_ids, p.guild_ids, p.guild_id))))
  );
$$;

-- 某帳號是不是這個幫會「目前有效」的審核者；need = owner／edit／view
create or replace function public.is_active_guild_manager(target uuid, gid uuid, need text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from guild_managers m
    where m.guild_id = gid and m.user_id = target
      and case
        when m.kind = 'owner' then public.account_has_guild(target, gid, true)
        when need = 'owner' then false
        when need = 'edit' then m.can_grant_edit and public.account_has_guild(target, gid, true)
        else public.account_has_guild(target, gid, false)
      end
  );
$$;

-- 目前登入者能不能審核這個幫會的申請；need = owner（可指定審核人）／edit（可給編輯）／view（可給查看）
create or replace function public.can_review_guild(gid uuid, need text)
returns boolean language sql stable security definer set search_path = public as $$
  select gid is not null and auth.uid() is not null
    and (public.can_admin_guild(gid::text) or public.is_active_guild_manager(auth.uid(), gid, need));
$$;

-- 幫會有沒有可用的審核者（沒有就由總管理員處理）
create or replace function public.guild_has_manager(gid uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from guild_managers m
    where m.guild_id = gid and public.is_active_guild_manager(m.user_id, gid, 'view')
  );
$$;

-- 目前登入者（總管理員）能不能處理這一筆：
--   授權申請且幫會存在：依管理範圍
--   其他：管理全部幫會者全部可處理；限定範圍者只處理控制台看得到的帳號送出的建議與贊助
create or replace function public.can_admin_request(req_kind text, req_guild uuid, req_user uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select case
    when req_kind = 'guild_access' and req_guild is not null then public.can_admin_guild(req_guild::text)
    else public.is_full_super_admin()
      or (req_kind <> 'guild_access' and req_user is not null
          and public.is_super_admin() and public.admin_can_see_profile(req_user))
  end;
$$;


-- ---------------------------------------------------------------------
-- 3. 資料列權限：只開放讀取（刪除只限管理全部幫會的總管理員，用來清掉灌水）
-- ---------------------------------------------------------------------
revoke all on public.guild_managers, public.site_requests, public.guest_request_hits from public, anon, authenticated;
grant select on public.guild_managers to authenticated;
grant select, delete on public.site_requests to authenticated;

drop policy if exists guild_managers_select on public.guild_managers;
create policy guild_managers_select on public.guild_managers for select to authenticated
  using (user_id = auth.uid() or public.can_review_guild(guild_id, 'owner'));

drop policy if exists site_requests_select on public.site_requests;
create policy site_requests_select on public.site_requests for select to authenticated
  using (
    user_id = auth.uid()
    or public.can_admin_request(kind, guild_id, user_id)
    or (kind = 'guild_access' and public.can_review_guild(guild_id, 'view'))
  );

drop policy if exists site_requests_delete on public.site_requests;
create policy site_requests_delete on public.site_requests for delete to authenticated
  using (public.is_full_super_admin());


-- ---------------------------------------------------------------------
-- 4. 送出
-- ---------------------------------------------------------------------

-- 依「完整的幫會名稱」找幫會：只回傳同名的幫會，不能用來列出所有幫會
create or replace function public.find_guilds_for_request(name_query text)
returns table (id uuid, name text, code text, owner_name text, has_manager boolean)
language sql stable security definer set search_path = public as $$
  select g.id, g.name, g.code,
    (select string_agg(coalesce(nullif(btrim(p.nickname), ''), '未設定暱稱'), '、' order by m.created_at)
     from guild_managers m join profiles p on p.id = m.user_id
     where m.guild_id = g.id and m.kind = 'owner'
       and public.is_active_guild_manager(m.user_id, g.id, 'owner')),
    public.guild_has_manager(g.id)
  from guilds g
  where public.is_active_user()
    and btrim(coalesce(name_query, '')) <> ''
    and lower(btrim(g.name)) = lower(btrim(name_query))
  order by g.code
  limit 20;
$$;

-- 登入者送出
create or replace function public.submit_site_request(
  req_kind text, req_subject text, req_content text,
  req_guild_id uuid default null, req_guild_name text default null, req_level text default null)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  me public.profiles;
  g public.guilds;
  clean_subject text := btrim(coalesce(req_subject, ''));
  clean_content text := btrim(coalesce(req_content, ''));
  clean_guild text := btrim(coalesce(req_guild_name, ''));
  matches int;
  new_id uuid;
begin
  if auth.uid() is null or not public.is_active_user() then
    raise exception '帳號已停權或已到期，無法送出';
  end if;
  if req_kind is null or req_kind not in ('suggestion', 'guild_access', 'sponsor') then
    raise exception '不支援的類別';
  end if;
  if char_length(clean_subject) > 60 then raise exception '標題最多 60 個字'; end if;
  if char_length(clean_content) > 1000 then raise exception '內容最多 1000 個字'; end if;

  -- 同一個帳號的送出排隊處理，次數限制才準確
  perform pg_advisory_xact_lock(hashtext('site_request:' || auth.uid()::text));
  if (select count(*) from site_requests r where r.user_id = auth.uid() and r.created_at > now() - interval '10 minutes') >= 5
     or (select count(*) from site_requests r where r.user_id = auth.uid() and r.created_at > now() - interval '1 day') >= 20 then
    raise exception '送出次數太多，請稍後再試';
  end if;

  select * into me from profiles where id = auth.uid();

  if req_kind = 'guild_access' then
    if req_level is null or req_level not in ('view', 'edit') then raise exception '請選擇想要查看還是編輯'; end if;
    if clean_guild = '' then raise exception '請輸入幫會名稱'; end if;
    if char_length(clean_guild) > 30 then raise exception '幫會名稱最多 30 個字'; end if;
    if me.role = 'super_admin' then raise exception '總管理員不能申請幫會授權'; end if;

    if req_guild_id is not null then
      -- 指定的幫會必須與輸入的名稱相同，避免用編號試探別的幫會
      select * into g from guilds
      where id = req_guild_id and lower(btrim(name)) = lower(clean_guild);
      if not found then raise exception '找不到這個幫會，請重新選擇'; end if;
    else
      select count(*) into matches from guilds where lower(btrim(name)) = lower(clean_guild);
      if matches > 1 then raise exception '有 % 個同名的幫會，請選擇是哪一個', matches; end if;
      if matches = 1 then
        select * into g from guilds where lower(btrim(name)) = lower(clean_guild);
      end if;
    end if;

    if g.id is not null then
      if public.account_has_guild(auth.uid(), g.id, req_level = 'edit') then
        raise exception '你已經有這個幫會的%權限', case when req_level = 'edit' then '編輯' else '查看' end;
      end if;
      if exists (select 1 from site_requests r where r.user_id = auth.uid() and r.guild_id = g.id
                 and r.kind = 'guild_access' and r.status = 'pending') then
        raise exception '你已經申請過這個幫會，請等候審核；要修改請先取消原本的申請';
      end if;
    end if;
  elsif clean_content = '' then
    raise exception '請填寫內容';
  end if;

  insert into site_requests (kind, user_id, applicant_name, applicant_account, subject, content, guild_id, guild_name, guild_code, want_level)
  values (
    req_kind, auth.uid(),
    coalesce(nullif(btrim(me.nickname), ''), nullif(btrim(me.username), ''), '未命名帳號'),
    nullif(btrim(me.username), ''),
    clean_subject, clean_content,
    case when req_kind = 'guild_access' then g.id end,
    case when req_kind = 'guild_access' then coalesce(g.name, clean_guild) end,
    case when req_kind = 'guild_access' then g.code end,
    case when req_kind = 'guild_access' then req_level end
  ) returning id into new_id;
  return new_id;
end;
$$;

-- 未登入者送出：只能填修改建議、贊助／開通；不回傳任何資料
create or replace function public.submit_guest_request(
  req_kind text, req_subject text, req_content text, guest_name text, guest_contact text)
returns void
language plpgsql security definer set search_path = public as $$
declare
  clean_subject text := btrim(coalesce(req_subject, ''));
  clean_content text := btrim(coalesce(req_content, ''));
  clean_name text := btrim(coalesce(guest_name, ''));
  clean_contact text := btrim(coalesce(guest_contact, ''));
  headers json;
  src text;
begin
  if req_kind is null or req_kind not in ('suggestion', 'sponsor') then
    raise exception '申請幫會授權請先登入';
  end if;
  if clean_content = '' then raise exception '請填寫內容'; end if;
  if char_length(clean_subject) > 60 then raise exception '標題最多 60 個字'; end if;
  if char_length(clean_content) > 1000 then raise exception '內容最多 1000 個字'; end if;
  if char_length(clean_name) > 30 then raise exception '稱呼最多 30 個字'; end if;
  if char_length(clean_contact) > 60 then raise exception '聯絡方式最多 60 個字'; end if;
  if req_kind = 'sponsor' and clean_contact = '' then
    raise exception '請留下聯絡方式或帳號 ID，才能通知你';
  end if;

  headers := nullif(current_setting('request.headers', true), '')::json;
  src := md5(coalesce(headers ->> 'cf-connecting-ip', split_part(headers ->> 'x-forwarded-for', ',', 1), 'unknown'));

  perform pg_advisory_xact_lock(hashtext('guest_request'));
  delete from guest_request_hits where created_at < now() - interval '1 day';
  if (select count(*) from guest_request_hits h where h.source = src and h.created_at > now() - interval '10 minutes') >= 3
     or (select count(*) from guest_request_hits h where h.source = src) >= 10
     or (select count(*) from guest_request_hits h where h.created_at > now() - interval '1 hour') >= 40
     or (select count(*) from guest_request_hits h) >= 200 then
    raise exception '送出次數太多，請稍後再試，或登入後再填寫';
  end if;
  insert into guest_request_hits (source) values (src);

  insert into site_requests (kind, is_guest, applicant_name, contact, subject, content)
  values (req_kind, true, coalesce(nullif(clean_name, ''), '訪客'), nullif(clean_contact, ''), clean_subject, clean_content);
end;
$$;

-- 取消自己還沒處理的申請
create or replace function public.cancel_site_request(req_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  update site_requests set status = 'cancelled', handled_at = now()
  where id = req_id and user_id = auth.uid() and status = 'pending';
  if not found then raise exception '這筆已經處理過，或不是你送出的'; end if;
end;
$$;


-- ---------------------------------------------------------------------
-- 5. 審核幫會授權申請：decision = view（給查看）／edit（給編輯）／reject（拒絕）
-- ---------------------------------------------------------------------
create or replace function public.review_guild_request(req_id uuid, decision text, note text default '')
returns void language plpgsql security definer set search_path = public as $$
declare
  r public.site_requests;
  me public.profiles;
  clean_note text := btrim(coalesce(note, ''));
begin
  if auth.uid() is null or not public.is_active_user() then
    raise exception '帳號已停權或已到期';
  end if;
  if decision is null or decision not in ('view', 'edit', 'reject') then raise exception '不支援的審核結果'; end if;
  if char_length(clean_note) > 300 then raise exception '備註最多 300 個字'; end if;

  -- 鎖住這一筆，兩個人同時審核時只有第一個成功
  select * into r from site_requests where id = req_id for update;
  -- 沒資格的人得到相同訊息，不透露這筆是否存在
  if not found or r.kind <> 'guild_access' or r.guild_id is null
     or not public.can_review_guild(r.guild_id, 'view') then
    raise exception '找不到這筆申請，或你不能審核這個幫會';
  end if;
  if r.status <> 'pending' then raise exception '這筆申請已經處理過了，請重新整理'; end if;
  if r.user_id = auth.uid() then raise exception '不能審核自己的申請'; end if;
  if decision = 'edit' and not public.can_review_guild(r.guild_id, 'edit') then
    raise exception '你只能給「查看」，要給「編輯」請找幫會主';
  end if;

  if decision <> 'reject' then
    if r.user_id is null or not exists (
      select 1 from profiles p where p.id = r.user_id
        and coalesce(p.role, 'member') <> 'super_admin'
        and coalesce(p.status, '') <> '已停權'
        and (p.expire_at is null or p.expire_at > now())) then
      raise exception '申請人的帳號已刪除、停權或到期，無法授權';
    end if;

    -- 只加上這一個幫會（寫法與 create_guild 一致）；已有的權限不會被降級或移除
    update profiles p set
      view_guild_ids = case when r.guild_id = any(b.ids) then b.ids else array_append(b.ids, r.guild_id) end,
      edit_guild_ids = case
        when decision = 'edit' and not coalesce(r.guild_id = any(p.edit_guild_ids), false)
          then array_append(coalesce(p.edit_guild_ids, '{}'), r.guild_id)
        else p.edit_guild_ids end
    from (
      select x.id, case when coalesce(cardinality(x.view_guild_ids), 0) > 0 then x.view_guild_ids
                        when coalesce(cardinality(x.guild_ids), 0) > 0 then x.guild_ids
                        when x.guild_id is not null then array[x.guild_id]
                        else '{}'::uuid[] end as ids
      from profiles x where x.id = r.user_id
    ) b
    where p.id = r.user_id and b.id = p.id;

    -- 舊欄位 guild_ids 只加不減，避免蓋掉只記在舊欄位的其他幫會
    update profiles p set
      guild_ids = case when coalesce(cardinality(p.guild_ids), 0) = 0 then p.view_guild_ids
                       when r.guild_id = any(p.guild_ids) then p.guild_ids
                       else array_append(p.guild_ids, r.guild_id) end,
      guild_id = coalesce(p.guild_id, r.guild_id)
    where p.id = r.user_id;
  end if;

  select * into me from profiles where id = auth.uid();
  update site_requests set
    status = case when decision = 'reject' then 'rejected' else 'done' end,
    granted_level = case when decision = 'reject' then null else decision end,
    reply = clean_note,
    handled_by = auth.uid(),
    handled_by_name = coalesce(nullif(btrim(me.nickname), ''), '管理者'),
    handled_at = now()
  where id = r.id;
end;
$$;


-- ---------------------------------------------------------------------
-- 6. 總管理員處理修改建議、贊助／開通，以及對不到幫會的授權申請
-- 只標記狀態與備註；開通天數、權限仍在控制台原本的分頁操作
-- ---------------------------------------------------------------------
create or replace function public.handle_site_request(req_id uuid, new_status text, note text default '')
returns void language plpgsql security definer set search_path = public as $$
declare
  r public.site_requests;
  me public.profiles;
  clean_note text := btrim(coalesce(note, ''));
begin
  if new_status is null or new_status not in ('pending', 'processing', 'done', 'rejected') then
    raise exception '不支援的狀態';
  end if;
  if char_length(clean_note) > 300 then raise exception '備註最多 300 個字'; end if;

  select * into r from site_requests where id = req_id for update;
  if not found or not public.is_super_admin() or not public.can_admin_request(r.kind, r.guild_id, r.user_id) then
    raise exception '找不到這筆資料，或不在你的管理範圍';
  end if;
  if r.kind = 'guild_access' and r.guild_id is not null then
    raise exception '幫會授權申請請用「給查看／給編輯／拒絕」處理';
  end if;
  if r.status = 'cancelled' then raise exception '對方已經取消這筆申請'; end if;

  select * into me from profiles where id = auth.uid();
  update site_requests set
    status = new_status, reply = clean_note,
    handled_by = auth.uid(),
    handled_by_name = coalesce(nullif(btrim(me.nickname), ''), '管理者'),
    handled_at = now()
  where id = r.id;
end;
$$;


-- ---------------------------------------------------------------------
-- 7. 幫會主與審核人
-- ---------------------------------------------------------------------

-- 幫會裡的帳號（給總管理員選幫會主、給幫會主選審核人）；只含已有這個幫會權限的帳號，不含 email
create or replace function public.list_guild_accounts(gid uuid)
returns table (user_id uuid, account text, nickname text, can_edit boolean, kind text, can_grant_edit boolean, active boolean)
language sql stable security definer set search_path = public as $$
  select p.id, coalesce(nullif(btrim(p.username), ''), '未命名帳號'), nullif(btrim(p.nickname), ''),
    coalesce(gid = any(p.edit_guild_ids), false),
    m.kind, coalesce(m.can_grant_edit, false),
    public.account_has_guild(p.id, gid, coalesce(m.kind = 'owner', false))
  from profiles p
  left join guild_managers m on m.guild_id = gid and m.user_id = p.id
  where public.can_review_guild(gid, 'owner')
    and coalesce(p.role, 'member') <> 'super_admin'
    and (m.user_id is not null
         or gid = any(public.profile_guild_access(p.view_guild_ids, p.edit_guild_ids, p.guild_ids, p.guild_id)))
  order by (m.kind = 'owner') desc nulls last, (m.kind is not null) desc, 2;
$$;

-- 指定／取消幫會主：只有管理範圍包含這個幫會的總管理員
create or replace function public.set_guild_owner(gid uuid, target uuid, is_owner boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.can_admin_guild(gid::text) then
    raise exception '只有管理這個幫會的總管理員可以指定幫會主';
  end if;
  if is_owner then
    if not public.account_has_guild(target, gid, true) then
      raise exception '幫會主必須先有這個幫會的編輯權，且帳號使用中';
    end if;
    insert into guild_managers (guild_id, user_id, kind, can_grant_edit, added_by)
    values (gid, target, 'owner', true, auth.uid())
    on conflict (guild_id, user_id) do update
      set kind = 'owner', can_grant_edit = true, added_by = auth.uid();
  else
    delete from guild_managers where guild_id = gid and user_id = target and kind = 'owner';
  end if;
end;
$$;

-- 指定／取消審核人：幫會主，或管理這個幫會的總管理員；不能動到幫會主
create or replace function public.set_guild_reviewer(gid uuid, target uuid, is_reviewer boolean, allow_edit boolean default false)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.can_review_guild(gid, 'owner') then
    raise exception '只有幫會主可以指定審核人';
  end if;
  if exists (select 1 from guild_managers m where m.guild_id = gid and m.user_id = target and m.kind = 'owner') then
    raise exception '幫會主只能由總管理員變更';
  end if;
  if is_reviewer then
    if not public.account_has_guild(target, gid, coalesce(allow_edit, false)) then
      raise exception '%', case when allow_edit then '對方要先有這個幫會的編輯權，才能給別人編輯'
                                else '審核人必須先有這個幫會的權限，且帳號使用中' end;
    end if;
    insert into guild_managers (guild_id, user_id, kind, can_grant_edit, added_by)
    values (gid, target, 'reviewer', coalesce(allow_edit, false), auth.uid())
    on conflict (guild_id, user_id) do update
      set can_grant_edit = excluded.can_grant_edit, added_by = excluded.added_by
      where guild_managers.kind = 'reviewer';
  else
    delete from guild_managers where guild_id = gid and user_id = target and kind = 'reviewer';
  end if;
end;
$$;

-- 一般帳號新建幫會時，建立者自動成為幫會主（總管理員建立的不會，由總管理員另外指定）
create or replace function public.add_guild_creator_as_owner()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.created_by is not null and exists (
    select 1 from profiles p where p.id = new.created_by and coalesce(p.role, 'member') <> 'super_admin') then
    insert into guild_managers (guild_id, user_id, kind, can_grant_edit, added_by)
    values (new.id, new.created_by, 'owner', true, new.created_by)
    on conflict do nothing;
  end if;
  return new;
end;
$$;

drop trigger if exists add_guild_creator_as_owner on public.guilds;
create trigger add_guild_creator_as_owner
  after insert on public.guilds
  for each row execute function public.add_guild_creator_as_owner();

-- 已有建立者的幫會（若有）也補上
insert into public.guild_managers (guild_id, user_id, kind, can_grant_edit, added_by)
select g.id, g.created_by, 'owner', true, g.created_by
from public.guilds g join public.profiles p on p.id = g.created_by
where coalesce(p.role, 'member') <> 'super_admin'
on conflict do nothing;


-- ---------------------------------------------------------------------
-- 8. 我的審核身分與待處理數（頂部列紅點、審核分頁用）
-- review：幫會主／審核人待審的授權申請；admin：總管理員需要處理的件數
--（已有幫會主可審的授權申請不算在 admin，但總管理員仍看得到、也能處理）
-- ---------------------------------------------------------------------
create or replace function public.my_request_inbox()
returns json language sql stable security definer set search_path = public as $$
  with mine as (
    select g.id, g.name, g.code,
      public.is_active_guild_manager(auth.uid(), g.id, 'owner') as is_owner,
      public.is_active_guild_manager(auth.uid(), g.id, 'edit') as can_grant_edit
    from guild_managers m join guilds g on g.id = m.guild_id
    where m.user_id = auth.uid() and public.is_active_guild_manager(auth.uid(), g.id, 'view')
  )
  select json_build_object(
    'guilds', coalesce((select json_agg(mine order by mine.code) from mine), '[]'::json),
    'review', (select count(*) from site_requests r
               where r.kind = 'guild_access' and r.status = 'pending'
                 and r.user_id is distinct from auth.uid()
                 and r.guild_id in (select mine.id from mine)),
    'admin', case when public.is_super_admin() then
               (select count(*) from site_requests r
                where r.status = 'pending' and public.can_admin_request(r.kind, r.guild_id, r.user_id)
                  and (r.kind <> 'guild_access' or r.guild_id is null or not public.guild_has_manager(r.guild_id)))
             else 0 end,
    'managed_guild_ids', case when public.is_super_admin() then
               (select coalesce(json_agg(g.id), '[]'::json) from guilds g
                where public.can_admin_guild(g.id::text) and public.guild_has_manager(g.id))
             else '[]'::json end
  );
$$;


-- ---------------------------------------------------------------------
-- 9. 執行權限：判斷函式只留下資料列規則需要的；其餘只給登入者；未登入者只能用訪客送出
-- ---------------------------------------------------------------------
revoke all on function public.account_has_guild(uuid, uuid, boolean) from public, anon, authenticated;
revoke all on function public.is_active_guild_manager(uuid, uuid, text) from public, anon, authenticated;
revoke all on function public.guild_has_manager(uuid) from public, anon, authenticated;
revoke all on function public.add_guild_creator_as_owner() from public, anon, authenticated;
revoke all on function public.can_review_guild(uuid, text) from public, anon;
revoke all on function public.can_admin_request(text, uuid, uuid) from public, anon;
revoke all on function public.find_guilds_for_request(text) from public, anon;
revoke all on function public.submit_site_request(text, text, text, uuid, text, text) from public, anon;
revoke all on function public.submit_guest_request(text, text, text, text, text) from public;
revoke all on function public.cancel_site_request(uuid) from public, anon;
revoke all on function public.review_guild_request(uuid, text, text) from public, anon;
revoke all on function public.handle_site_request(uuid, text, text) from public, anon;
revoke all on function public.list_guild_accounts(uuid) from public, anon;
revoke all on function public.set_guild_owner(uuid, uuid, boolean) from public, anon;
revoke all on function public.set_guild_reviewer(uuid, uuid, boolean, boolean) from public, anon;
revoke all on function public.my_request_inbox() from public, anon;

grant execute on function public.can_review_guild(uuid, text) to authenticated;
grant execute on function public.can_admin_request(text, uuid, uuid) to authenticated;
grant execute on function public.find_guilds_for_request(text) to authenticated;
grant execute on function public.submit_site_request(text, text, text, uuid, text, text) to authenticated;
grant execute on function public.submit_guest_request(text, text, text, text, text) to anon, authenticated;
grant execute on function public.cancel_site_request(uuid) to authenticated;
grant execute on function public.review_guild_request(uuid, text, text) to authenticated;
grant execute on function public.handle_site_request(uuid, text, text) to authenticated;
grant execute on function public.list_guild_accounts(uuid) to authenticated;
grant execute on function public.set_guild_owner(uuid, uuid, boolean) to authenticated;
grant execute on function public.set_guild_reviewer(uuid, uuid, boolean, boolean) to authenticated;
grant execute on function public.my_request_inbox() to authenticated;

notify pgrst, 'reload schema';


-- ---------------------------------------------------------------------
-- 還原（萬一需要；會刪除所有建議、申請與幫會主設定，已給出去的幫會權限不受影響）：
-- drop trigger if exists add_guild_creator_as_owner on public.guilds;
-- drop table if exists public.site_requests, public.guild_managers, public.guest_request_hits cascade;
-- drop function if exists public.add_guild_creator_as_owner(), public.my_request_inbox(),
--   public.set_guild_reviewer(uuid, uuid, boolean, boolean), public.set_guild_owner(uuid, uuid, boolean),
--   public.list_guild_accounts(uuid), public.handle_site_request(uuid, text, text),
--   public.review_guild_request(uuid, text, text), public.cancel_site_request(uuid),
--   public.submit_guest_request(text, text, text, text, text),
--   public.submit_site_request(text, text, text, uuid, text, text), public.find_guilds_for_request(text),
--   public.can_admin_request(text, uuid, uuid), public.guild_has_manager(uuid),
--   public.can_review_guild(uuid, text), public.is_active_guild_manager(uuid, uuid, text),
--   public.account_has_guild(uuid, uuid, boolean);
-- ---------------------------------------------------------------------

-- =====================================================================
-- 排表即時多人編輯 ＋ 個人暱稱（2026-12-10）
--
-- 1. profiles.nickname：使用者自己填的暱稱（最多 20 字）。
--    右上角與排表上方的線上名單優先顯示暱稱，沒填則顯示帳號名稱（username）。
--    欄位保護 protect_profile_fields 只擋角色、到期日、狀態與幫會權限，一般帳號可以改自己的暱稱。
--
-- 2. 排表即時頻道 roster:<聯賽 id>（Supabase Realtime 私人頻道）的權限：
--    - 可查看該幫會者：可加入頻道、收到即時修改、出現在線上名單（presence）
--    - 可編輯該幫會者：才能送出排表修改（broadcast）
--    沒有這兩條規則時，私人頻道一律拒絕加入（網頁會顯示「即時同步中斷」，但仍可正常保存）。
--
-- 可重複執行。還原方式見檔案最下方。
-- =====================================================================

-- 1. 暱稱 -------------------------------------------------------------
alter table public.profiles add column if not exists nickname text;
alter table public.profiles drop constraint if exists profiles_nickname_length;
alter table public.profiles add constraint profiles_nickname_length
  check (nickname is null or char_length(nickname) <= 20);
comment on column public.profiles.nickname is
  '使用者自己填的暱稱（最多 20 字）；右上角與排表線上名單優先顯示，留空則顯示 username';


-- 2. 排表即時頻道 -------------------------------------------------------
-- 頻道名稱 roster:<guild_rosters.id> → 該聯賽的幫會 id（找不到時回傳 null＝沒有權限）
create or replace function public.roster_topic_guild(topic text)
returns text language sql stable security definer set search_path = public as $$
  select r.guild_id::text
  from guild_rosters r
  where topic like 'roster:%'
    and r.id::text = substr(topic, 8);
$$;
revoke execute on function public.roster_topic_guild(text) from public, anon;
grant execute on function public.roster_topic_guild(text) to authenticated;

drop policy if exists roster_channel_select on realtime.messages;
drop policy if exists roster_channel_insert on realtime.messages;

-- 收訊息、看線上名單：可查看該幫會
create policy roster_channel_select on realtime.messages
  for select to authenticated
  using (
    realtime.messages.extension in ('broadcast', 'presence')
    and (select realtime.topic()) like 'roster:%'
    and public.can_view_guild(public.roster_topic_guild((select realtime.topic())))
  );

-- 送出：presence（出現在線上名單）＝可查看；broadcast（排表修改）＝可編輯
create policy roster_channel_insert on realtime.messages
  for insert to authenticated
  with check (
    (select realtime.topic()) like 'roster:%'
    and (
      (realtime.messages.extension = 'presence'
        and public.can_view_guild(public.roster_topic_guild((select realtime.topic()))))
      or
      (realtime.messages.extension = 'broadcast'
        and public.can_edit_guild(public.roster_topic_guild((select realtime.topic()))))
    )
  );


-- =====================================================================
-- 還原（萬一需要）：
--   drop policy if exists roster_channel_select on realtime.messages;
--   drop policy if exists roster_channel_insert on realtime.messages;
--   drop function if exists public.roster_topic_guild(text);
--   alter table public.profiles drop constraint if exists profiles_nickname_length;
--   alter table public.profiles drop column if exists nickname;   -- 會刪掉大家填的暱稱
-- =====================================================================

-- 職能清單連動（2026-12-25）
-- role_group 相同的幫會，在「戰備 → 職能管理」修改職能時會一起更新。
-- 只新增一個可為空的欄位，不改動任何權限規則：誰能改哪個幫會仍依 guilds_update / prep_roles_* 判斷。
alter table public.guilds add column if not exists role_group text;

-- 還原方式（各幫會的職能清單不受影響）：
-- alter table public.guilds drop column if exists role_group;

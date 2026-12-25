-- 技能清單改為每個幫會各一份（2026-12-25）
-- 原本所有幫會共用 guild_id 為空的那份，任何幫會改了都會影響別人。
-- 這裡把共用清單複製給「還沒有自己技能」的既有幫會，內容與現在看到的相同；之後新建的幫會由網頁寫入預設。
-- 只新增資料，不刪除共用那份，也不改動權限規則；重複執行不會重複新增。
insert into public.preparation_skills (guild_id, category, content, is_enabled, sort_order)
select g.id, s.category, s.content, s.is_enabled, s.sort_order
from public.guilds g
cross join (
  select distinct on (category, content) category, content, is_enabled, sort_order
  from public.preparation_skills
  where guild_id is null
  order by category, content, sort_order
) s
where not exists (select 1 from public.preparation_skills x where x.guild_id = g.id);

-- 技能表原本沒有更新時間欄位，網頁改名時會寫入它，所以改名一直失敗
alter table public.preparation_skills add column if not exists updated_at timestamptz;
notify pgrst, 'reload schema';

-- 還原方式（需同時還原網頁版本）：
-- delete from public.preparation_skills where guild_id is not null;

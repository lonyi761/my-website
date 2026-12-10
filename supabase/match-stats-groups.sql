-- =====================================================================
-- 數據頁「團隊對比」的自訂分組
-- 排表沒有分組（或想另外分組）時，可在聯賽數據頁把我方玩家拖進自訂團隊後互相比較。
-- 分組存在每一場的 match_stats，同幫會看得到數據的人都看得到；不會改動排表（guild_rosters）。
-- 格式：[{ "id": "...", "name": "進攻一隊", "color": "#3b82f6", "names": ["CSV 玩家名", ...] }]
-- 讀寫權限沿用 match_stats 既有的資料列權限（有該幫會編輯權才能修改）。
-- 需先完成 match-stats-phase1.sql。可整份一次執行；重複執行不會出錯。
-- =====================================================================

alter table public.match_stats
  add column if not exists custom_groups jsonb not null default '[]'::jsonb;

-- 只接受陣列，最多 30 個團隊（畫面上最多 12 個），避免寫入格式錯誤或過大的資料
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'match_stats_custom_groups_check' and conrelid = 'public.match_stats'::regclass
  ) then
    alter table public.match_stats
      add constraint match_stats_custom_groups_check
      check (case when jsonb_typeof(custom_groups) = 'array' then jsonb_array_length(custom_groups) <= 30 else false end);
  end if;
end $$;

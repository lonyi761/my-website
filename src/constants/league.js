// 聯賽類型與開始時間的選項（建立、編輯、複製、篩選共用）
export const LEAGUE_TYPES = ['幫會聯賽', '俱樂部比賽', '約戰']
export const LEAGUE_TIMES = ['20:00', '20:30', '20:45', '21:00', '21:30']

// 固定選項＋資料裡實際用到的值（例如已停用的「寒烽決影」），舊資料才篩得到、編輯時也不會變空白
export const withExisting = (options, values) => [...new Set([...options, ...values.filter(Boolean)])]

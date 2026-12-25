// 使用者電腦時區的日期 YYYY-MM-DD（toISOString 是 UTC，台灣早上 8 點前會變成前一天）
export const toLocalDate = (value = new Date()) => {
  const d = new Date(value)
  if (isNaN(d)) return ''
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

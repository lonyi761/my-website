// 我方玩家分組（團隊對比用）
// 兩種來源：
// ・排表分組：依該場聯賽排表（guild_rosters.matrix_teams）裡成員所在的團、小隊
// ・自訂分組：在數據頁把玩家拖進自訂團隊，存在 match_stats.custom_groups（快速分析則存在本機紀錄）
//   格式：[{ id, name, color, names: [CSV 玩家名] }]
import { STAT_FIELDS } from './matchStatsCsv'
import { splitBenchFromTeams } from '../views/league/rosterBench'

// 亮、暗主題都看得清楚的團隊顏色
export const GROUP_COLORS = ['#3b82f6', '#f59e0b', '#10b981', '#8b5cf6', '#ec4899', '#06b6d4', '#84cc16', '#f97316']

export const newGroupId = () => 'g' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6)

// 第 n 個新團隊的預設名稱與顏色
export const makeGroup = (existing = [], name = '') => {
  const used = new Set(existing.map(g => g.name))
  let n = existing.length + 1
  while (!name && used.has(`團隊${n}`)) n++
  return {
    id: newGroupId(),
    name: name || `團隊${n}`,
    // 優先用還沒被用過的顏色，避免和既有團隊撞色
    color: GROUP_COLORS.find(c => !existing.some(g => g.color === c)) || GROUP_COLORS[existing.length % GROUP_COLORS.length],
    names: []
  }
}

// 整理自訂分組：只留這場有的玩家、同一人只在一個團隊、去掉沒名字的團隊
export const cleanGroups = (groups, playerNames) => {
  const valid = new Set(playerNames)
  const taken = new Set()
  return (Array.isArray(groups) ? groups : [])
    .filter(g => g && typeof g === 'object')
    .map((g, i) => ({
      id: String(g.id || newGroupId()),
      name: String(g.name || '').trim().slice(0, 20) || `團隊${i + 1}`,
      color: GROUP_COLORS.includes(g.color) ? g.color : GROUP_COLORS[i % GROUP_COLORS.length],
      names: (Array.isArray(g.names) ? g.names : []).filter(n => {
        if (!valid.has(n) || taken.has(n)) return false
        taken.add(n)
        return true
      })
    }))
}

// 排表 → 這場有上場的玩家各在哪個團、小隊
// playerMemberIds：{ CSV 玩家名: 成員 id }（只含對應到成員的玩家）
// 回傳 { teams: [{ key, name, color, names }], squads: [...] }；沒有玩家的團、小隊不列出
export const rosterGroupsFor = (matrixTeams, playerMemberIds) => {
  const { teams } = splitBenchFromTeams(matrixTeams)
  const nameByMember = new Map()
  Object.entries(playerMemberIds || {}).forEach(([name, id]) => { if (id && !nameByMember.has(id)) nameByMember.set(id, name) })

  const teamGroups = []
  const squadGroups = []
  const used = new Set()
  teams.forEach((team, tIdx) => {
    const teamName = team.name || `第${tIdx + 1}團`
    // 沿用排表設定的團隊顏色
    const color = team.color || GROUP_COLORS[tIdx % GROUP_COLORS.length]
    const teamNames = []
    ;(team.squads || []).forEach((squad, sIdx) => {
      const names = []
      ;(squad.slots || []).forEach(slot => {
        const name = nameByMember.get(slot?.assignedMember?.id)
        if (name && !used.has(name)) {
          used.add(name)
          names.push(name)
        }
      })
      teamNames.push(...names)
      if (names.length) {
        squadGroups.push({ key: `s:${team.id ?? tIdx}:${squad.id ?? sIdx}`, name: `${teamName} ${squad.name || `${sIdx + 1}隊`}`, color, names })
      }
    })
    if (teamNames.length) teamGroups.push({ key: `t:${team.id ?? tIdx}`, name: teamName, color, names: teamNames })
  })
  return { teams: teamGroups, squads: squadGroups }
}

const num = (v) => Number(v) || 0

// 一組玩家的人數、各項合計與每人平均、職業人數
export const summarizePlayers = (players) => {
  const totals = Object.fromEntries(STAT_FIELDS.map(f => [f.key, players.reduce((s, p) => s + num(p[f.key]), 0)]))
  const count = players.length
  const avg = Object.fromEntries(STAT_FIELDS.map(f => [f.key, count ? totals[f.key] / count : 0]))
  const jobs = {}
  players.forEach(p => { jobs[p.job || '未知'] = (jobs[p.job || '未知'] || 0) + 1 })
  return { count, totals, avg, jobs }
}

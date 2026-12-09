// 幫會權限判斷：與資料庫的 can_view_guild／can_edit_guild 一致
// （資料庫才是最終把關，這裡負責畫面上顯示哪些幫會、哪些按鈕）

export const isSuperAdmin = (profile) => profile?.role === 'super_admin'

// 總管理員的管理範圍：null＝全部幫會（含日後新增）；陣列＝只限這些幫會
export const adminScope = (profile) =>
  isSuperAdmin(profile) && Array.isArray(profile.admin_guild_scope) ? profile.admin_guild_scope : null

export const isFullSuperAdmin = (profile) => isSuperAdmin(profile) && adminScope(profile) === null
export const isScopedSuperAdmin = (profile) => isSuperAdmin(profile) && adminScope(profile) !== null

// 一般帳號被指派可查看的幫會（舊資料沒有 view_guild_ids 時沿用 guild_ids／guild_id）
const assignedViewIds = (profile) =>
  profile.view_guild_ids || profile.guild_ids || (profile.guild_id ? [profile.guild_id] : [])

export const canViewGuild = (profile, guildId) => {
  if (!profile || !guildId) return false
  if (isSuperAdmin(profile)) {
    const scope = adminScope(profile)
    return scope === null || scope.includes(guildId)
  }
  return assignedViewIds(profile).includes(guildId) || (profile.edit_guild_ids || []).includes(guildId)
}

export const canEditGuild = (profile, guildId) => {
  if (!profile || !guildId) return false
  if (isSuperAdmin(profile)) {
    const scope = adminScope(profile)
    return scope === null || scope.includes(guildId)
  }
  return (profile.edit_guild_ids || []).includes(guildId)
}

export const viewableGuilds = (profile, guilds) => (guilds || []).filter(g => canViewGuild(profile, g.id))
export const editableGuilds = (profile, guilds) => (guilds || []).filter(g => canEditGuild(profile, g.id))

// The ONLY module that talks to Supabase. Everything the UI reads or writes goes
// through here (the preview build swaps this file for src/demo/data.js).
import { supabase } from './supabase'
import { addDays, todayIST } from './dates'

async function q(promise) {
  const { data, error } = await promise
  if (error) throw new Error(cleanError(error.message))
  return data
}
// Supabase returns at most 1,000 rows per request (its "Max rows" setting).
// Fetch page by page until a page comes back empty, so nothing is silently cut off.
const PAGE = 1000
async function all(build) {
  const out = []
  for (let i = 0; i < 500; i++) {
    const rows = await q(build().range(out.length, out.length + PAGE - 1))
    if (rows.length === 0) break
    out.push(...rows) // the next page starts right after the last row received, whatever the server's cap
  }
  return out
}
// Postgres raise messages come through as-is; keep them readable
const cleanError = (m = '') => m.replace(/^.*?ERROR:\s*/, '').replace(/\s*CONTEXT:.*$/s, '')

// ---------- identity ----------
export const ensureProfile = (fullName) => q(supabase.rpc('ensure_profile', { p_full_name: fullName || '' }))

// ---------- people & groups ----------
export const getProfiles = () => all(() => supabase.from('profiles').select('*').order('full_name').order('id'))
export const updateProfile = (id, fields) => q(supabase.from('profiles').update(fields).eq('id', id).select().single())

export const getGroups = () =>
  q(supabase.from('groups').select('*, members:group_members(user_id, is_lead)').order('name'))
export const getMyMemberships = (userId) =>
  q(supabase.from('group_members').select('group_id, is_lead, group:groups(name)').eq('user_id', userId))
export const saveGroup = ({ id, name, description }) =>
  id
    ? q(supabase.from('groups').update({ name, description }).eq('id', id).select().single())
    : q(supabase.from('groups').insert({ name, description }).select().single())
export const deleteGroup = (id) => q(supabase.from('groups').delete().eq('id', id))
export const addGroupMembers = (groupId, userIds) =>
  q(supabase.from('group_members').upsert(userIds.map((user_id) => ({ group_id: groupId, user_id })), { onConflict: 'group_id,user_id', ignoreDuplicates: true }))
export const removeGroupMember = (groupId, userId) =>
  q(supabase.from('group_members').delete().eq('group_id', groupId).eq('user_id', userId))
export const setGroupLead = (groupId, userId, isLead) =>
  q(supabase.from('group_members').update({ is_lead: isLead }).eq('group_id', groupId).eq('user_id', userId))

// ---------- settings, leave and holidays ----------
export const getSettings = () => q(supabase.from('app_settings').select('*').eq('id', 1).single())
export const updateSettings = (fields) => q(supabase.from('app_settings').update(fields).eq('id', 1))

export const getLeave = () => all(() => supabase.from('leave_days').select('*').gte('day', addDays(todayIST(), -400)).order('day').order('user_id'))
export const addLeave = (userId, days, note) =>
  q(supabase.from('leave_days').upsert(days.map((day) => ({ user_id: userId, day, note: note || null })), { onConflict: 'user_id,day', ignoreDuplicates: true }))
export const removeLeave = (userId, day) => q(supabase.from('leave_days').delete().eq('user_id', userId).eq('day', day))

export const getHolidays = () => q(supabase.from('holidays').select('*').order('day'))
export const saveHoliday = (day, name) => q(supabase.from('holidays').upsert({ day, name }, { onConflict: 'day' }))
export const deleteHoliday = (day) => q(supabase.from('holidays').delete().eq('day', day))

// ---------- website errors (Settings → Health) ----------
export const reportClientError = (row) => q(supabase.from('client_errors').insert(row))
export const getClientErrors = () => q(supabase.from('client_errors').select('*').order('created_at', { ascending: false }).limit(100))
export const clearClientErrors = () => q(supabase.from('client_errors').delete().gte('id', 0))

// ---------- LeetCode ----------
export const getLeetcodeSummary = () => all(() => supabase.from('leetcode_summary').select('*').order('full_name').order('user_id'))
export const getSolvesSince = (days = 7, userId) => all(() => {
  let query = supabase.from('leetcode_solves').select('*')
    .gte('solved_on', addDays(todayIST(), -(days - 1)))
    .order('created_at', { ascending: false })
    .order('id')
  if (userId) query = query.eq('user_id', userId)
  return query
})
export const addSolve = (row) => q(supabase.from('leetcode_solves').insert({ ...row, source: 'manual' }))
export const deleteSolve = (id) => q(supabase.from('leetcode_solves').delete().eq('id', id))

// Ask the server to pull fresh numbers from LeetCode (Edge Function "leetcode-sync")
// The function checks the signed-in user's token: you can sync yourself, and leads/admins their people
async function invokeSync(body, fallback) {
  const { data, error } = await supabase.functions.invoke('leetcode-sync', { body })
  if (!error) return data
  const status = error.context?.status
  const msg = await error.context?.json?.().then((b) => b?.error).catch(() => null)
  if (status === 401) throw new Error('Your session has expired. Refresh the page and try again.')
  if (status === 403) throw new Error(msg || 'You can only sync yourself or people in your groups.')
  throw new Error(fallback)
}
export const syncLeetcode = (userId) => invokeSync({ user_id: userId }, 'LeetCode sync is unavailable right now. Manual entries still count.')
export const syncMany = (userIds) => invokeSync({ user_ids: userIds }, 'LeetCode sync is unavailable right now. Try again in a few minutes.')

// ---------- helpers ----------
export function slugify(s) {
  return s.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
}
export function toCsv(rows, columns) {
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`
  return [columns.map((c) => esc(c.label)).join(','), ...rows.map((r) => columns.map((c) => esc(c.get(r))).join(','))].join('\r\n')
}
export function download(filename, text) {
  const blob = new Blob(['﻿' + text], { type: 'text/csv;charset=utf-8' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}

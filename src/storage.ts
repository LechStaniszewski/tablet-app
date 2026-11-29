import type { Layout } from './types'

const KEY = 'ha-3d-kiosk-layout-v1'
const tokenKey = 'ha-3d-kiosk-token'
export const getToken = () => localStorage.getItem(tokenKey) || ''
export const setToken = (value: string) => localStorage.setItem(tokenKey, value)

export async function loadLayout(base: string, token: string): Promise<Layout | null> {
  try {
    if (token) {
      const res = await fetch(`${base}/api/states/sensor.3d_kiosk_layout`, { headers: { Authorization: `Bearer ${token}` } })
      if (res.ok) { const data = await res.json(); if (data.attributes?.layout_data) { localStorage.setItem(KEY, JSON.stringify(data.attributes.layout_data)); return data.attributes.layout_data } }
    }
  } catch { /* Local cache keeps the dashboard available offline. */ }
  try {
    const cached = localStorage.getItem(KEY)
    if (cached) return JSON.parse(cached) as Layout
  } catch { /* Ignore malformed cache and try static seed. */ }
  try { const res = await fetch('./layout.json'); if (res.ok) return await res.json() as Layout } catch { /* Seed is optional. */ }
  return null
}

export async function saveLayout(layout: Layout, base: string, token: string): Promise<boolean> {
  localStorage.setItem(KEY, JSON.stringify(layout))
  if (!token) {
    try { await fetch(`${base}/api/webhook/3d_kiosk_save_layout`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ layout_data: layout }) }) } catch { /* Webhook persistence is optional. */ }
    return false
  }
  try {
    const res = await fetch(`${base}/api/states/sensor.3d_kiosk_layout`, { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ state: 'configured', attributes: { friendly_name: '3D Kiosk Dashboard Layout', updated_at: new Date().toISOString(), schema_version: 1, layout_data: layout } }) })
    try { await fetch(`${base}/api/webhook/3d_kiosk_save_layout`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ layout_data: layout }) }) } catch { /* REST state storage still succeeded. */ }
    return res.ok
  } catch { return false }
}

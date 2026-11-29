import type { Layout } from './types'

const KEY = 'ha-3d-kiosk-layout-v1'

const layoutUrl = () => {
  const prefix = window.location.pathname.endsWith('/') ? window.location.pathname : `${window.location.pathname}/`
  return new URL(`${prefix}ha/layout`, window.location.origin).toString()
}

export async function loadLayout(): Promise<Layout | null> {
  try {
    const res = await fetch(layoutUrl())
    if (res.ok) { const data = await res.json(); if (data.attributes?.layout_data) { localStorage.setItem(KEY, JSON.stringify(data.attributes.layout_data)); return data.attributes.layout_data } }
  } catch { /* Static demo and local cache work when the HA app proxy is unavailable. */ }
  try {
    const cached = localStorage.getItem(KEY)
    if (cached) return JSON.parse(cached) as Layout
  } catch { /* Ignore malformed cache and try static seed. */ }
  try { const res = await fetch('./layout.json'); if (res.ok) return await res.json() as Layout } catch { /* Seed is optional. */ }
  return null
}

export async function saveLayout(layout: Layout): Promise<boolean> {
  localStorage.setItem(KEY, JSON.stringify(layout))
  try {
    const res = await fetch(layoutUrl(), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ layout_data: layout }) })
    return res.ok
  } catch { return false }
}

import type { HAEntity } from './types'

export type HAConnection = { close: () => void }
const endpoint = (name: string) => {
  const prefix = window.location.pathname.endsWith('/') ? window.location.pathname : `${window.location.pathname}/`
  return new URL(`${prefix}ha/${name}`, window.location.origin).toString()
}

async function request<T>(name: string, init?: RequestInit): Promise<T> {
  const response = await fetch(endpoint(name), { ...init, headers: { ...(init?.body ? { 'Content-Type': 'application/json' } : {}), ...init?.headers } })
  if (!response.ok) throw new Error(`Home Assistant request failed (${response.status})`)
  return response.json() as Promise<T>
}

export async function connectHA(onEntities: (entities: HAEntity[]) => void, onRegistry?: (registry: { floors: any[]; areas: any[]; devices: any[]; entities: any[] }) => void): Promise<HAConnection> {
  let active = true
  const registry = await request<{ floors: any[]; areas: any[]; devices: any[]; entities: any[] }>('registry')
  const deviceAreas = new Map(registry.devices.map(device => [device.id, device.area_id]))
  const entityAreas = new Map(registry.entities.map(entry => [entry.entity_id, entry.area_id || deviceAreas.get(entry.device_id)]))
  const entityDevices = new Map(registry.entities.map(entry => [entry.entity_id, entry.device_id]))
  onRegistry?.(registry)
  const refreshStates = async () => {
    const states = await request<HAEntity[]>('states')
    if (active) onEntities(states.map(entity => {
      const areaId = entityAreas.get(entity.entity_id) || entity.attributes.area_id
      const deviceId = entityDevices.get(entity.entity_id)
      return { ...entity, attributes: { ...entity.attributes, ...(areaId ? { area_id: areaId } : {}), ...(deviceId ? { device_id: deviceId } : {}) } }
    }))
  }
  await refreshStates()
  const timer = window.setInterval(() => { refreshStates().catch(error => console.warn('HA state refresh failed', error)) }, 3000)
  return { close: () => { active = false; window.clearInterval(timer) } }
}

export async function toggleEntity(_connection: HAConnection, entity: HAEntity) {
  const [domain] = entity.entity_id.split('.')
  let service: string
  if (domain === 'light' || domain === 'switch' || domain === 'input_boolean') service = entity.state === 'on' ? 'turn_off' : 'turn_on'
  else if (domain === 'cover') service = entity.state === 'open' ? 'close_cover' : 'open_cover'
  else return
  await callHAService({ domain, service, service_data: { entity_id: entity.entity_id } })
}

export async function callHAService(payload: { domain: string; service: string; service_data: Record<string, unknown> }) {
  await request('service', { method: 'POST', body: JSON.stringify(payload) })
}

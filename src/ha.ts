import { createConnection, createLongLivedTokenAuth, subscribeEntities, getStates, callService, type Connection } from 'home-assistant-js-websocket'
import type { HAEntity } from './types'

export async function connectHA(base: string, token: string, onEntities: (entities: HAEntity[]) => void, onRegistry?: (registry: { floors: any[]; areas: any[]; devices: any[]; entities: any[] }) => void): Promise<Connection> {
  const auth = createLongLivedTokenAuth(base, token)
  const connection = await createConnection({ auth })
  subscribeEntities(connection, entities => onEntities(Object.entries(entities).map(([entity_id, value]) => ({ ...value, entity_id })) as HAEntity[]))
  try {
    const [floors, areas, devices, entities] = await Promise.all(['config/floor_registry/list', 'config/area_registry/list', 'config/device_registry/list', 'config/entity_registry/list'].map(type => connection.sendMessagePromise({ type })))
    onRegistry?.({ floors: floors as any[], areas: areas as any[], devices: devices as any[], entities: entities as any[] })
  } catch (error) { console.warn('HA registry lookup unavailable', error) }
  try { const states = await getStates(connection); onEntities(states as HAEntity[]) } catch { /* subscribeEntities supplies initial state */ }
  return connection
}
export async function toggleEntity(connection: Connection, entity: HAEntity) {
  const [domain, service] = entity.entity_id.split('.')
  if (domain === 'light' || domain === 'switch' || domain === 'input_boolean') await callService(connection, domain, entity.state === 'on' ? 'turn_off' : 'turn_on', { entity_id: entity.entity_id })
  else if (domain === 'cover') await callService(connection, 'cover', entity.state === 'open' ? 'close_cover' : 'open_cover', { entity_id: entity.entity_id })
  else if (service) await callService(connection, domain, 'toggle', { entity_id: entity.entity_id })
}

import type { Floor, Layout, HAEntity } from './types'

export const demoFloors: Floor[] = [
  { id: 'floor-3', name: 'Third floor', level: 2, spacing: 3.1 },
  { id: 'floor-2', name: 'Second floor', level: 1, spacing: 3.1 },
  { id: 'floor-1', name: 'Ground floor', level: 0, spacing: 3.1 },
]
export const seedLayout: Layout = {
  floors: demoFloors,
  rooms: [
    { id: 'living', name: 'Living room', floorId: 'floor-1', x: -2.1, z: 0.25, width: 4.1, depth: 3.5, temperature: 21.4 },
    { id: 'kitchen', name: 'Kitchen', floorId: 'floor-1', x: 2.1, z: 0.25, width: 3.9, depth: 3.5, temperature: 20.8 },
    { id: 'hall', name: 'Entry hall', floorId: 'floor-1', x: 0, z: -2.15, width: 3.8, depth: 1.2, temperature: 20.2 },
    { id: 'bedroom', name: 'Main bedroom', floorId: 'floor-2', x: -2.1, z: 0.25, width: 4.1, depth: 3.5, temperature: 19.6 },
    { id: 'office', name: 'Office', floorId: 'floor-2', x: 2.1, z: 0.25, width: 3.9, depth: 3.5, temperature: 21.1 },
    { id: 'bath', name: 'Bathroom', floorId: 'floor-2', x: 0, z: -2.15, width: 3.8, depth: 1.2, temperature: 22.3 },
    { id: 'guest', name: 'Guest room', floorId: 'floor-3', x: -2.1, z: 0.25, width: 4.1, depth: 3.5, temperature: 20.4 },
    { id: 'studio', name: 'Studio', floorId: 'floor-3', x: 2.1, z: 0.25, width: 3.9, depth: 3.5, temperature: 20.9 },
  ],
  pins: [
    { entityId: 'light.living_room', roomId: 'living', x: -3.1, y: 0.2, z: 0.25 },
    { entityId: 'light.kitchen', roomId: 'kitchen', x: 1.25, y: 0.2, z: -0.4 },
    { entityId: 'climate.bedroom', roomId: 'bedroom', x: -1.1, y: 0.2, z: 0.1 },
    { entityId: 'cover.office_blind', roomId: 'office', x: 2.1, y: 0.2, z: -1 },
  ], temperatureOverrides: {},
}
export const demoEntities: HAEntity[] = [
  { entity_id: 'light.living_room', state: 'on', attributes: { friendly_name: 'Living room lights', brightness: 182, area_id: 'living' } },
  { entity_id: 'light.kitchen', state: 'off', attributes: { friendly_name: 'Kitchen pendants', brightness: 255, area_id: 'kitchen' } },
  { entity_id: 'climate.bedroom', state: 'heat', attributes: { friendly_name: 'Bedroom thermostat', current_temperature: 19.6, temperature: 20.5, area_id: 'bedroom' } },
  { entity_id: 'cover.office_blind', state: 'open', attributes: { friendly_name: 'Office blind', current_position: 72, area_id: 'office' } },
  { entity_id: 'sensor.outdoor_temperature', state: '12.8', attributes: { friendly_name: 'Outside', unit_of_measurement: '°C' } },
  { entity_id: 'alarm_control_panel.home', state: 'armed_home', attributes: { friendly_name: 'Security' } },
  { entity_id: 'sensor.living_room_temperature', state: '21.4', attributes: { device_class: 'temperature', area_id: 'living', unit_of_measurement: '°C' } },
  { entity_id: 'sensor.kitchen_temperature', state: '20.8', attributes: { device_class: 'temperature', area_id: 'kitchen', unit_of_measurement: '°C' } },
]

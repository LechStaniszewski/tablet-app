import { Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useThree } from '@react-three/fiber'
import { CameraControls, Html, useGLTF } from '@react-three/drei'
import * as THREE from 'three'
import { Activity, ArrowDown, Check, ChevronDown, ChevronRight, CircleHelp, CloudSun, ExternalLink, House, Lightbulb, LockKeyhole, Minus, PanelsTopLeft, Plus, Power, Settings2, Shield, SlidersHorizontal, Thermometer, Upload, X } from 'lucide-react'
import { seedLayout } from './data'
import { callHAService, connectHA, toggleEntity, type HAConnection } from './ha'
import { loadLayout, saveLayout } from './storage'
import type { Floor, HAEntity, Layout, Room } from './types'

const roomPalette = ['#437c84', '#675f91', '#4e806d', '#a16e52', '#52749b', '#8a6380']

function Model({ url, ...props }: { url: string; [key: string]: any }) { const { scene } = useGLTF(url, true); return <primitive object={scene} {...props} /> }
function availableTemperature(value: unknown): boolean {
  if (value === null || value === undefined || String(value).trim() === '') return false
  return Number.isFinite(Number(value))
}
function floorHeight(floor: Floor, floors: Floor[]): number {
  const ordered = [...floors].sort((a, b) => a.level - b.level)
  const position = ordered.findIndex(item => item.id === floor.id)
  return Math.max(position, 0) * (floor.spacing || 3.1)
}
function roomTemperatureSensor(room: Room, entities: HAEntity[]) {
  const areaId = room.areaId || room.id
  return entities.find(entity => entity.attributes.area_id === areaId && entity.attributes.device_class === 'temperature' && availableTemperature(entity.state))
}
function isLightEntity(entity: HAEntity): boolean {
  if (entity.entity_id.startsWith('light.')) return true
  if (!entity.entity_id.startsWith('switch.')) return false
  return /(light|lamp|led|oświetl|oswietl|świat|swiat)/i.test(`${entity.entity_id} ${entity.attributes.friendly_name || ''}`)
}
function TempBadge({ room, onClick }: { room: Room; onClick: () => void }) {
  const { width, height } = useThree(state => state.size)
  const compactLandscape = width > height && height < 500
  const tone = room.temperature == null ? 'neutral' : room.temperature < 19 ? 'cool' : room.temperature > 22 ? 'warm' : 'good'
  return <Html position={[0, .24, 0]} center distanceFactor={compactLandscape ? 6 : 11} zIndexRange={[40, 0]}><button className={`temp-badge ${tone}`} onClick={onClick}><span>{room.name}</span><b>{room.temperature == null ? '—' : `${room.temperature.toFixed(1)}°`}</b></button></Html>
}
function Pin3D({ entity, active, onClick }: { entity: HAEntity; active: boolean; onClick: () => void }) {
  const { width, height } = useThree(state => state.size)
  const compactLandscape = width > height && height < 500
  const light = entity.entity_id.startsWith('light.') && entity.state === 'on'
  const hot = entity.entity_id.startsWith('binary_sensor.') && entity.state === 'on'
  return <Html position={[0, .45, 0]} center distanceFactor={compactLandscape ? 5.5 : 10} zIndexRange={[60, 0]}><button aria-label={entity.attributes.friendly_name || entity.entity_id} className={`device-pin ${light ? 'lit' : ''} ${hot ? 'detected' : ''} ${active ? 'selected' : ''}`} onClick={onClick}>{entity.entity_id.startsWith('light.') ? <Lightbulb size={18}/> : entity.entity_id.startsWith('climate.') ? <Thermometer size={18}/> : entity.entity_id.startsWith('cover.') ? <PanelsTopLeft size={18}/> : <Activity size={18}/>}</button></Html>
}
function CameraTransition({ controls, room, floor, floors, rooms }: { controls: React.MutableRefObject<any>; room?: Room; floor?: Floor; floors: Floor[]; rooms: Room[] }) {
  const roomGeometryKey = rooms.map(item => `${item.floorId}:${item.x}:${item.z}:${item.width}:${item.depth}`).join('|')
  const { width, height } = useThree(state => state.size)
  useEffect(() => {
    if (!controls.current || width <= 0 || height <= 0) return
    // Keep the same overall composition on tablets and phones. The camera's
    // base framing was designed for a landscape viewport, so portrait screens
    // need a proportionally wider view of the house.
    const aspect = width / Math.max(height, 1)
    const frameScale = Math.min(2.6, Math.max(1, 1.65 / aspect))
    const lookAt = (x: number, y: number, z: number, targetX: number, targetY: number, targetZ: number) => {
      controls.current.setLookAt(
        targetX + (x - targetX) * frameScale,
        targetY + (y - targetY) * frameScale,
        targetZ + (z - targetZ) * frameScale,
        targetX, targetY, targetZ, true,
      )
    }
    if (room) {
      const floorY = floor ? floorHeight(floor, floors) : 0
      lookAt(room.x + 4.5, floorY + 6, room.z + 5, room.x, floorY, room.z)
    } else if (floor) {
      const floorRooms = rooms.filter(item => item.floorId === floor.id)
      const minX = Math.min(0, ...floorRooms.map(item => item.x - item.width / 2))
      const maxX = Math.max(0, ...floorRooms.map(item => item.x + item.width / 2))
      const minZ = Math.min(0, ...floorRooms.map(item => item.z - item.depth / 2))
      const maxZ = Math.max(0, ...floorRooms.map(item => item.z + item.depth / 2))
      const centerX = (minX + maxX) / 2
      const centerZ = (minZ + maxZ) / 2
      const span = Math.max(maxX - minX, maxZ - minZ, 7)
      const floorY = floorHeight(floor, floors)
      lookAt(centerX + span * .85, floorY + span * .85, centerZ + span, centerX, floorY, centerZ)
    } else {
      const bounds = rooms.reduce((value, item) => {
        const roomFloor = floors.find(candidate => candidate.id === item.floorId)
        const y = roomFloor ? floorHeight(roomFloor, floors) : 0
        value.minX = Math.min(value.minX, item.x - item.width / 2)
        value.maxX = Math.max(value.maxX, item.x + item.width / 2)
        value.minY = Math.min(value.minY, y)
        value.maxY = Math.max(value.maxY, y)
        value.minZ = Math.min(value.minZ, item.z - item.depth / 2)
        value.maxZ = Math.max(value.maxZ, item.z + item.depth / 2)
        return value
      }, { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity, minZ: Infinity, maxZ: -Infinity })
      if (rooms.length && floors.length) {
        floors.forEach(item => {
          const y = floorHeight(item, floors) + .45
          bounds.minX = Math.min(bounds.minX, 4.1)
          bounds.maxX = Math.max(bounds.maxX, 4.1)
          bounds.minY = Math.min(bounds.minY, y)
          bounds.maxY = Math.max(bounds.maxY, y)
          bounds.minZ = Math.min(bounds.minZ, -2.9)
          bounds.maxZ = Math.max(bounds.maxZ, -2.9)
        })
        const centerX = (bounds.minX + bounds.maxX) / 2
        const centerY = (bounds.minY + bounds.maxY) / 2
        const centerZ = (bounds.minZ + bounds.maxZ) / 2
        const verticalHalfFov = THREE.MathUtils.degToRad(35 / 2)
        const horizontalHalfFov = Math.atan(Math.tan(verticalHalfFov) * aspect)
        const directionLength = Math.hypot(12, 8, 13)
        const direction = new THREE.Vector3(12 / directionLength, 8 / directionLength, 13 / directionLength)
        const cameraRight = new THREE.Vector3(direction.z, 0, -direction.x).normalize()
        const cameraForward = direction.clone().negate()
        const cameraUp = new THREE.Vector3().crossVectors(cameraRight, cameraForward).normalize()
        let fitDistance = 3
        for (const x of [bounds.minX, bounds.maxX]) for (const y of [bounds.minY, bounds.maxY]) for (const z of [bounds.minZ, bounds.maxZ]) {
          const offset = new THREE.Vector3(x - centerX, y - centerY, z - centerZ)
          const depth = offset.dot(direction)
          fitDistance = Math.max(
            fitDistance,
            depth + Math.abs(offset.dot(cameraRight)) / Math.tan(horizontalHalfFov),
            depth + Math.abs(offset.dot(cameraUp)) / Math.tan(verticalHalfFov),
          )
        }
        // Keep only a small edge margin so the house uses most of the canvas.
        fitDistance *= 1.04
        controls.current.setLookAt(centerX + direction.x * fitDistance, centerY + direction.y * fitDistance, centerZ + direction.z * fitDistance, centerX, centerY, centerZ, true)
      } else {
        const heights = floors.map(item => floorHeight(item, floors))
        const centerY = heights.length ? (Math.min(...heights) + Math.max(...heights)) / 2 : 0
        lookAt(12, centerY + 8, 13, 0, centerY, 0)
      }
    }
  }, [controls, room?.id, room?.x, room?.z, floor?.id, floor?.level, floor?.spacing, roomGeometryKey, floors, width, height])
  return null
}

function HouseScene({ layout, roomId, floorId, entities, selectedEntity, onRoom, onFloor, onEntity, onDrop, onMoveRoom, admin, editMode, modelUrls }: { layout: Layout; roomId: string | null; floorId: string | null; entities: HAEntity[]; selectedEntity: string | null; onRoom: (id: string) => void; onFloor: (id: string) => void; onEntity: (id: string) => void; onDrop: (room: string, point: [number, number, number]) => void; onMoveRoom: (id: string, dx: number, dz: number) => void; admin: boolean; editMode: 'move-room' | 'resize-room' | 'move-device'; modelUrls: Record<string, string> }) {
  const floors = layout.floors
  const selectedRoom = layout.rooms.find(room => room.id === roomId)
  const selectedFloor = floors.find(floor => floor.id === (selectedRoom?.floorId || floorId || undefined))
  const shown = selectedRoom ? floors.filter(floor => floor.id === selectedRoom.floorId) : floorId ? floors.filter(floor => floor.id === floorId) : floors
  const entityMap = useMemo(() => new Map(entities.map(e => [e.entity_id, e])), [entities])
  const controls = useRef<any>(null)
  const roomDrag = useRef<{ roomId: string; x: number; z: number } | null>(null)
  const roomPointerHandlers = (room: Room) => ({
    onClick: (event: any) => { event.stopPropagation(); onRoom(room.id) },
    onPointerDown: (event: any) => {
      if (!admin || editMode !== 'move-room') return
      event.stopPropagation()
      event.target.setPointerCapture(event.pointerId)
      roomDrag.current = { roomId: room.id, x: event.point.x, z: event.point.z }
    },
    onPointerMove: (event: any) => {
      const drag = roomDrag.current
      if (!admin || editMode !== 'move-room' || !drag || drag.roomId !== room.id || event.buttons !== 1) return
      const dx = event.point.x - drag.x
      const dz = event.point.z - drag.z
      if (Math.abs(dx) + Math.abs(dz) > .005) onMoveRoom(room.id, dx, dz)
      roomDrag.current = { roomId: room.id, x: event.point.x, z: event.point.z }
    },
    onPointerUp: (event: any) => {
      if (roomDrag.current?.roomId === room.id) { roomDrag.current = null; event.target.releasePointerCapture(event.pointerId); return }
      if (admin && editMode === 'move-device' && selectedEntity && event.point) onDrop(room.id, [event.point.x, event.point.y, event.point.z])
    },
  })
  return <Canvas dpr={[1, 1.5]} frameloop="demand" camera={{ position: [12, 10, 13], fov: 35 }} gl={{ antialias: true, alpha: true }} onPointerMissed={() => {}}>
    <color attach="background" args={['#101719']} /><ambientLight intensity={1.15}/><directionalLight position={[6, 10, 4]} intensity={2.1} castShadow/><pointLight position={[-6, 6, -4]} intensity={1.3} color="#74d8bd"/>
    <Suspense fallback={null}>{shown.map(floor => <group key={floor.id} position={[0, floorHeight(floor, floors), 0]}>
      {(modelUrls[floor.id] || (floor.model ? (floor.model.startsWith('.') || floor.model.startsWith('/') ? floor.model : `./models/${floor.model}`) : '')) ? <>
        <Model url={modelUrls[floor.id] || (floor.model!.startsWith('.') || floor.model!.startsWith('/') ? floor.model! : `./models/${floor.model}`)} scale={1} onClick={!selectedRoom && !floorId ? (event: any) => { event.stopPropagation(); onFloor(floor.id) } : undefined}/>
        {layout.rooms.filter(room => room.floorId === floor.id && (!selectedRoom || room.id === selectedRoom.id)).map(room => <group key={room.id} position={[room.x, .06, room.z]}>
          <mesh {...roomPointerHandlers(room)}><boxGeometry args={[room.width, .025, room.depth]}/><meshBasicMaterial color={roomId === room.id ? '#51a38b' : roomPalette[layout.rooms.findIndex(item => item.id === room.id) % roomPalette.length]} transparent opacity={.2} depthWrite={false} polygonOffset polygonOffsetFactor={-2}/></mesh>
          <lineSegments position={[0, .08, 0]}><edgesGeometry args={[new THREE.BoxGeometry(room.width, .04, room.depth)]}/><lineBasicMaterial color={roomId === room.id ? '#a7f2ce' : roomPalette[layout.rooms.findIndex(item => item.id === room.id) % roomPalette.length]} transparent opacity={.95} depthTest={false}/></lineSegments>
          {!selectedRoom && <TempBadge room={room} onClick={() => { const sensor = roomTemperatureSensor(room, entities); sensor ? onEntity(sensor.entity_id) : onRoom(room.id) }}/>}
        </group>)}
      </> : <>
        <mesh position={selectedRoom ? [selectedRoom.x, -.08, selectedRoom.z] : [0, -.08, 0]} receiveShadow onClick={!selectedRoom && !floorId ? event => { event.stopPropagation(); onFloor(floor.id) } : undefined}><boxGeometry args={selectedRoom ? [selectedRoom.width + .3, .18, selectedRoom.depth + .3] : [9.7, .18, 7.2]}/><meshStandardMaterial color="#263438" roughness={.83}/></mesh>
        {layout.rooms.filter(r => r.floorId === floor.id && (!selectedRoom || r.id === selectedRoom.id)).map(room => <group key={room.id} position={[room.x, .045, room.z]}>
          <mesh {...roomPointerHandlers(room)}><boxGeometry args={[room.width, .08, room.depth]}/><meshStandardMaterial color={roomId === room.id ? '#397b68' : roomPalette[layout.rooms.findIndex(item => item.id === room.id) % roomPalette.length]} emissive={roomId === room.id ? '#165341' : '#101923'} roughness={.58}/></mesh>
          <lineSegments position={[0, .1, 0]}><edgesGeometry args={[new THREE.BoxGeometry(room.width, .15, room.depth)]}/><lineBasicMaterial color={roomId === room.id ? '#a7f2ce' : roomPalette[layout.rooms.findIndex(item => item.id === room.id) % roomPalette.length]} transparent opacity={.85}/></lineSegments>
          {!selectedRoom && <TempBadge room={room} onClick={() => { const sensor = roomTemperatureSensor(room, entities); sensor ? onEntity(sensor.entity_id) : onRoom(room.id) }}/>}
        </group>)}
      </>}
      {layout.rooms.filter(room => room.floorId === floor.id && (!selectedRoom || room.id === selectedRoom.id)).flatMap(room => layout.pins.filter(pin => pin.roomId === room.id).map(pin => {
        const entity = entityMap.get(pin.entityId)
        const areaId = entity?.attributes.area_id
        if (!entity || !areaId || areaId !== (room.areaId || room.id)) return null
        const x = Math.max(room.x - room.width / 2 + .2, Math.min(room.x + room.width / 2 - .2, pin.x))
        const z = Math.max(room.z - room.depth / 2 + .2, Math.min(room.z + room.depth / 2 - .2, pin.z))
        return <group key={pin.entityId} position={[x, .16, z]}><Pin3D entity={entity} active={selectedEntity === pin.entityId} onClick={() => onEntity(pin.entityId)}/></group>
      }))}
      {!selectedRoom && !floorId && <Html position={[4.1, .45, -2.9]} center distanceFactor={15} zIndexRange={[20,0]}><button className="floor-label floor-label-button" onClick={event => { event.stopPropagation(); onFloor(floor.id) }}>LEVEL {floor.level}<span>{floor.name}</span></button></Html>}
    </group>)}</Suspense>
    {!selectedRoom && !floorId && <gridHelper args={[30, 30, '#324347', '#1d292c']} position={[0,-3.5,0]}/>}<CameraControls ref={controls} makeDefault smoothTime={.7} minPolarAngle={.2} maxPolarAngle={Math.PI/2.05} minDistance={5} maxDistance={100} truckSpeed={0} dollySpeed={0}/><CameraTransition controls={controls} room={selectedRoom} floor={selectedFloor} floors={floors} rooms={layout.rooms}/>
  </Canvas>
}

function pinInsideRoom(pin: Layout['pins'][number], room: Room) {
  const margin = Math.min(.2, room.width / 4, room.depth / 4)
  return {
    ...pin,
    roomId: room.id,
    x: Math.max(room.x - room.width / 2 + margin, Math.min(room.x + room.width / 2 - margin, pin.x)),
    z: Math.max(room.z - room.depth / 2 + margin, Math.min(room.z + room.depth / 2 - margin, pin.z)),
  }
}

function App() {
  const [layout, setLayout] = useState<Layout>(seedLayout)
  const [entities, setEntities] = useState<HAEntity[]>([])
  const [connection, setConnection] = useState<HAConnection | null>(null)
  const [floorId, setFloorId] = useState<string | null>(null)
  const [roomId, setRoomId] = useState<string | null>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const [admin, setAdmin] = useState(false)
  const [editMode, setEditMode] = useState<'move-room' | 'resize-room' | 'move-device'>('move-device')
  const [pinOpen, setPinOpen] = useState(false)
  const [pin, setPin] = useState('')
  const [toast, setToast] = useState('')
  const toastTimeout = useRef<number | null>(null)
  const [lastAction, setLastAction] = useState(Date.now())
  const [idle, setIdle] = useState(false)
  const [modelUrls, setModelUrls] = useState<Record<string, string>>({})
  const [drawer, setDrawer] = useState(false)
  const [now, setNow] = useState(new Date())
  const [brightness, setBrightness] = useState(72)
  const selectedRoom = layout.rooms.find(r => r.id === roomId)
  const currentFloor = layout.floors.find(f => f.id === (selectedRoom?.floorId || floorId || layout.floors[0]?.id))
  const selectedEntity = entities.find(e => e.entity_id === selected)
  const lightEntities = entities.filter(isLightEntity)
  const onCount = lightEntities.filter(entity => entity.state === 'on').length
  const outdoorSensor = entities.find(entity => /outdoor_temperature|outside_temperature/.test(entity.entity_id) && availableTemperature(entity.state))
    || entities.find(entity => entity.entity_id.startsWith('sensor.') && entity.attributes.device_class === 'temperature' && /outdoor|outside/i.test(`${entity.entity_id} ${entity.attributes.friendly_name || ''}`) && availableTemperature(entity.state))
  const weatherTemperature = entities.find(entity => entity.entity_id.startsWith('weather.') && availableTemperature(entity.attributes.temperature))?.attributes.temperature
  const outside = outdoorSensor?.state ?? weatherTemperature
  const alarm = entities.find(e => e.entity_id.startsWith('alarm_control_panel.'))
  const securityStatus = !alarm ? '—' : alarm.state === 'disarmed' ? 'All clear' : alarm.state.replace(/_/g, ' ')

  function notify(text: string, duration = 2800) {
    if (toastTimeout.current !== null) window.clearTimeout(toastTimeout.current)
    setToast(text)
    toastTimeout.current = window.setTimeout(() => {
      setToast('')
      toastTimeout.current = null
    }, duration)
  }

  useEffect(() => () => {
    if (toastTimeout.current !== null) window.clearTimeout(toastTimeout.current)
  }, [])
  useEffect(() => { let alive = true; loadLayout().then(data => { if (alive && data) setLayout(data) }); return () => { alive = false } }, [])
  useEffect(() => { const clock = setInterval(() => setNow(new Date()), 15000); return () => clearInterval(clock) }, [])
  useEffect(() => { if (!admin) return; const timer = setInterval(() => { if (Date.now() - lastAction > 120000) { setAdmin(false); notify('Admin mode locked', 10000) } }, 5000); return () => clearInterval(timer) }, [admin, lastAction])
  useEffect(() => { const fn = () => { setLastAction(Date.now()); setIdle(false) }; window.addEventListener('pointerdown', fn, { passive: true }); window.addEventListener('keydown', fn); const idleTimer = setInterval(() => { if (Date.now() - lastAction > 300000) setIdle(true) }, 5000); return () => { window.removeEventListener('pointerdown', fn); window.removeEventListener('keydown', fn); clearInterval(idleTimer) } }, [lastAction])
  useEffect(() => { document.oncontextmenu = () => false; const prevent = (e: TouchEvent) => { if (e.touches.length > 1) e.preventDefault() }; document.addEventListener('touchmove', prevent, { passive: false }); return () => { document.oncontextmenu = null; document.removeEventListener('touchmove', prevent) } }, [])
  useEffect(() => { let active = true; let liveConnection: HAConnection | null = null; connectHA(setEntities, registry => {
    if (!active) return
    const floors: Floor[] = registry.floors.map((f: any, i: number) => ({ id: f.floor_id || f.id, name: f.name || `Floor ${i + 1}`, level: Number(f.level ?? i), spacing: 3.1 }))
    if (!floors.length) floors.push({ id: 'home', name: 'Home', level: 0, spacing: 3.1 })
    const areas = registry.areas
    const hasUnassignedAreas = areas.some((area: any) => !floors.some(floor => floor.id === area.floor_id))
    if (hasUnassignedAreas && !floors.some(floor => floor.level === 0)) floors.push({ id: 'unassigned-level-0', name: 'Unassigned · Level 0', level: 0, spacing: 3.1 })
    const levelZeroFloor = floors.find(floor => floor.level === 0)!
    setLayout(previous => {
      const rooms: Room[] = areas.map((area: any, i: number) => {
        const id = area.area_id || area.id
        const floorId = floors.some(floor => floor.id === area.floor_id) ? area.floor_id : levelZeroFloor.id
        const old = previous.rooms.find(room => room.areaId === id || room.id === id || room.name === area.name)
        return old ? { ...old, id, areaId: id, name: area.name, floorId } : { id, areaId: id, name: area.name, floorId, x: ((i % 3) - 1) * 3.1, z: Math.floor(i / 3) * 2.6 - 1.3, width: 2.8, depth: 2.35, temperature: null }
      })
      return { ...previous, floors: floors.sort((a, b) => a.level - b.level), rooms, pins: previous.pins.filter(pin => rooms.some(room => room.id === pin.roomId)) }
    })
  }).then(conn => { liveConnection = conn; if (active) { setConnection(conn) } else conn.close() }).catch(() => setToast('Could not connect · open this app through Home Assistant ingress')); return () => { active = false; liveConnection?.close(); setConnection(null) } }, [])
  useEffect(() => {
    if (!entities.length) return
    setLayout(previous => ({ ...previous, rooms: previous.rooms.map(room => {
      const sensor = roomTemperatureSensor(room, entities)
      return { ...room, temperature: sensor ? Number(sensor.state) : null }
    }) }))
  }, [entities])
  const save = async () => {
    const validPins = layout.pins.flatMap(pin => {
      const entity = entities.find(item => item.entity_id === pin.entityId)
      const room = layout.rooms.find(item => item.id === pin.roomId)
      const areaId = entity?.attributes.area_id
      return entity && room && areaId && areaId === (room.areaId || room.id) ? [pinInsideRoom(pin, room)] : []
    })
    const cleanLayout = { ...layout, pins: validPins }
    setLayout(cleanLayout)
    const ok = await saveLayout(cleanLayout)
    notify(ok ? 'Layout saved to Home Assistant' : 'Saved on this tablet · HA sync unavailable')
  }
  const exportLayout = () => { const blob = new Blob([JSON.stringify(layout, null, 2)], { type: 'application/json' }); const url = URL.createObjectURL(blob); const a = document.createElement('a'); a.href = url; a.download = 'layout.json'; a.click(); URL.revokeObjectURL(url) }
  const importLayout = (file?: File) => { if (!file) return; file.text().then(raw => { try { setLayout(JSON.parse(raw)); notify('Layout imported') } catch { notify('That JSON file is not a valid layout') } }) }
  const copyYaml = async () => { const yaml = `template:\n  - trigger:\n      - platform: webhook\n        webhook_id: 3d_kiosk_save_layout\n        allowed_methods: [POST]\n        local_only: true\n    sensor:\n      - name: "3D Kiosk Layout"\n        unique_id: 3d_kiosk_layout\n        state: "configured"\n        attributes:\n          layout_data: "{{ trigger.json.layout_data }}"`; await navigator.clipboard.writeText(yaml); notify('HA persistence YAML copied') }
  const device = async (entity: HAEntity) => { if (!connection) return notify('Home Assistant is not connected'); try { await toggleEntity(connection, entity) } catch { notify('Service call failed') } }
  const openHaDevice = (entity: HAEntity) => {
    const deviceId = entity.attributes.device_id
    if (!deviceId) return
    const url = new URL(`/config/devices/device/${encodeURIComponent(deviceId)}`, window.location.origin)
    window.open(url.href, '_blank', 'noopener,noreferrer')
  }
  const turnOffAllLights = async () => {
    if (!window.confirm('Turn off all lights in your home?')) return
    if (!connection) return notify('Home Assistant is not connected')
    const activeLights = lightEntities.filter(entity => entity.state === 'on')
    if (!activeLights.length) return notify('No active lights found')
    try {
      await Promise.all(['light', 'switch'].map(domain => {
        const entityIds = activeLights.filter(entity => entity.entity_id.startsWith(`${domain}.`)).map(entity => entity.entity_id)
        return entityIds.length ? callHAService({ domain, service: 'turn_off', service_data: { entity_id: entityIds } }) : Promise.resolve()
      }))
      notify('All lights turned off')
    } catch { notify('Could not turn off lights') }
  }
  const updateFloor = (id: string) => { setFloorId(id); setRoomId(null); setSelected(null) }
  const updateRoom = (id: string) => { setRoomId(id); setFloorId(null); setSelected(null) }
  const assignPin = (entityId: string, room: Room) => {
    const entity = entities.find(item => item.entity_id === entityId)
    const areaId = entity?.attributes.area_id
    if (!areaId) return notify('Assign this device to a Home Assistant area first')
    if (areaId !== (room.areaId || room.id)) return notify('Devices can only be placed in their assigned room')
    const existing = layout.pins.find(pin => pin.entityId === entityId)
    const pin = pinInsideRoom(existing || { entityId, roomId: room.id, x: room.x, y: .2, z: room.z }, room)
    setLayout(previous => ({ ...previous, pins: [...previous.pins.filter(item => item.entityId !== entityId), pin] }))
    setSelected(entityId)
  }
  const placeSelectedPin = (targetRoomId: string, point: [number, number, number]) => {
    if (!admin || editMode !== 'move-device' || !selected) return
    const entity = entities.find(item => item.entity_id === selected)
    const room = layout.rooms.find(item => item.id === targetRoomId)
    if (!entity || !room) return
    const areaId = entity.attributes.area_id
    if (!areaId) return notify('Assign this device to a Home Assistant area first')
    if (areaId !== (room.areaId || room.id)) return notify('Devices can only be placed in their assigned room')
    const pin = pinInsideRoom({ entityId: selected, roomId: room.id, x: point[0], y: .2, z: point[2] }, room)
    setLayout(previous => ({ ...previous, pins: [...previous.pins.filter(item => item.entityId !== selected), pin] }))
  }
  const moveRoom = (id: string, dx: number, dz: number) => setLayout(previous => {
    const room = previous.rooms.find(item => item.id === id)
    if (!room) return previous
    const movedRoom = { ...room, x: room.x + dx, z: room.z + dz }
    return {
      ...previous,
      rooms: previous.rooms.map(item => item.id === id ? movedRoom : item),
      pins: previous.pins.map(item => item.roomId === id ? { ...item, x: item.x + dx, z: item.z + dz } : item),
    }
  })
  const resizeRoom = (axis: 'width' | 'depth', delta: number) => {
    if (!selectedRoom) return
    setLayout(previous => {
      const room = previous.rooms.find(item => item.id === selectedRoom.id)
      if (!room) return previous
      const nextRoom = { ...room, [axis]: Math.max(1, Math.min(20, Math.round((room[axis] + delta) * 4) / 4)) }
      return {
        ...previous,
        rooms: previous.rooms.map(item => item.id === room.id ? nextRoom : item),
        pins: previous.pins.map(item => item.roomId === room.id ? pinInsideRoom(item, nextRoom) : item),
      }
    })
  }
  const roomDevices = entities.filter(entity => entity.attributes.area_id === (selectedRoom?.areaId || roomId) && !entity.entity_id.startsWith('sensor.'))

  return <main className="app-shell" onPointerMove={() => setLastAction(Date.now())}>
    <header className="topbar"><div className="brand"><div className="brand-mark"><House size={20}/></div><div><strong>habitat<span>.</span></strong><small>HOME OVERVIEW</small></div></div><div className="crumb"><span>HOME</span><ChevronRight size={13}/><b>{selectedRoom?.name || layout.floors.find(floor => floor.id === floorId)?.name || 'Whole house'}</b></div><div className="top-right"><div className="clock">{now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false })}<span>{now.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' })}</span></div></div></header>
    <div className="main-layout"><aside className="nav-rail"><div className="rail-caption">YOUR HOME</div><button className={`nav-item ${!floorId && !roomId ? 'active' : ''}`} onClick={() => { setFloorId(null); setRoomId(null); setSelected(null) }}><House size={19}/><span>Overview</span></button><div className="rail-caption levels">LEVELS</div><div className="room-nav-list">{[...layout.floors].sort((a, b) => b.level - a.level).map(floor => <button key={floor.id} className={`nav-item floor-nav ${floorId === floor.id ? 'active' : ''}`} onClick={() => updateFloor(floor.id)}><span className="floor-dot">{floor.level}</span><span>{floor.name}</span><ChevronRight size={14}/></button>)}</div><div className="rail-caption levels">ROOMS</div><div className="room-nav-list">{layout.rooms.filter(room => !floorId || room.floorId === floorId).map((room, index) => <button key={room.id} className={`nav-item floor-nav ${roomId === room.id ? 'active' : ''}`} onClick={() => updateRoom(room.id)}><span className="floor-dot">{String(index + 1).padStart(2, '0')}</span><span>{room.name}</span><ChevronRight size={14}/></button>)}</div><div className="rail-line"/><button className="nav-item" onClick={() => setDrawer(!drawer)}><SlidersHorizontal size={18}/><span>Devices</span><span className="count">{entities.length}</span></button><div className="rail-bottom"><div className="weather-mini"><CloudSun size={18}/><span>{outside ? `${outside}°` : '—'}</span><small>OUTSIDE</small></div><button className="lock-button" onClick={() => admin ? setAdmin(false) : setPinOpen(true)} aria-label="Admin mode"><LockKeyhole size={16}/></button></div></aside>
    <section className="workspace"><div className={`scene-wrap${admin ? ' admin-active' : ''}`}><HouseScene layout={layout} roomId={roomId} floorId={floorId} entities={entities} selectedEntity={selected} onRoom={updateRoom} onFloor={updateFloor} onEntity={id => setSelected(selected === id ? null : id)} onDrop={placeSelectedPin} onMoveRoom={moveRoom} admin={admin} editMode={editMode} modelUrls={modelUrls}/>
      <div className="scene-heading"><div className="eyebrow"><span className="eyebrow-mark"/> {roomId ? 'ROOM VIEW' : floorId ? 'LEVEL VIEW' : 'FULL HOUSE OVERVIEW'}</div><h1>{roomId ? selectedRoom?.name : floorId ? layout.floors.find(floor => floor.id === floorId)?.name : 'Your home, at a glance.'}</h1><p>{roomId ? 'Room temperature and devices, all in one view.' : floorId ? 'Choose a room on this level to bring it into focus.' : 'Choose a level or room to bring it into focus.'}</p></div>
      <div className="scene-hint"><span className="hint-orbit">⟳</span> DRAG TO ROTATE <span className="hint-dot"/> TAP A ROOM TO FOCUS</div>
      {(roomId || floorId) && <button className="overview-return" onClick={() => { if (roomId && selectedRoom) { setFloorId(selectedRoom.floorId); setRoomId(null) } else setFloorId(null); setSelected(null) }}>{roomId ? <><ChevronRight size={15}/> LEVEL</> : <><House size={15}/> OVERVIEW</>}</button>}
      {admin && <div className="admin-ribbon"><Settings2 size={15}/> EDIT MODE <span>{editMode === 'move-room' ? 'Drag a room to reposition it' : editMode === 'resize-room' ? 'Select a room and adjust its shape' : 'Select a device, then click its new position in the room'}</span><button onClick={() => setDrawer(true)}>DEVICE LIST <ChevronRight size={13}/></button></div>}
      {selectedEntity && !(admin && editMode === 'move-device' && !drawer) && <div className={`entity-card${drawer ? ' drawer-side' : ''}`}><button className="card-close" onClick={() => setSelected(null)}><X size={16}/></button><div className="entity-card-head"><div className={`entity-icon ${selectedEntity.state === 'on' ? 'on' : ''}`}>{selectedEntity.entity_id.startsWith('light.') ? <Lightbulb/> : selectedEntity.entity_id.startsWith('climate.') || selectedEntity.attributes.device_class === 'temperature' ? <Thermometer/> : <PanelsTopLeft/>}</div><div><small>{selectedEntity.entity_id.split('.')[0].toUpperCase()}</small><b>{selectedEntity.attributes.friendly_name || selectedEntity.entity_id}</b><span>{selectedEntity.attributes.device_class === 'temperature' ? `${selectedEntity.state} ${selectedEntity.attributes.unit_of_measurement || '°C'}` : selectedEntity.state === 'on' ? 'On right now' : `Currently ${selectedEntity.state}`}</span></div>{selectedEntity.attributes.device_id && <button className="entity-open-ha" aria-label="Open device in Home Assistant" title="Open in Home Assistant" onClick={() => openHaDevice(selectedEntity)}><ExternalLink size={15}/></button>}</div>{selectedEntity.entity_id.startsWith('light.') && <><div className="setting-row"><span>Brightness</span><b>{Math.round((selectedEntity.attributes.brightness || 180) / 255 * 100)}%</b></div><input type="range" min="1" max="100" value={brightness} onChange={e => setBrightness(+e.target.value)}/><div className="color-swatches"><span/><span/><span/><span/><span/> <button>Color temperature <ChevronDown size={13}/></button></div></>}{selectedEntity.entity_id.startsWith('cover.') && <div className="cover-actions"><button onClick={() => notify('Cover opening')}>OPEN</button><button onClick={() => notify('Cover stopped')}>STOP</button><button onClick={() => notify('Cover closing')}>CLOSE</button></div>}{selectedEntity.entity_id.startsWith('climate.') && <div className="climate-setting"><button><Minus size={17}/></button><b>{selectedEntity.attributes.temperature ?? '—'}°<small>SET TO</small></b><button><Plus size={17}/></button><span>HEAT <ChevronDown size={12}/></span></div>}{!selectedEntity.entity_id.startsWith('sensor.') && <button className={`entity-action ${selectedEntity.state === 'on' ? 'action-on' : ''}`} onClick={() => device(selectedEntity)}><Power size={16}/>{selectedEntity.state === 'on' ? 'Turn off' : 'Turn on'}<span>›</span></button>}</div>}
      {drawer && <div className="device-drawer"><div className="drawer-head"><div><small>HOME ASSISTANT</small><h3>{roomId ? selectedRoom?.name : 'All assigned devices'}</h3></div><button onClick={() => setDrawer(false)}><X size={18}/></button></div><div className="drawer-list">{(roomId ? roomDevices : entities.filter(e => Boolean(e.attributes.area_id) && !e.entity_id.startsWith('sensor.'))).map(e => { const placed = layout.pins.some(p => p.entityId === e.entity_id); return <button key={e.entity_id} className={`drawer-device ${selected === e.entity_id ? 'picked' : ''}`} onClick={() => { if (admin && roomId && selectedRoom) assignPin(e.entity_id, selectedRoom); else setSelected(e.entity_id) }}><span className="drawer-device-icon">{e.entity_id.startsWith('light.') ? <Lightbulb size={17}/> : e.entity_id.startsWith('climate.') ? <Thermometer size={17}/> : <PanelsTopLeft size={17}/>}</span><span><b>{e.attributes.friendly_name || e.entity_id}</b><small>{e.entity_id}</small></span><i className={e.state === 'on' ? 'status-on' : ''}/>{admin && <em>{placed ? 'PLACED' : 'ADD'}</em>}</button>})}</div>{admin && <p className="drawer-help">Select a device, close this list, then click its new position inside this room.</p>}</div>}
      <div className="bottom-status"><div className="status-group"><div className="status-icon"><Lightbulb size={17}/></div><div><span>LIGHTS ON</span><b>{onCount} <small>/ {lightEntities.length}</small></b></div></div><div className="status-divider"/><div className="status-group"><div className="status-icon temp"><Thermometer size={17}/></div><div><span>INDOOR AVG.</span><b>{layout.rooms.some(room => room.temperature != null) ? (layout.rooms.reduce((sum, room) => sum + (room.temperature || 0), 0) / layout.rooms.filter(room => room.temperature != null).length).toFixed(1) : '—'}<small>°C</small></b></div></div><div className="status-divider"/><div className="status-group"><div className="status-icon safe"><Shield size={17}/></div><div><span>SECURITY</span><b className="safe-text">{securityStatus}</b></div></div><button className="all-off" onClick={turnOffAllLights}><Power size={15}/> ALL LIGHTS OFF</button></div>
    </div></section></div>
    {pinOpen && <div className="modal-backdrop"><div className="pin-modal"><button className="modal-close" onClick={() => { setPinOpen(false); setPin('') }}><X size={18}/></button><div className="modal-symbol"><LockKeyhole size={20}/></div><small>SECURE ACCESS</small><h2>Admin mode</h2><p>Enter your PIN to edit your home.</p><div className="pin-dots">{[0,1,2,3].map(i => <i key={i} className={pin.length > i ? 'filled' : ''}/>)}</div><div className="keypad">{['1','2','3','4','5','6','7','8','9','⌫','0','↵'].map(k => <button key={k} onClick={() => { const next = k === '⌫' ? pin.slice(0,-1) : k === '↵' ? pin : pin + k; setPin(next); if ((k === '↵' || next.length >= 4) && (next === '1234' || pin === '1234')) { setAdmin(true); setPinOpen(false); setPin(''); notify('Admin mode unlocked') } else if (next.length >= 4 && next !== '1234') { setPin(''); notify('Incorrect PIN') } }}>{k}</button>)}</div><small className="pin-note">DEFAULT PIN: 1234 · CHANGE IN APP SOURCE</small></div></div>}
    {admin && <div className="admin-panel"><div className="admin-panel-head"><div className="admin-badge"><Settings2 size={15}/></div><div><b>Layout editor</b><span>Changes save to this tablet instantly</span></div><button onClick={() => setAdmin(false)}><X size={17}/></button></div><div className="editor-mode-buttons"><button className={editMode === 'move-room' ? 'active' : ''} onClick={() => setEditMode('move-room')}>MOVE ROOM</button><button className={editMode === 'resize-room' ? 'active' : ''} onClick={() => setEditMode('resize-room')}>ROOM SHAPE</button><button className={editMode === 'move-device' ? 'active' : ''} onClick={() => setEditMode('move-device')}>MOVE DEVICE</button></div>{editMode === 'resize-room' && <div className="room-size-controls">{selectedRoom ? <><span>WIDTH</span><button onClick={() => resizeRoom('width', -.25)}>−</button><b>{selectedRoom.width.toFixed(2)} m</b><button onClick={() => resizeRoom('width', .25)}>+</button><span>DEPTH</span><button onClick={() => resizeRoom('depth', -.25)}>−</button><b>{selectedRoom.depth.toFixed(2)} m</b><button onClick={() => resizeRoom('depth', .25)}>+</button></> : <small>Select a room to edit its shape.</small>}</div>}<div className="admin-buttons"><button onClick={save}><Check size={15}/> SAVE TO HA</button><button onClick={exportLayout}><ArrowDown size={15}/> EXPORT JSON</button><label><Upload size={15}/> IMPORT JSON<input type="file" accept="application/json" onChange={e => importLayout(e.target.files?.[0])}/></label></div><div className="admin-buttons"><button onClick={copyYaml}><CircleHelp size={15}/> COPY HA YAML</button><label className="model-upload">+ ADD FLOOR MODEL<input type="file" accept=".glb,.gltf" onChange={e => { const f = e.target.files?.[0]; if (f && currentFloor) { const url = URL.createObjectURL(f); setModelUrls({ ...modelUrls, [currentFloor.id]: url }); setLayout({ ...layout, floors: layout.floors.map(x => x.id === currentFloor.id ? { ...x, model: f.name } : x) }); notify(`${f.name} loaded`) } }}/></label></div><div className="admin-tip"><span>TIP</span> Scans are aligned to the selected room's floor. Device pins stay inside their assigned room.</div></div>}
    {idle && <div className="screensaver" onClick={() => setIdle(false)}><div className="screensaver-clock">{now.toLocaleTimeString([], { hour:'2-digit', minute:'2-digit', hour12:false })}</div><div>{now.toLocaleDateString([], { weekday:'long', day:'numeric', month:'long' })}</div><div className="screensaver-weather"><CloudSun size={24}/> {outside ? `${outside}°` : '—'} <span>OUTSIDE</span><Thermometer size={22}/> {layout.rooms.some(room => room.temperature != null) ? `${(layout.rooms.reduce((sum, room) => sum + (room.temperature || 0), 0) / layout.rooms.filter(room => room.temperature != null).length).toFixed(1)}°` : '—'} <span>INDOORS</span></div><small>TOUCH ANYWHERE TO WAKE</small></div>}
    {toast && <div className="toast"><Check size={16}/>{toast}</div>}
  </main>
}
export default App

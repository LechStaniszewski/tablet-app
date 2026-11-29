export type Room = { id: string; name: string; floorId: string; x: number; z: number; width: number; depth: number; temperature: number | null; areaId?: string }
export type Floor = { id: string; name: string; level: number; model?: string; spacing?: number }
export type Pin = { entityId: string; roomId: string; x: number; y: number; z: number }
export type Layout = { floors: Floor[]; rooms: Room[]; pins: Pin[]; temperatureOverrides: Record<string, string>; cameraPresets?: Record<string, unknown> }
export type HAEntity = { entity_id: string; state: string; attributes: Record<string, any> }

import http from 'node:http'
import fs from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import WebSocket from 'ws'

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), 'dist')
const port = Number(process.env.PORT || 8080)
const supervisorToken = process.env.SUPERVISOR_TOKEN
const supervisorPeer = '172.30.32.2'
const adminCache = new Map()
const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2' }

function json(res, status, value) {
  const body = JSON.stringify(value)
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(body), 'Cache-Control': 'no-store' })
  res.end(body)
}

function fromIngress(req) {
  const peer = (req.socket.remoteAddress || '').replace(/^::ffff:/, '')
  return peer === supervisorPeer && typeof req.headers['x-remote-user-id'] === 'string'
}

function supervisorWebSocket(commands) {
  if (!supervisorToken) return Promise.reject(new Error('Supervisor token unavailable'))
  return new Promise((resolve, reject) => {
    const socket = new WebSocket('ws://supervisor/core/websocket')
    const results = []
    let commandIndex = -1
    let settled = false
    const timeout = setTimeout(() => finish(new Error('Home Assistant WebSocket timed out')), 15000)
    function finish(error, value) {
      if (settled) return
      settled = true
      clearTimeout(timeout)
      socket.close()
      error ? reject(error) : resolve(value)
    }
    function sendNext() {
      if (commandIndex >= commands.length - 1) return finish(null, results)
      commandIndex += 1
      socket.send(JSON.stringify({ id: commandIndex + 1, ...commands[commandIndex] }))
    }
    socket.on('message', raw => {
      let message
      try { message = JSON.parse(raw.toString()) } catch { return finish(new Error('Invalid Home Assistant WebSocket response')) }
      if (message.type === 'auth_required') {
        socket.send(JSON.stringify({ type: 'auth', access_token: supervisorToken }))
      } else if (message.type === 'auth_ok') {
        sendNext()
      } else if (message.type === 'auth_invalid') {
        finish(new Error('Home Assistant rejected the Supervisor token'))
      } else if (message.type === 'result' && message.id === commandIndex + 1) {
        if (!message.success) return finish(new Error(message.error?.message || 'Home Assistant command failed'))
        results.push(message.result)
        sendNext()
      } else if (message.type === 'result' && message.id === 1 && commandIndex === -1 && commands.length === 0) {
        finish(null, message.result)
      }
    })
    socket.on('error', error => finish(error))
    socket.on('close', () => { if (!settled) finish(new Error('Home Assistant WebSocket closed')) })
  })
}

async function isAdminUser(userId) {
  const cached = adminCache.get(userId)
  if (cached && cached.until > Date.now()) return cached.allowed
  const [users] = await supervisorWebSocket([{ type: 'config/auth/list' }])
  const user = Array.isArray(users) ? users.find(item => item.id === userId) : null
  const allowed = Boolean(user?.is_active && (user.is_owner || user.group_ids?.includes('system-admin')))
  adminCache.set(userId, { allowed, until: Date.now() + 30000 })
  return allowed
}

async function authorize(req, res) {
  if (!fromIngress(req)) { json(res, 403, { error: 'Use the authenticated Home Assistant ingress panel.' }); return false }
  try {
    if (!await isAdminUser(req.headers['x-remote-user-id'])) { json(res, 403, { error: 'This dashboard requires a Home Assistant administrator account.' }); return false }
    return true
  } catch (error) {
    console.error('Could not validate Home Assistant ingress user:', error.message)
    json(res, 502, { error: 'Could not verify the Home Assistant user.' })
    return false
  }
}

async function readJson(req) {
  let raw = ''
  for await (const chunk of req) {
    raw += chunk
    if (raw.length > 1_500_000) throw new Error('Request body too large')
  }
  return raw ? JSON.parse(raw) : {}
}

async function coreRequest(route, options = {}) {
  if (!supervisorToken) throw new Error('Supervisor token unavailable')
  return fetch(`http://supervisor/core/api${route}`, {
    ...options,
    headers: { Authorization: `Bearer ${supervisorToken}`, ...(options.body ? { 'Content-Type': 'application/json' } : {}), ...options.headers },
  })
}

async function handleApi(req, res, pathname) {
  if (!await authorize(req, res)) return
  try {
    if (req.method === 'GET' && pathname === '/ha/states') {
      const response = await coreRequest('/states')
      return res.writeHead(response.status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }).end(await response.text())
    }
    if (req.method === 'GET' && pathname === '/ha/registry') {
      const types = ['config/floor_registry/list', 'config/area_registry/list', 'config/device_registry/list', 'config/entity_registry/list']
      const results = await supervisorWebSocket(types.map(type => ({ type })))
      return json(res, 200, { floors: results[0], areas: results[1], devices: results[2], entities: results[3] })
    }
    if (pathname === '/ha/layout' && req.method === 'GET') {
      const response = await coreRequest('/states/sensor.3d_kiosk_layout')
      return res.writeHead(response.status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }).end(await response.text())
    }
    if (pathname === '/ha/layout' && req.method === 'POST') {
      const { layout_data } = await readJson(req)
      if (!layout_data || typeof layout_data !== 'object') return json(res, 400, { error: 'layout_data is required' })
      const response = await coreRequest('/states/sensor.3d_kiosk_layout', { method: 'POST', body: JSON.stringify({ state: 'configured', attributes: { friendly_name: '3D Kiosk Dashboard Layout', updated_at: new Date().toISOString(), schema_version: 1, layout_data } }) })
      if (response.ok) await coreRequest('/webhook/3d_kiosk_save_layout', { method: 'POST', body: JSON.stringify({ layout_data }) }).catch(() => {})
      return res.writeHead(response.status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }).end(await response.text())
    }
    if (pathname === '/ha/service' && req.method === 'POST') {
      const { domain, service, service_data } = await readJson(req)
      const allowed = {
        light: ['turn_on', 'turn_off', 'toggle'],
        switch: ['turn_on', 'turn_off', 'toggle'],
        input_boolean: ['turn_on', 'turn_off', 'toggle'],
        cover: ['open_cover', 'close_cover', 'stop_cover', 'set_cover_position'],
        climate: ['set_temperature', 'set_hvac_mode'],
      }
      if (!allowed[domain]?.includes(service) || !service_data || typeof service_data !== 'object') return json(res, 400, { error: 'Service is not allowed' })
      const ids = Array.isArray(service_data.entity_id) ? service_data.entity_id : [service_data.entity_id]
      if (!(domain === 'light' && service === 'turn_off' && ids.length === 1 && ids[0] === 'all') && (!ids.length || ids.some(id => typeof id !== 'string' || !id.startsWith(`${domain}.`)))) return json(res, 400, { error: 'A matching entity_id is required' })
      const response = await coreRequest(`/services/${domain}/${service}`, { method: 'POST', body: JSON.stringify(service_data) })
      return res.writeHead(response.status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }).end(await response.text())
    }
    json(res, 404, { error: 'Not found' })
  } catch (error) {
    console.error('Home Assistant proxy request failed:', error.message)
    json(res, 502, { error: 'Home Assistant request failed.' })
  }
}

const server = http.createServer(async (req, res) => {
  if (!fromIngress(req)) return json(res, 403, { error: 'Use the authenticated Home Assistant ingress panel.' })
  const pathname = new URL(req.url || '/', 'http://app.local').pathname
  if (pathname.startsWith('/ha/')) return handleApi(req, res, pathname)
  try {
    const decoded = decodeURIComponent(pathname)
    const requested = path.resolve(root, `.${decoded}`)
    if (requested !== root && !requested.startsWith(`${root}${path.sep}`)) return json(res, 404, { error: 'Not found' })
    let file = requested
    try { if ((await fs.stat(file)).isDirectory()) file = path.join(file, 'index.html') } catch { file = path.join(root, 'index.html') }
    const data = await fs.readFile(file)
    res.writeHead(200, { 'Content-Type': mime[path.extname(file)] || 'application/octet-stream', 'Cache-Control': file.endsWith('.html') ? 'no-cache' : 'public, max-age=3600' })
    res.end(data)
  } catch { json(res, 404, { error: 'Not found' }) }
})

server.listen(port, '0.0.0.0', () => console.info(`Habitat 3D Kiosk listening on ${port}`))

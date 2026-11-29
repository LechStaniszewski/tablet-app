# Role & Goal
Act as an expert Senior Full-Stack & WebGL/3D UI Engineer. Build a **100% static Single Page Application (SPA)** designed to be hosted directly inside Home Assistant's `/config/www/3d-kiosk/` directory (served at `/local/3d-kiosk/index.html`) with **zero external backend servers**.

The app is a touch-first, 3D Smart Home Dashboard built specifically for a **Full HD (1920x1080) wall-mounted tablet running in Kiosk Mode** (e.g., Fully Kiosk Browser / locked PWA), backed by **Home Assistant (HA)**.

# Core Technical Stack & Build Configuration
- **Frontend:** React 18+, TypeScript, Vite, Tailwind CSS.
- **Static SPA Build Setup (`vite.config.ts`):** Configure `base: './'` so all assets, chunks, and `.glb` 3D models resolve cleanly when served from `/local/3d-kiosk/` without hardcoded root paths.
- **3D Engine:** Three.js with `@react-three/fiber` (R3F) and `@react-three/drei` (supporting `.glb` / `.gltf` models exported from iPhone LiDAR apps like Polycam, Scaniverse, or Apple RoomPlan, including Draco compression support).
- **Home Assistant Integration:** Official `home-assistant-js-websocket` library for real-time state updates, service calls, and registry fetching, paired with HA REST API (`fetch` with Long-Lived Access Token) for persistent 3D layout storage.

# Native Home Assistant 3D Layout Persistence (Zero External Backend)
Implement a clean `StorageService` module that persists the entire 3D configuration (`DevicePin3D[]`, floor-to-`.glb` mappings, camera presets, and temperature sensor overrides) directly inside Home Assistant:
1. **Primary Storage via HA REST API State Attributes (`/api/states/sensor.3d_kiosk_layout`):**
   - Note that Home Assistant limits an entity's `state` string to 255 characters, **but `attributes` can hold large JSON objects without that 255-character limit**.
   - **On Load:** Fetch `GET ${HA_URL}/api/states/sensor.3d_kiosk_layout` using the `Authorization: Bearer <TOKEN>` header and read `attributes.layout_data`. Also support an optional static `./layout.json` file in `/config/www/3d-kiosk/` as a fallback/default seed.
   - **On Save (Admin Mode):** Send `POST ${HA_URL}/api/states/sensor.3d_kiosk_layout` with body:
     ```json
     {
       "state": "configured",
       "attributes": {
         "friendly_name": "3D Kiosk Dashboard Layout",
         "updated_at": "<ISO_TIMESTAMP>",
         "schema_version": 1,
         "layout_data": { ... }
       }
     }
     ```
   - *(Note: Also document an optional 3-line HA `shell_command` + automation snippet in `README.md` for users who also want changes mirrored to a physical `/config/www/3d-kiosk/layout.json` file across HA restarts, since `/api/states` virtual entities reset on HA core reboot unless backed by a file or template/webhook).*
   - **Recommended Hybrid Persistence (Survives HA Reboots!):** To ensure 3D positions survive Home Assistant core restarts without requiring custom YAML first:
     - Store a local mirror in browser `localStorage` as an instant cache.
     - Automatically sync with a Home Assistant `input_text` helper or chunked `input_text` entities / HA `automation` webhook (`POST /api/webhook/3d_kiosk_save_layout`) and provide a **1-click "Copy HA Persistence YAML"** button inside Admin Mode that generates the exact `configuration.yaml` / `automations.yaml` snippet (using a `trigger: webhook` -> `template` trigger-based sensor, which natively persists across HA restarts in `.storage/core.restore_state`!).
     - Support reading from `sensor.3d_kiosk_layout` (which persists across reboots when created via trigger-based template sensor) with seamless fallback to `POST /api/states/sensor.3d_kiosk_layout` and `localStorage` so it works **immediately on first run** before the user even touches `configuration.yaml`.

# Functional Requirements

## 1. Kiosk Mode & Touchscreen UX (1920x1080)
- **Strict Kiosk Lockdown:** Disable browser context menus (long-press right-click), text selection (`user-select: none`), pinch-to-zoom on the page body, pull-to-refresh, and accidental edge-swipe navigation. Ensure all navigation stays strictly inside the app UI.
- **Touch Ergonomics:** Minimum touch target size of `48x48px` (`56x56px` for primary controls). High-contrast dark/glassmorphic UI readable from 2 meters away and comfortable at night.
- **Admin Mode Protection:** Include a subtle lock icon in the corner. Tapping it opens a numeric **PIN Pad modal** (configurable PIN) to unlock **Admin / Edit Mode**. Auto-lock Admin Mode after 2 minutes of inactivity.

## 2. Dynamic Home Assistant Registry Integration
- **No Hardcoded Rooms or Floors:** On startup, connect via WebSocket (`ws://` or `wss://` auto-detected from `window.location` if hosted on HA, or configured via `.env` / setup modal) and fetch the structure dynamically:
  - `config/floor_registry/list` (to retrieve the 3 floors/levels).
  - `config/area_registry/list` (to retrieve rooms mapped to `floor_id`).
  - `config/device_registry/list` and `config/entity_registry/list` (to map all devices/entities to their assigned `area_id`).
- Auto-detect host URL when running from `/local/3d-kiosk/index.html` (`window.location.origin`), requiring only the Long-Lived Access Token on first launch (stored securely in `localStorage` or baked via `.env` at build time).

## 3. 3D Visualization & Navigation Hierarchy
Support loading 3D LiDAR mesh models (`.glb`) placed in `./models/` (e.g., `floor_1.glb`, `floor_2.glb`, `floor_3.glb`), while generating clean procedural 3D floor/room placeholder geometry automatically if `.glb` files are not yet present.
Implement smooth camera transitions (`OrbitControls` / `CameraControls` with damping and polar angle constraints so the user cannot clip under the floor) across **3 zoom levels**:
1. **Whole House View (Overview):** Shows all 3 floors stacked or in an exploded isometric view. Displays each floor's average temperature and active device summary (e.g., "4 lights on").
2. **Floor / Level View:** Selecting a floor isolates it (fading or sliding away other floors) and displays floating 3D badges over every room on that floor showing the **room name and current temperature** (auto-resolved from the room's temperature sensor entity, or manually selectable in Admin Mode).
3. **Room View:** Tapping a room smoothly flies the camera into an angled top-down/isometric view of that room's LiDAR 3D scan, revealing **all 3D device pins** placed inside that room.

## 4. Default Temperature Overlay
- By default, across Whole House, Floor, and Room views, temperature must be prominently visible.
- Render floating 3D HTML pins (`<Html>` from `@react-three/drei`) for every room displaying current temperature with subtle color-coding (cool blue -> comfortable neutral/green -> warm amber) based on configurable thresholds.

## 5. Admin Mode: 3D Device Positioning & Configuration
- When **Admin Mode** is unlocked:
  - Show an Admin Drawer listing all HA devices/entities belonging to the selected room (clearly distinguishing placed vs. unplaced items).
  - Allow the admin to **tap/drag a device onto any surface** of the 3D room mesh (via Three.js raycasting against the LiDAR mesh) and fine-tune its `[x, y, z]` coordinates using touch-friendly `@react-three/drei` `<TransformControls>` gizmos or `+/-` nudge steppers (`0.05m` / `0.25m` increments, which are super reliable on touchscreens!).
  - Allow mapping each HA `floor_id` to a `.glb` filename and adjusting floor vertical spacing/scale/rotation offset so iPhone LiDAR scans align accurately.
  - Include **"Save to Home Assistant"** (persists immediately to HA + localStorage), **"Export JSON"**, **"Import JSON"**, and **"Show HA YAML Setup"** buttons.

# UI/UX Enhancements
1. **Smart Contextual Control Popovers:** Tapping a 3D device pin in User Mode opens a sleek floating touch card tailored to the entity domain:
   - *Lights:* Instant toggle + wide brightness slider + color temperature / RGB picker.
   - *Covers/Blinds:* Open / Stop / Close + position slider.
   - *Climate/TRVs:* Large `+/-` target temperature buttons + HVAC mode selector.
   - *Sensors/Cameras:* Live entity state, mini trend sparkline, or live camera stream preview.
2. **Floor Quick-Switcher Dock & Global Status Bar:** A persistent side dock (optimized for 1920x1080 landscape) with buttons for `[Whole House]`, `[Floor 3]`, `[Floor 2]`, `[Floor 1]`, plus global status chips (Outside Temp, Alarm/Security state, "Turn Off All Lights" confirmation action).
3. **Live 3D State Feedback:**
   - Lights `on` cast a subtle warm halo/glow around their 3D pin.
   - Open doors/windows (`binary_sensor` = `on`) pulse in amber/red.
   - Motion sensors trigger a brief ripple ring animation on detection.
4. **Kiosk Screensaver / Burn-in Protection:** After 5 minutes of inactivity, dim the UI into a clean ambient mode with a large clock, indoor/outdoor temperatures, and slow auto-orbiting 3D house view. Any touch wakes it immediately.
5. **Tablet GPU Performance Optimization:** Cap pixel ratio (`dpr={[1, 1.5]}`), use `frameloop="demand"` (re-rendering on camera drag, animations, or incoming HA WebSocket state changes), and support Draco-compressed `.glb` models.

# Deliverables & Execution Plan
1. Generate the complete TypeScript + Vite project configured for static deployment into `/config/www/3d-kiosk/`.
2. Include `README.md` with step-by-step deployment instructions for Home Assistant OS (`/config/www/3d-kiosk/`), the optional trigger-based template sensor YAML for reboot-proof persistence in HA, and tips for exporting `.glb` scans from iPhone LiDAR.
3. Provide a built-in Demo/Mock Mode toggle so the UI and 3D editor can be tested locally before uploading `dist/` to Home Assistant.

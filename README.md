# Habitat · Home

A static, touch-first Home Assistant 3D dashboard. The production build is self-contained and deploys under `/config/www/3d-kiosk/`; it needs no application server. It starts in Demo Mode so the views and editor can be explored before connecting a live Home Assistant instance.

## Develop and build

Requires Node.js 20 or newer.

```sh
npm install
npm run dev
npm run build
```

The build output is `dist/`. The Vite base is relative (`./`), including the optional `layout.json` and user-selected 3D models.

## Deploy to Home Assistant OS

1. Copy the contents of `dist/` to `/config/www/3d-kiosk/` (create that directory first). Keep `layout.json` beside `index.html`; copy your `.glb` files into a `models/` subdirectory if you want to serve them as static assets.
2. Open `http://homeassistant.local:8123/local/3d-kiosk/index.html` (or your HA host) in Fully Kiosk Browser or an installed kiosk PWA.
3. Open the gear menu, turn off Demo Mode, paste a Home Assistant Long-Lived Access Token, and save. When served by HA, the origin is used automatically. If serving the dashboard elsewhere, configure the HA URL and allow that origin in HA/CORS or use a same-origin reverse proxy.
4. Tap the lock in the left rail and enter the default PIN `1234`. Change the PIN in code before deploying for a shared or publicly reachable tablet.

The token is stored in this browser's local storage. The layout is cached in local storage immediately, read from the `sensor.3d_kiosk_layout` REST state on startup when available, and also seeded from `layout.json`. Admin mode includes JSON import/export, `.glb` upload, a Save to HA button, and a button to copy optional reboot-persistent HA YAML.

## Reboot-persistent layout in Home Assistant

HA's `/api/states` endpoint creates a virtual state that does not itself survive a Core restart. The browser cache provides a local fallback. For HA-side persistence, add this trigger-based template sensor to `configuration.yaml` (merge the `template:` key if it already exists):

```yaml
template:
  - trigger:
      - platform: webhook
        webhook_id: 3d_kiosk_save_layout
        allowed_methods:
          - POST
        local_only: true
    sensor:
      - name: 3D Kiosk Layout
        unique_id: 3d_kiosk_layout
        state: configured
        attributes:
          layout_data: "{{ trigger.json.layout_data }}"
```

Restart Home Assistant after adding the configuration. The app posts updates to this local webhook as well as its REST state endpoint. Trigger-based template sensor state is restored by HA across restarts. Treat webhook IDs as secrets; `local_only: true` limits this webhook to local callers. If an intermediary proxy is used, verify it preserves local access and request bodies.

If you also need a physical JSON file under `/config/www/3d-kiosk/`, the optional shell command and automation below mirror each save. The same webhook can trigger both the template sensor and this automation:

```yaml
shell_command:
  save_3d_kiosk_layout: "python3 -c 'import base64,json,sys; json.dump(json.loads(base64.b64decode(sys.argv[1])),open(\"/config/www/3d-kiosk/layout.json\",\"w\"))' '{{ layout_b64 }}'"
```

Add this to `automations.yaml` (or the UI automation editor in YAML mode):

```yaml
- alias: Mirror 3D Kiosk layout to www
  trigger:
    - platform: webhook
      webhook_id: 3d_kiosk_save_layout
      allowed_methods: [POST]
      local_only: true
  action:
    - service: shell_command.save_3d_kiosk_layout
      data:
        layout_b64: "{{ trigger.json.layout_data | to_json | base64_encode }}"
  mode: single
```

Review shell-command access and file permissions for your HA installation before enabling it; the template sensor is the simpler persistence option.

## 3D scans

Use Polycam, Scaniverse, or Apple RoomPlan to scan one level at a time and export a `.glb` or `.gltf`. Prefer meter units, remove stray geometry, orient the floor level with the X/Z plane, and keep the mesh origin near the floor center. In Admin Mode, choose a floor then use **Add floor model** to load the scan into the current browser session. For a permanent deployment, place models in `models/` and set each floor's model path in `layout.json` (for example `"model": "./models/floor_1.glb"`). Draco-compressed glTF is supported by Drei's GLTF loader.

## Notes

- The app uses the official `home-assistant-js-websocket` client, loads the floor, area, device, and entity registries, and subscribes to live entity state updates.
- Procedural room footprints are provided as a starter layout. Update `layout.json` or edit room and pin positions in the app to match your home.
- Admin inactivity locks after two minutes. The ambient screensaver starts after five minutes.
- This is a static client. Home Assistant authentication and browser CORS rules still apply when the dashboard is hosted outside HA.

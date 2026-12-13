# Habitat · Home

A touch-first 3D Home Assistant dashboard, packaged as a Home Assistant ingress app. It appears in **Settings → Apps → Install app → Local apps** and opens inside the HA sidebar. It connects to the logged-in Home Assistant admin automatically and builds its room list from HA areas.

## Install through Settings → Apps

This install method requires Home Assistant OS or another Supervisor installation that supports apps. Home Assistant Container does not have the Apps store.

1. On the computer with this project, open the Home Assistant Samba share (or another file transfer method that can write to the HA add-ons directory).
2. Copy the project files into `/addons/local_apps/habitat_3d_kiosk/`. The build needs `config.yaml`, `Dockerfile`, `server.mjs`, `package.json`, `index.html`, `vite.config.ts`, `tsconfig.json`, `tsconfig.app.json`, `tailwind.config.js`, `postcss.config.js`, `layout.json`, `src/`, and `public/` in that directory. Do not copy `node_modules/`, `dist/`, or `tsconfig.app.tsbuildinfo`; Supervisor builds the frontend into `dist/`.
3. In HA, open **Settings → Apps → Install app**. Open the top-right menu and choose **Check for updates**. The app should appear under **Local apps** as **Habitat 3D Kiosk**.
4. Select it and choose **Install**. Supervisor builds the frontend and web server into an app container; this first build needs internet access to fetch npm and container packages.
5. Start the app. Open **3D Kiosk** in the HA sidebar. It is served through HA ingress, so the dashboard detects the HA address automatically.
6. Open the app. Live entities, controls, and layout storage use the app's internal Home Assistant API proxy; there is no token or demo toggle.

The dashboard has three views: whole-house overview, a selected level, and a focused room. Choose a level or room in the sidebar; select a room on the model to focus it. Use **Overview** to return to the whole house. The camera moves automatically between views and has no manual zoom controls.

Rooms come from Home Assistant areas. Device pins can only be placed inside the room matching the device's assigned HA area. Assign or move devices between areas in Home Assistant first; the editor will not let a pin cross into another room.

The app uses Home Assistant's Core API proxy, which runs with administrator privileges. The server therefore accepts API requests only through ingress from a Home Assistant administrator, and it restricts control calls to the light, switch, input_boolean, cover, and climate services used by the dashboard. Keep the app installed from a trusted repository and do not expose its port outside ingress. Home Assistant documents this proxy as administrator-level access: [app-to-Core API](https://developers.home-assistant.io/docs/apps/guides/communication/).

You can also add this published repository directly in **Settings → Apps → Install app → ⋮ → Repositories** using `https://github.com/LechStaniszewski/tablet-app`. The root `repository.yaml` tells Supervisor this Git repository contains a Home Assistant app.

## Updating the app

For an app installed from the GitHub repository, after a new version is pushed, open **Settings → Apps → Install app → ⋮ → Check for updates**, then open Habitat 3D Kiosk and choose **Update**. The app version in `config.yaml` must increase for Supervisor to offer an update; Supervisor rebuilds the app image during the update.

For a **Local apps** install, GitHub changes do not sync to Home Assistant. Copy the updated project files into `/addons/local_apps/habitat_3d_kiosk/`, then check for updates and rebuild/update the local app. If you deployed the standalone `dist/` build instead, copy the new build files to `/config/www/3d-kiosk/` and refresh the browser.

## Optional standalone build

Requires Node.js 20 or newer.

```sh
npm install
npm run dev
npm run build
```

The build output is `dist/`. The Vite base is relative (`./`), including the empty seed `layout.json` and user-selected 3D models. This is useful for a standalone UI preview; it is not needed to install the Local app, which builds the frontend and serves it through the app container.

## Standalone static deployment

1. Copy the contents of `dist/` to `/config/www/3d-kiosk/` (create that directory first); copy your `.glb` files into a `models/` subdirectory if you want to serve them as static assets.
2. Open `http://homeassistant.local:8123/local/3d-kiosk/index.html` (or your HA host) in Fully Kiosk Browser or an installed kiosk PWA.
3. Standalone static hosting only previews the UI; live entities and controls require the Home Assistant ingress app backend.
4. Tap the lock in the left rail and enter the default PIN `1234`. Change the PIN in code before deploying for a shared or publicly reachable tablet.

The layout is cached in local storage immediately, read from the `sensor.3d_kiosk_layout` state on startup when available, and seeded from `layout.json`. Admin mode lets you drag rooms, change room width and depth, and select a device then click its new position inside its assigned room. It also includes JSON import/export, `.glb` upload, a Save to HA button, and a button to copy optional reboot-persistent HA YAML. The app mirrors saves to the optional `3d_kiosk_save_layout` webhook when configured.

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

- The app loads the floor, area, device, and entity registries and refreshes entity states every three seconds through its server-side Home Assistant proxy.
- Procedural room footprints are provided as a starter layout. Update `layout.json` or edit room and pin positions in the app to match your home.
- Admin inactivity locks after two minutes. The ambient screensaver starts after five minutes.
- The frontend does not store a personal access token. Home Assistant ingress authenticates users; the app server keeps the Supervisor token private and checks the ingress user before proxying requests.

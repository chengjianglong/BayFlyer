# FlyBay

Arcade flight over the real San Francisco Bay, in the browser. The city, bridges, and hills are
**Google Photorealistic 3D Tiles**, streamed through **CesiumJS**.

## Run it

```sh
npm install
npm run dev          # http://localhost:5173
```

Pick a start point and press **Take off**. Click the view to steer with the mouse, and press Esc to release it.

For a production build, run `npm run build`. Then serve `dist/` from any static host, or use `npm run preview`.

### Cesium ion token

The game works out of the box with Cesium's **demo token**, which is meant for development only and shows a banner.
For real use, get your own free token:

1. Create an account at https://ion.cesium.com.
2. In the **Asset Depot**, add **Google Photorealistic 3D Tiles** (asset 2275207).
3. Provide the token in either of two ways:
   - paste it into the start screen; it is remembered in this browser
   - put `VITE_CESIUM_ION_TOKEN=...` in `.env.local` (see `.env.example`)

URL options: `?spawn=0..5`, `?time=14.5` (local Bay Area hour), `?autostart`.

## Controls

| Action | Keyboard / mouse | Gamepad |
|---|---|---|
| Throttle | W / S | Right stick Y |
| Pitch | Up/Down arrows, mouse Y | Left stick Y |
| Roll | Left/Right arrows, mouse X | Left stick X |
| Yaw | A / D | Bumpers |
| Cockpit view | C | |
| Photo orbit camera | P | |
| Time of day ±30 min | T / G | |
| Respawn / next spawn point | R / N | |

## Code map

| Path | What |
|---|---|
| `src/flight/model.ts` | Arcade flight model. Pure TypeScript with no Cesium imports; unit-tested. |
| `src/flight/aircraft.ts` | Loads the aircraft glTF. Animates the control surfaces and propeller, and drives the nav, strobe and beacon lights. |
| `src/flight/camera.ts` | Chase, cockpit (pilot's eye) and photo-orbit cameras |
| `scripts/aircraft/` | Generator for the original aircraft model (see below) |
| `src/world.ts` | Viewer, sky, and the Google tileset |
| `src/env/timeOfDay.ts` | Real sun position for the Bay. A shader tints the unlit photogrammetry for golden hour and night. |
| `src/main.ts` | Game loop: input, physics, collision (`scene.sampleHeight`), HUD |
| `src/geo.ts` | Spawn points, geoid offset, Bay bounds |
| `unreal/` | Archived Unreal Engine 5 prototype (not used) |

## Aircraft model

`public/models/flybay-trainer.glb` is an original high-wing, four-seat light aircraft, generated in code.
There's no third-party asset, so there are no license strings. Regenerate it after editing the design:

```sh
npm run build:aircraft   # scripts/aircraft/{design,textures,mesh,build}.mjs -> glb + src/flight/aircraftSpec.json
```

What's in the model:

- Real airfoil sections: NACA 2412 wing with washout and dihedral, and NACA 0010 tail.
- A lofted fuselage with cut-out windows, tinted glass, and a cabin lining.
- Cabin interior: seats, a pilot, and an instrument panel with gauges and a radio stack.
- PBR paint with clearcoat, plus a procedural livery with panel lines and exhaust staining.
- Moving parts: separate hinge nodes for the ailerons, elevator and rudder, and a propeller that becomes a blur disc at speed.
- Lights: nav lights, strobes and a beacon.

In the game, the aircraft gets these effects:

- Sky reflections from a live environment map.
- Soft shadows that fall on itself and on the city.
- Sunlight whose intensity and colour follow the real sun.

## Tests

```sh
npm test               # flight model + geography unit tests
npm run dev &          # then, with the dev server up:
npm run smoke          # headless Chrome: loads the Bay, flies, sunset/night/cockpit screenshots -> test-output/
npm run check:crash    # dives into the Bay, verifies crash + respawn
node scripts/aircraft-views.mjs 14.5   # photographs the aircraft from 4 angles + control deflection
```

## Roadmap

- [x] Fly over the real Bay: Google tiles, arcade plane, HUD, crash and respawn, time of day
- [ ] Weather presets and Golden Gate marine-layer fog (depth-based post-process)
- [ ] Live air traffic (adsb.lol / OpenSky, via a small proxy for CORS)
- [ ] Ships and animated water
- [ ] Ring courses, minimap, settings
- [x] Detailed original aircraft: PBR, interior, animated surfaces, lights, shadows

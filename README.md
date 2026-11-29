# FlyBay

**Fly anywhere over the real San Francisco Bay Area, in your browser.**
Every city, bridge, vineyard, and ridge from Point Reyes to San Jose is Google Photorealistic 3D Tiles (photogrammetry), streamed live through CesiumJS.
The sun follows the real time of day.
The aircraft is an original, fully detailed light plane, generated in code.

![FlyBay: a light aircraft over the Golden Gate](docs/media/hero.jpg)

## Watch

<a href="docs/media/flybay-tour-720p.mp4">
  <img src="docs/media/teaser.gif" alt="Teaser: over the Golden Gate Bridge, Bay Bridge at sunset, nav lights at dusk" width="720">
</a>

▶ **[Watch the 50-second tour (720p MP4)](docs/media/flybay-tour-720p.mp4)**. It goes Golden Gate → cockpit along the waterfront → Bay Bridge at sunset → dusk time-lapse.
The video was rendered by the game itself with `npm run record:video` (see [Making videos](#making-videos)).

## Gallery

<table>
  <tr>
    <td width="50%"><img src="docs/media/golden-gate.jpg" alt="Orbit shot near the Golden Gate"><br><sub><b>Golden Gate.</b> Photo-orbit camera, 3:45 PM, Marin Headlands below.</sub></td>
    <td width="50%"><img src="docs/media/over-the-bridge.jpg" alt="Chase camera over the Golden Gate Bridge"><br><sub><b>Over the bridge.</b> Chase camera, heading for the city.</sub></td>
  </tr>
  <tr>
    <td><img src="docs/media/cockpit.jpg" alt="Cockpit view along the San Francisco waterfront"><br><sub><b>Cockpit.</b> Pilot's eye view with a working instrument panel, through the real windshield frame.</sub></td>
    <td><img src="docs/media/bay-bridge-sunset.jpg" alt="Bay Bridge at sunset"><br><sub><b>Bay Bridge at sunset.</b> Real solar position for today's date in San Francisco.</sub></td>
  </tr>
  <tr>
    <td><img src="docs/media/dusk-nav-lights.jpg" alt="Dusk with nav lights on"><br><sub><b>Dusk.</b> Red and green nav lights, strobes, and the beacon come alive as the light fades.</sub></td>
    <td><img src="docs/media/gameplay-hud.jpg" alt="Gameplay with HUD"><br><sub><b>In game.</b> HUD with airspeed, altitude (MSL), heading, throttle, and local time.</sub></td>
  </tr>
</table>

## The whole Bay Area

The game includes 23 destinations across five regions. Press **M** in flight to jump to any of them, and use the minimap (top right) to find your way across the ~150 km play area. **Z** zooms the minimap between the whole region and the 30 km around you.

| Region | Destinations |
|---|---|
| San Francisco | Golden Gate, Alcatraz, Downtown SF, Bay Bridge, Ocean Beach |
| North Bay | Sausalito, Mt. Tamalpais, Point Reyes, Richmond–San Rafael Bridge, Sonoma Valley, Napa Valley |
| East Bay | Oakland, Berkeley, Carquinez Bridge, Mt. Diablo, Livermore Valley |
| Peninsula & Coast | SFO Approach, San Mateo Bridge, Half Moon Bay, Stanford |
| South Bay | Dumbarton Bridge, Silicon Valley, Downtown San Jose |

<table>
  <tr>
    <td width="33%"><img src="docs/media/regions/san-jose.jpg" alt="Downtown San Jose"><br><sub><b>Downtown San Jose</b>, South Bay</sub></td>
    <td width="33%"><img src="docs/media/regions/napa-valley.jpg" alt="Napa Valley"><br><sub><b>Napa Valley</b>, vineyards of the North Bay</sub></td>
    <td width="33%"><img src="docs/media/regions/mt-diablo.jpg" alt="Mt. Diablo"><br><sub><b>Mt. Diablo</b>, 1,173 m, East Bay</sub></td>
  </tr>
  <tr>
    <td><img src="docs/media/regions/point-reyes.jpg" alt="Point Reyes"><br><sub><b>Point Reyes</b>, Pacific coast</sub></td>
    <td><img src="docs/media/regions/half-moon-bay.jpg" alt="Half Moon Bay"><br><sub><b>Half Moon Bay</b>, Peninsula coast</sub></td>
    <td><img src="docs/media/regions/oakland-port.jpg" alt="Port of Oakland"><br><sub><b>Port of Oakland</b>, East Bay</sub></td>
  </tr>
  <tr>
    <td><img src="docs/media/regions/downtown-sf.jpg" alt="Downtown San Francisco"><br><sub><b>Downtown San Francisco</b>, from over the Bay</sub></td>
    <td><img src="docs/media/regions/richmond-san-rafael-bridge.jpg" alt="Richmond–San Rafael Bridge"><br><sub><b>Richmond–San Rafael Bridge</b></sub></td>
    <td><img src="docs/media/regions/silicon-valley.jpg" alt="Silicon Valley"><br><sub><b>Silicon Valley</b>, Mountain View & Sunnyvale</sub></td>
  </tr>
</table>

<img src="docs/media/travel-menu.jpg" alt="In-flight travel menu" width="640">

Each start altitude is checked against the real 3D terrain ahead: `node scripts/check-destinations.mjs` requires at least 150 m of clearance for 4 km.

## The aircraft

An original high-wing, four-seat trainer. It is built entirely by a script in `scripts/aircraft/`, so it uses no third-party assets.

<table>
  <tr>
    <td width="25%"><img src="docs/media/aircraft-front34.jpg" alt="Aircraft, front three-quarter view"></td>
    <td width="25%"><img src="docs/media/aircraft-side.jpg" alt="Aircraft, side view"></td>
    <td width="25%"><img src="docs/media/aircraft-rear34.jpg" alt="Aircraft, rear three-quarter view"></td>
    <td width="25%"><img src="docs/media/aircraft-top.jpg" alt="Aircraft, top view"></td>
  </tr>
</table>

- **Real aerodynamic shapes.** The wing is a NACA 2412 section with washout and dihedral. The tail surfaces are NACA 0010, and the fuselage is lofted.
- **Materials.** PBR paint with clearcoat, plus a procedural livery with panel lines and exhaust staining.
- **Cabin.** Cut-out windows with tinted glass. Inside are seats, a pilot with a headset, yokes, and an instrument panel with gauges.
- **Moving parts.** The ailerons, elevator, and rudder deflect with your inputs. The propeller turns into a motion-blur disc at speed.
- **Lights.** Nav lights, double-flash strobes, and a beacon.
- **Rendering in game.** Sky reflections come from a live environment map. The plane casts soft shadows on itself and on the city. The sunlight's intensity and colour follow the real sun.

## Run it

```sh
npm install
npm run dev          # http://localhost:5173
```

Pick a start point and press **Take off**. Click the view to steer with the mouse, and press Esc to release it.
For a production build, run `npm run build` and serve `dist/` from any static host, or use `npm run preview`.

### Cesium ion token

The game works out of the box with Cesium's **demo token**, which is for development only and shows a banner.
For real use, get your own free token:

1. Create an account at https://ion.cesium.com.
2. In the **Asset Depot**, add **Google Photorealistic 3D Tiles** (asset 2275207).
3. Provide the token in either of two ways:
   - paste it into the start screen; it is remembered in this browser
   - put `VITE_CESIUM_ION_TOKEN=...` in `.env.local` (see `.env.example`)

URL options: `?spawn=0..22`, `?time=14.5` (local Bay Area hour), `?camera=orbit`, `?autostart`.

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
| Travel menu (23 destinations) | M | |
| Minimap zoom: region / 30 km | Z | |
| Respawn / next destination | R / N | |

## How it works

```
Google Photorealistic 3D Tiles ──(Cesium ion)──► CesiumJS viewer (globe off, sky atmosphere, HDR, shadows)
                                                     │
 keyboard / mouse / gamepad ──► Controls ──┐         │  custom shader: sun-driven tint of the unlit photogrammetry
 autopilot (videos) ───────────────────────┼──► flight model (ECEF, fixed or wall-clock dt)
                                           │         │
                                           └──► Aircraft (glTF nodes: surfaces, prop, lights) + cameras + HUD
                                                     │
                     collision: scene.sampleHeight() under the aircraft → crash & respawn
```

| Path | What |
|---|---|
| `src/flight/model.ts` | Arcade flight model: pure TypeScript, unit-tested |
| `src/flight/autopilot.ts` | Heading/altitude/throttle hold that produces stick inputs (used for videos) |
| `src/flight/aircraft.ts` | Loads the glTF. Animates the control surfaces and propeller, and drives the lights. |
| `src/flight/camera.ts` | Chase, cockpit (pilot's eye) and photo-orbit cameras |
| `src/world.ts` | Viewer, sky, shadows, and the Google tileset |
| `src/env/timeOfDay.ts` | Real sun position for the Bay. A shader tints the photogrammetry for golden hour and night. |
| `src/main.ts` | Game loop: input, physics, collision, HUD, and the recording API |
| `src/geo.ts` | 23 destinations by region, geoid offset, Bay Area bounds |
| `src/ui/minimap.ts`, `src/ui/travel.ts` | Minimap and in-flight travel menu |
| `src/data/bayLand.json` | Bay Area coastline for the minimap (Natural Earth, built by `scripts/build-shoreline.mjs`) |
| `scripts/aircraft/` | Aircraft generator: geometry, procedural textures, and glTF output |
| `scripts/record-video.mjs` | Scripted cinematic renderer |
| `unreal/` | Archived Unreal Engine 5 prototype (not used) |

## Making videos

```sh
npm run dev &                             # the renderer drives the running game
node scripts/record-video.mjs --preview   # quick 960x540 framing check (~1 min)
npm run record:video                      # full 1920x1080 @ 30 fps -> renders/flybay-tour.mp4 (~6 min)
```

Recording mode (`?record`) stops the real-time loop. The script then steps the simulation at a fixed 1/30 s per frame and waits for every visible tile to finish streaming before it captures. As a result, each frame is sharp no matter how fast the machine is. The shots, autopilot targets, camera moves, captions, and time-lapse are all defined in `scripts/record-video.mjs`.

## Development

```sh
npm test                 # flight model, autopilot, geography unit tests
npm run build:aircraft   # regenerate public/models/flybay-trainer.glb after editing scripts/aircraft/
npm run dev &            # then, with the dev server up:
npm run smoke            # headless Chrome: loads the Bay, flies, sunset/night/cockpit screenshots -> test-output/
npm run check:crash      # dives into the Bay, verifies crash + respawn
HIDE_HUD=1 node scripts/aircraft-views.mjs 15.75   # aircraft beauty shots from 4 angles
node scripts/check-destinations.mjs   # every destination clears the 3D terrain ahead
node scripts/region-tour.mjs          # flies to every destination via the travel menu, screenshots -> test-output/regions/
```

## Roadmap

- [x] Fly over the real Bay: Google tiles, arcade flight, HUD, crash and respawn, time of day
- [x] Detailed original aircraft: PBR, interior, animated surfaces, lights, shadows
- [x] Autopilot and a deterministic cinematic video renderer
- [x] The whole Bay Area: 23 destinations in five regions, travel menu, minimap
- [ ] Weather presets and the Golden Gate marine-layer fog
- [ ] Live air traffic (adsb.lol / OpenSky, via a small CORS proxy)
- [ ] Ships and animated water
- [ ] Ring courses, minimap, settings

## Credits

- 3D city data: [Google Photorealistic 3D Tiles](https://developers.google.com/maps/documentation/tile/3d-tiles), via [Cesium ion](https://cesium.com/platform/cesium-ion/). The attribution shown in-game and in the media is required.
- Rendering: [CesiumJS](https://cesium.com/platform/cesiumjs/) (Apache 2.0).
- Minimap coastline: [Natural Earth](https://www.naturalearthdata.com/) (public domain).
- The aircraft model, textures, and all code in this repository are original to this project.

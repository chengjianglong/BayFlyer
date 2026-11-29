<img src="docs/brand/bayflyer-icon-1024.png" alt="BayFlyer app icon" width="112" align="right">

# BayFlyer

**Fly above the San Francisco Bay Area.**
In your browser, or as an app on iPad and iPhone.
Every city, bridge, vineyard, and ridge from Point Reyes to San Jose is Google Photorealistic 3D Tiles (photogrammetry), streamed live through CesiumJS.
The sun follows the real time of day.
The aircraft is an original, fully detailed light plane, generated in code.

![BayFlyer: a light aircraft over the Golden Gate](docs/media/hero.jpg)

<img src="docs/media/launch-screen.jpg" alt="BayFlyer launch screen: destination picker and time of day over a live 3D preview">

<sub>The launch screen. Pick one of 23 destinations and a time of day; the live 3D preview behind the panel flies there and relights to match.</sub>

## Watch

<a href="docs/media/bayflyer-bayarea-tour-720p.mp4">
  <img src="docs/media/teaser.gif" alt="Teaser: Golden Gate Bridge, Point Reyes, Mt. Diablo, dusk over the Bay" width="720">
</a>

▶ **[Watch the 73-second Bay Area tour (720p MP4)](docs/media/bayflyer-bayarea-tour-720p.mp4)**. It visits the Golden Gate, downtown SF (cockpit view), Napa Valley, Point Reyes, Mt. Diablo, Silicon Valley, San Jose and Half Moon Bay, then the Bay Bridge at sunset and dusk.
The game rendered this video itself with `npm run record:bayarea` (see [Making videos](#making-videos)).

## Gallery

<table>
  <tr>
    <td width="33%"><img src="docs/media/tour/golden-gate.jpg" alt="Orbit shot near the Golden Gate"><br><sub><b>Golden Gate.</b> Photo-orbit camera, 3:36 PM.</sub></td>
    <td width="33%"><img src="docs/media/tour/over-the-bridge.jpg" alt="Chase camera over the Golden Gate Bridge"><br><sub><b>Over the bridge.</b> Wind-driven chop and sky reflections on the water.</sub></td>
    <td width="33%"><img src="docs/media/tour/cockpit.jpg" alt="Cockpit view toward downtown San Francisco"><br><sub><b>Cockpit.</b> Pilot's eye view, with the instrument panel and windshield frame.</sub></td>
  </tr>
  <tr>
    <td><img src="docs/media/tour/bay-bridge-sunset.jpg" alt="Bay Bridge at sunset"><br><sub><b>Bay Bridge at sunset.</b> Real solar position for today's date.</sub></td>
    <td><img src="docs/media/tour/dusk.jpg" alt="Dusk with nav lights on"><br><sub><b>Dusk.</b> Nav lights, strobes, and the beacon as the light fades.</sub></td>
    <td><img src="docs/media/gameplay-hud.jpg" alt="Gameplay with HUD and minimap"><br><sub><b>In game.</b> HUD, plus a minimap with your track across the Bay Area.</sub></td>
  </tr>
</table>

## Photographic rendering

Google's photogrammetry is unlit, and its water is a flat texture, so BayFlyer adds its own lighting on top (`src/env/look.ts`):

- **Water.** The shader finds water by its height (sea level), flatness, and colour. It then shades it with multi-octave wind chop, a Fresnel reflection of the sky, and a sun glint that spreads into a sheen with distance.
- **Aerial perspective.** Haze builds up with distance and warms toward a low sun.
- **Filmic tone mapping (ACES)** and a time-of-day tint for golden hour and night.

<img src="docs/media/before-after.jpg" alt="Before and after the photographic rendering pass, over the Bay toward Oakland">
<sub>Before (left) and after (right): over Yerba Buena Island toward Oakland.</sub>

## Sound

All sound is synthesized live with the Web Audio API, so there are no audio files. It follows the simulation (`src/audio/flightAudio.ts`):

- **Engine.** A four-cylinder piston drone, pitched from the propeller RPM, with propeller throb and exhaust rumble that grow with throttle.
- **Wind.** Airflow that rises in pitch and level with airspeed, plus a whistle in fast dives.
- **Stall horn.** The pulsing two-tone warning when you get too slow.
- **Crash.** An impact, and the engine winds down.
- **Cockpit view.** The cabin muffles the outside and brings the engine closer.
- **Muting.** Sound goes quiet when paused. Mute with **U**, the iPad **SND** button, or the pause menu; your choice is remembered.

🔊 **[Listen to a 16-second sample](docs/media/bayflyer-audio-sample.m4a)**: idle → full throttle → fast dive → cockpit → stall horn → crash. It was rendered offline by `node scripts/audio-sample.mjs`, which also measures each phase.

## The whole Bay Area

The game has 23 destinations across five regions. Press **M** in flight to jump to any of them.
The minimap in the top right helps you find your way across the ~150 km play area, and **Z** switches it between the whole region and the 30 km around you.

| Region | Destinations |
|---|---|
| San Francisco | Golden Gate, Alcatraz, Downtown SF, Bay Bridge, Ocean Beach |
| North Bay | Sausalito, Mt. Tamalpais, Point Reyes, Richmond–San Rafael Bridge, Sonoma Valley, Napa Valley |
| East Bay | Oakland, Berkeley, Carquinez Bridge, Mt. Diablo, Livermore Valley |
| Peninsula & Coast | SFO Approach, San Mateo Bridge, Half Moon Bay, Stanford |
| South Bay | Dumbarton Bridge, Silicon Valley, Downtown San Jose |

<table>
  <tr>
    <td width="33%"><img src="docs/media/tour/napa-valley.jpg" alt="Napa Valley"><br><sub><b>Napa Valley</b>, North Bay vineyards</sub></td>
    <td width="33%"><img src="docs/media/tour/point-reyes.jpg" alt="Point Reyes"><br><sub><b>Point Reyes</b>, North Bay coast</sub></td>
    <td width="33%"><img src="docs/media/tour/mt-diablo.jpg" alt="Mt. Diablo"><br><sub><b>Mt. Diablo</b>, East Bay, 1,173 m</sub></td>
  </tr>
  <tr>
    <td><img src="docs/media/tour/silicon-valley.jpg" alt="Silicon Valley, Moffett Field"><br><sub><b>Silicon Valley</b>, Moffett Field's Hangar One</sub></td>
    <td><img src="docs/media/tour/san-jose.jpg" alt="Downtown San Jose"><br><sub><b>Downtown San Jose</b>, South Bay</sub></td>
    <td><img src="docs/media/tour/half-moon-bay.jpg" alt="Half Moon Bay"><br><sub><b>Half Moon Bay</b>, Peninsula coast</sub></td>
  </tr>
</table>

<img src="docs/media/travel-menu.jpg" alt="In-flight travel menu" width="640">

Each start altitude is checked against the real 3D terrain ahead: `node scripts/check-destinations.mjs` requires at least 150 m of clearance for 4 km.

## Play on iPhone & iPad

BayFlyer runs in Safari on iPhone and iPad, with touch controls. You can also add it to the Home Screen, where it launches full screen like an app.

<table>
  <tr>
    <td width="40%"><img src="docs/media/mobile/iphone-landscape.jpg" alt="BayFlyer on iPhone, landscape"><br><sub><b>iPhone.</b> Virtual stick, throttle lever, and a compact HUD and minimap.</sub></td>
    <td width="40%"><img src="docs/media/mobile/ipad-launch.jpg" alt="BayFlyer launch screen on iPad"><br><sub><b>iPad.</b> Launch screen over Mt. Diablo.</sub></td>
    <td width="20%"><img src="docs/media/mobile/iphone-portrait.jpg" alt="BayFlyer on iPhone, portrait"><br><sub>Portrait works too.</sub></td>
  </tr>
</table>

- **Stick (left):** drag to fly. Pull down for nose up, and drag sideways to roll. It has a dead zone and an expo curve for fine control.
- **Throttle (right):** a lever that works like a real one.
- **◀ YAW ▶ (next to the throttle):** hold to swing the nose left or right with the rudder, like A/D on a keyboard.
- **Buttons:**
  - **CAM** cycles through chase, cockpit, and photo orbit.
  - **MAP** opens the travel menu, which also has **End flight**.
  - **±1h** changes the time of day.
  - **TILT** steers by tilting the device. iOS only allows this over HTTPS.
- **Minimap:** tap it to zoom.
- **Graphics per device:** iPhone and iPad get lighter settings automatically, with less tile detail, a smaller memory budget, less antialiasing, no shadows, and (on iPhone) no live reflections. Override with `?quality=low|medium|high`.

To try it from your Mac on the same Wi-Fi:

```sh
npm run build && npx vite preview --host --port 4173   # then open http://<your-mac-ip>:4173 in Safari
```

### Install as a native iPad/iPhone app

`ios/` is a Capacitor wrapper that bundles the game into a real iOS app. Once installed, it runs on the device without a Mac (it still needs internet for the map tiles).

```sh
npm run ios:install   # build, sign, install and launch on the connected iPad/iPhone
# or: npm run ios:sync && npm run ios:open, then press Run in Xcode with the device selected
```

Signing uses the Apple Development team configured in Xcode. With a free (personal) Apple ID, iOS keeps a developer-installed app for 7 days; a paid Apple Developer account gives a year and allows TestFlight.

For **Add to Home Screen**, use Safari's Share menu. To deploy it, put `dist/` on any HTTPS static host; HTTPS also enables tilt steering.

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
| Sound on / off | U | |
| End flight | X, or M → End flight | |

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
npm run record:video                      # SF tour, 1920x1080 @ 30 fps -> renders/bayflyer-tour.mp4 (~6 min)
npm run record:bayarea                    # Bay Area tour, 73 s -> renders/bayflyer-bayarea-tour.mp4 (~10 min)
node scripts/lookdev.mjs <tag>            # fixed reference stills for before/after comparisons
```

Recording mode (`?record`) stops the real-time loop. The script then steps the simulation at a fixed 1/30 s per frame and waits for every visible tile to finish streaming before it captures. As a result, each frame is sharp no matter how fast the machine is. The shots, autopilot targets, camera moves, captions, and time-lapse are all defined in `scripts/record-video.mjs`.

## Development

```sh
npm test                 # flight model, autopilot, geography unit tests
npm run build:aircraft   # regenerate public/models/bayflyer-trainer.glb after editing scripts/aircraft/
npm run dev &            # then, with the dev server up:
npm run smoke            # headless Chrome: loads the Bay, flies, sunset/night/cockpit screenshots -> test-output/
npm run check:crash      # dives into the Bay, verifies crash + respawn
node scripts/soak.mjs    # 8-minute continuous flight: reload resume, crash recovery, region jumps
node scripts/mobile-check.mjs   # WebKit (Safari engine) as iPhone and iPad: touch stick, throttle, buttons
node scripts/audio-check.mjs    # live audio in Chrome and WebKit/iPad: throttle, wind, cockpit, pause, mute
HIDE_HUD=1 node scripts/aircraft-views.mjs 15.75   # aircraft beauty shots from 4 angles
node scripts/check-destinations.mjs   # every destination clears the 3D terrain ahead
node scripts/region-tour.mjs          # flies to every destination via the travel menu, screenshots -> test-output/regions/
```

## Roadmap

- [x] Fly over the real Bay: Google tiles, arcade flight, HUD, crash and respawn, time of day
- [x] Detailed original aircraft: PBR, interior, animated surfaces, lights, shadows
- [x] Autopilot and a deterministic cinematic video renderer
- [x] The whole Bay Area: 23 destinations in five regions, travel menu, minimap
- [x] Photographic rendering: real water, aerial perspective, filmic tone mapping
- [x] Continuous flight: auto-resume after reloads, crash recovery, explicit End flight
- [x] iPhone & iPad: touch controls, tilt steering, per-device quality, installable web app
- [ ] Baked ambient occlusion on the aircraft
- [ ] Weather presets and the Golden Gate marine-layer fog
- [ ] Live air traffic (adsb.lol / OpenSky, via a small CORS proxy)
- [ ] Ships and animated water
- [ ] Ring courses, minimap, settings

## Developer

BayFlyer is developed by **Chengjiang Long**.

- Website: [https://www.chengjianglong.com/](https://www.chengjianglong.com/)
- Email: [chengjiang.long@gmail.com](mailto:chengjiang.long@gmail.com)

## Credits

- App icon and key art: `docs/brand/` (icons regenerated by `node scripts/make-icons.mjs`).

- 3D city data: [Google Photorealistic 3D Tiles](https://developers.google.com/maps/documentation/tile/3d-tiles), via [Cesium ion](https://cesium.com/platform/cesium-ion/). The attribution shown in-game and in the media is required.
- Rendering: [CesiumJS](https://cesium.com/platform/cesiumjs/) (Apache 2.0).
- Minimap coastline: [Natural Earth](https://www.naturalearthdata.com/) (public domain).
- The aircraft model, textures, and all code in this repository are original to this project.

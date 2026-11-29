<img src="docs/brand/bayflyer-icon-1024.png" alt="BayFlyer app icon" width="112" align="right">

# BayFlyer

**Fly above the San Francisco Bay Area.**
Install the native app on iMac and Mac, iPad and iPhone, or play in any desktop browser.

- **The real Bay Area.** Every city, bridge, vineyard, and ridge from Point Reyes to San Jose is Google Photorealistic 3D Tiles (photogrammetry), streamed live through CesiumJS.
- **Photographic light.** Water reflects the sky, haze softens the distance, and the sun follows the real time of day.
- **An original aircraft.** A fully detailed light plane generated in code, with live engine and wind sound.

![BayFlyer: a light aircraft over the Golden Gate](docs/media/hero.jpg)

<img src="docs/media/launch-screen.jpg" alt="BayFlyer launch screen: start location, destination address and time of day over a live 3D preview">

<sub>The launch screen. Start from one of 23 destinations or any address, optionally pick an address to fly to, and choose the time of day and weather; the live 3D preview behind the panel flies there and relights to match. Then press <b>Take off</b>.</sub>

## Demo

<a href="docs/media/bayflyer-demo-720p.mp4"><img src="docs/media/demo-poster.jpg" alt="BayFlyer demo video" width="720"></a>

▶ **[Watch the 3-minute demo, with sound (720p MP4)](docs/media/bayflyer-demo-720p.mp4).** It covers:

- the launch screen, and flying over the Golden Gate with the HUD
- the moving control surfaces, the cockpit, and the travel menu
- flying over any address: a travel-menu search, then the autopilot circling the Palace of Fine Arts
- a tour of five regions, photographic water, the Golden Gate marine layer, and the golden-hour-to-night time-lapse
- a ring challenge under the Golden Gate Bridge, and the ships of the Bay
- the stall horn, the pause menu, and BayFlyer on iPhone and iPad (chase, cockpit and photo views)

The soundtrack is the game's own engine, wind, and stall-horn synth, replayed from the recorded flight.
`npm run record:demo` renders the whole thing.

## Watch

<a href="docs/media/bayflyer-bayarea-tour-720p.mp4">
  <img src="docs/media/teaser.gif" alt="Teaser: Golden Gate Bridge, Point Reyes, Mt. Diablo, dusk over the Bay" width="720">
</a>

▶ **[Watch the 73-second Bay Area tour (720p MP4, no sound)](docs/media/bayflyer-bayarea-tour-720p.mp4)**. It visits the Golden Gate, downtown SF (cockpit view), Napa Valley, Point Reyes, Mt. Diablo, Silicon Valley, San Jose and Half Moon Bay, then the Bay Bridge at sunset and dusk.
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
    <td><img src="docs/media/gameplay-hud.jpg" alt="Gameplay with HUD and minimap"><br><sub><b>In game.</b> HUD, minimap, and Pause on the approach to the Bay Bridge.</sub></td>
  </tr>
</table>

## Photographic rendering

Google's photogrammetry is unlit, and its water is a flat texture, so BayFlyer adds its own lighting on top (`src/env/look.ts`):

- **Water.** The shader finds water by its height (sea level), flatness, and colour. It then shades it with multi-octave wind chop, a Fresnel reflection of the sky, and a sun glint that spreads into a sheen with distance.
- **Aerial perspective.** Haze builds up with distance and warms toward a low sun.
- **Filmic tone mapping (ACES)** and a time-of-day tint for golden hour and night.

<img src="docs/media/before-after.jpg" alt="Before and after the photographic rendering pass, over the Bay toward Oakland">
<sub>Before (left) and after (right): over Yerba Buena Island toward Oakland.</sub>

## Weather

Pick the weather on the launch screen, press **F** in flight, or use **Weather** in the pause menu (`src/env/weather.ts`):

| Preset | What it does |
|---|---|
| **Clear** | Long visibility and a few fair-weather cumulus. |
| **Hazy** | A soft summer haze and scattered clouds. |
| **Marine layer** | San Francisco's fog: a low bank, about 300 m deep, comes in from the Pacific through the Golden Gate and thins out toward the East Bay and inland. You can fly above it, or dive into it. |
| **Overcast** | A grey ceiling and flat light: no sun glint, dimmer sunlight. |

The fog is a depth-aware full-screen pass. For every pixel it measures how much of the view ray lies inside the fog layer, and it breaks the layer up with slowly drifting noise into banks and gaps. The fog colour follows the light from midday through golden hour to night. The aircraft, the city, and the sky are all fogged consistently.

<img src="docs/media/weather.jpg" alt="The four weather presets at the Golden Gate">
<sub>Clear, hazy, marine layer, and overcast at the Golden Gate.</sub>

## Fly over any address

On the launch screen, choose where to start and, optionally, where to go:

- **Start from a general location** (the default): one of the 23 destinations, by region.
- **Start from an address:** type any address or place. You start circling it, with it in view.
- **Then fly to (optional):** a destination address. After takeoff, the autopilot flies you there from your start at a safe cruising height and circles it.

In flight, the travel menu (**M**, or **MAP** on iPhone and iPad) searches addresses too and takes you straight there. A red pin and light beam mark the address. While circling, at about 700 m, the chase camera keeps the address in the middle of the frame, with the plane flying past in front, so you can look at the neighbourhood around it: streets, buildings, parks, hills and the shoreline.

- **Take over any time.** Any stick, key or throttle input hands control back to you. Press **O**, or **Circle** on the address bar, to circle again; **✕** removes the pin.
- **Safe heights, automatically.** BayFlyer samples the real 3D tiles (terrain and buildings) around the address. It circles at least 300 m above the address and 130 m above everything it found, so in downtown San Francisco it stays above Salesforce Tower. On the way from a distant start, it cruises 220 m above the highest point sampled along the route. Until that measurement is done, it climbs above every summit in the Bay Area.
- **What you can search.** Street addresses, landmarks, parks, campuses and businesses, or coordinates such as `37.8024, -122.4058`. Both Cesium ion's geocoder (best for street addresses) and OpenStreetMap Nominatim (best for named places) are asked at once, and their results are merged, with Bay Area results first. Places elsewhere work too, because Google's 3D tiles cover much of the world.
- The address is on the minimap, and it is restored with the flight after a reload. In the URL, `?address=…` starts from an address and `?to=…` flies to one.

<table>
  <tr>
    <td width="24%"><img src="docs/media/address-search.jpg" alt="Address search on the launch screen"><br><sub><b>Launch screen.</b> Start from a general location or an address, then (optionally) fly to an address.</sub></td>
    <td width="38%"><img src="docs/media/address-circling.jpg" alt="Circling the Palace of Fine Arts"><br><sub><b>Arrived.</b> From the Golden Gate, the autopilot flew to the Palace of Fine Arts and circles it.</sub></td>
    <td width="38%"><img src="docs/media/address-coit.jpg" alt="Circling Coit Tower"><br><sub><b>From the travel menu, in flight:</b> Coit Tower and the Embarcadero.</sub></td>
  </tr>
</table>

## Challenges

Three timed ring courses. Choose one under **Mode** on the launch screen, or from **Challenges** in the travel menu (**M**):

| Course | Route |
|---|---|
| **Golden Gate Run** | In from the Pacific, *under* the Golden Gate Bridge, along the waterfront and past Alcatraz (8 gates) |
| **Bay Circuit** | Alcatraz, Angel Island, Sausalito and back over the bridge (7 gates) |
| **Napa Valley Sprint** | Low and fast up the valley floor (6 gates) |

The next gate glows orange, and an on-screen marker (an edge arrow when it's off-screen) points the way with the distance. A missed gate or a crash adds 5 s. Best times are saved on the device and shown on the launch screen. Collision uses two rays, one straight down and one along the flight path, against the real 3D tiles. Because of that you can fly under the bridge deck but not through a tower. `node scripts/check-courses.mjs` verifies that every leg clears the terrain, and that an autopilot can fly each course.

<img src="docs/media/challenge.jpg" alt="Golden Gate Run: lining up for the gate under the Golden Gate Bridge">

## Bay traffic

- **Real aircraft, live.** Live ADS-B positions from [adsb.lol](https://adsb.lol) (open data) within about 110 km of the Bay, refreshed every 6 s and dead-reckoned in between. Aircraft within 45 km get a 3D airliner (or a smaller model for light aircraft), and they show a label with the callsign and altitude. All of them appear on the minimap as blue arrows. adsb.lol doesn't send CORS headers, so the requests are relayed:
  - The Vite dev and preview servers proxy `/adsb` (see `vite.config.ts`).
  - The iOS app fetches natively (`CapacitorHttp`).
  - The Mac app relays it from its own main process (`desktop/main.cjs`).
  - For any other static hosting, run `node scripts/traffic-proxy.mjs` and open BayFlyer with `?traffic=http://<host>:8787`.
  - You can turn live traffic off in Settings.
- **Ships.** Commuter ferries run between the Ferry Building and Sausalito, Oakland and Larkspur. Container ships pass through the Golden Gate to the Port of Oakland, and sailboats are out off Sausalito and around Alcatraz. Each one has a wake and moves with the swell (`src/game/ships.ts`; models from `scripts/aircraft/vessels.mjs`). Ships can also be turned off in Settings.

<img src="docs/media/bay-traffic.jpg" alt="A container ship heading for the Golden Gate, a ferry and a sailboat; live airliners labelled near SFO">

## Sound

All sound is synthesized live with the Web Audio API, so there are no audio files. It follows the simulation (`src/audio/flightAudio.ts`):

- **Engine.** A four-cylinder piston drone, pitched from the propeller RPM, with propeller throb and exhaust rumble that grow with throttle.
- **Wind.** Airflow that rises in pitch and level with airspeed, plus a whistle in fast dives.
- **Stall horn.** The pulsing two-tone warning when you get too slow.
- **Crash.** An impact, and the engine winds down.
- **Cockpit view.** The cabin muffles the outside and brings the engine closer.
- **Muting.** Sound goes quiet when paused. Mute with **U**, the **SND** button on iPhone and iPad, or the pause menu; your choice is remembered.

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

<table>
  <tr>
    <td width="60%"><img src="docs/media/travel-menu.jpg" alt="In-flight travel menu"><br><sub><b>Travel menu (M).</b> Jump anywhere in the Bay Area mid-flight, search an address, or start a challenge.</sub></td>
    <td width="40%"><img src="docs/media/pause-menu.jpg" alt="Pause menu"><br><sub><b>Pause (Esc or ❚❚).</b> Resume, travel, toggle sound, or end the flight; ending asks once.</sub></td>
  </tr>
</table>

Each start altitude is checked against the real 3D terrain ahead: `node scripts/check-destinations.mjs` requires at least 150 m of clearance for 4 km.

## Play on iMac & Mac

BayFlyer is also a native macOS app. It is one universal build for Apple Silicon and Intel iMacs, MacBooks, Mac minis and Mac Studios, running macOS 12 or later. It has the same keyboard and mouse controls and the same full desktop graphics as the browser version, in its own window or full screen (**⌃⌘F**), with a native menu (About, View, Help).

<table>
  <tr>
    <td width="50%"><img src="docs/media/mac-launch.jpg" alt="BayFlyer Mac app, launch screen"><br><sub><b>Mac app, launch screen.</b></sub></td>
    <td width="50%"><img src="docs/media/mac-flying.jpg" alt="BayFlyer Mac app, flying over the Golden Gate"><br><sub><b>Mac app, in flight.</b> Live aircraft on the minimap.</sub></td>
  </tr>
</table>

```sh
npm run mac:package   # -> desktop/release/BayFlyer-<version>-universal.dmg (and a .zip of BayFlyer.app)
npm run mac:dev       # run the app straight from the repo (no packaging)
```

Open the `.dmg` and drag **BayFlyer** to **Applications**. The build has an ad-hoc signature, not a Developer ID, so the first time on another Mac, Control-click the app, choose **Open**, then **Open** again (or run `xattr -dr com.apple.quarantine /Applications/BayFlyer.app`).

`desktop/` is a small Electron shell. It serves the web build from a private `app://` origin, so Cesium's workers and saved settings behave as they do on the web. It relays live air traffic itself and opens links in your default browser.

## Play on iPhone & iPad

BayFlyer is a native app on iPad and iPhone. It has been tested on an iPad (10th generation) and an iPhone 16. It also runs in Safari, where you can add it to the Home Screen.

<table>
  <tr>
    <td width="50%"><img src="docs/media/mobile/iphone-landscape.jpg" alt="BayFlyer flying on iPhone"><br><sub><b>iPhone, in flight.</b> Floating stick, throttle lever, YAW, and the button row.</sub></td>
    <td width="50%"><img src="docs/media/mobile/iphone-launch.jpg" alt="BayFlyer launch screen on iPhone"><br><sub><b>iPhone, launch screen.</b> A compact panel over the live preview.</sub></td>
  </tr>
  <tr>
    <td><img src="docs/media/mobile/ipad-flying.jpg" alt="BayFlyer flying on iPad"><br><sub><b>iPad, in flight.</b></sub></td>
    <td><img src="docs/media/mobile/ipad-launch.jpg" alt="BayFlyer launch screen on iPad"><br><sub><b>iPad, launch screen.</b> Start from a location or an address.</sub></td>
  </tr>
</table>

**Touch controls.** A "How to fly" card explains these on the first flight; tap **?** to see it again.

- **Left thumb, anywhere on the left half.** The stick appears under your thumb. Drag down to climb, up to dive, and sideways to turn. When you let go, the plane levels its wings and its nose.
- **Right thumb on the throttle.** A lever that stays where you leave it, like a real one.
- **◀ YAW ▶.** Hold to swing the nose with the rudder, like A/D on a keyboard.
- **Buttons:**
  - **❚❚** pauses or stops the flight.
  - **CHASE / COCKPIT / PHOTO** (one button) switches the camera and shows the current view. In the photo view, drag anywhere on the open view to look around the aircraft, and pinch to zoom.
  - **MAP** opens the travel menu.
  - **±1h** changes the time of day.
  - **TILT** steers by tilting the device.
  - **SND** turns sound on or off.
- **Minimap.** Tap it to zoom.
- **Magic Keyboard.** The Mac keys work too, and the key guide appears.

**Graphics per device.** iPhone and iPad get lighter settings automatically, with less tile detail, a smaller memory budget, less antialiasing, no shadows, and (on iPhone) no live reflections. To change this, use **Settings → Graphics** on the launch screen, or add `?quality=low|medium|high` to the URL.

### Install the native app (iPad / iPhone)

`ios/` is a Capacitor wrapper that bundles the game into a real iOS app. Once installed, it runs on the device without a Mac; it still needs the internet for the map tiles.

1. Connect the iPad or iPhone to the Mac and trust the computer.
2. Run `npm run ios:sync && npm run ios:open`.
3. In Xcode, choose the device and press **Run**. The first time, allow `codesign` to use the keychain.
4. On the device, open **Settings → General → VPN & Device Management** and trust the developer.

`npm run ios:install` does all of this from the terminal when the login keychain is unlocked.
**Support BayFlyer (tips).** BayFlyer is free with no ads. In the iPhone and iPad app, **♥ Support BayFlyer** (on the launch screen, and in the pause menu) offers three optional one-time tips: consumable in-app purchases that unlock nothing. They use StoreKit 2 through a small native Capacitor plugin (`ios/App/App/TipJar.swift`). Builds run from Xcode use `ios/App/App/BayFlyer.storekit`, so tips can be tested without App Store Connect. In the browser, `?tips=demo` simulates the store.

**Update reminder.** Once BayFlyer is on the App Store, the installed app checks for a newer version on the launch screen, at most once a day, using Apple's public lookup by bundle id. If one is available and your iOS can install it, a small card offers **Update** (it opens the App Store page) or **Later** (it asks again in 3 days). The browser version always runs the latest build, so it never checks. The app's version comes from `package.json`, and `npm run ios:sync` copies it into the iOS project (`scripts/sync-version.mjs`), so it is the version the App Store knows. To see the card without a release, add `?update=9.9` to the URL.

With a free (personal) Apple ID, iOS keeps a developer-installed app for 7 days. A paid Apple Developer account extends that to a year and allows TestFlight.

### In Safari

```sh
npm run build && npx vite preview --host --port 4173   # then open http://<your-mac-ip>:4173 on the device
```

For **Add to Home Screen**, use Safari's Share menu. To deploy, put `dist/` on any HTTPS static host; HTTPS also enables tilt steering in Safari.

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
npm run dev          # http://localhost:5173 (reloads on every code change)
npm run build && npm run preview   # the stable build, which doesn't reload
```

On the launch screen, pick a destination and a time of day, then press **Take off**. Click the view to steer with the mouse, and press Esc to release it. Press Esc again to pause.
A flight in progress survives a page reload, and you can stop it any time with **End flight**.

### Cesium ion token

The game works out of the box with Cesium's **demo token**, which is for development only and shows a banner.
For real use, get your own free token:

1. Create an account at https://ion.cesium.com.
2. In the **Asset Depot**, add **Google Photorealistic 3D Tiles** (asset 2275207).
3. Paste the token into **Settings** on the launch screen and choose **Apply and reload**. It is remembered on this device.
   For builds, you can put `VITE_CESIUM_ION_TOKEN=...` in `.env.local` instead (see `.env.example`).

URL options:

- `?spawn=0..22` picks the starting destination.
- `?time=14.5` sets the local Bay Area hour.
- `?quality=low|medium|high` overrides the graphics setting.
- `?autostart` skips the launch screen.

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
| Weather: clear / hazy / marine layer / overcast | F | |
| Travel menu (23 destinations, address search) | M | |
| Circle the searched address / take over | O / any control input | |
| Minimap zoom: region / 30 km | Z | |
| Respawn / next destination | R / N | |
| Sound on / off | U | |
| Pause / resume | Esc | Menu |
| End flight | X, or Esc → End flight | |

## How it works

```
Google Photorealistic 3D Tiles ──(Cesium ion)──► CesiumJS viewer (globe off, sky atmosphere, HDR, ACES)
                                                     │  custom shader: water, haze, time-of-day light
 keyboard / mouse / gamepad / touch ─► Controls ─┐   │
 autopilot (videos) ─────────────────────────────┼─► flight model (ECEF, fixed or wall-clock dt)
                                                 │   │
                                                 └─► Aircraft (glTF: surfaces, prop, lights) + cameras + HUD + minimap
                                                     │                       └─► procedural audio (Web Audio)
                     collision: rays down and ahead (scene.pickFromRay) → crash, recover above the site
 weather post-process (fog layer, clouds) · ring courses · ships · live ADS-B traffic (adsb.lol via proxy)
```

| Path | What |
|---|---|
| `src/main.ts` | Game loop: input, physics, collision, launch preview, HUD, pause, resume, and the recording API |
| `src/flight/model.ts` | Arcade flight model: pure TypeScript, unit-tested |
| `src/flight/autopilot.ts` | Heading/altitude/throttle hold that produces stick inputs (used for videos) |
| `src/flight/aircraft.ts` | Loads the glTF. Animates the control surfaces and propeller, and drives the lights. |
| `src/flight/camera.ts` | Chase, cockpit (pilot's eye) and photo-orbit cameras |
| `src/world.ts` | Viewer, sky, tone mapping, and the Google tileset |
| `src/env/look.ts` | Photographic look: water, aerial perspective, time-of-day light |
| `src/env/timeOfDay.ts` | Real sun position for the Bay, and today's sunrise / golden hour / night presets |
| `src/env/weather.ts` | Weather presets: marine-layer fog pass, haze, overcast grading, clouds |
| `src/game/courses.ts`, `src/game/courseRunner.ts` | Ring courses: gates, timing, penalties, pointer, best times |
| `src/game/address.ts`, `src/ui/addressSearch.ts` | Address search (geocoding), the pin, safe circling altitude, circling guidance |
| `src/game/ships.ts` | Ferries, container ships and sailboats on scripted routes |
| `src/live/traffic.ts` | Live ADS-B air traffic: polling, dead reckoning, models, labels, minimap dots |
| `src/audio/flightAudio.ts` | Procedural engine, wind, stall horn, and crash sound |
| `src/ui/startScreen.ts` | Launch screen: destinations, time of day, settings |
| `src/ui/touch.ts`, `src/platform.ts` | Touch controls, and per-device detection and quality |
| `src/ui/minimap.ts`, `src/ui/travel.ts`, `src/ui/hud.ts` | Minimap, travel menu, HUD |
| `src/ui/support.ts`, `ios/App/App/TipJar.swift` | Support BayFlyer: tips as StoreKit 2 in-app purchases |
| `docs/appstore/` | App Store listing, screenshots, privacy policy, publishing steps; `npm run ios:release` |
| `src/update.ts` | App Store update reminder (installed iPhone/iPad app) |
| `src/session.ts`, `src/migrateStorage.ts` | Flight resume across reloads; settings carried over from the old name |
| `src/geo.ts` | 23 destinations by region, geoid offset, Bay Area bounds |
| `src/data/bayLand.json` | Bay Area coastline for the minimap (Natural Earth, built by `scripts/build-shoreline.mjs`) |
| `scripts/aircraft/` | Aircraft generator: geometry, procedural textures, baked ambient occlusion, glTF output; also the ring, ships and airliner (`ring.mjs`, `vessels.mjs`) |
| `ios/` | Native iPad/iPhone app (Capacitor) |
| `desktop/` | Native macOS app (Electron shell, packaging config, Mac icon); built by `scripts/desktop-package.mjs` |
| `docs/brand/` | App icon and key art |
| `unreal/` | Archived Unreal Engine 5 prototype (not used) |

## Making videos

```sh
npm run build && npx vite preview --port 4173 &   # renderers drive the stable build (the dev server reloads on edits)
node scripts/record-bayarea-tour.mjs --preview    # quick 960x540 framing check
npm run record:demo                               # the 3-minute demo with soundtrack -> renders/bayflyer-demo.mp4 (~40 min)
npm run record:bayarea                            # Bay Area tour, 1920x1080 @ 30 fps, 73 s -> renders/ (~10 min)
node scripts/lookdev.mjs <tag>                    # fixed reference stills for before/after comparisons
node scripts/readme-shots.mjs                     # refresh the README's UI screenshots (Mac, iPhone, iPad)
```

Recording mode (`?record`) stops the real-time loop. The script then steps the simulation at a fixed 1/30 s per frame and waits for every visible tile to finish streaming before it captures each frame. As a result, every frame is sharp no matter how fast the machine is.
The shots, autopilot targets, camera moves, captions, and time-lapse are defined in `scripts/record-bayarea-tour.mjs`.

## Development

```sh
npm test                 # flight model (incl. rudder), autopilot, course unit tests
npm run build:aircraft   # regenerate public/models/bayflyer-trainer.glb after editing scripts/aircraft/
npm run icons            # regenerate every icon and launch screen from docs/brand/bayflyer-icon-source.webp
```

With the stable build served on :4173:

```sh
npm run smoke                    # headless Chrome: loads the Bay, flies, sunset/night/cockpit screenshots
npm run check:crash              # dives into the Bay, verifies crash + recovery
node scripts/soak.mjs            # continuous flight: reload resume, crash recovery, Esc pause, region jumps, End flight
node scripts/support-check.mjs   # tip jar UI with the simulated store: launch screen + pause menu, purchase, thanks; not in the browser
node scripts/appstore-shots.mjs  # App Store screenshots (iPhone 6.9", iPad 13") -> docs/appstore/
node scripts/update-check.mjs    # App Store update card: shows for a newer version, Later/Update, never in the browser
node scripts/no-oit-check.mjs    # renders every weather preset without order-independent translucency (as on iPad 10th gen)
node scripts/mac-check.mjs       # the Mac app (APP=desktop/release/mac-universal/BayFlyer.app for the packaged one)
node scripts/launch-check.mjs    # launch screen on Mac, iPad and iPhone: live preview, destination, take off
node scripts/mobile-check.mjs    # WebKit (Safari engine) as iPhone and iPad: touch stick, throttle, yaw, buttons, pause
node scripts/audio-check.mjs     # live audio in Chrome and WebKit/iPad: throttle, wind, cockpit, pause, mute
node scripts/audio-sample.mjs    # renders and measures a 16 s sound sample (needs the dev server, :5173)
node scripts/check-destinations.mjs   # every destination clears the 3D terrain ahead
node scripts/address-check.mjs        # start from an address; general start + destination address (autopilot flies there, circles); take over; travel-menu search
node scripts/check-courses.mjs        # every course leg clears the terrain; autopilot flies each course
node scripts/region-tour.mjs          # flies to every destination via the travel menu, screenshots
HIDE_HUD=1 node scripts/aircraft-views.mjs 15.75   # aircraft beauty shots from 4 angles
```

## Roadmap

- [x] Fly over the real Bay: Google tiles, arcade flight, HUD, crash recovery, time of day
- [x] Detailed original aircraft: PBR, interior, animated surfaces, lights, shadows, baked ambient occlusion
- [x] The whole Bay Area: 23 destinations in five regions, travel menu, minimap
- [x] Photographic rendering: real water, aerial perspective, filmic tone mapping
- [x] Procedural sound: engine, wind, stall horn, crash, cockpit muffling
- [x] Continuous flight: auto-resume after reloads, pause, explicit End flight
- [x] iPhone & iPad: native app, touch controls with rudder, tilt steering, per-device quality
- [x] iMac & Mac: native universal app (Apple Silicon + Intel), .dmg installer
- [x] Launch screen with a live 3D preview; autopilot-driven cinematic video renderer
- [x] Weather presets and the Golden Gate marine-layer fog
- [x] Live air traffic (adsb.lol, via a small CORS proxy)
- [x] Ships and animated water; ring courses with timed challenges; minimap; settings
- [x] Fly over any address: start address or general location, optional destination, autopilot with safe heights
- [x] App Store readiness: tip jar (in-app purchases), privacy manifest, release script, screenshots, listing and privacy policy (`docs/appstore/`)
- [ ] App Store release (App Store Connect steps in [`docs/appstore/README.md`](docs/appstore/README.md)); Developer ID signing and notarization for the Mac app

## Developer

BayFlyer is developed by **Chengjiang Long**.

- Website: [https://www.chengjianglong.com/](https://www.chengjianglong.com/)
- Email: [chengjiang.long@gmail.com](mailto:chengjiang.long@gmail.com)

## Credits

- App icon and [key art](docs/brand/bayflyer-key-art.webp): `docs/brand/` (all icon sizes regenerated by `npm run icons`).
- 3D city data: [Google Photorealistic 3D Tiles](https://developers.google.com/maps/documentation/tile/3d-tiles), via [Cesium ion](https://cesium.com/platform/cesium-ion/). The attribution shown in-game and in the media is required.
- Rendering: [CesiumJS](https://cesium.com/platform/cesiumjs/) (Apache 2.0).
- Minimap coastline: [Natural Earth](https://www.naturalearthdata.com/) (public domain).
- The aircraft model, textures, and all code in this repository are original to this project.

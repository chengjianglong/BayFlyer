# FlyBay

Arcade flight over the real San Francisco Bay in Unreal Engine 5. The city, bridges, and hills are
Google Photorealistic 3D Tiles, streamed through Cesium for Unreal.

## One-time setup

1. **Free disk space.** UE5 plus its caches need about 60 GB.
2. Install the **Epic Games Launcher**, then **Unreal Engine 5.6**.
   - If Cesium doesn't support 5.6 yet, use its newest supported version and change
     `EngineAssociation` in `FlyBay.uproject` to match.
3. In the launcher (Fab), add **Cesium for Unreal** and **Install to Engine**.
4. Get a free **Cesium ion** token:
   1. Create an account at https://ion.cesium.com.
   2. In the Asset Depot, add **Google Photorealistic 3D Tiles** (asset 2275207).
   3. Under Access Tokens, copy your token. The default token works.
5. Run `cp Config/Secrets.ini.example Config/Secrets.ini` and paste the token into `IonAccessToken=`.
6. Right-click `FlyBay.uproject` → *Generate Xcode Project*, or just double-click it and let UE compile.

## Run

Open `FlyBay.uproject` and press **Play**.

The game uses an empty map. `AFlyBayGameMode` spawns these at runtime:
- the Cesium georeference, with its origin near Alcatraz
- the Google tileset
- the sun and sky

Command-line build and launch:

```sh
UE=/Users/Shared/Epic\ Games/UE_5.6
"$UE/Engine/Build/BatchFiles/Mac/Build.sh" FlyBayEditor Mac Development -Project="$PWD/FlyBay.uproject"
"$UE/Engine/Binaries/Mac/UnrealEditor.app/Contents/MacOS/UnrealEditor" "$PWD/FlyBay.uproject" -game "?Spawn=0"
```

Tests:

```sh
"$UE/Engine/Binaries/Mac/UnrealEditor-Cmd" "$PWD/FlyBay.uproject" \
  -ExecCmds="Automation RunTests FlyBay; Quit" -unattended -nullrhi -nopause
```

## Controls

| Action | Keyboard / mouse | Gamepad |
|---|---|---|
| Throttle | W / S | Right stick Y |
| Pitch | Up/Down arrows, mouse Y | Left stick Y |
| Roll | Left/Right arrows, mouse X | Left stick X |
| Yaw | A / D | Bumpers |
| Chase / cockpit camera | C | Y |
| Time of day ±30 min | T / G | D-pad right / left |
| Respawn | R | Menu |
| Next spawn point | N | D-pad up |

Spawn points: Golden Gate, Alcatraz, Bay Bridge, SFO Approach, Oakland, Downtown SF (see `Source/FlyBay/World/BayGeo.cpp`).

## Roadmap

- [x] M0/M1: project, secrets, Google tiles, arcade plane, HUD, crash and respawn
- [ ] M2: weather presets and Golden Gate marine-layer fog
- [ ] M3: live air traffic (OpenSky)
- [ ] M4: ships (aisstream.io or scripted ferries), animated water
- [ ] M5: ring courses, menu, minimap
- [ ] M6: packaged macOS build

The airframe is a placeholder made from engine cubes. Swap in a CC0 aircraft mesh by replacing
the `Fuselage`/`Wing`/`Tail` components in `ArcadePlanePawn`.

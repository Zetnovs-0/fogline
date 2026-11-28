# FOGLINE

**Play online:** <https://zetnovs-0.github.io/fogline/>

A self-contained 3D browser game about flying Russian strike drones over a fictional eastern-front sector. You are the UAV operator. Find, designate and destroy enemy logistics, armour and air defence, then spend the contract money on better airframes.

The scenario is fictional. No civilian units, gore or real unit insignia are depicted. Drone names, roles and approximate silhouettes are based on publicly known real-world systems; flight performance and combat values are arcade abstractions.

## Run it

No build step or network connection is required after checkout. Everything, including the 3D runtime, is local.

```bash
cd wargame
npm start
# or: python3 serve.py
# or: python3 -m http.server 8099
```

Open <http://127.0.0.1:8099/>. `serve.py` disables browser caching so a stale page can never mask the game. Port 8080 is deliberately avoided because another local service may already own it. A WebGL2-capable desktop browser and a keyboard are required.

## Controls

| Input | Action |
|---|---|
| `A` / `D` | Yaw left / right |
| `W` / `S` | Pitch nose down / up |
| `Shift` / `Ctrl` | Increase / decrease throttle |
| `F` | Toggle chase / stabilized optic view |
| Mouse wheel | Optic zoom |
| Hold right mouse | Look around (orbit in chase, gimbal in optic) |
| `X` | Release flares |
| `Space` | Call artillery (Orlan-10 only) |
| `Esc` | Pause / end sortie |
| `M` | Mute or unmute |

Artillery: in the Orlan-10, centre the reticle on a target and press `Space`. Three 152 mm shells arrive after a short delay. You have three fire missions per sortie.

Kamikaze airframes detonate on impact. Aim the nose at the target; the HUD target card says **DIVE TO IMPACT — FUSE ARMED** when the reticle is on a valid target.

## Progression

- **КУБ-БЛА** (issued): light 3 kg warhead. Use it against trucks, gun teams, infantry, IFVs and tanks.
- **ЛАНЦЕТ-3**: 5 kg warhead and better optics.
- **ОРЛАН-10**: unarmed recon platform with three artillery missions.
- **ГЕРАНЬ-2**: 50 kg warhead, long endurance, poor agility.
- **ЛАНЦЕТ-3М**: fast deep-strike airframe with a 7 kg armour-piercing warhead.

Destroyed targets pay contract credits immediately. A target destroyed by a chain reaction or artillery also pays. Every sortie raises the sector threat: enemy air defence gets slightly more aggressive, and the payout multiplier increases. Progress is stored in `localStorage`.

## Weather

The sector rotates through five conditions, shown in the hangar header and the flight HUD:

- **Dense fog** — heavy haze, reduced air-defence range.
- **Wet snow** — whiteout ground cover, falling snow, very poor contrast.
- **Cold rain** — dark wet terrain, rain streaks, lightning and thunder.
- **Smoke haze** — copper sky, drifting ash, residual burning.
- **Cold dawn** — long visibility, clearer light, and more effective enemy gunners.

Weather changes the sky, fog, sun, ground, snow cover, puddles, particles, visibility and AA effectiveness. The forecast in the hangar is the condition for the next launch.

## Enemy behaviour

- ZU-23 teams track and fire tracer bursts when the UAV enters their envelope.
- MANPADS teams build a lock and launch heat-seeking missiles. Watch the **SAM LOCK** warning: a hard turn breaks the seeker, while `X` drops flares that decoy incoming missiles. A single hit is survivable; two are not. Missile range and accuracy fall in bad weather.
- The P-18 search radar feeds the gun crews. Destroy it to degrade their accuracy and range.
- Rifle squads and ATGM teams hear the drone, leave their positions and zig-zag toward cover. Infantry markers only appear at close range.
- Fuel and ammunition sites chain-detonate and can destroy neighbouring targets.

## Technical notes

- Custom Three.js scene, procedural textures, models, particles, terrain, ruins and audio. No external art or audio assets.
- Static scenery is merged by material at load time; trees, grass, rocks and craters are instanced. The battlefield rebuilds per sortie and releases its GPU resources.
- Particle smoke/fire/tracers are pooled. Audio is synthesised with the Web Audio API after the first user gesture.
- The only third-party runtime is Three.js (MIT), vendored under `vendor/`. See `THIRD_PARTY_NOTICES.md`.
- Files: `src/world.js` (terrain, ruins, target AI), `src/models.js` (all procedural meshes), `src/fx.js` (particles/tracers), `src/game.js` (flight, weapons, progression), `src/hud.js` (interfaces).

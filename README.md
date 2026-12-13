# threejs-playground

Three.js + Rapier physics in a Tauri desktop window. Vite + TypeScript, pnpm.

## One-time setup (Arch / CachyOS)

```bash
sudo pacman -S --needed rustup webkit2gtk-4.1 base-devel openssl libappindicator-gtk3 librsvg
rustup default stable
pnpm install
```

## Run

| Command | What it does |
|---|---|
| `pnpm dev` | Browser only, http://localhost:1420 (fast iteration, no Rust needed) |
| `pnpm tauri dev` | Desktop window (first run compiles Rust, takes a few minutes) |
| `pnpm tauri build` | Release binary + packages in `src-tauri/target/release/bundle` |

## Layout

- `src/main.ts` — boot: Rapier init, engine, debug panel, showcase switching (`#id` in the URL remembers the active one)
- `src/engine/Engine.ts` — renderer, camera, lights, fixed-step physics loop with interpolation; showcase-scoped `add`/`onUpdate`/`onFixedUpdate`/`onClick`/`clear`
- `src/engine/PhysicsWorld.ts` — Rapier world wrapper (gravity, reset)
- `src/engine/Entity.ts` — a mesh + optional rigid body, kept in sync
- `src/engine/spawn.ts` — `addBody` (box/sphere/capsule/cylinder/cone, single or compound), `addBox`, `addSphere`, `addGround`
- `src/engine/Input.ts` — keyboard + mouse + gamepad merged into actions (`move`, `look`, `jump`, `sprint`, `fire`, `toggleView`), deadzones, rumble, pointer lock, last-used device
- `src/engine/joints.ts` — `connect(a, b, worldPoint, spec)`: ball-and-socket or hinge (with limits), anchors computed for you
- `src/engine/Debug.ts` — lil-gui panel (top right) + stats-gl FPS/CPU/GPU graphs (top left); **H** toggles both
- `src/showcases/` — one file per demo; register it in `index.ts`
  - Box Drop, Box Wall, Shapes (primitives + compounds on a ramp), Joints (wrecking ball, hinged doors, motorized spinner, ragdolls)
  - Gamepad Tester (live sticks/triggers/buttons, rumble test, roll a ball) and Player (third/first-person character on an obstacle course)
  - `shooter.ts` (click to fire balls) and `ragdoll.ts` are reusable helpers
- `src-tauri/` — Rust shell: `tauri.conf.json` (window, `decorations: false` for tiling WMs), `src/lib.rs`, `icons/`
- `src-tauri/app-icon.png` — placeholder; replace and run `pnpm tauri icon src-tauri/app-icon.png`

In dev builds the engine is on `window.engine` for console tinkering.

## Adding a showcase

1. Create `src/showcases/myDemo.ts` exporting a `Showcase` (`id`, `title`, `hint`, `setup({ engine, gui })`).
2. Add it to the array in `src/showcases/index.ts`.
3. Anything registered through `engine` is torn down automatically when you switch away.

## Player controls

| | Keyboard / mouse | Gamepad (DualSense) |
|---|---|---|
| Move | WASD / arrows | Left stick |
| Look | Mouse (click to capture, Esc releases) or drag | Right stick |
| Jump | Space | ✕ |
| Sprint | Shift | ○ or L3 |
| Shoot | Click (while captured) or F | R2 |
| First/third person | V | △ |

## Notes

- Physics steps at a fixed 60 Hz; meshes copy position/rotation from their rigid body each frame.
- Linux Tauri renders through WebKitGTK. If you see black screens or stutter, try
  `WEBKIT_DISABLE_DMABUF_RENDERER=1 pnpm tauri dev`.

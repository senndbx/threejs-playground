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

- `src/main.ts` — scene, camera, lights, Rapier world, render/physics loop
- `vite.config.ts` — dev server on port 1420 (Tauri expects it)
- `src-tauri/` — Rust shell: `tauri.conf.json` (window size/title), `src/lib.rs` (Rust entry), `icons/`
- `src-tauri/app-icon.png` — placeholder; replace and run `pnpm tauri icon src-tauri/app-icon.png`

## Notes

- Physics steps at a fixed 60 Hz; meshes copy position/rotation from their rigid body each frame.
- Linux Tauri renders through WebKitGTK. If you see black screens or stutter, try
  `WEBKIT_DISABLE_DMABUF_RENDERER=1 pnpm tauri dev`.

import { Debug } from "./engine/Debug";
import { Engine } from "./engine/Engine";
import { PhysicsWorld } from "./engine/PhysicsWorld";
import { addScenesPanel } from "./scenesPanel";
import { showcases } from "./showcases";

const physics = await PhysicsWorld.create(1 / 60);
const engine = new Engine(document.body, physics);
const debug = new Debug(engine);
const hud = document.getElementById("hud")!;

let currentId = "";
let syncPicker = (_id: string) => {};

function load(id: string) {
  const showcase = showcases.find((s) => s.id === id) ?? showcases[0];
  currentId = showcase.id;
  syncPicker(showcase.id);
  engine.clear();
  hud.textContent = showcase.hint;
  showcase.setup({
    engine,
    gui: debug.createShowcaseFolder(showcase.title),
    setHint: (text) => (hud.textContent = text),
  });
  // Remember the choice in the URL so a reload (or Vite hot reload) comes back here.
  history.replaceState(null, "", `#${showcase.id}`);
}

const initial = showcases.find((s) => s.id === location.hash.slice(1)) ?? showcases[0];
syncPicker = debug.setShowcases(Object.fromEntries(showcases.map((s) => [s.title, s.id])), initial.id, load);
load(initial.id);
addScenesPanel(debug.gui, engine, { current: () => currentId, load });
engine.start();

// Dev only: poke at the engine from the devtools console, e.g. `engine.physics.gravity = -2`.
if (import.meta.env.DEV) Object.assign(window, { engine });

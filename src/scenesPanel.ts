import type GUI from "lil-gui";
import type { Engine } from "./engine/Engine";
import { applyScene, parseScene, serializeScene } from "./engine/sceneFile";
import { NAME_PATTERN, sceneStore } from "./sceneStore";

interface ShowcaseControl {
  current(): string;
  load(id: string): void;
}

/** "Scenes" panel folder: save the current physics state to a named file and load it back. */
export function addScenesPanel(gui: GUI, engine: Engine, showcases: ShowcaseControl) {
  const state = {
    name: "my-scene",
    selected: "",
    status: `Storage: ${sceneStore.location}`,
    async save() {
      if (!NAME_PATTERN.test(state.name)) return report("Name: letters, digits, - and _ only");
      try {
        const file = serializeScene(engine, showcases.current());
        const where = await sceneStore.save(state.name, JSON.stringify(file));
        console.info("Saved scene to", where);
        report(`Saved ${file.entities.length} objects → ${where}`);
        await refresh(state.name);
      } catch (err) {
        report(`Save failed: ${err}`);
      }
    },
    async load() {
      if (!state.selected) return report("Nothing selected");
      try {
        const file = parseScene(await sceneStore.load(state.selected));
        showcases.load(file.showcase); // fresh showcase first: its fixed scenery + joints
        const count = await applyScene(engine, file);
        report(`Loaded "${state.selected}": ${count} objects in ${file.showcase}`);
      } catch (err) {
        report(`Load failed: ${err}`);
      }
    },
    refresh: () => void refresh(),
  };

  const report = (message: string) => {
    state.status = message;
  };

  const f = gui.addFolder("Scenes").close();
  f.add(state, "name").name("Save as");
  f.add(state, "save").name("💾 Save current scene");
  const picker = f.add(state, "selected", []).name("Saved scenes");
  f.add(state, "load").name("📂 Load selected");
  f.add(state, "refresh").name("Refresh list");
  f.add(state, "status").name("Status").listen().disable();

  async function refresh(select?: string) {
    try {
      const names = await sceneStore.list();
      picker.options(names);
      state.selected = select ?? (names.includes(state.selected) ? state.selected : names[0] ?? "");
      picker.updateDisplay();
    } catch (err) {
      report(`Couldn't list scenes: ${err}`);
    }
  }
  void refresh();
}

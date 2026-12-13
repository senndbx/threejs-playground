import { invoke, isTauri } from "@tauri-apps/api/core";

/** Where scene files go. Same interface whether we run in the Tauri window or a plain browser. */
export interface SceneStore {
  /** Human-readable description of where scenes are stored. */
  location: string;
  save(name: string, json: string): Promise<string>;
  load(name: string): Promise<string>;
  list(): Promise<string[]>;
}

export const NAME_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

/**
 * In the desktop app: Rust commands (src-tauri/src/lib.rs) write real files.
 * `invoke(name, args)` sends a message to Rust and returns a Promise of the result.
 * Argument keys must match the Rust parameter names.
 */
const tauriStore: SceneStore = {
  location: "app data folder (Rust)",
  save: (name, json) => invoke<string>("save_scene", { name, json }),
  load: (name) => invoke<string>("load_scene", { name }),
  list: () => invoke<string[]>("list_scenes"),
};

/** In a normal browser there's no file system access: fall back to localStorage. */
const PREFIX = "playground-scene:";
const browserStore: SceneStore = {
  location: "browser localStorage",
  async save(name, json) {
    localStorage.setItem(PREFIX + name, json);
    return `localStorage["${PREFIX}${name}"]`;
  },
  async load(name) {
    const json = localStorage.getItem(PREFIX + name);
    if (json === null) throw new Error(`no saved scene "${name}"`);
    return json;
  },
  async list() {
    return Object.keys(localStorage).filter((k) => k.startsWith(PREFIX)).map((k) => k.slice(PREFIX.length)).sort();
  },
};

export const sceneStore: SceneStore = isTauri() ? tauriStore : browserStore;

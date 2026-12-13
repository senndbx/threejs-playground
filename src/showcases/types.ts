import type GUI from "lil-gui";
import type { Engine } from "../engine/Engine";

export interface ShowcaseContext {
  engine: Engine;
  /** A folder of the debug panel reserved for this showcase's own controls. */
  gui: GUI;
  /** Replace the bottom-left hint text (e.g. to show gamepad vs keyboard prompts). */
  setHint(text: string): void;
}

/**
 * One self-contained demo. `setup` builds it on an empty engine; anything registered through
 * the engine (entities, onUpdate, onClick, addCleanup) is torn down automatically on switch.
 */
export interface Showcase {
  id: string;
  title: string;
  /** One-line controls hint shown bottom-left. */
  hint: string;
  setup(ctx: ShowcaseContext): void;
}

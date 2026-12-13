import GUI from "lil-gui";
import Stats from "stats-gl";
import type { Engine } from "./Engine";
import { TONE_MAPPINGS } from "./Visuals";

/**
 * Developer overlay: lil-gui panel (top right) + stats-gl perf graphs (top left).
 * Press H to hide/show both.
 */
export class Debug {
  readonly gui = new GUI({ title: "Playground" });
  readonly stats = new Stats({ trackGPU: true });
  private showcaseFolder: GUI | null = null;
  private showcasePicker: GUI;

  constructor(private readonly engine: Engine) {
    document.body.appendChild(this.stats.dom);
    void this.stats.init(engine.renderer); // patches renderer.render() to time CPU + GPU
    engine.onAfterRender(() => this.stats.update());

    this.showcasePicker = this.gui.addFolder("Showcase");
    this.addPhysicsFolder();
    this.addLightingFolder();
    this.addInputFolder();

    let visible = true;
    window.addEventListener("keydown", (e) => {
      if (e.key.toLowerCase() !== "h" || e.target instanceof HTMLInputElement) return;
      visible = !visible;
      this.gui.show(visible);
      this.stats.dom.style.display = visible ? "" : "none";
    });
  }

  /**
   * Dropdown to switch showcases, plus a button to restart the current one.
   * Returns a function that updates the dropdown when something else switches showcase.
   */
  setShowcases(options: Record<string, string>, current: string, load: (id: string) => void) {
    const state = { showcase: current, restart: () => load(state.showcase) };
    const picker = this.showcasePicker.add(state, "showcase", options).name("Active").onChange(load);
    this.showcasePicker.add(state, "restart").name("Restart");
    return (id: string) => {
      state.showcase = id;
      picker.updateDisplay();
    };
  }

  /** A fresh folder for the active showcase's own controls (the previous one is destroyed). */
  createShowcaseFolder(title: string) {
    this.showcaseFolder?.destroy();
    this.showcaseFolder = this.gui.addFolder(title);
    return this.showcaseFolder;
  }

  private addPhysicsFolder() {
    const { engine } = this;
    const f = this.gui.addFolder("Physics");
    f.add(engine.physics, "gravity", -30, 10, 0.1).name("Gravity Y");
    f.add(engine, "timeScale", 0, 2, 0.05).name("Time scale");
    f.add(engine, "paused").name("Paused");
    f.add({ step: () => engine.step() }, "step").name("Step once");
    f.add(engine, "showColliders").name("Collider wireframes").listen();
    // Getters + listen() = read-only live values.
    const info = {
      get bodies() {
        return engine.physics.bodyCount;
      },
      get entities() {
        return engine.entityCount;
      },
    };
    f.add(info, "bodies").name("Rigid bodies").listen().disable();
    f.add(info, "entities").name("Entities").listen().disable();
  }

  private addInputFolder() {
    const { input } = this.engine;
    const f = this.gui.addFolder("Input").close();
    f.add(input.settings, "mouseSensitivity", 0.0005, 0.01, 0.0001).name("Mouse sensitivity");
    f.add(input.settings, "stickLookSpeed", 0.5, 8, 0.1).name("Stick look speed");
    f.add(input.settings, "invertY").name("Invert Y");
    f.add(input.settings, "deadzone", 0, 0.5, 0.01).name("Stick deadzone");
    const info = {
      get device() {
        return input.lastDevice;
      },
      get gamepad() {
        return input.gamepad ? input.gamepad.id.slice(0, 40) : "none (press a button)";
      },
    };
    f.add(info, "device").name("Last device").listen().disable();
    f.add(info, "gamepad").name("Gamepad").listen().disable();
  }

  private addLightingFolder() {
    const { visuals, sun } = this.engine;
    const s = visuals.settings;
    const env = () => visuals.applyEnvironment(); // rebuilds the environment map: only on change
    const cheap = () => visuals.applyRenderSettings();

    const f = this.gui.addFolder("Lighting & Sky").close();
    f.add(s, "sunElevation", -10, 90, 0.5).name("Sun elevation°").onFinishChange(env).listen();
    f.add(s, "sunAzimuth", 0, 360, 1).name("Sun azimuth°").onFinishChange(env);
    f.add(s, "environment", ["sky", "room", "none"]).name("Environment").onChange(env);
    f.add(s, "environmentIntensity", 0, 3, 0.05).name("Env intensity").onChange(cheap);
    f.add(s, "skyBackground").name("Sky as background").onChange(env);
    f.addColor(visuals, "backgroundColor").name("Background color");
    f.add(sun, "castShadow").name("Shadows");

    const p = this.gui.addFolder("Post-processing").close();
    p.add(s, "postProcessing").name("Enabled");
    p.add(s, "toneMapping", Object.keys(TONE_MAPPINGS)).name("Tone mapping").onChange(cheap);
    p.add(s, "exposure", 0, 3, 0.05).name("Exposure").onChange(cheap);
    p.add(s, "bloom").name("Bloom").onChange(cheap);
    p.add(s, "bloomStrength", 0, 3, 0.05).name("Bloom strength").onChange(cheap);
    p.add(s, "bloomRadius", 0, 1, 0.05).name("Bloom radius").onChange(cheap);
    p.add(s, "bloomThreshold", 0, 4, 0.05).name("Bloom threshold").onChange(cheap);
    p.add(s, "ambientOcclusion").name("Ambient occlusion (GTAO)").onChange(cheap);
  }
}

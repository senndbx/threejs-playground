import * as THREE from "three";
import { PAD } from "../engine/Input";
import { RAPIER } from "../engine/PhysicsWorld";
import { addBody, addBox, addGround, addSphere } from "../engine/spawn";
import type { Showcase } from "./types";

const BUTTON_LABELS: [number, string][] = [
  [PAD.south, "✕"], [PAD.east, "○"], [PAD.west, "□"], [PAD.north, "△"],
  [PAD.l1, "L1"], [PAD.r1, "R1"], [PAD.l2, "L2"], [PAD.r2, "R2"],
  [PAD.select, "Create"], [PAD.start, "Options"], [PAD.l3, "L3"], [PAD.r3, "R3"],
  [PAD.up, "↑"], [PAD.down, "↓"], [PAD.left, "←"], [PAD.right, "→"],
  [PAD.home, "PS"], [PAD.touchpad, "Pad"],
];

const CSS = `
.pad-tester { position: fixed; top: 64px; left: 12px; width: 330px; padding: 10px 12px;
  background: rgba(10,12,16,.82); border-radius: 8px; color: #ddd; font: 12px system-ui, sans-serif; }
.pad-tester h3 { margin: 0 0 8px; font-size: 12px; font-weight: 600; color: #fff; }
.pad-tester .muted { color: #888; }
.pt-sticks { display: flex; gap: 14px; justify-content: center; margin: 6px 0; }
.pt-sticks figure { margin: 0; text-align: center; }
.pt-trig { display: grid; grid-template-columns: 24px 1fr 38px; gap: 6px; align-items: center; margin: 3px 0; }
.pt-bar { height: 8px; background: #2a2e36; border-radius: 4px; overflow: hidden; }
.pt-bar > div { height: 100%; width: 0; background: #4fa3ff; }
.pt-buttons { display: grid; grid-template-columns: repeat(6, 1fr); gap: 4px; margin-top: 8px; }
.pt-buttons span { text-align: center; padding: 4px 0; border-radius: 4px; background: #2a2e36; transition: background .05s; }
.pt-buttons span.on { background: #4fa3ff; color: #000; }
.pt-axes { margin-top: 8px; font-family: ui-monospace, monospace; color: #aaa; }
`;

function stickSvg(id: string) {
  return `<figure><svg width="96" height="96" viewBox="-50 -50 100 100">
    <circle r="45" fill="#1c1f26" stroke="#3a3f4b"/>
    <circle id="${id}-dz" r="7" fill="none" stroke="#666" stroke-dasharray="3 3"/>
    <circle id="${id}-raw" r="4" fill="#777"/>
    <circle id="${id}-out" r="6" fill="#4fa3ff"/>
  </svg><figcaption class="muted">${id === "ls" ? "Left" : "Right"} stick</figcaption></figure>`;
}

export const gamepadTester: Showcase = {
  id: "gamepad",
  title: "Gamepad Tester",
  hint: "Connect a controller and press any button · Left stick / WASD rolls the ball · ✕ / Space jumps · R2 boosts",

  setup({ engine, gui, setHint }) {
    const { input } = engine;
    engine.lookAt([0, 6, 10], [0, 0.5, 0]);
    addGround(engine, 60);

    // Some things to bump into (impacts trigger rumble).
    addBody(engine, { kind: "box", size: [6, 0.3, 4] }, { position: [8, 0.9, 0], rotation: [0, 0, 0.3], type: "fixed", color: 0x4a5160 });
    for (let i = 0; i < 12; i++) addBox(engine, { position: [-6 + (i % 3) * 0.9, 0.4 + Math.floor(i / 3) * 0.8, -4], size: 0.78 });

    // ---------- The rolling ball ----------
    const radius = 0.5;
    const ball = addSphere(engine, { position: [0, radius, 0], radius, color: 0x4fa3ff, friction: 1.2, angularDamping: 0.3 });
    const body = ball.body!;
    const params = { acceleration: 14, boost: 2.5, jumpSpeed: 6, impactRumble: true, rumbleMs: 250 };
    let jumpRequested = false;
    const prevVel = new THREE.Vector3();
    const down = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });

    engine.onUpdate(() => {
      if (input.jump.pressed) jumpRequested = true;
      // Keep the orbit camera centered on the ball: move target and camera by the same offset.
      const offset = ball.object.position.clone().sub(engine.controls.target);
      engine.controls.target.add(offset);
      engine.camera.position.add(offset);
    });

    engine.onFixedUpdate((dt) => {
      // A sudden velocity change since our last push means we hit something: rumble proportionally.
      // Measured before we add this step's own impulses, so jumping/accelerating doesn't count.
      const vel = new THREE.Vector3().copy(body.linvel());
      const jolt = vel.distanceTo(prevVel);
      if (params.impactRumble && jolt > 2.5) input.rumble(Math.min(1, jolt / 10), Math.min(1, jolt / 6), 120);

      // Camera-relative direction: "forward" on the stick means "away from the camera".
      const forward = new THREE.Vector3();
      engine.camera.getWorldDirection(forward);
      forward.y = 0;
      forward.normalize();
      const right = new THREE.Vector3().crossVectors(forward, THREE.Object3D.DEFAULT_UP);
      const dir = right.multiplyScalar(input.move.x).addScaledVector(forward, input.move.y);

      const accel = params.acceleration * (1 + input.triggers.right * (params.boost - 1)); // R2 is analog
      body.applyImpulse(dir.multiplyScalar(accel * body.mass() * dt), true); // impulse = mass × Δvelocity

      if (jumpRequested) {
        jumpRequested = false;
        const t = body.translation();
        down.origin = { x: t.x, y: t.y, z: t.z };
        const onGround = engine.physics.world.castRay(down, radius + 0.1, true, undefined, undefined, undefined, body);
        if (onGround) body.setLinvel({ ...body.linvel(), y: params.jumpSpeed }, true);
      }
      prevVel.copy(body.linvel()); // impulses change velocity immediately
    });

    // ---------- Overlay ----------
    const style = document.createElement("style");
    style.textContent = CSS;
    const panel = document.createElement("div");
    panel.className = "pad-tester";
    panel.innerHTML = `
      <h3 id="pt-name">No gamepad</h3>
      <div class="muted" id="pt-meta">Browsers hide controllers until you press a button.</div>
      <div class="pt-sticks">${stickSvg("ls")}${stickSvg("rs")}</div>
      <div class="pt-trig"><span>L2</span><div class="pt-bar"><div id="pt-l2"></div></div><span id="pt-l2v">0.00</span></div>
      <div class="pt-trig"><span>R2</span><div class="pt-bar"><div id="pt-r2"></div></div><span id="pt-r2v">0.00</span></div>
      <div class="pt-buttons">${BUTTON_LABELS.map(([i, label]) => `<span data-i="${i}">${label}</span>`).join("")}</div>
      <div class="pt-axes" id="pt-axes"></div>`;
    document.head.appendChild(style);
    document.body.appendChild(panel);
    engine.addCleanup(() => {
      panel.remove();
      style.remove();
    });

    const $ = (id: string) => panel.querySelector<HTMLElement>(`#${id}`)!;
    const svg = (id: string) => panel.querySelector<SVGCircleElement>(`#${id}`)!;
    const chips = [...panel.querySelectorAll<HTMLElement>(".pt-buttons span")];
    const drawStick = (id: string, rawX: number, rawY: number) => {
      const out = input.applyDeadzone(rawX, rawY);
      svg(`${id}-dz`).setAttribute("r", String(input.settings.deadzone * 45));
      svg(`${id}-raw`).setAttribute("cx", String(rawX * 45));
      svg(`${id}-raw`).setAttribute("cy", String(rawY * 45));
      svg(`${id}-out`).setAttribute("cx", String(out.x * 45));
      svg(`${id}-out`).setAttribute("cy", String(out.y * 45));
    };

    let lastDevice = input.lastDevice;
    engine.onUpdate(() => {
      const pad = input.gamepad;
      if (input.lastDevice !== lastDevice) {
        lastDevice = input.lastDevice;
        setHint(lastDevice === "gamepad"
          ? "Left stick rolls · ✕ jumps · R2 boosts (analog) · Right stick / drag orbits"
          : "WASD rolls · Space jumps · Drag to orbit · Scroll to zoom");
      }
      if (!pad) return;
      $("pt-name").textContent = pad.id;
      $("pt-meta").textContent = `mapping: "${pad.mapping || "none"}" · ${pad.buttons.length} buttons · ${pad.axes.length} axes · rumble: ${pad.vibrationActuator ? "yes" : "no"}`;
      // SVG y grows downward, same as raw stick Y, so no flip here.
      drawStick("ls", pad.axes[0] ?? 0, pad.axes[1] ?? 0);
      drawStick("rs", pad.axes[2] ?? 0, pad.axes[3] ?? 0);
      for (const [side, i] of [["l2", PAD.l2], ["r2", PAD.r2]] as const) {
        const v = pad.buttons[i]?.value ?? 0;
        $(`pt-${side}`).style.width = `${v * 100}%`;
        $(`pt-${side}v`).textContent = v.toFixed(2);
      }
      for (const chip of chips) chip.classList.toggle("on", pad.buttons[Number(chip.dataset.i)]?.pressed ?? false);
      $("pt-axes").textContent = pad.axes.map((a, i) => `a${i} ${a >= 0 ? " " : ""}${a.toFixed(2)}`).join("  ");
    });

    // Right stick orbits the camera here too (OrbitControls only knows the mouse).
    engine.onUpdate(() => {
      if (input.lastDevice !== "gamepad" || input.look.lengthSq() === 0) return;
      const offset = engine.camera.position.clone().sub(engine.controls.target);
      const spherical = new THREE.Spherical().setFromVector3(offset);
      spherical.theta -= input.look.x;
      spherical.phi = THREE.MathUtils.clamp(spherical.phi - input.look.y, 0.2, Math.PI / 2 - 0.05);
      engine.camera.position.copy(engine.controls.target).add(offset.setFromSpherical(spherical));
    });

    // ---------- Panel ----------
    const rumble = gui.addFolder("Rumble test");
    rumble.add(params, "rumbleMs", 50, 2000, 10).name("Duration (ms)");
    rumble.add({ weak: () => input.rumble(0, 1, params.rumbleMs) }, "weak").name("Weak motor (high freq)");
    rumble.add({ strong: () => input.rumble(1, 0, params.rumbleMs) }, "strong").name("Strong motor (low freq)");
    rumble.add({ both: () => input.rumble(1, 1, params.rumbleMs) }, "both").name("Both");
    rumble.add(params, "impactRumble").name("Rumble on impacts");
    gui.add(params, "acceleration", 2, 40, 0.5).name("Ball acceleration");
    gui.add(params, "boost", 1, 5, 0.1).name("R2 boost ×");
    gui.add(params, "jumpSpeed", 1, 15, 0.5).name("Jump speed");
  },
};

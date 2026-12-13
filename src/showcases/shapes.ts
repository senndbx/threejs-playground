import { addBody, addGround, type Part, type Shape } from "../engine/spawn";
import { addShooter } from "./shooter";
import type { Showcase } from "./types";

const rand = (min: number, max: number) => min + Math.random() * (max - min);
const pick = <T>(items: T[]) => items[Math.floor(Math.random() * items.length)];

/**
 * Compound bodies: several colliders glued into one rigid body. Rapier computes the
 * combined mass and center of mass, so the hammer tumbles head-first like a real one.
 */
const compounds: Record<string, () => Part[]> = {
  dumbbell: () => [
    { shape: { kind: "capsule", radius: 0.07, length: 1.0 }, rotation: [0, 0, Math.PI / 2], color: 0x888888 },
    { shape: { kind: "sphere", radius: 0.25 }, offset: [-0.6, 0, 0] },
    { shape: { kind: "sphere", radius: 0.25 }, offset: [0.6, 0, 0] },
  ],
  table: () => {
    const leg = (x: number, z: number): Part => ({
      shape: { kind: "cylinder", radius: 0.05, height: 0.6 },
      offset: [x, -0.05, z],
      color: 0x5a3d2b,
    });
    return [
      { shape: { kind: "box", size: [1.2, 0.08, 0.8] }, offset: [0, 0.29, 0], color: 0x8b5e3c },
      leg(-0.5, -0.3), leg(0.5, -0.3), leg(-0.5, 0.3), leg(0.5, 0.3),
    ];
  },
  hammer: () => [
    { shape: { kind: "cylinder", radius: 0.05, height: 1.2 }, color: 0x8b5e3c },
    { shape: { kind: "box", size: [0.5, 0.2, 0.2] }, offset: [0, 0.65, 0], color: 0x777777 },
  ],
};

const primitives: Record<string, () => Shape> = {
  box: () => ({ kind: "box", size: [rand(0.4, 1), rand(0.4, 1), rand(0.4, 1)] }),
  sphere: () => ({ kind: "sphere", radius: rand(0.25, 0.5) }),
  capsule: () => ({ kind: "capsule", radius: rand(0.15, 0.3), length: rand(0.3, 0.8) }),
  cylinder: () => ({ kind: "cylinder", radius: rand(0.2, 0.45), height: rand(0.3, 1) }),
  cone: () => ({ kind: "cone", radius: rand(0.25, 0.45), height: rand(0.5, 1) }),
};

export const shapes: Showcase = {
  id: "shapes",
  title: "Shapes",
  hint: "Objects pour down the ramp · Click to shoot a ball · Toggle Physics → Collider wireframes",

  setup({ engine, gui }) {
    engine.lookAt([6, 9, 18], [0, 1, 0]);
    addGround(engine, 50);

    // Static scenery: a ramp and a few posts to bounce off.
    addBody(engine, { kind: "box", size: [10, 0.3, 5] }, {
      position: [-7, 2.4, 0], rotation: [0, 0, -0.45], type: "fixed", color: 0x4a5160,
    });
    for (const [x, z] of [[0, -1.5], [1.5, 1], [3.5, -0.5], [3, 2.5], [5.5, 1.2]]) {
      addBody(engine, { kind: "cylinder", radius: 0.25, height: 1.4 }, {
        position: [x, 0.7, z], type: "fixed", color: 0x6b7385,
      });
    }

    const params = {
      batch: 20,
      bounciness: 0.2,
      friction: 0.6,
      ...Object.fromEntries([...Object.keys(primitives), ...Object.keys(compounds)].map((k) => [k, true])),
    } as Record<string, number | boolean> & { batch: number; bounciness: number; friction: number };

    const drop = (count: number) => {
      const enabled = [...Object.keys(primitives), ...Object.keys(compounds)].filter((k) => params[k]);
      if (!enabled.length) return;
      for (let i = 0; i < count; i++) {
        const kind = pick(enabled);
        const parts = kind in primitives ? primitives[kind]() : compounds[kind]();
        addBody(engine, parts, {
          // Above the high end of the ramp, spread out vertically so they don't spawn overlapping.
          position: [rand(-11, -9), 7 + i * 1.3, rand(-1.8, 1.8)],
          rotation: [rand(0, Math.PI), rand(0, Math.PI), rand(0, Math.PI)],
          restitution: params.bounciness,
          friction: params.friction,
        });
      }
    };

    const types = gui.addFolder("Shapes to drop");
    for (const k of Object.keys(primitives)) types.add(params, k);
    for (const k of Object.keys(compounds)) types.add(params, k).name(`${k} (compound)`);
    gui.add(params, "batch", 1, 100, 1).name("Batch size");
    gui.add(params, "bounciness", 0, 1, 0.05).name("Bounciness");
    gui.add(params, "friction", 0, 2, 0.05).name("Friction");
    gui.add({ drop: () => drop(params.batch) }, "drop").name("Drop batch");
    addShooter(engine, gui);

    drop(params.batch);
  },
};

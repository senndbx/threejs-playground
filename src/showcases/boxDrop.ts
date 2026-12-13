import { addBox, addGround } from "../engine/spawn";
import type { Showcase } from "./types";

const rand = (min: number, max: number) => min + Math.random() * (max - min);

export const boxDrop: Showcase = {
  id: "box-drop",
  title: "Box Drop",
  hint: "Click to drop a box · Drag to orbit · Scroll to zoom · H hides panels",

  setup({ engine, gui }) {
    engine.lookAt([8, 7, 12], [0, 1, 0]);
    addGround(engine, 20);

    const params = { batch: 15, minSize: 0.4, maxSize: 1.1, bounciness: 0.3, spread: 4 };

    const drop = (count: number) => {
      for (let i = 0; i < count; i++) {
        addBox(engine, {
          position: [rand(-1, 1) * params.spread / 2, 4 + i * 0.9, rand(-1, 1) * params.spread / 2],
          size: rand(params.minSize, params.maxSize),
          rotation: [rand(0, Math.PI), rand(0, Math.PI), 0],
          restitution: params.bounciness,
        });
      }
    };

    gui.add(params, "batch", 1, 200, 1).name("Batch size");
    gui.add(params, "minSize", 0.1, 2, 0.05).name("Min size");
    gui.add(params, "maxSize", 0.1, 3, 0.05).name("Max size");
    gui.add(params, "bounciness", 0, 1, 0.05).name("Bounciness");
    gui.add(params, "spread", 0, 18, 0.5).name("Spread");
    gui.add({ drop: () => drop(params.batch) }, "drop").name("Drop batch");

    drop(params.batch);
    engine.onClick(() => drop(1));
  },
};

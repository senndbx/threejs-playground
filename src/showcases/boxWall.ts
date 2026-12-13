import * as THREE from "three";
import type { Entity } from "../engine/Entity";
import { addBox, addGround } from "../engine/spawn";
import { addShooter } from "./shooter";
import type { Showcase } from "./types";

export const boxWall: Showcase = {
  id: "box-wall",
  title: "Box Wall",
  hint: "Click to shoot a ball · Drag to orbit · Scroll to zoom · H hides panels",

  setup({ engine, gui }) {
    engine.lookAt([0, 4, 16], [0, 2, 0]);
    addGround(engine, 60);

    const params = { columns: 10, rows: 10 };
    const brick: THREE.Vector3Tuple = [1, 0.5, 0.5];
    let bricks: Entity[] = [];

    const build = () => {
      for (const b of bricks) engine.remove(b);
      bricks = [];
      for (let row = 0; row < params.rows; row++) {
        const offset = row % 2 ? brick[0] / 2 : 0; // stagger rows like real brickwork
        for (let col = 0; col < params.columns; col++) {
          const x = (col - (params.columns - 1) / 2) * brick[0] + offset;
          const y = brick[1] / 2 + row * brick[1] + 0.001; // tiny gap: no initial overlap
          const hue = 0.03 + Math.random() * 0.04;
          bricks.push(addBox(engine, {
            position: [x, y, 0],
            size: brick,
            color: new THREE.Color().setHSL(hue, 0.55, 0.45 + Math.random() * 0.1),
            friction: 0.8,
            restitution: 0,
          }));
        }
      }
    };

    gui.add(params, "columns", 2, 30, 1).name("Columns");
    gui.add(params, "rows", 1, 30, 1).name("Rows");
    gui.add({ build }, "build").name("Rebuild wall");
    addShooter(engine, gui);

    build();
  },
};

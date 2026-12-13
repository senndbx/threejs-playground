import * as THREE from "three";
import type { Entity } from "../engine/Entity";
import { addBox, addGround } from "../engine/spawn";
import type { Showcase } from "./types";

export const boxWall: Showcase = {
  id: "box-wall",
  title: "Box Wall",
  hint: "Click to shoot · Drag to orbit · Scroll to zoom · H hides panels",

  setup({ engine, gui }) {
    engine.lookAt([0, 4, 16], [0, 2, 0]);
    addGround(engine, 60);

    const params = { columns: 10, rows: 10, speed: 35, projectileSize: 0.7, projectileMass: 4 };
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

    // Shoot from the camera through the clicked pixel.
    const raycaster = new THREE.Raycaster();
    engine.onClick((_event, ndc) => {
      raycaster.setFromCamera(ndc, engine.camera);
      const dir = raycaster.ray.direction;
      const start = engine.camera.position.clone().addScaledVector(dir, 1.5);
      const size = params.projectileSize;
      addBox(engine, {
        position: start.toArray(),
        size,
        color: 0xffffff,
        velocity: dir.clone().multiplyScalar(params.speed).toArray(),
        density: params.projectileMass / size ** 3, // density = mass / volume
        ccd: true, // fast + small: would otherwise pass through bricks between steps
      });
    });

    gui.add(params, "columns", 2, 30, 1).name("Columns");
    gui.add(params, "rows", 1, 30, 1).name("Rows");
    gui.add({ build }, "build").name("Rebuild wall");
    gui.add(params, "speed", 5, 120, 1).name("Shot speed");
    gui.add(params, "projectileSize", 0.2, 2, 0.05).name("Shot size");
    gui.add(params, "projectileMass", 0.5, 50, 0.5).name("Shot mass");

    build();
  },
};

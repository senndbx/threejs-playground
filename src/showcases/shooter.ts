import * as THREE from "three";
import type GUI from "lil-gui";
import type { Engine } from "../engine/Engine";
import { addSphere } from "../engine/spawn";

/** Click anywhere to fire a ball from the camera through that pixel. Adds a "Shooter" panel folder. */
export function addShooter(engine: Engine, gui: GUI, defaults: Partial<{ speed: number; radius: number; mass: number }> = {}) {
  const params = { speed: 35, radius: 0.35, mass: 4, ...defaults };
  const raycaster = new THREE.Raycaster();

  engine.onClick((_event, ndc) => {
    raycaster.setFromCamera(ndc, engine.camera);
    const dir = raycaster.ray.direction;
    const start = engine.camera.position.clone().addScaledVector(dir, 1.5);
    const volume = (4 / 3) * Math.PI * params.radius ** 3;
    addSphere(engine, {
      position: start.toArray(),
      radius: params.radius,
      color: 0xf2f2f2,
      velocity: dir.clone().multiplyScalar(params.speed).toArray(),
      density: params.mass / volume, // density = mass / volume
      restitution: 0.3,
      ccd: true, // fast + small: would otherwise pass through thin objects between steps
    });
  });

  const f = gui.addFolder("Shooter");
  f.add(params, "speed", 5, 120, 1).name("Speed");
  f.add(params, "radius", 0.1, 1.5, 0.05).name("Ball radius");
  f.add(params, "mass", 0.5, 100, 0.5).name("Ball mass");
}

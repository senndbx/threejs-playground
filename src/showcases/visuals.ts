import * as THREE from "three";
import type { Entity } from "../engine/Entity";
import { addModel, addModelInstance, loadModel, type ColliderMode } from "../engine/models";
import { addBody, addGround, addSphere } from "../engine/spawn";
import { addShooter } from "./shooter";
import type { Showcase } from "./types";

const rand = (min: number, max: number) => min + Math.random() * (max - min);
const MODELS = "/models"; // files in public/ are served from the site root

export const visuals: Showcase = {
  id: "visuals",
  title: "Visuals & Models",
  hint: "Glowing things bloom · Try Sunset / Night · Halfpipe collider: trimesh vs convex hull · Click to shoot",

  setup({ engine, gui }) {
    engine.lookAt([16, 9, 16], [0, 1.5, -2]);
    addGround(engine, 80, 0x5d6470);
    const { visuals } = engine;

    // ---------- Halfpipe: a concave model, where the collider choice really matters ----------
    const params = { halfpipeCollider: "trimesh" as ColliderMode, balls: 12 };
    let halfpipe: Entity | null = null;
    const buildHalfpipe = async () => {
      if (halfpipe) engine.remove(halfpipe);
      halfpipe = await addModel(engine, `${MODELS}/halfpipe.glb`, {
        position: [0, 0, -2], type: "fixed", collider: params.halfpipeCollider, friction: 0.4,
      });
    };
    const dropBalls = () => {
      for (let i = 0; i < params.balls; i++) {
        const side = i % 2 ? 1 : -1;
        addSphere(engine, {
          position: [side * 2.5, 5 + i * 0.4, -2 + rand(-3, 3)],
          radius: rand(0.2, 0.35),
          color: new THREE.Color().setHSL(rand(0, 1), 0.7, 0.55),
          restitution: 0.3,
          friction: 0.3,
        });
      }
    };
    void buildHalfpipe().then(() => !engine.signal.aborted && dropBalls());

    // ---------- Static scenery from .glb files ----------
    for (let i = 0; i < 9; i++) {
      const angle = (i / 9) * Math.PI * 2 + rand(-0.2, 0.2);
      const r = rand(15, 20);
      void addModel(engine, `${MODELS}/tree.glb`, {
        position: [Math.cos(angle) * r, 0, Math.sin(angle) * r],
        rotation: [0, rand(0, Math.PI * 2), 0],
        scale: rand(0.9, 1.8),
        type: "fixed",
        collider: "convexHull", // one hull per mesh: the trunk and each cone layer
      });
    }
    for (const [x, z] of [[-6, 4], [6, 4], [-6, -8], [6, -8]]) {
      void addModel(engine, `${MODELS}/lamp.glb`, { position: [x, 0, z], type: "fixed", collider: "convexHull" });
    }

    // A neon ring: pure visuals, no physics body.
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(1.6, 0.08, 16, 96),
      new THREE.MeshStandardMaterial({ color: 0xff3df2, emissive: 0xff3df2, emissiveIntensity: 5 }),
    );
    ring.position.set(9, 2.6, -9);
    ring.rotation.y = -0.6;
    engine.root.add(ring);

    // ---------- PBR material grid: metalness (rows) × roughness (columns) ----------
    // Shiny metals mostly *reflect the environment*: that's why sky/room changes them so much.
    for (let row = 0; row < 5; row++) {
      for (let col = 0; col < 5; col++) {
        const sphere = addSphere(engine, {
          position: [-12, 0.6 + row * 1.0, -4 + col * 1.0], radius: 0.4, type: "fixed", color: 0xd9d9d9,
        });
        sphere.object.traverse((o) => {
          if (o instanceof THREE.Mesh) Object.assign(o.material, { metalness: row / 4, roughness: col / 4 });
        });
      }
    }

    // ---------- Dynamic models ----------
    const drop = (name: string, count: number, scale: [number, number]) => {
      for (let i = 0; i < count; i++) {
        void addModel(engine, `${MODELS}/${name}.glb`, {
          position: [rand(4, 10), 3 + i * 0.8, rand(-2, 6)],
          rotation: [rand(0, 3), rand(0, 3), rand(0, 3)],
          scale: rand(...scale),
          density: 2.5,
        });
      }
    };
    drop("rock", 10, [0.6, 1.4]);
    drop("crystal", 6, [0.8, 1.3]);

    // ---------- Your own model ----------
    // A file picked from disk gets a temporary blob: URL that the loader can fetch like any other.
    const picker = document.createElement("input");
    picker.type = "file";
    picker.accept = ".glb,.gltf";
    picker.onchange = async () => {
      const file = picker.files?.[0];
      if (!file) return;
      const url = URL.createObjectURL(file);
      try {
        const model = await loadModel(url);
        if (engine.signal.aborted) return;
        // Models come in any size: scale so the largest side is ~2 m.
        const size = new THREE.Box3().setFromObject(model).getSize(new THREE.Vector3());
        addModelInstance(engine, model, { position: [6, 8, 2], scale: 2 / Math.max(size.x, size.y, size.z, 1e-3) });
      } catch (err) {
        alert(`Couldn't load ${file.name}: ${err}`);
      } finally {
        URL.revokeObjectURL(url);
        picker.value = "";
      }
    };

    // ---------- Panel ----------
    const time = (elevation: number) => () => {
      visuals.settings.sunElevation = elevation;
      visuals.applyEnvironment();
    };
    gui.add({ day: time(45) }, "day").name("☀ Day");
    gui.add({ sunset: time(3) }, "sunset").name("🌇 Sunset");
    gui.add({ night: time(-8) }, "night").name("🌙 Night");
    gui.add(params, "halfpipeCollider", ["trimesh", "convexHull", "box"]).name("Halfpipe collider").onChange(() => void buildHalfpipe());
    gui.add(params, "balls", 1, 40, 1).name("Balls per drop");
    gui.add({ dropBalls }, "dropBalls").name("Drop balls in halfpipe");
    gui.add({ rocks: () => drop("rock", 8, [0.6, 1.4]) }, "rocks").name("Drop rocks");
    gui.add({ crystals: () => drop("crystal", 6, [0.8, 1.3]) }, "crystals").name("Drop glowing crystals");
    gui.add({ load: () => picker.click() }, "load").name("Load .glb from disk…");
    addShooter(engine, gui);

    // Low walls across the halfpipe's open ends, so balls don't roll out of it.
    for (const z of [-6.3, 2.3]) {
      addBody(engine, { kind: "box", size: [7, 1, 0.3] }, { position: [0, 0.5, z], type: "fixed", color: 0x4a5160 });
    }
  },
};

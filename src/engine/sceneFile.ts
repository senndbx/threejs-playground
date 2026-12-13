import * as THREE from "three";
import type { Engine } from "./Engine";
import type { Entity } from "./Entity";
import { addModel, type ColliderMode } from "./models";
import { addBody, type SpawnSpec, type Vec3 } from "./spawn";
import type { Visuals } from "./Visuals";

/**
 * A saved scene: which showcase it came from, plus every saveable dynamic object with its
 * recipe (spec) and exact physics state. The showcase's fixed scenery is rebuilt by the
 * showcase itself, so it isn't stored.
 *
 * Not saved: bodies held by joints (chains, ragdolls, doors): they come back as the showcase
 * builds them. Saving joints too would mean recording each joint's spec as well.
 */
export interface SceneFile {
  format: "threejs-playground-scene";
  version: 1;
  showcase: string;
  savedAt: string;
  gravity: number;
  visuals: Pick<Visuals["settings"], "sunElevation" | "sunAzimuth" | "environment">;
  entities: SavedEntity[];
}

interface SavedEntity {
  spec: SpawnSpec;
  position: Vec3;
  rotation: [number, number, number, number]; // quaternion x, y, z, w
  linvel: Vec3;
  angvel: Vec3;
  sleeping: boolean;
}

const vec = (v: { x: number; y: number; z: number }): Vec3 => [v.x, v.y, v.z];

function isJointed(engine: Engine, entity: Entity) {
  let jointed = false;
  engine.physics.world.impulseJoints.forEachJointHandleAttachedToRigidBody(entity.body!.handle, () => (jointed = true));
  return jointed;
}

/** Entities a scene file can recreate: dynamic, with a spec, not attached to a joint. */
function saveable(engine: Engine) {
  return [...engine.allEntities].filter((e) => e.spec && e.body?.isDynamic() && !isJointed(engine, e));
}

export function serializeScene(engine: Engine, showcase: string): SceneFile {
  const { sunElevation, sunAzimuth, environment } = engine.visuals.settings;
  return {
    format: "threejs-playground-scene",
    version: 1,
    showcase,
    savedAt: new Date().toISOString(),
    gravity: engine.physics.gravity,
    visuals: { sunElevation, sunAzimuth, environment },
    entities: saveable(engine).map((e) => {
      const b = e.body!;
      const r = b.rotation();
      return {
        spec: e.spec!,
        position: vec(b.translation()),
        rotation: [r.x, r.y, r.z, r.w],
        linvel: vec(b.linvel()),
        angvel: vec(b.angvel()),
        sleeping: b.isSleeping(),
      };
    }),
  };
}

export function parseScene(json: string): SceneFile {
  const data = JSON.parse(json);
  if (data?.format !== "threejs-playground-scene" || data.version !== 1 || !Array.isArray(data.entities)) {
    throw new Error("not a threejs-playground scene file (or an unsupported version)");
  }
  return data as SceneFile;
}

/**
 * Put a saved scene's objects into the current showcase (call right after loading the
 * showcase the file came from). Returns how many objects were restored.
 */
export async function applyScene(engine: Engine, file: SceneFile): Promise<number> {
  const signal = engine.signal;
  // Let the showcase's own async spawns land first, then replace them. Twice, with a tick in
  // between, because code like `load().then(spawnMore)` only starts once the load has finished.
  await engine.whenIdle();
  await new Promise((resolve) => setTimeout(resolve, 0));
  await engine.whenIdle();
  if (signal.aborted) return 0;

  for (const e of saveable(engine)) engine.remove(e);
  engine.physics.gravity = file.gravity;
  Object.assign(engine.visuals.settings, file.visuals);
  engine.visuals.applyEnvironment();

  const spawned = await Promise.all(file.entities.map(async (saved) => {
    const spec = saved.spec;
    const entity = spec.type === "body"
      ? addBody(engine, spec.parts, spec.options)
      : await addModel(engine, spec.url, { ...spec.options, collider: spec.options.collider as ColliderMode | undefined });
    if (!entity?.body) return 0;
    const b = entity.body;
    b.setTranslation({ x: saved.position[0], y: saved.position[1], z: saved.position[2] }, false);
    b.setRotation(new THREE.Quaternion(...saved.rotation), false);
    b.setLinvel({ x: saved.linvel[0], y: saved.linvel[1], z: saved.linvel[2] }, false);
    b.setAngvel({ x: saved.angvel[0], y: saved.angvel[1], z: saved.angvel[2] }, false);
    if (saved.sleeping) b.sleep();
    else b.wakeUp();
    entity.snap();
    return 1;
  }));
  return spawned.reduce<number>((sum, n) => sum + n, 0);
}

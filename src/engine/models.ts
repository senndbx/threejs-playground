import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import type { Engine } from "./Engine";
import { Entity } from "./Entity";
import { RAPIER } from "./PhysicsWorld";
import { createBody, withSurface, type BodyOptions } from "./spawn";

/**
 * How to turn a model's meshes into collision shapes:
 * - box:        one bounding box around everything. Cheapest, crude.
 * - convexHull: per mesh, the tightest "shrink-wrap" with no dents. Good for dynamic objects.
 * - trimesh:    the exact triangles. Handles hollows/arches/tunnels, but only for fixed or
 *               kinematic bodies: triangle soups have no volume, so they can't have mass.
 */
export type ColliderMode = "box" | "convexHull" | "trimesh";

export interface ModelOptions extends Omit<BodyOptions, "color"> {
  /** Uniform scale. Baked into the collider too: Rapier colliders can't be scaled afterwards. */
  scale?: number;
  /** Default: convexHull for dynamic bodies, trimesh for fixed/kinematic. */
  collider?: ColliderMode;
}

const loader = new GLTFLoader();
const cache = new Map<string, Promise<THREE.Group>>();

/**
 * Load a .glb/.gltf once and hand out copies. Copies share geometry and materials
 * (cheap: the GPU stores the triangles once, however many trees you place).
 */
export function loadModel(url: string): Promise<THREE.Group> {
  let scene = cache.get(url);
  if (!scene) {
    scene = loader.loadAsync(url).then((gltf) => gltf.scene);
    cache.set(url, scene);
    scene.catch(() => cache.delete(url)); // allow a retry after a failed download
  }
  return scene.then((s) => s.clone(true));
}

/**
 * Load a model and give it a rigid body with colliders built from its meshes.
 * Resolves to null if the showcase was switched away while it was loading.
 */
export async function addModel(engine: Engine, url: string, opts: ModelOptions): Promise<Entity | null> {
  const signal = engine.signal;
  const model = await engine.track(loadModel(url));
  if (signal.aborted) return null;
  const entity = addModelInstance(engine, model, opts);
  if (!url.startsWith("blob:")) entity.spec = { type: "model", url, options: opts }; // blob: URLs die with the page
  return entity;
}

/** Same as addModel, for a model you already have in memory. */
export function addModelInstance(engine: Engine, model: THREE.Object3D, opts: ModelOptions): Entity {
  const type = opts.type ?? "dynamic";
  let mode = opts.collider ?? (type === "dynamic" ? "convexHull" : "trimesh");
  if (mode === "trimesh" && type === "dynamic") {
    console.warn("trimesh colliders can't be dynamic (no volume → no mass); using convexHull instead");
    mode = "convexHull";
  }

  // Bake transforms relative to the model's own origin: scale here, position/rotation come from the body.
  model.position.set(0, 0, 0);
  model.quaternion.identity();
  model.scale.setScalar(opts.scale ?? 1);
  model.updateMatrixWorld(true);

  const meshes: THREE.Mesh[] = [];
  model.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.castShadow = o.receiveShadow = true;
      meshes.push(o);
    }
  });

  const body = createBody(engine, opts);
  const world = engine.physics.world;
  const add = (desc: RAPIER.ColliderDesc | null) => desc && world.createCollider(withSurface(desc, opts), body);

  if (mode === "box") {
    const box = new THREE.Box3().setFromObject(model);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    add(RAPIER.ColliderDesc.cuboid(size.x / 2, size.y / 2, size.z / 2).setTranslation(center.x, center.y, center.z));
  } else {
    for (const mesh of meshes) {
      const vertices = bakedVertices(mesh);
      if (mode === "convexHull") {
        add(RAPIER.ColliderDesc.convexHull(vertices)); // null if the points are flat/degenerate
      } else {
        const index = mesh.geometry.index;
        const indices = index ? new Uint32Array(index.array) : Uint32Array.from({ length: vertices.length / 3 }, (_, i) => i);
        add(RAPIER.ColliderDesc.trimesh(vertices, indices));
      }
    }
  }

  return engine.add(new Entity(model, body));
}

/** A mesh's vertex positions with its transform (relative to the model root, incl. scale) applied. */
function bakedVertices(mesh: THREE.Mesh): Float32Array {
  const positions = mesh.geometry.getAttribute("position");
  const out = new Float32Array(positions.count * 3);
  const v = new THREE.Vector3();
  for (let i = 0; i < positions.count; i++) {
    v.fromBufferAttribute(positions, i).applyMatrix4(mesh.matrixWorld);
    out.set([v.x, v.y, v.z], i * 3);
  }
  return out;
}

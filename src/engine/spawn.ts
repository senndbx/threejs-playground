import * as THREE from "three";
import type { Engine } from "./Engine";
import { Entity } from "./Entity";
import { RAPIER } from "./PhysicsWorld";

export type Vec3 = THREE.Vector3Tuple;

export function randomColor() {
  return new THREE.Color().setHSL(Math.random(), 0.6, 0.55);
}

/**
 * A primitive shape. Each one becomes both a Three.js geometry (what you see)
 * and a Rapier collider (what collides). Sizes are full sizes, not half sizes.
 * Capsules, cylinders and cones stand along the Y axis in both libraries.
 */
export type Shape =
  | { kind: "box"; size: Vec3 }
  | { kind: "sphere"; radius: number }
  /** `length` is the straight middle part; total height = length + 2 * radius. */
  | { kind: "capsule"; radius: number; length: number }
  | { kind: "cylinder"; radius: number; height: number }
  | { kind: "cone"; radius: number; height: number };

/** One piece of a (possibly compound) body, placed relative to the body's origin. */
export interface Part {
  shape: Shape;
  offset?: Vec3;
  rotation?: Vec3; // Euler radians
  color?: THREE.ColorRepresentation;
}

/** A recipe for an entity: everything needed to spawn it again (position/rotation get overridden). */
export type SpawnSpec =
  | { type: "body"; parts: Part[]; options: BodyOptions }
  | { type: "model"; url: string; options: Omit<BodyOptions, "color"> & { scale?: number; collider?: string } };

export interface BodyOptions {
  position: Vec3;
  rotation?: Vec3; // Euler radians
  /** dynamic = moved by physics, fixed = never moves, kinematic = moved only by your code. */
  type?: "dynamic" | "fixed" | "kinematic";
  /** Default color for parts that don't set their own. */
  color?: THREE.ColorRepresentation;
  /** 0 = no bounce, 1 = perfectly bouncy. */
  restitution?: number;
  friction?: number;
  /** Mass = density × volume, summed over all parts. */
  density?: number;
  velocity?: Vec3;
  angularVelocity?: Vec3;
  /** Slows movement/spin over time, like air resistance. */
  linearDamping?: number;
  angularDamping?: number;
  /** Continuous collision detection: stops fast objects tunnelling through thin ones. */
  ccd?: boolean;
}

const quat = (euler: Vec3 = [0, 0, 0]) => new THREE.Quaternion().setFromEuler(new THREE.Euler(...euler));

function geometryFor(shape: Shape): THREE.BufferGeometry {
  switch (shape.kind) {
    case "box":
      return new THREE.BoxGeometry(...shape.size);
    case "sphere":
      return new THREE.SphereGeometry(shape.radius, 32, 16);
    case "capsule":
      return new THREE.CapsuleGeometry(shape.radius, shape.length, 8, 16);
    case "cylinder":
      return new THREE.CylinderGeometry(shape.radius, shape.radius, shape.height, 24);
    case "cone":
      return new THREE.ConeGeometry(shape.radius, shape.height, 24);
  }
}

/** Rapier takes HALF extents/heights; this converts from full sizes. */
function colliderFor(shape: Shape): RAPIER.ColliderDesc {
  switch (shape.kind) {
    case "box":
      return RAPIER.ColliderDesc.cuboid(shape.size[0] / 2, shape.size[1] / 2, shape.size[2] / 2);
    case "sphere":
      return RAPIER.ColliderDesc.ball(shape.radius);
    case "capsule":
      return RAPIER.ColliderDesc.capsule(shape.length / 2, shape.radius);
    case "cylinder":
      return RAPIER.ColliderDesc.cylinder(shape.height / 2, shape.radius);
    case "cone":
      return RAPIER.ColliderDesc.cone(shape.height / 2, shape.radius);
  }
}

/**
 * Spawn a rigid body made of one or more parts. A compound body (several parts) moves as one
 * solid object: Rapier attaches several colliders to one body, Three.js puts several meshes in one group.
 */
export function addBody(engine: Engine, parts: Shape | Part[], opts: BodyOptions): Entity {
  const partList: Part[] = Array.isArray(parts) ? parts : [{ shape: parts }];
  const body = createBody(engine, opts);

  const group = new THREE.Group();
  const bodyColor = new THREE.Color(opts.color ?? randomColor());
  for (const part of partList) {
    const mesh = new THREE.Mesh(
      geometryFor(part.shape),
      new THREE.MeshStandardMaterial({ color: part.color ?? bodyColor, roughness: 0.7 }),
    );
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.position.set(...(part.offset ?? [0, 0, 0]));
    mesh.quaternion.copy(quat(part.rotation));
    group.add(mesh);

    engine.physics.world.createCollider(
      withSurface(colliderFor(part.shape), opts)
        .setTranslation(...(part.offset ?? [0, 0, 0])) // relative to the body
        .setRotation(quat(part.rotation)),
      body,
    );
  }
  const entity = new Entity(group, body);
  // Record the resolved random color too, so a loaded scene looks the same.
  entity.spec = { type: "body", parts: partList, options: { ...opts, color: bodyColor.getHex() } };
  return engine.add(entity);
}

/** A rigid body (no colliders yet) from the shared options. */
export function createBody(engine: Engine, opts: BodyOptions): RAPIER.RigidBody {
  const type = opts.type ?? "dynamic";
  const bodyDesc =
    type === "fixed" ? RAPIER.RigidBodyDesc.fixed()
    : type === "kinematic" ? RAPIER.RigidBodyDesc.kinematicPositionBased()
    : RAPIER.RigidBodyDesc.dynamic();
  bodyDesc
    .setTranslation(...opts.position)
    .setRotation(quat(opts.rotation))
    .setCcdEnabled(opts.ccd ?? false)
    .setLinearDamping(opts.linearDamping ?? 0)
    .setAngularDamping(opts.angularDamping ?? 0.05);
  if (opts.velocity) bodyDesc.setLinvel(...opts.velocity);
  if (opts.angularVelocity) bodyDesc.setAngvel(new THREE.Vector3(...opts.angularVelocity));
  return engine.physics.world.createRigidBody(bodyDesc);
}

/** Apply the surface/mass options (bounce, friction, density) to a collider description. */
export function withSurface(desc: RAPIER.ColliderDesc, opts: Pick<BodyOptions, "restitution" | "friction" | "density">) {
  return desc
    .setRestitution(opts.restitution ?? 0.2)
    .setFriction(opts.friction ?? 0.6)
    .setDensity(opts.density ?? 1);
}

// ---------- Convenience wrappers ----------

type Simple = Omit<BodyOptions, "position"> & { position: Vec3 };

export function addBox(engine: Engine, opts: Simple & { size?: number | Vec3 }) {
  const s = opts.size ?? 1;
  return addBody(engine, { kind: "box", size: typeof s === "number" ? [s, s, s] : s }, opts);
}

export function addSphere(engine: Engine, opts: Simple & { radius?: number }) {
  return addBody(engine, { kind: "sphere", radius: opts.radius ?? 0.5 }, opts);
}

/** A flat static floor. */
export function addGround(engine: Engine, size = 40, color: THREE.ColorRepresentation = 0x3a3f4b) {
  const ground = addBody(engine, { kind: "box", size: [size, 0.2, size] }, {
    position: [0, -0.1, 0],
    type: "fixed",
    color,
    friction: 0.8,
  });
  ground.object.traverse((o) => (o.castShadow = false));
  return ground;
}

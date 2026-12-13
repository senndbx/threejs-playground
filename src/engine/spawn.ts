import * as THREE from "three";
import type { Engine } from "./Engine";
import { Entity } from "./Entity";
import { RAPIER } from "./PhysicsWorld";

export type Vec3 = THREE.Vector3Tuple;

export function randomColor() {
  return new THREE.Color().setHSL(Math.random(), 0.6, 0.55);
}

/** A flat static floor: a fixed body + one box collider, and a matching mesh. */
export function addGround(engine: Engine, size = 40, color: THREE.ColorRepresentation = 0x3a3f4b) {
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(size, 0.2, size),
    new THREE.MeshStandardMaterial({ color }),
  );
  mesh.receiveShadow = true;

  const body = engine.physics.world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(0, -0.1, 0));
  engine.physics.world.createCollider(RAPIER.ColliderDesc.cuboid(size / 2, 0.1, size / 2), body);
  return engine.add(new Entity(mesh, body));
}

export interface BoxOptions {
  position: Vec3;
  /** Edge length, or [x, y, z] edge lengths. */
  size?: number | Vec3;
  rotation?: Vec3; // Euler angles in radians
  color?: THREE.ColorRepresentation;
  /** 0 = no bounce, 1 = perfectly bouncy. */
  restitution?: number;
  friction?: number;
  density?: number;
  velocity?: Vec3;
  /** Continuous collision detection: stops fast objects tunnelling through thin ones. */
  ccd?: boolean;
}

/** A dynamic box: a Three.js mesh and a Rapier body with matching size. */
export function addBox(engine: Engine, opts: BoxOptions) {
  const [sx, sy, sz] = typeof opts.size === "number" || opts.size === undefined
    ? [opts.size ?? 1, opts.size ?? 1, opts.size ?? 1]
    : opts.size;

  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(sx, sy, sz),
    new THREE.MeshStandardMaterial({ color: opts.color ?? randomColor() }),
  );
  mesh.castShadow = mesh.receiveShadow = true;

  const rotation = new THREE.Quaternion().setFromEuler(new THREE.Euler(...(opts.rotation ?? [0, 0, 0])));
  const bodyDesc = RAPIER.RigidBodyDesc.dynamic()
    .setTranslation(...opts.position)
    .setRotation(rotation)
    .setCcdEnabled(opts.ccd ?? false);
  if (opts.velocity) bodyDesc.setLinvel(...opts.velocity);

  const body = engine.physics.world.createRigidBody(bodyDesc);
  // Rapier box colliders take HALF extents.
  engine.physics.world.createCollider(
    RAPIER.ColliderDesc.cuboid(sx / 2, sy / 2, sz / 2)
      .setRestitution(opts.restitution ?? 0.2)
      .setFriction(opts.friction ?? 0.6)
      .setDensity(opts.density ?? 1),
    body,
  );
  return engine.add(new Entity(mesh, body));
}

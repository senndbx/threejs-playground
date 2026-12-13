import * as THREE from "three";
import type { Engine } from "./Engine";
import type { Entity } from "./Entity";
import { RAPIER } from "./PhysicsWorld";
import type { Vec3 } from "./spawn";

export type JointSpec =
  /** Ball-and-socket: rotates freely in every direction (shoulders, chain links). */
  | { kind: "spherical" }
  /**
   * Hinge: rotates around one axis only (doors, elbows, wheels). `axis` is in world space and
   * assumes both bodies have the same orientation when connected. `limits` in radians.
   */
  | { kind: "revolute"; axis: Vec3; limits?: [number, number] };

/** World-space point → the same point in a body's own (local) coordinates. */
function toLocal(entity: Entity, point: THREE.Vector3) {
  const body = entity.body!;
  const inverseRotation = new THREE.Quaternion().copy(body.rotation()).invert();
  return point.clone().sub(new THREE.Vector3().copy(body.translation())).applyQuaternion(inverseRotation);
}

/**
 * Join two bodies at a point given in world space. Rapier wants the point in each body's
 * local space ("anchor"), so we convert it here and you only think in world coordinates.
 *
 * `collide: false` (default) stops the two connected bodies from colliding with each other,
 * which would otherwise make overlapping parts (like an arm and a shoulder) jitter.
 */
export function connect(engine: Engine, a: Entity, b: Entity, at: Vec3, spec: JointSpec = { kind: "spherical" }, collide = false) {
  const point = new THREE.Vector3(...at);
  const anchorA = toLocal(a, point);
  const anchorB = toLocal(b, point);

  let data: RAPIER.JointData;
  if (spec.kind === "spherical") {
    data = RAPIER.JointData.spherical(anchorA, anchorB);
  } else {
    const axis = new THREE.Vector3(...spec.axis).normalize();
    data = RAPIER.JointData.revolute(anchorA, anchorB, axis);
    if (spec.limits) {
      data.limitsEnabled = true;
      data.limits = spec.limits;
    }
  }

  const joint = engine.physics.world.createImpulseJoint(data, a.body!, b.body!, true);
  joint.setContactsEnabled(collide);
  return joint;
}

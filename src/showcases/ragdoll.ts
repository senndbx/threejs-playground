import * as THREE from "three";
import type { Engine } from "../engine/Engine";
import type { Entity } from "../engine/Entity";
import { connect } from "../engine/joints";
import { addBody, type Shape, type Vec3 } from "../engine/spawn";

/**
 * A simple ragdoll: 10 bodies (torso, head, upper/lower arms and legs) linked by
 * ball-and-socket joints. Built standing up in "local" coordinates around the hips,
 * then rotated and moved into place.
 */
export function spawnRagdoll(engine: Engine, position: Vec3, rotation: Vec3 = [0, 0, 0]) {
  const origin = new THREE.Vector3(...position);
  const orientation = new THREE.Quaternion().setFromEuler(new THREE.Euler(...rotation));
  const place = (local: Vec3) => new THREE.Vector3(...local).applyQuaternion(orientation).add(origin).toArray();

  const shirt = new THREE.Color().setHSL(Math.random(), 0.55, 0.5);
  const pants = new THREE.Color().setHSL(Math.random(), 0.35, 0.3);
  const skin = 0xe0b08a;

  const part = (shape: Shape, local: Vec3, color: THREE.ColorRepresentation): Entity =>
    addBody(engine, shape, {
      position: place(local),
      rotation,
      color,
      density: 1.5,
      friction: 0.8,
      restitution: 0.05,
      angularDamping: 0.6, // a bit of "muscle tone" so limbs don't flail forever
      linearDamping: 0.05,
    });
  const capsule = (radius: number, length: number): Shape => ({ kind: "capsule", radius, length });

  const torso = part({ kind: "box", size: [0.5, 0.7, 0.28] }, [0, 0.45, 0], shirt);
  const head = part({ kind: "sphere", radius: 0.16 }, [0, 1.0, 0], skin);
  connect(engine, torso, head, place([0, 0.82, 0]));

  const parts = [torso, head];
  for (const side of [-1, 1]) {
    const upperArm = part(capsule(0.07, 0.22), [side * 0.33, 0.57, 0], shirt);
    const lowerArm = part(capsule(0.06, 0.24), [side * 0.33, 0.21, 0], skin);
    const upperLeg = part(capsule(0.09, 0.26), [side * 0.13, -0.12, 0], pants);
    const lowerLeg = part(capsule(0.08, 0.28), [side * 0.13, -0.56, 0], pants);

    connect(engine, torso, upperArm, place([side * 0.33, 0.75, 0]));    // shoulder
    connect(engine, upperArm, lowerArm, place([side * 0.33, 0.39, 0])); // elbow
    connect(engine, torso, upperLeg, place([side * 0.13, 0.1, 0]));     // hip
    connect(engine, upperLeg, lowerLeg, place([side * 0.13, -0.34, 0])); // knee
    parts.push(upperArm, lowerArm, upperLeg, lowerLeg);
  }
  return parts;
}

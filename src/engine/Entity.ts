import * as THREE from "three";
import type { RAPIER } from "./PhysicsWorld";
import type { SpawnSpec } from "./spawn";

const tmpPos = new THREE.Vector3();
const tmpRot = new THREE.Quaternion();

/**
 * A visible object, optionally driven by a rigid body.
 *
 * Physics steps at a fixed 60 Hz, but your monitor may refresh at 144 Hz. To avoid judder,
 * the entity remembers its pose before each physics step and the renderer blends between
 * that and the current pose (`alpha` = how far we are into the next step).
 */
export class Entity {
  /** How this entity was made, so a saved scene can make it again. Unset = not saveable. */
  spec?: SpawnSpec;
  private prevPos = new THREE.Vector3();
  private prevRot = new THREE.Quaternion();

  constructor(
    readonly object: THREE.Object3D,
    readonly body: RAPIER.RigidBody | null = null,
  ) {
    this.snap();
  }

  /** Jump the visual straight to the body's pose (use after spawning or teleporting). */
  snap() {
    if (!this.body) return;
    this.prevPos.copy(this.body.translation());
    this.prevRot.copy(this.body.rotation());
    this.object.position.copy(this.prevPos);
    this.object.quaternion.copy(this.prevRot);
  }

  /** Called by the engine right before each physics step. */
  savePrevious() {
    if (!this.body) return;
    this.prevPos.copy(this.body.translation());
    this.prevRot.copy(this.body.rotation());
  }

  /** Called by the engine once per rendered frame. */
  interpolate(alpha: number) {
    if (!this.body || this.body.isFixed()) return;
    this.object.position.lerpVectors(this.prevPos, tmpPos.copy(this.body.translation()), alpha);
    this.object.quaternion.slerpQuaternions(this.prevRot, tmpRot.copy(this.body.rotation()), alpha);
  }
}

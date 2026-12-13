import RAPIER from "@dimforge/rapier3d-compat";

export { RAPIER };

/** Thin wrapper around a Rapier world that survives showcase switches (reset = fresh world). */
export class PhysicsWorld {
  world!: RAPIER.World;
  private gravityY = -9.81;

  /** Rapier is WebAssembly: it must finish loading before any other physics call. */
  static async create(fixedDt: number): Promise<PhysicsWorld> {
    await RAPIER.init();
    return new PhysicsWorld(fixedDt);
  }

  private constructor(private readonly fixedDt: number) {
    this.reset();
  }

  /** Throw away every body and collider and start from an empty world. */
  reset() {
    this.world?.free(); // WASM memory isn't garbage-collected: free it explicitly
    this.world = new RAPIER.World({ x: 0, y: this.gravityY, z: 0 });
    this.world.timestep = this.fixedDt;
  }

  get gravity() {
    return this.gravityY;
  }

  set gravity(y: number) {
    this.gravityY = y;
    this.world.gravity = { x: 0, y, z: 0 };
    // Resting bodies go to sleep and ignore gravity changes until woken.
    this.world.forEachRigidBody((body) => body.wakeUp());
  }

  get bodyCount() {
    return this.world.bodies.len();
  }

  step() {
    this.world.step();
  }
}

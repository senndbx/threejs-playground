import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import type { PhysicsWorld } from "./PhysicsWorld";
import type { Entity } from "./Entity";
import { Input } from "./Input";
import { Visuals } from "./Visuals";

export type UpdateFn = (dt: number) => void;
export type ClickFn = (event: PointerEvent, ndc: THREE.Vector2) => void;

/**
 * Owns the renderer, camera, lights and the frame loop.
 *
 * Anything a showcase adds (entities, update callbacks, click handlers, cleanups) is "scoped":
 * `clear()` removes all of it, so switching showcases never leaks objects or listeners.
 */
export class Engine {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  /** Orbit camera used by most showcases. Set `enabled = false` to drive the camera yourself. */
  readonly controls: OrbitControls;
  readonly input: Input;
  readonly visuals: Visuals;
  readonly hemi: THREE.HemisphereLight;
  readonly sun: THREE.DirectionalLight;
  /** Showcase content lives under this group so it can be wiped in one go. */
  readonly root = new THREE.Group();

  /** Physics step length. Fixed, so results don't depend on frame rate. */
  readonly fixedDt: number;
  timeScale = 1;
  paused = false;
  /** Entities that fall below this height are removed automatically. */
  killY = -30;
  /** Draw Rapier's collider shapes as lines on top of everything (what physics "sees"). */
  showColliders = false;

  private entities = new Set<Entity>();
  private updaters = new Set<UpdateFn>();
  private fixedUpdaters = new Set<UpdateFn>();
  private clickHandlers = new Set<ClickFn>();
  private cleanups: (() => void)[] = [];
  private scope = new AbortController();
  private loads = new Set<Promise<unknown>>();
  private afterRenderHooks = new Set<() => void>();

  private timer = new THREE.Timer();
  private accumulator = 0;
  private pendingSteps = 0;
  private colliderLines = new THREE.LineSegments(
    new THREE.BufferGeometry(),
    new THREE.LineBasicMaterial({ vertexColors: true, depthTest: false, transparent: true }),
  );

  constructor(
    container: HTMLElement,
    readonly physics: PhysicsWorld,
  ) {
    this.fixedDt = physics.world.timestep;

    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    container.appendChild(this.renderer.domElement);
    this.input = new Input(this.renderer.domElement);

    this.scene.add(this.root);

    this.camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 500);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;

    this.hemi = new THREE.HemisphereLight(0xffffff, 0x444455, 1.2);
    this.sun = new THREE.DirectionalLight(0xffffff, 2);
    this.sun.position.set(8, 15, 6);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    Object.assign(this.sun.shadow.camera, { left: -25, right: 25, top: 25, bottom: -25, far: 60 });
    this.scene.add(this.hemi, this.sun);
    this.visuals = new Visuals(this.renderer, this.scene, this.camera, this.sun, this.hemi);

    this.colliderLines.frustumCulled = false; // its bounds change every frame
    this.colliderLines.renderOrder = 999;
    this.scene.add(this.colliderLines);

    window.addEventListener("resize", this.onResize);
    this.listenForClicks();
  }

  start() {
    this.renderer.setAnimationLoop(this.frame);
  }

  /** Advance physics by exactly one step (useful while paused). */
  step() {
    this.pendingSteps++;
  }

  /** Place the orbit camera. */
  lookAt(position: THREE.Vector3Tuple, target: THREE.Vector3Tuple) {
    this.camera.position.set(...position);
    this.controls.target.set(...target);
    this.controls.update();
  }

  // ---------- Scoped registration (wiped by clear()) ----------

  add(entity: Entity): Entity {
    this.entities.add(entity);
    this.root.add(entity.object);
    return entity;
  }

  remove(entity: Entity) {
    if (!this.entities.delete(entity)) return;
    entity.object.removeFromParent();
    disposeTree(entity.object);
    if (entity.body) this.physics.world.removeRigidBody(entity.body); // also removes its colliders
  }

  get entityCount() {
    return this.entities.size;
  }

  /** All live entities (read-only view). */
  get allEntities(): ReadonlySet<Entity> {
    return this.entities;
  }

  /** Register async work (e.g. a model download) so `whenIdle()` can wait for it. */
  track<T>(promise: Promise<T>): Promise<T> {
    this.loads.add(promise);
    void promise.catch(() => {}).finally(() => this.loads.delete(promise));
    return promise;
  }

  /** Resolves once every tracked load has finished (including ones started meanwhile). */
  async whenIdle() {
    while (this.loads.size) await Promise.allSettled([...this.loads]);
  }

  /** Runs once per rendered frame with the real frame time. Returns an unsubscribe function. */
  onUpdate(fn: UpdateFn) {
    this.updaters.add(fn);
    return () => this.updaters.delete(fn);
  }

  /** Runs before every physics step with the fixed step time: apply forces here. */
  onFixedUpdate(fn: UpdateFn) {
    this.fixedUpdaters.add(fn);
    return () => this.fixedUpdaters.delete(fn);
  }

  /** Click on the canvas that wasn't an orbit drag. `ndc` is the pointer in -1..1 coordinates. */
  onClick(fn: ClickFn) {
    this.clickHandlers.add(fn);
    return () => this.clickHandlers.delete(fn);
  }

  /** Extra teardown to run on clear(), e.g. removing your own event listeners. */
  addCleanup(fn: () => void) {
    this.cleanups.push(fn);
  }

  /**
   * Aborted when the current showcase is torn down. Async work (like loading a model) checks it
   * after each await, so a slow download can't add objects to the *next* showcase.
   */
  get signal() {
    return this.scope.signal;
  }

  /** Remove everything showcase-scoped and start with an empty physics world. */
  clear() {
    this.scope.abort();
    this.scope = new AbortController();
    for (const fn of this.cleanups.splice(0)) fn();
    this.updaters.clear();
    this.fixedUpdaters.clear();
    this.clickHandlers.clear();
    this.entities.clear();
    for (const child of [...this.root.children]) {
      child.removeFromParent();
      disposeTree(child);
    }
    this.physics.reset();
    this.accumulator = 0;
  }

  // ---------- Permanent hooks (not cleared) ----------

  onAfterRender(fn: () => void) {
    this.afterRenderHooks.add(fn);
    return () => this.afterRenderHooks.delete(fn);
  }

  // ---------- Internals ----------

  private frame = (time: number) => {
    this.timer.update(time);
    // Clamp: after a tab switch or breakpoint we'd otherwise try to simulate seconds at once.
    const dt = THREE.MathUtils.clamp(this.timer.getDelta(), 0, 0.1);
    this.input.update(dt);

    if (!this.paused) this.accumulator += dt * this.timeScale;
    this.accumulator += this.pendingSteps * this.fixedDt;
    this.pendingSteps = 0;

    while (this.accumulator >= this.fixedDt) {
      for (const e of this.entities) e.savePrevious();
      for (const fn of this.fixedUpdaters) fn(this.fixedDt);
      this.physics.step();
      this.accumulator -= this.fixedDt;
    }

    const alpha = this.accumulator / this.fixedDt;
    for (const e of this.entities) {
      e.interpolate(alpha);
      if (e.object.position.y < this.killY) this.remove(e);
    }
    for (const fn of this.updaters) fn(dt);
    this.updateColliderLines();

    // update() also re-aims the camera at its target, so skip it when a showcase drives the camera.
    if (this.controls.enabled) this.controls.update();
    this.visuals.render();
    for (const fn of this.afterRenderHooks) fn();
  };

  /** Shows the pose at the last physics step (not interpolated), so it can lag a hair behind meshes. */
  private updateColliderLines() {
    this.colliderLines.visible = this.showColliders;
    if (!this.showColliders) return;
    const { vertices, colors } = this.physics.world.debugRender();
    // Rebuild the geometry each frame; dispose() frees last frame's GPU buffers.
    this.colliderLines.geometry.dispose();
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(vertices, 3));
    geometry.setAttribute("color", new THREE.BufferAttribute(colors, 4)); // RGBA per vertex
    this.colliderLines.geometry = geometry;
  }

  private onResize = () => {
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.visuals.setSize(window.innerWidth, window.innerHeight);
  };

  private listenForClicks() {
    const canvas = this.renderer.domElement;
    const down = new THREE.Vector2();
    canvas.addEventListener("pointerdown", (e) => down.set(e.clientX, e.clientY));
    canvas.addEventListener("pointerup", (e) => {
      if (e.button !== 0 || down.distanceTo(new THREE.Vector2(e.clientX, e.clientY)) > 4) return;
      const rect = canvas.getBoundingClientRect();
      const ndc = new THREE.Vector2(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1,
      );
      for (const fn of this.clickHandlers) fn(e, ndc);
    });
  }
}

/** GPU memory (geometries, materials, textures) is not garbage-collected: dispose explicitly. */
function disposeTree(object: THREE.Object3D) {
  object.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    o.geometry.dispose();
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) m.dispose();
  });
}

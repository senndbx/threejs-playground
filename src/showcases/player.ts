import * as THREE from "three";
import type { Engine } from "../engine/Engine";
import { Entity } from "../engine/Entity";
import { RAPIER } from "../engine/PhysicsWorld";
import { addBody, addBox, addGround, addSphere } from "../engine/spawn";
import { spawnRagdoll } from "./ragdoll";
import type { Showcase } from "./types";

const DEG = Math.PI / 180;

const HINTS = {
  keyboard: "WASD move · Mouse look (click to capture, Esc releases, or drag) · Space jump · Shift sprint · Click/F shoot · V view",
  gamepad: "Left stick move · Right stick look · ✕ jump · ○ / L3 sprint · R2 shoot · △ view",
};

/** Static obstacle course + a moving platform. Returns what the player needs to ride the platform. */
function buildCourse(engine: Engine) {
  const fixed = (size: THREE.Vector3Tuple, position: THREE.Vector3Tuple, rotation?: THREE.Vector3Tuple, color = 0x4a5160) =>
    addBody(engine, { kind: "box", size }, { position, rotation, type: "fixed", color });

  // Stairs (each step 0.25 m: below the 0.35 m autostep height, so you just walk up).
  for (let i = 0; i < 8; i++) {
    const h = 0.25 * (i + 1);
    fixed([3, h, 0.6], [-6, h / 2, -2 - 0.6 * i], undefined, 0x56607a);
  }
  fixed([3, 2, 3], [-6, 1, -8.3]); // landing at the top of the stairs

  // Gentle ramp (20°, climbable) and steep ramp (55°, above the 45° climb limit: you slide off).
  fixed([3, 0.3, 8], [0, 1.37, -4], [20 * DEG, 0, 0], 0x5a6b55);
  fixed([3, 2.74, 3.5], [0, 1.37, -9.5]);
  fixed([3, 0.3, 6], [6, 2.4, -4], [55 * DEG, 0, 0], 0x7a5555);

  // Jumping pillars, each 1 m higher than the last (jump height is 1.4 m).
  [0.8, 1.8, 2.8, 3.8].forEach((h, i) => fixed([1.6, h, 1.6], [12, h / 2, 4 - 2.5 * i], undefined, 0x6b6b85));

  // Moving platform between the stairs landing and a far pillar. Kinematic = moved by code,
  // but it still pushes dynamic bodies and can carry the player.
  fixed([3, 2, 3], [-19, 1, -8.3]);
  const platformY = 1.85;
  const platform = addBody(engine, { kind: "box", size: [3, 0.3, 3] }, {
    position: [-12.5, platformY, -8.3], type: "kinematic", color: 0xd4a017,
  });
  const platformDelta = new THREE.Vector3();
  let t = 0;
  let lastX = -12.5;
  engine.onFixedUpdate((dt) => {
    t += dt;
    const x = -12.5 + Math.sin(t * 0.6) * 3.2;
    platformDelta.set(x - lastX, 0, 0);
    lastX = x;
    platform.body!.setNextKinematicTranslation({ x, y: platformY, z: -8.3 });
  });

  // Props to push around.
  for (let i = 0; i < 18; i++) {
    addBox(engine, { position: [3 + (i % 3) * 0.62, 0.3 + Math.floor(i / 3) * 0.61, 4], size: 0.6 });
  }
  for (let i = 0; i < 5; i++) addSphere(engine, { position: [6 + i, 0.4, 7], radius: 0.4 });
  spawnRagdoll(engine, [-3, 1.2, 2]);
  spawnRagdoll(engine, [-4.5, 1.2, 2.5], [0, 1, 0]);

  return { platform, platformDelta };
}

export const player: Showcase = {
  id: "player",
  title: "Player",
  hint: HINTS.keyboard,

  setup({ engine, gui, setHint }) {
    const { input, camera } = engine;
    const world = engine.physics.world;
    const course = buildCourse(engine);
    addGround(engine, 80);

    // We drive the camera ourselves here.
    engine.controls.enabled = false;
    const originalFov = camera.fov;
    engine.addCleanup(() => {
      engine.controls.enabled = true;
      input.unlockPointer();
      camera.fov = originalFov;
      camera.updateProjectionMatrix();
    });

    const params = {
      walkSpeed: 5,
      sprintSpeed: 9,
      jumpHeight: 1.4,
      gravityScale: 2, // games usually use stronger gravity than reality: jumps feel snappier
      acceleration: 14,
      airControl: 0.3,
      cameraDistance: 6,
      fov: 70,
      firstPerson: false,
      shotSpeed: 30,
    };
    const applyFov = () => {
      camera.fov = params.fov;
      camera.updateProjectionMatrix();
    };
    applyFov();

    // ---------- Character: a kinematic capsule moved by Rapier's character controller ----------
    // Kinematic = physics never moves it on its own. Each step we say where we *want* to go and
    // the controller answers how far we *can* go (sliding along walls, climbing steps, snapping to ground).
    const radius = 0.35;
    const halfHeight = 0.55; // straight part / 2 → total height 1.8 m
    const spawn = new THREE.Vector3(0, 1.2, 9);
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(spawn.x, spawn.y, spawn.z));
    const collider = world.createCollider(RAPIER.ColliderDesc.capsule(halfHeight, radius), body);

    const controller = world.createCharacterController(0.02); // small skin gap avoids getting stuck
    controller.enableAutostep(0.35, 0.2, false);
    controller.enableSnapToGround(0.3); // stick to the floor going down slopes/steps instead of "skiing" off
    controller.setMaxSlopeClimbAngle(45 * DEG);
    controller.setMinSlopeSlideAngle(35 * DEG);
    controller.setApplyImpulsesToDynamicBodies(true); // walking into boxes pushes them
    controller.setCharacterMass(80);
    engine.addCleanup(() => world.removeCharacterController(controller));

    // Visual: the entity follows the body; the inner model turns to face where we walk.
    const visual = new THREE.Group();
    const model = new THREE.Group();
    const bodyMesh = new THREE.Mesh(
      new THREE.CapsuleGeometry(radius, halfHeight * 2, 8, 16),
      new THREE.MeshStandardMaterial({ color: 0x4fa3ff, roughness: 0.5 }),
    );
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.14, 0.12), new THREE.MeshStandardMaterial({ color: 0x1a1a1a }));
    visor.position.set(0, 0.5, -0.3); // model faces -Z
    for (const m of [bodyMesh, visor]) m.castShadow = true;
    model.add(bodyMesh, visor);
    visual.add(model);
    const playerEntity = engine.add(new Entity(visual, body));

    // ---------- Crosshair ----------
    const crosshair = document.createElement("div");
    crosshair.style.cssText = "position:fixed;left:50%;top:50%;width:6px;height:6px;margin:-3px 0 0 -3px;border-radius:50%;background:#fff;box-shadow:0 0 0 2px rgba(0,0,0,.5);pointer-events:none";
    document.body.appendChild(crosshair);
    engine.addCleanup(() => crosshair.remove());

    // ---------- State ----------
    const velocity = new THREE.Vector3();
    let yaw = 0; // 0 = looking toward -Z
    let pitch = -0.3;
    let facing = 0;
    let grounded = false;
    let coyoteTime = 0; // can still jump briefly after walking off a ledge
    let jumpBuffer = 0; // a jump pressed just before landing still counts
    const shots: Entity[] = [];

    const lookDirection = () =>
      new THREE.Vector3(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));

    const respawn = () => {
      body.setTranslation(spawn, true);
      velocity.set(0, 0, 0);
      playerEntity.snap();
    };

    const shoot = () => {
      const dir = lookDirection();
      const origin = visual.position.clone().add(new THREE.Vector3(0, 0.5, 0)).addScaledVector(dir, 0.8);
      shots.push(addSphere(engine, {
        position: origin.toArray(),
        radius: 0.18,
        color: 0xffcc33,
        velocity: dir.multiplyScalar(params.shotSpeed).add(velocity).toArray(),
        density: 40,
        ccd: true,
      }));
      if (shots.length > 40) engine.remove(shots.shift()!); // keep the world tidy
      input.rumble(0.15, 0.5, 60);
    };

    engine.onClick(() => {
      if (!input.pointerLocked) input.lockPointer();
    });

    // ---------- Per render frame: look, camera, one-shot inputs ----------
    const down = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
    const cameraRay = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 });
    let hintDevice = input.lastDevice;

    engine.onUpdate((dt) => {
      if (input.lastDevice !== hintDevice) setHint(HINTS[(hintDevice = input.lastDevice)]);

      yaw -= input.look.x;
      pitch = THREE.MathUtils.clamp(pitch + input.look.y, -1.3, params.firstPerson ? 1.3 : 0.6);
      // Remember presses here (every frame) and use them in the physics step (fixed rate):
      // with 0 or 2 physics steps in a frame, a one-frame "pressed" could otherwise be missed or doubled.
      if (input.jump.pressed) jumpBuffer = 0.15;
      if (input.toggleView.pressed) params.firstPerson = !params.firstPerson;
      if (input.fire.pressed) shoot();

      // Turn the model toward the movement direction (or the camera, in first person).
      const horizontalSpeed = Math.hypot(velocity.x, velocity.z);
      const targetFacing = params.firstPerson ? yaw : horizontalSpeed > 0.5 ? Math.atan2(-velocity.x, -velocity.z) : facing;
      const diff = Math.atan2(Math.sin(targetFacing - facing), Math.cos(targetFacing - facing)); // shortest way round
      facing += diff * (1 - Math.exp(-12 * dt));
      model.rotation.y = facing;

      const dir = lookDirection();
      if (params.firstPerson) {
        model.visible = false;
        camera.position.copy(visual.position).y += halfHeight + radius - 0.15; // eye height
        camera.lookAt(camera.position.clone().add(dir));
      } else {
        model.visible = true;
        const target = visual.position.clone().add(new THREE.Vector3(0, 0.9, 0));
        // Pull the camera in if a wall is between it and the player.
        cameraRay.origin = target;
        cameraRay.dir = dir.clone().negate();
        const hit = world.castRay(cameraRay, params.cameraDistance, true, undefined, undefined, collider);
        const distance = hit ? Math.max(0.5, hit.timeOfImpact - 0.2) : params.cameraDistance;
        camera.position.copy(target).addScaledVector(dir, -distance);
        camera.lookAt(target);
      }
    });

    // ---------- Per physics step: movement ----------
    engine.onFixedUpdate((dt) => {
      // Stick/WASD → direction relative to where the camera looks (flattened to the ground).
      const forward = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw));
      const right = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
      const wish = right.multiplyScalar(input.move.x).addScaledVector(forward, input.move.y);
      const speed = input.sprint.held ? params.sprintSpeed : params.walkSpeed;

      // Ease horizontal velocity toward the target (less control in the air).
      const accel = grounded ? params.acceleration : params.acceleration * params.airControl;
      const blend = 1 - Math.exp(-accel * dt);
      velocity.x += (wish.x * speed - velocity.x) * blend;
      velocity.z += (wish.z * speed - velocity.z) * blend;

      // Vertical: gravity, jumping (with coyote time + jump buffer).
      const gravity = world.gravity.y * params.gravityScale;
      coyoteTime = grounded ? 0.12 : coyoteTime - dt;
      jumpBuffer -= dt;
      if (jumpBuffer > 0 && coyoteTime > 0) {
        velocity.y = Math.sqrt(2 * -gravity * params.jumpHeight); // v² = 2gh
        jumpBuffer = coyoteTime = 0;
      } else if (grounded && velocity.y <= 0) {
        velocity.y = -1; // keep a light downward press so "grounded" stays stable
      } else {
        velocity.y += gravity * dt;
      }

      // Standing on the moving platform? Move with it.
      const pos = body.translation();
      down.origin = pos;
      const below = world.castRay(down, halfHeight + radius + 0.15, true, undefined, undefined, collider);
      const carry = below?.collider.parent()?.handle === course.platform.body!.handle ? course.platformDelta : new THREE.Vector3();

      const desired = velocity.clone().multiplyScalar(dt).add(carry);
      controller.computeColliderMovement(collider, desired);
      const moved = controller.computedMovement();

      const wasGrounded = grounded;
      grounded = controller.computedGrounded();
      if (grounded && !wasGrounded && velocity.y < -9) input.rumble(Math.min(1, -velocity.y / 20), 0.3, 120); // hard landing
      if (velocity.y > 0 && moved.y < desired.y * 0.5) velocity.y = 0; // bonked our head

      body.setNextKinematicTranslation({ x: pos.x + moved.x, y: pos.y + moved.y, z: pos.z + moved.z });
      if (pos.y < -10) respawn();
    });

    // ---------- Panel ----------
    gui.add(params, "walkSpeed", 1, 15, 0.5).name("Walk speed");
    gui.add(params, "sprintSpeed", 1, 25, 0.5).name("Sprint speed");
    gui.add(params, "jumpHeight", 0.2, 5, 0.1).name("Jump height (m)");
    gui.add(params, "gravityScale", 0.2, 4, 0.1).name("Gravity ×");
    gui.add(params, "acceleration", 1, 40, 0.5).name("Acceleration");
    gui.add(params, "airControl", 0, 1, 0.05).name("Air control");
    gui.add(params, "firstPerson").name("First person (V / △)").listen();
    gui.add(params, "cameraDistance", 2, 15, 0.5).name("Camera distance");
    gui.add(params, "fov", 40, 110, 1).name("Field of view").onChange(applyFov);
    gui.add(params, "shotSpeed", 5, 80, 1).name("Shot speed");
    gui.add({ respawn }, "respawn").name("Respawn");
  },
};

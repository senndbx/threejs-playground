import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import RAPIER from "@dimforge/rapier3d-compat";

// Rapier is WebAssembly: it must finish loading before any physics call.
await RAPIER.init();

// ---------- Rendering ----------
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x1a1d23);

const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 200);
camera.position.set(8, 7, 12);

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 1, 0);
controls.enableDamping = true;

scene.add(new THREE.HemisphereLight(0xffffff, 0x444455, 1.2));
const sun = new THREE.DirectionalLight(0xffffff, 2);
sun.position.set(6, 12, 4);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -15, right: 15, top: 15, bottom: -15 });
scene.add(sun);

// ---------- Physics ----------
const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });

// Static ground: a fixed body with a flat box collider (half-extents).
const groundSize = 20;
world.createCollider(RAPIER.ColliderDesc.cuboid(groundSize / 2, 0.1, groundSize / 2).setTranslation(0, -0.1, 0));
const ground = new THREE.Mesh(
  new THREE.BoxGeometry(groundSize, 0.2, groundSize),
  new THREE.MeshStandardMaterial({ color: 0x3a3f4b }),
);
ground.position.y = -0.1;
ground.receiveShadow = true;
scene.add(ground);

// Each dynamic object = one Three.js mesh + one Rapier rigid body, synced every frame.
type PhysicsObject = { mesh: THREE.Mesh; body: RAPIER.RigidBody };
const objects: PhysicsObject[] = [];

function spawnBox(x: number, y: number, z: number) {
  const size = 0.5 + Math.random() * 0.6;
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(size, size, size),
    new THREE.MeshStandardMaterial({ color: new THREE.Color().setHSL(Math.random(), 0.6, 0.55) }),
  );
  mesh.castShadow = mesh.receiveShadow = true;
  scene.add(mesh);

  const body = world.createRigidBody(
    RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(x, y, z)
      .setRotation(new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.random(), Math.random(), 0))),
  );
  world.createCollider(RAPIER.ColliderDesc.cuboid(size / 2, size / 2, size / 2).setRestitution(0.3), body);
  objects.push({ mesh, body });
}

for (let i = 0; i < 15; i++) spawnBox((Math.random() - 0.5) * 4, 3 + i * 1.2, (Math.random() - 0.5) * 4);

// Click (without dragging) drops a new box above the scene.
let downAt = { x: 0, y: 0 };
renderer.domElement.addEventListener("pointerdown", (e) => (downAt = { x: e.clientX, y: e.clientY }));
renderer.domElement.addEventListener("pointerup", (e) => {
  if (Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) < 4) {
    spawnBox((Math.random() - 0.5) * 3, 10, (Math.random() - 0.5) * 3);
  }
});

// ---------- Loop ----------
// Physics runs on a fixed 60 Hz step so it behaves the same at any frame rate.
const FIXED_DT = 1 / 60;
world.timestep = FIXED_DT;
const timer = new THREE.Timer();
let accumulator = 0;

renderer.setAnimationLoop((time) => {
  timer.update(time);
  accumulator += Math.min(timer.getDelta(), 0.1); // clamp to avoid a "spiral of death" after tab switches
  while (accumulator >= FIXED_DT) {
    world.step();
    accumulator -= FIXED_DT;
  }

  for (const { mesh, body } of objects) {
    mesh.position.copy(body.translation());
    mesh.quaternion.copy(body.rotation());
  }

  controls.update();
  renderer.render(scene, camera);
});

window.addEventListener("resize", () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

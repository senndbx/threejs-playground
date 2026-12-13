// Generates the sample .glb models in public/models/ from three.js primitives.
// Run with: pnpm models
//
// Real projects get models from Blender or asset sites (Kenney, Poly Haven, Quaternius are CC0).
// Generating ours keeps the repo self-contained and shows that a .glb is just meshes + materials
// (+ optional lights, animations...) in one binary file.
import { mkdirSync, writeFileSync } from "node:fs";
import * as THREE from "three";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";

// GLTFExporter uses the browser's FileReader to pack binary data; Node doesn't have it.
globalThis.FileReader ??= class {
  #done(result) {
    this.result = result;
    this.onload?.({ target: this });
    this.onloadend?.({ target: this });
  }
  readAsArrayBuffer(blob) {
    blob.arrayBuffer().then((buf) => this.#done(buf));
  }
  readAsDataURL(blob) {
    blob.arrayBuffer().then((buf) =>
      this.#done(`data:${blob.type || "application/octet-stream"};base64,${Buffer.from(buf).toString("base64")}`));
  }
};

const OUT = new URL("../public/models/", import.meta.url);
mkdirSync(OUT, { recursive: true });

/** Deterministic pseudo-random numbers, so every run produces identical files. */
function rng(seed) {
  return () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

const mat = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.8, ...extra });

function mesh(name, geometry, material, position = [0, 0, 0]) {
  const m = new THREE.Mesh(geometry, material);
  m.name = name;
  m.position.set(...position);
  return m;
}

// ---------- rock: a lumpy icosahedron (dynamic, convex hull collider) ----------
function rock() {
  const random = rng(7);
  const geometry = new THREE.IcosahedronGeometry(0.6, 1);
  const pos = geometry.getAttribute("position");
  const offsets = new Map(); // same corner → same push, or the surface would tear apart
  for (let i = 0; i < pos.count; i++) {
    const key = [pos.getX(i), pos.getY(i), pos.getZ(i)].map((v) => v.toFixed(3)).join();
    if (!offsets.has(key)) offsets.set(key, 0.75 + random() * 0.45);
    const s = offsets.get(key);
    pos.setXYZ(i, pos.getX(i) * s, pos.getY(i) * s * 0.8, pos.getZ(i) * s);
  }
  geometry.computeVertexNormals();
  return mesh("rock", geometry, mat(0x8a8178, { roughness: 0.95, flatShading: true }));
}

// ---------- tree: trunk + three cone layers; origin at the base ----------
function tree() {
  const group = new THREE.Group();
  group.add(mesh("trunk", new THREE.CylinderGeometry(0.12, 0.18, 1.2, 8), mat(0x6b4a32), [0, 0.6, 0]));
  const leaves = mat(0x3f7f3a, { flatShading: true });
  [[0.9, 1.1, 1.5], [0.7, 0.9, 2.05], [0.45, 0.7, 2.5]].forEach(([r, h, y], i) =>
    group.add(mesh(`leaves${i}`, new THREE.ConeGeometry(r, h, 8), leaves, [0, y, 0])));
  return group;
}

// ---------- halfpipe: a U-shaped channel, i.e. concave (fixed, trimesh collider) ----------
function halfpipe() {
  const radius = 3;
  const wall = 0.4;
  const floor = 0.2;
  const shape = new THREE.Shape();
  shape.moveTo(-radius - wall, 0);
  shape.lineTo(radius + wall, 0);
  shape.lineTo(radius + wall, radius + floor);
  shape.lineTo(radius, radius + floor);
  shape.absarc(0, radius + floor, radius, 0, Math.PI, true); // the curved inside, through the bottom
  shape.lineTo(-radius - wall, radius + floor);
  shape.closePath();
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: 8, bevelEnabled: false, curveSegments: 32 });
  geometry.translate(0, 0, -4); // center along its length
  return mesh("halfpipe", geometry, mat(0xb8bcc4, { roughness: 0.6 }));
}

// ---------- lamp: post + glowing bulb + a real point light (exported as KHR_lights_punctual) ----------
function lamp() {
  const group = new THREE.Group();
  const metal = mat(0x2b2d33, { metalness: 0.8, roughness: 0.35 });
  group.add(mesh("post", new THREE.CylinderGeometry(0.06, 0.09, 2.4, 12), metal, [0, 1.2, 0]));
  group.add(mesh("cap", new THREE.CylinderGeometry(0.22, 0.12, 0.1, 16), metal, [0, 2.65, 0]));
  // emissiveIntensity > 1 is "brighter than white": that's what makes bloom pick it up.
  group.add(mesh("bulb", new THREE.SphereGeometry(0.16, 24, 12),
    mat(0xffe2b0, { emissive: 0xffc070, emissiveIntensity: 8 }), [0, 2.5, 0]));
  const light = new THREE.PointLight(0xffc070, 6, 10, 2);
  light.name = "bulbLight";
  light.position.set(0, 2.45, 0);
  group.add(light);
  return group;
}

// ---------- crystal: a glowing, stretched octahedron (dynamic) ----------
function crystal() {
  const geometry = new THREE.OctahedronGeometry(0.35);
  geometry.scale(1, 1.7, 1);
  return mesh("crystal", geometry, mat(0x7fe7ff, { emissive: 0x30d0ff, emissiveIntensity: 3, roughness: 0.15, metalness: 0.1, flatShading: true }));
}

const exporter = new GLTFExporter();
for (const [name, build] of Object.entries({ rock, tree, halfpipe, lamp, crystal })) {
  const scene = new THREE.Scene();
  scene.add(build());
  const glb = await exporter.parseAsync(scene, { binary: true });
  const file = new URL(`${name}.glb`, OUT);
  writeFileSync(file, Buffer.from(glb));
  console.log(`wrote public/models/${name}.glb (${(glb.byteLength / 1024).toFixed(1)} KB)`);
}

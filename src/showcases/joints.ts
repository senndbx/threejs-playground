import type { RAPIER } from "../engine/PhysicsWorld";
import { connect } from "../engine/joints";
import { addBody, addBox, addGround, addSphere } from "../engine/spawn";
import { spawnRagdoll } from "./ragdoll";
import { addShooter } from "./shooter";
import type { Showcase } from "./types";

const rand = (min: number, max: number) => min + Math.random() * (max - min);

export const joints: Showcase = {
  id: "joints",
  title: "Joints",
  hint: "Wrecking ball, hinged doors, a motorized spinner and ragdolls · Click to shoot a ball",

  setup({ engine, gui }) {
    engine.lookAt([4, 8, 20], [0, 2.5, 0]);
    addGround(engine, 60);
    // Long chains of light links holding a heavy ball need more solver work to stay taut.
    engine.physics.world.numSolverIterations = 8;

    // ---------- Wrecking ball: chain of capsules + heavy sphere, ball-and-socket joints ----------
    const anchorPos = { x: -6, y: 10 };
    const links = 10;
    const linkLength = 0.6;
    const anchor = addSphere(engine, { position: [anchorPos.x, anchorPos.y, 0], radius: 0.15, type: "fixed", color: 0x666666 });
    let previous = anchor;
    for (let i = 0; i < links; i++) {
      // Chain starts horizontal (pointing +X) so it swings down when the showcase starts.
      const link = addBody(engine, { kind: "capsule", radius: 0.08, length: linkLength - 0.16 }, {
        position: [anchorPos.x + linkLength * (i + 0.5), anchorPos.y, 0],
        rotation: [0, 0, -Math.PI / 2], // capsules stand on Y; lay this one along X
        color: 0x999999,
        density: 20,
      });
      connect(engine, previous, link, [anchorPos.x + linkLength * i, anchorPos.y, 0]);
      previous = link;
    }
    const ballRadius = 0.7;
    const chainEnd = anchorPos.x + linkLength * links;
    const ball = addSphere(engine, { position: [chainEnd + ballRadius, anchorPos.y, 0], radius: ballRadius, color: 0x333333, density: 6 });
    connect(engine, previous, ball, [chainEnd, anchorPos.y, 0]);

    // Something to smash: a tower under the swing.
    const buildTower = () => {
      for (let y = 0; y < 7; y++) {
        for (const [dx, dz] of [[-0.4, -0.4], [0.4, -0.4], [-0.4, 0.4], [0.4, 0.4]]) {
          addBox(engine, { position: [anchorPos.x - 1 + dx, 0.4 + y * 0.8 + 0.001, dz], size: 0.78 });
        }
      }
    };
    buildTower();

    // ---------- Doors: revolute (hinge) joints with angle limits ----------
    for (const x of [1, 3.5, 6]) {
      const post = addBody(engine, { kind: "cylinder", radius: 0.06, height: 2.3 }, {
        position: [x, 1.15, -4], type: "fixed", color: 0x555555,
      });
      const door = addBox(engine, {
        position: [x + 0.85, 1.1, -4], size: [1.6, 2, 0.1], color: 0x8b5e3c, angularDamping: 0.8,
      });
      connect(engine, post, door, [x, 1.1, -4], { kind: "revolute", axis: [0, 1, 0], limits: [-1.9, 1.9] });
    }

    // ---------- Spinner: a revolute joint with a velocity motor ----------
    const params = { spinnerSpeed: 2, ragdolls: 3 };
    const hub = addBody(engine, { kind: "cylinder", radius: 0.15, height: 1.2 }, {
      position: [6, 0.6, 3], type: "fixed", color: 0x555555,
    });
    const paddles = addBody(engine, [
      { shape: { kind: "box", size: [4, 0.3, 0.15] } },
      { shape: { kind: "box", size: [0.15, 0.3, 4] } },
    ], { position: [6, 0.5, 3], color: 0xc0392b, density: 5 });
    const motor = connect(engine, hub, paddles, [6, 0.5, 3], { kind: "revolute", axis: [0, 1, 0] }) as RAPIER.RevoluteImpulseJoint;
    // factor = how hard the motor pushes toward the target speed.
    const setSpeed = () => motor.configureMotorVelocity(params.spinnerSpeed, 50);
    setSpeed();

    // ---------- Ragdolls ----------
    const dropRagdolls = (count: number) => {
      for (let i = 0; i < count; i++) {
        spawnRagdoll(engine, [rand(4.5, 7.5), 4 + i * 2.5, rand(1.5, 4.5)], [rand(-1, 1), rand(0, Math.PI * 2), rand(-1, 1)]);
      }
    };
    dropRagdolls(params.ragdolls);

    gui.add(params, "spinnerSpeed", -8, 8, 0.1).name("Spinner speed").onChange(setSpeed);
    gui.add(params, "ragdolls", 1, 10, 1).name("Ragdolls per drop");
    gui.add({ drop: () => dropRagdolls(params.ragdolls) }, "drop").name("Drop ragdolls");
    gui.add({ buildTower }, "buildTower").name("Add tower");
    addShooter(engine, gui);
  },
};

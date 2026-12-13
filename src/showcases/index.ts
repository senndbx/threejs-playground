import { boxDrop } from "./boxDrop";
import { boxWall } from "./boxWall";
import { gamepadTester } from "./gamepadTester";
import { joints } from "./joints";
import { player } from "./player";
import { shapes } from "./shapes";
import { visuals } from "./visuals";
import type { Showcase } from "./types";

/** Add new showcases here; the first one is the default. */
export const showcases: Showcase[] = [boxDrop, boxWall, shapes, joints, gamepadTester, player, visuals];

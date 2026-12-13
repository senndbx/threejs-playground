import { boxDrop } from "./boxDrop";
import { boxWall } from "./boxWall";
import { joints } from "./joints";
import { shapes } from "./shapes";
import type { Showcase } from "./types";

/** Add new showcases here; the first one is the default. */
export const showcases: Showcase[] = [boxDrop, boxWall, shapes, joints];

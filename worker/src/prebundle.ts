// Build step: bundles the video templates into a folder so the worker doesn't run webpack at boot.
import { bundleTemplates } from "./render.js";

const out = process.argv[2] || process.env.REMOTION_BUNDLE_DIR || "bundle";
const dir = await bundleTemplates(out);
console.log(`Video templates bundled to ${dir}`);

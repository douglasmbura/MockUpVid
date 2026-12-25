import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Vercel only uploads the web app and Railway only the worker, so neither can import from the other.
describe("3-D device models", () => {
  it.each(["scene3d.ts", "screens3d.ts"])("%s is the same in the web app and the worker", (name) => {
    const root = `${import.meta.dirname}/../../..`;
    expect(readFileSync(`${root}/src/lib/3d/${name}`, "utf8")).toBe(readFileSync(`${root}/worker/src/remotion/${name}`, "utf8"));
  });
});

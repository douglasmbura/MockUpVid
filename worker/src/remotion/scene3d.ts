import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

// This file also exists in the web app (src/lib/3d) for the screenshot mockups; a test keeps both copies the same.
// 1 unit is roughly 10 cm. The worker has no GPU, so shadows are painted textures and the only
// texture that changes per frame is the canvas on each device's screen.

export const LAPTOP = { width: 3.2, depth: 2.2, base: 0.1, lidHeight: 2.06, lidThickness: 0.05, screenW: 3.104, screenH: 1.94 };
export const PHONE = { width: 0.78, height: 1.64, thickness: 0.075, screenW: 0.738, screenH: 0.738 * (844 / 390) };
export const TABLET = { width: 1.9, height: 2.61, thickness: 0.066, screenW: 1.76, screenH: 1.76 * (1151 / 820) };
export const MONITOR = { width: 4.7, height: 2.98, thickness: 0.12, screenW: 4.58, screenH: 4.58 * (904 / 1440), lift: 0.78 };
const FOV = 19;

function roundedRect(w: number, h: number, r: number): THREE.Shape {
  const s = new THREE.Shape();
  const x = -w / 2;
  const y = -h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.absarc(x + w - r, y + r, r, -Math.PI / 2, 0, false);
  s.lineTo(x + w, y + h - r);
  s.absarc(x + w - r, y + h - r, r, 0, Math.PI / 2, false);
  s.lineTo(x + r, y + h);
  s.absarc(x + r, y + h - r, r, Math.PI / 2, Math.PI, false);
  s.lineTo(x, y + r);
  s.absarc(x + r, y + r, r, Math.PI, Math.PI * 1.5, false);
  return s;
}

/** A rounded slab centred on the origin, `t` thick along z including its bevels. */
function slab(w: number, h: number, r: number, t: number, bevel: number): THREE.BufferGeometry {
  const g = new THREE.ExtrudeGeometry(roundedRect(w - bevel * 2, h - bevel * 2, r - bevel), {
    depth: t - bevel * 2,
    bevelEnabled: true,
    bevelSize: bevel,
    bevelThickness: bevel,
    bevelSegments: 4,
    curveSegments: 14,
  });
  g.translate(0, 0, -t / 2 + bevel);
  return g;
}

/** A flat rounded rectangle whose texture coordinates run 0–1 across it. */
function face(w: number, h: number, r: number): THREE.BufferGeometry {
  const g = new THREE.ShapeGeometry(roundedRect(w, h, r), 14);
  const pos = g.attributes.position;
  const uv = g.attributes.uv;
  for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i) / w + 0.5, pos.getY(i) / h + 0.5);
  return g;
}

const metal = (color: string, roughness = 0.36) => new THREE.MeshStandardMaterial({ color, metalness: 0.92, roughness });
const plastic = (color: string, roughness = 0.6) => new THREE.MeshStandardMaterial({ color, metalness: 0.05, roughness });

function canvasTexture(canvas: HTMLCanvasElement): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function makeCanvas(w: number, h: number) {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  return { canvas, ctx: canvas.getContext("2d")! };
}

/** A photo studio seen only in reflections: white walls, big softboxes and a dark strip that gives metal edges contrast. */
function studio(): THREE.Scene {
  const scene = new THREE.Scene();
  const panel = (color: string, strength: number, w: number, h: number, at: [number, number, number]) => {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(strength), side: THREE.DoubleSide }),
    );
    m.position.set(...at);
    m.lookAt(0, 0, 0);
    scene.add(m);
  };
  const room = new THREE.Mesh(new THREE.SphereGeometry(20, 24, 16), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.62, 0.64, 0.68), side: THREE.BackSide }));
  scene.add(room);
  panel("#ffffff", 3.4, 14, 9, [0, 12, 2]);
  panel("#fff6ea", 3.2, 6, 11, [-11, 4, 5]);
  panel("#eaf1ff", 2.2, 5, 11, [12, 3, 3]);
  panel("#ffffff", 1.3, 16, 5, [0, 4, 14]);
  panel("#1b1d22", 1, 3, 14, [-7, 2, 12]);
  panel("#1b1d22", 1, 26, 3, [0, -4, 13]);
  panel("#30333a", 1, 26, 26, [0, -12, 0]);
  return scene;
}

/** A soft shadow lying on the floor. */
function floorShadow(w: number, d: number, opacity: number): THREE.Mesh {
  const { canvas, ctx } = makeCanvas(256, 256);
  ctx.filter = "blur(22px)";
  ctx.fillStyle = "#000";
  ctx.beginPath();
  ctx.roundRect(62, 62, 132, 132, 20);
  ctx.fill();
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry((w * 256) / 132, (d * 256) / 132),
    new THREE.MeshBasicMaterial({ map: canvasTexture(canvas), transparent: true, opacity, depthWrite: false }),
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.renderOrder = -1;
  return mesh;
}

const KEY_ROWS: Array<{ depth: number; keys: Array<[string, number]> }> = [
  { depth: 0.6, keys: [["esc", 1.5], ...Array.from({ length: 12 }, (_, i): [string, number] => [`F${i + 1}`, 1]), ["", 1]] },
  { depth: 1, keys: [..."`1234567890-=".split("").map((k): [string, number] => [k, 1]), ["delete", 1.5]] },
  { depth: 1, keys: [["tab", 1.5], ..."QWERTYUIOP[]\\".split("").map((k): [string, number] => [k, 1])] },
  { depth: 1, keys: [["caps", 1.75], ..."ASDFGHJKL;'".split("").map((k): [string, number] => [k, 1]), ["return", 1.75]] },
  { depth: 1, keys: [["shift", 2.25], ..."ZXCVBNM,./".split("").map((k): [string, number] => [k, 1]), ["shift", 2.25]] },
  { depth: 1, keys: [["fn", 1], ["ctrl", 1], ["alt", 1], ["cmd", 1.25], ["", 5], ["cmd", 1.25], ["alt", 1], ["◀", 1], ["▲", 1], ["▶", 1]] },
];

function keyboard(): THREE.Group {
  const group = new THREE.Group();
  const width = 2.72;
  const unit = width / 14.5;
  const depth = KEY_ROWS.reduce((t, r) => t + r.depth, 0) * unit;
  const well = new THREE.Mesh(face(width + 0.05, depth + 0.05, 0.04), plastic("#0b0c0f", 0.8));
  well.rotation.x = -Math.PI / 2;
  well.position.y = 0.002;
  group.add(well);

  const px = 2048 / width;
  const { canvas, ctx } = makeCanvas(2048, Math.round(depth * px));
  ctx.fillStyle = "#e6e9ee";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const keyMaterial = plastic("#17191e", 0.55);
  const caps: THREE.BufferGeometry[] = [];
  const gap = 0.022;
  const lift = 0.02;
  let z = -depth / 2;
  for (const row of KEY_ROWS) {
    const d = row.depth * unit;
    let x = -width / 2;
    for (const [label, units] of row.keys) {
      const w = units * unit;
      caps.push(new RoundedBoxGeometry(w - gap, lift, d - gap, 2, 0.009).translate(x + w / 2, lift / 2 + 0.002, z + d / 2));
      const size = label.length > 1 ? 0.034 : 0.06;
      ctx.font = `500 ${size * px}px Inter, sans-serif`;
      ctx.fillText(label, (x + w / 2 + width / 2) * px, (z + d / 2 + depth / 2) * px);
      x += w;
    }
    z += d;
  }
  // One mesh for all the keys: a single draw call.
  group.add(new THREE.Mesh(mergeGeometries(caps), keyMaterial));
  const legends = new THREE.Mesh(
    new THREE.PlaneGeometry(width, depth),
    new THREE.MeshBasicMaterial({ map: canvasTexture(canvas), transparent: true, opacity: 0.8, depthWrite: false }),
  );
  legends.rotation.x = -Math.PI / 2;
  legends.position.y = lift + 0.004;
  group.add(legends);
  group.userData.depth = depth;
  return group;
}

export type ScreenCanvas = { ctx: CanvasRenderingContext2D; texture: THREE.CanvasTexture; width: number; height: number };

function screenCanvas(width: number, height: number): ScreenCanvas {
  const { canvas, ctx } = makeCanvas(width, height);
  const texture = canvasTexture(canvas);
  // Redrawn every frame at about its size in the frame, so it needs neither mipmaps nor extra samples.
  texture.generateMipmaps = false;
  texture.minFilter = THREE.LinearFilter;
  texture.anisotropy = 1;
  return { ctx, texture, width, height };
}

export type Laptop = { group: THREE.Group; screen: ScreenCanvas; setOpen: (degrees: number) => void; pointOnScreen: (u: number, v: number) => THREE.Vector3 };

export function createLaptop(color: string, screenPx = 1360): Laptop {
  const { width, depth, base, lidHeight, lidThickness, screenW, screenH } = LAPTOP;
  const body = metal(color);
  const group = new THREE.Group();

  const bottom = new THREE.Mesh(slab(width, depth, 0.13, base, 0.018), body);
  bottom.rotation.x = -Math.PI / 2;
  bottom.position.y = base / 2;
  group.add(bottom);

  const keys = keyboard();
  keys.position.set(0, base, -depth / 2 + 0.2 + keys.userData.depth / 2);
  group.add(keys);

  const pad = new THREE.Mesh(face(1.24, 0.68, 0.045), metal(color, 0.3));
  pad.rotation.x = -Math.PI / 2;
  pad.position.set(0, base + 0.004, depth / 2 - 0.41);
  const padEdge = new THREE.Mesh(face(1.256, 0.696, 0.05), plastic("#24272d"));
  padEdge.rotation.x = -Math.PI / 2;
  padEdge.position.set(0, base + 0.002, depth / 2 - 0.41);
  group.add(padEdge, pad);

  // The lid turns around the back edge. Upright at 90°, its screen faces +z.
  const lid = new THREE.Group();
  lid.position.set(0, base + 0.012, -depth / 2 + 0.05);
  const shell = new THREE.Mesh(slab(width, lidHeight, 0.13, lidThickness, 0.014), body);
  shell.position.set(0, lidHeight / 2, -lidThickness / 2);
  const bezel = new THREE.Mesh(face(width - 0.026, lidHeight - 0.026, 0.117), plastic("#020203", 0.5));
  bezel.position.set(0, lidHeight / 2, 0.003);
  const screen = screenCanvas(screenPx, Math.round(screenPx / 1.6));
  const display = new THREE.Mesh(face(screenW, screenH, 0.075), new THREE.MeshBasicMaterial({ map: screen.texture, toneMapped: false }));
  const displayY = lidHeight / 2 + 0.01;
  display.position.set(0, displayY, 0.007);
  const hinge = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, width * 0.8, 16), plastic("#1b1d22"));
  hinge.rotation.z = Math.PI / 2;
  lid.add(shell, bezel, display, hinge);
  group.add(lid);
  group.add(floorShadow(width, depth, 0.62));

  return {
    group,
    screen,
    setOpen: (degrees) => {
      lid.rotation.x = THREE.MathUtils.degToRad(90 - degrees);
    },
    pointOnScreen: (u, v) => {
      group.updateMatrixWorld(true);
      return lid.localToWorld(new THREE.Vector3((u - 0.5) * screenW, displayY + (0.5 - v) * screenH, 0));
    },
  };
}

export type Phone = { group: THREE.Group; screen: ScreenCanvas };

export function createPhone(color: string, screenPx = 720): Phone {
  const { width, height, thickness, screenW, screenH } = PHONE;
  const group = new THREE.Group();
  const frame = metal(color, 0.3);
  const front = thickness / 2;
  group.add(new THREE.Mesh(slab(width, height, 0.125, thickness, 0.014), frame));

  const glass = new THREE.Mesh(face(width - 0.018, height - 0.018, 0.116), plastic("#020203", 0.2));
  glass.position.z = front + 0.002;
  const screen = screenCanvas(screenPx, Math.round((screenPx * 844) / 390));
  const display = new THREE.Mesh(face(screenW, screenH, 0.1), new THREE.MeshBasicMaterial({ map: screen.texture, toneMapped: false }));
  display.position.z = front + 0.005;
  group.add(glass, display);

  // Back glass and cameras, seen while the phone turns.
  const back = new THREE.Mesh(face(width - 0.03, height - 0.03, 0.11), new THREE.MeshStandardMaterial({ color, metalness: 0.35, roughness: 0.42 }));
  back.rotation.y = Math.PI;
  back.position.z = -front - 0.002;
  const bump = new THREE.Mesh(slab(0.36, 0.36, 0.09, 0.035, 0.01), frame);
  bump.position.set(width / 2 - 0.23, height / 2 - 0.23, -front - 0.012);
  group.add(back, bump);
  for (const [dx, dy] of [[0.075, 0.075], [0.075, -0.075], [-0.075, 0]]) {
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.062, 0.03, 32), metal("#30343b", 0.25));
    const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.046, 0.034, 32), plastic("#05070c", 0.08));
    for (const m of [ring, lens]) {
      m.rotation.x = Math.PI / 2;
      m.position.set(bump.position.x + dx, bump.position.y + dy, -front - 0.036);
      group.add(m);
    }
  }
  for (const [side, y, h] of [[-1, 0.42, 0.07], [-1, 0.27, 0.12], [-1, 0.12, 0.12], [1, 0.24, 0.2]]) {
    const button = new THREE.Mesh(new RoundedBoxGeometry(0.016, h, 0.03, 2, 0.006), frame);
    button.position.set((side * width) / 2, y, 0);
    group.add(button);
  }
  return { group, screen };
}

export function createTablet(color: string, screenPx = 1200): Phone {
  const { width, height, thickness, screenW, screenH } = TABLET;
  const group = new THREE.Group();
  const front = thickness / 2;
  const frame = metal(color, 0.32);
  const glass = new THREE.Mesh(face(width - 0.016, height - 0.016, 0.13), plastic("#020203", 0.3));
  glass.position.z = front + 0.002;
  const screen = screenCanvas(screenPx, Math.round((screenPx * screenH) / screenW));
  const display = new THREE.Mesh(face(screenW, screenH, 0.07), new THREE.MeshBasicMaterial({ map: screen.texture, toneMapped: false }));
  display.position.z = front + 0.005;
  const camera = new THREE.Mesh(new THREE.CircleGeometry(0.011, 20), plastic("#1c2333", 0.1));
  camera.position.set(0, height / 2 - 0.036, front + 0.005);
  const power = new THREE.Mesh(new RoundedBoxGeometry(0.2, 0.014, 0.028, 2, 0.006), frame);
  power.position.set(width / 2 - 0.3, height / 2, 0);
  group.add(new THREE.Mesh(slab(width, height, 0.14, thickness, 0.013), frame), glass, display, camera, power);
  for (const y of [0.92, 0.76]) {
    const button = new THREE.Mesh(new RoundedBoxGeometry(0.014, 0.12, 0.028, 2, 0.006), frame);
    button.position.set(width / 2, y, 0);
    group.add(button);
  }
  return { group, screen };
}

/** A desktop monitor on an aluminium stand, standing on the floor. */
export function createMonitor(color: string, screenPx = 1920): Phone {
  const { width, height, thickness, screenW, screenH, lift } = MONITOR;
  const group = new THREE.Group();
  const body = metal(color, 0.34);
  const y = lift + height / 2;
  const front = thickness / 2;
  const add = (geometry: THREE.BufferGeometry, material: THREE.Material, px: number, py: number, pz: number) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(px, py, pz);
    group.add(mesh);
    return mesh;
  };
  const screen = screenCanvas(screenPx, Math.round((screenPx * screenH) / screenW));
  add(slab(width, height, 0.1, thickness, 0.014), body, 0, y, 0);
  add(face(width - 0.022, height - 0.022, 0.09), plastic("#020203", 0.3), 0, y, front + 0.003);
  add(face(screenW, screenH, 0.04), new THREE.MeshBasicMaterial({ map: screen.texture, toneMapped: false }), 0, y, front + 0.007);
  // The neck leans back from the foot to the middle of the screen's back.
  const neck = add(slab(1.05, 2, 0.05, 0.07, 0.014), body, 0, 0.98, -0.42);
  neck.rotation.x = 0.16;
  const foot = add(slab(1.05, 1.15, 0.06, 0.05, 0.014), body, 0, 0.028, -0.12);
  foot.rotation.x = -Math.PI / 2;
  const shadow = floorShadow(1.15, 1.2, 0.55);
  shadow.position.z = -0.12;
  group.add(shadow);
  return { group, screen };
}

export type Stage = {
  canvas: HTMLCanvasElement;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  render: () => void;
  /** Swaps in materials that only look up a pre-blurred studio reflection: over twice as fast without a GPU. */
  simplify: () => void;
  /** Looks at `target` from the given angles so that `visibleHeight` units fill the frame there. */
  aim: (target: THREE.Vector3, yaw: number, pitch: number, visibleHeight: number) => void;
  /** True once the browser has taken the graphics context away; the stage must then be rebuilt. */
  lost: () => boolean;
  resize: (width: number, height: number) => void;
  dispose: () => void;
};

export function createStage(canvas: HTMLCanvasElement, width: number, height: number): Stage {
  // preserveDrawingBuffer: Remotion takes its screenshot after the draw call has finished.
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(width, height, false);
  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = THREE.NeutralToneMapping;
  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(studio(), 0.03).texture;
  scene.environmentIntensity = 0.95;
  pmrem.dispose();
  const key = new THREE.DirectionalLight("#ffffff", 1.1);
  key.position.set(-4, 7, 5);
  scene.add(key);
  const camera = new THREE.PerspectiveCamera(FOV, width / height, 2, 80);
  return {
    canvas,
    scene,
    camera,
    lost: () => renderer.getContext().isContextLost(),
    simplify: () => {
      const cube = new THREE.WebGLCubeRenderTarget(128, { type: THREE.HalfFloatType });
      const room = new THREE.Scene();
      room.background = scene.environment;
      room.backgroundBlurriness = 0.36;
      const toneMapping = renderer.toneMapping;
      renderer.toneMapping = THREE.NoToneMapping;
      new THREE.CubeCamera(0.1, 50, cube).update(renderer, room);
      renderer.toneMapping = toneMapping;
      const swapped = new Map<THREE.Material, THREE.Material>();
      scene.traverse((o) => {
        const mesh = o as THREE.Mesh;
        const from = mesh.material as THREE.MeshStandardMaterial;
        if (!mesh.isMesh || !from.isMeshStandardMaterial) return;
        if (!swapped.has(from)) {
          const isMetal = from.metalness > 0.3;
          swapped.set(
            from,
            new THREE.MeshBasicMaterial({
              color: from.color,
              envMap: cube.texture,
              combine: isMetal ? THREE.MultiplyOperation : THREE.AddOperation,
              reflectivity: isMetal ? 1 : 0.035,
            }),
          );
        }
        mesh.material = swapped.get(from)!;
      });
    },
    render: () => renderer.render(scene, camera),
    aim: (target, yaw, pitch, visibleHeight) => {
      const d = visibleHeight / (2 * Math.tan(THREE.MathUtils.degToRad(FOV / 2)));
      camera.position.set(
        target.x + d * Math.sin(yaw) * Math.cos(pitch),
        target.y + d * Math.sin(pitch),
        target.z + d * Math.cos(yaw) * Math.cos(pitch),
      );
      camera.lookAt(target);
    },
    resize: (w, h) => {
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    },
    dispose: () => renderer.dispose(),
  };
}

/** Filters a screen for a still picture, where it may be much smaller or larger than its canvas. */
export function sharpen({ texture }: ScreenCanvas) {
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.anisotropy = 8;
}

/** A phone's shadow on the floor below it. */
export const phoneShadow = (width = PHONE.width) => floorShadow(width * 0.8, 0.34, 0.34);

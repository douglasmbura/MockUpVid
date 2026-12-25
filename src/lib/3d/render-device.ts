import * as THREE from "three";
import { captureViewport, type DeviceType } from "@/lib/devices";
import type { DeviceColorTheme } from "@/components/DeviceColorPicker";
import type { DeviceAngle } from "@/lib/device-image";
import { MONITOR, PHONE, TABLET, createLaptop, createMonitor, createPhone, createStage, createTablet, phoneShadow, sharpen, type ScreenCanvas, type Stage } from "./scene3d";
import { drawFullScreen, drawLaptopScreen, drawPhoneScreen, loadPage, type PageBitmap } from "./screens3d";

const COLORS: Record<DeviceColorTheme, string> = { "space-gray": "#6b6e76", silver: "#e6e8ec", gold: "#ecc9a3" };

type Device = { group: THREE.Group; screen: ScreenCanvas };
/** Middle of the device, and the size of a square that holds it from any of the angles. */
const VIEW: Record<DeviceType, { y: number; size: number }> = {
  mobile: { y: PHONE.height / 2 + 0.03, size: 2.05 },
  tablet: { y: TABLET.height / 2 + 0.03, size: 3.1 },
  laptop: { y: 0.92, size: 4.4 },
  desktop: { y: (MONITOR.lift + MONITOR.height) / 2, size: 5.4 },
};
const YAW: Record<DeviceAngle, number> = { front: 0, left: 0.5, right: -0.5 };

let stage: Stage | null = null;
const devices = new Map<string, Device>();
const pages = new Map<string, Promise<PageBitmap>>();

function build(type: DeviceType, theme: DeviceColorTheme): Device {
  const id = `${type}:${theme}`;
  const known = devices.get(id);
  if (known) return known;
  const color = COLORS[theme];
  let device: Device;
  if (type === "laptop") {
    const laptop = createLaptop(color, 2200);
    laptop.setOpen(108);
    device = laptop;
  } else if (type === "desktop") {
    device = createMonitor(color, 2400);
  } else {
    // Phones and tablets stand upright, just above their shadow.
    const { group, screen } = type === "mobile" ? createPhone(color, 1170) : createTablet(color, 1640);
    const { width, height } = type === "mobile" ? PHONE : TABLET;
    group.position.y = height / 2 + 0.03;
    const standing = new THREE.Group();
    standing.add(group, phoneShadow(width));
    device = { group: standing, screen };
  }
  sharpen(device.screen);
  devices.set(id, device);
  return device;
}

/** Cuts the transparent border off. */
function trim(source: HTMLCanvasElement): HTMLCanvasElement {
  const { width, height } = source;
  const copy = document.createElement("canvas");
  copy.width = width;
  copy.height = height;
  const ctx = copy.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(source, 0, 0);
  const { data } = ctx.getImageData(0, 0, width, height);
  let [x0, y0, x1, y1] = [width, height, 0, 0];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 3] < 4) continue;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
  }
  if (x1 <= x0 || y1 <= y0) throw new Error("The device came out empty.");
  const out = document.createElement("canvas");
  out.width = x1 - x0 + 1;
  out.height = y1 - y0 + 1;
  out.getContext("2d")!.drawImage(copy, x0, y0, out.width, out.height, 0, 0, out.width, out.height);
  return out;
}

function load(type: DeviceType, src: string): Promise<PageBitmap> {
  const key = `${type}:${src}`;
  let page = pages.get(key);
  if (!page) {
    const { width, height } = captureViewport(type);
    page = loadPage({ src, viewportWidth: width, viewportHeight: height, pageHeight: height });
    page.catch(() => pages.delete(key));
    pages.set(key, page);
    // Decoded screenshots are large: keep only the latest ones.
    if (pages.size > 12) pages.delete(pages.keys().next().value!);
  }
  return page;
}

/** Draws a device showing the screenshot and returns a transparent PNG. `size` is the square it is drawn in, in px. */
export async function renderDevice(type: DeviceType, src: string, theme: DeviceColorTheme, angle: DeviceAngle, size: number): Promise<Blob> {
  const [bitmap] = await Promise.all([load(type, src), document.fonts.ready]);
  stage ??= createStage(document.createElement("canvas"), size, size);
  const canvas = stage.canvas;
  stage.resize(size, size);
  const device = build(type, theme);
  const layers = [{ bitmap, scroll: 0, opacity: 1 }];
  if (type === "mobile") drawPhoneScreen(device.screen, layers);
  else if (type === "laptop") drawLaptopScreen(device.screen, layers, null);
  else drawFullScreen(device.screen, layers);

  stage.scene.add(device.group);
  try {
    const view = VIEW[type];
    stage.aim(new THREE.Vector3(0, view.y, 0), YAW[angle], type === "laptop" ? 0.16 : 0.08, view.size);
    stage.render();
  } finally {
    stage.scene.remove(device.group);
  }
  if (stage.lost()) {
    stage = null;
    devices.clear();
    throw new Error("The graphics context was lost.");
  }
  const picture = trim(canvas);
  return new Promise((resolve, reject) => picture.toBlob((b) => (b ? resolve(b) : reject(new Error("PNG export failed."))), "image/png"));
}

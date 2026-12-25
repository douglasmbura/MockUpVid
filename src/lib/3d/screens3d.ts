import type { ScreenCanvas } from "./scene3d";

/** A screenshot and the browser window it was taken in, in CSS px. */
export type ScreenPage = { src: string; viewportWidth: number; viewportHeight: number; pageHeight: number };

/** A captured page, decoded once into a canvas so frames don't decode the screenshot again. */
export type PageBitmap = { canvas: HTMLCanvasElement; page: ScreenPage; topColor: string; topIsDark: boolean; tint: string };

/** The site's most present colour as a soft pastel for the studio backdrop; a cool grey when it has none. */
function backdropTint(source: HTMLCanvasElement): string {
  const small = document.createElement("canvas");
  small.width = 48;
  small.height = 48;
  const ctx = small.getContext("2d", { willReadFrequently: true })!;
  // The first screens matter most, and are what the opening shots show.
  ctx.drawImage(source, 0, 0, source.width, Math.min(source.height, source.width * 1.5), 0, 0, 48, 48);
  const { data } = ctx.getImageData(0, 0, 48, 48);
  const weight = new Array<number>(24).fill(0);
  for (let i = 0; i < data.length; i += 4) {
    const [r, g, b] = [data[i], data[i + 1], data[i + 2]];
    const max = Math.max(r, g, b);
    const d = max - Math.min(r, g, b);
    if (d < 24) continue;
    const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    weight[Math.floor(h * 4) % 24] += d / 255;
  }
  const best = weight.indexOf(Math.max(...weight));
  return weight[best] > 8 ? `hsl(${best * 15 + 7}, 42%, 87%)` : "hsl(215, 22%, 90%)";
}

export async function loadPage(page: ScreenPage): Promise<PageBitmap> {
  const img = new Image();
  img.crossOrigin = "anonymous";
  img.src = page.src;
  await img.decode();
  const canvas = document.createElement("canvas");
  canvas.width = img.naturalWidth;
  canvas.height = img.naturalHeight;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0);
  // The colour in the page's top-left corner carries on behind the phone's status bar.
  const [r, g, b] = ctx.getImageData(3, 3, 1, 1).data;
  return { canvas, page, tint: backdropTint(canvas), topColor: `rgb(${r},${g},${b})`, topIsDark: r * 0.299 + g * 0.587 + b * 0.114 < 140 };
}

export type Layer = { bitmap: PageBitmap; scroll: number; opacity: number };

/** Draws the visible part of the pages below `top` px. Scroll is stretched so the page's very end is reached. */
function drawPages(screen: ScreenCanvas, layers: Layer[], top: number) {
  const { ctx, width, height } = screen;
  ctx.imageSmoothingQuality = "high";
  for (const { bitmap, scroll, opacity } of layers) {
    const { page, canvas } = bitmap;
    const scale = canvas.width / page.viewportWidth;
    const visible = ((height - top) / width) * page.viewportWidth;
    const range = Math.max(0, page.pageHeight - page.viewportHeight);
    const y = range > 0 ? (scroll / range) * Math.max(0, page.pageHeight - visible) : 0;
    ctx.globalAlpha = opacity;
    ctx.drawImage(canvas, 0, y * scale, canvas.width, visible * scale, 0, top, width, height - top);
  }
  ctx.globalAlpha = 1;
}

export type CursorState = { x: number; y: number; pressed: number };

/** Laptop screen: the page edge to edge, and the mouse cursor (in page CSS px). */
export function drawLaptopScreen(screen: ScreenCanvas, layers: Layer[], cursor: CursorState | null) {
  const { ctx, width, height } = screen;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, width, height);
  drawPages(screen, layers, 0);

  if (cursor) {
    const k = width / 1440;
    const x = cursor.x * k;
    const y = cursor.y * k;
    if (cursor.pressed > 0) {
      ctx.strokeStyle = `rgba(45,212,191,${1 - cursor.pressed})`;
      ctx.lineWidth = 4 * k;
      ctx.beginPath();
      ctx.arc(x, y, 42 * k * cursor.pressed, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.save();
    ctx.translate(x, y);
    const s = 1.6 * k * (1 - cursor.pressed * 0.15);
    ctx.scale(s, s);
    ctx.translate(-3, -2);
    const arrow = new Path2D("M3 2l7.5 19 2.6-7.4L21 11 3 2z");
    ctx.lineJoin = "round";
    ctx.fillStyle = "#111";
    ctx.strokeStyle = "#fff";
    ctx.lineWidth = 1.6;
    ctx.fill(arrow);
    ctx.stroke(arrow);
    ctx.restore();
  }
  screen.texture.needsUpdate = true;
}

/** A screen the page fills completely: tablet and monitor. */
export function drawFullScreen(screen: ScreenCanvas, layers: Layer[]) {
  screen.ctx.fillStyle = "#fff";
  screen.ctx.fillRect(0, 0, screen.width, screen.height);
  drawPages(screen, layers, 0);
  screen.texture.needsUpdate = true;
}

/** Phone screen: status bar in the page's own colour, so the notch never covers the website. */
export function drawPhoneScreen(screen: ScreenCanvas, layers: Layer[]) {
  const { ctx, width, height } = screen;
  const main = layers[layers.length - 1];
  // What the page's own viewport leaves free, and at least 40 of the phone's 844 px.
  const view = main ? (width * main.bitmap.page.viewportHeight) / main.bitmap.page.viewportWidth : height;
  const top = Math.round(Math.max(height * (40 / 844), height - view));
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, width, height);
  drawPages(screen, layers, top);
  ctx.fillStyle = main?.bitmap.topColor ?? "#fff";
  ctx.fillRect(0, 0, width, top);

  const ink = main?.bitmap.topIsDark ? "#fff" : "#0b0d12";
  ctx.fillStyle = ink;
  ctx.font = `600 ${top * 0.34}px Inter, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("9:41", width * 0.17, top * 0.58);
  for (let i = 0; i < 4; i++) {
    const h = top * (0.1 + i * 0.05);
    ctx.fillRect(width * (0.75 + i * 0.0115), top * 0.69 - h, width * 0.0077, h);
  }
  ctx.strokeStyle = ink;
  ctx.lineWidth = width * 0.0026;
  ctx.beginPath();
  ctx.roundRect(width * 0.82, top * 0.45, width * 0.056, top * 0.24, top * 0.075);
  ctx.stroke();
  ctx.beginPath();
  ctx.roundRect(width * 0.825, top * 0.495, width * 0.046, top * 0.15, top * 0.04);
  ctx.fill();

  ctx.fillStyle = "#000";
  ctx.beginPath();
  ctx.roundRect(width * 0.35, top * 0.26, width * 0.3, top * 0.62, top);
  ctx.fill();
  screen.texture.needsUpdate = true;
}

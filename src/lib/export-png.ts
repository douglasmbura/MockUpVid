/** Turns a device mockup on the page into a transparent 2x PNG data URL. */
export async function elementToPng(element: HTMLElement): Promise<string> {
  // The plain html2canvas package ignores object-fit and stretches screenshots, so use the maintained fork.
  const { default: html2canvas } = await import("html2canvas-pro");
  const canvas = await html2canvas(element, {
    backgroundColor: null,
    scale: 2,
    useCORS: true,
    logging: false,
    allowTaint: true,
    // The glow belongs to the page; in the image it would be cut off at the edges.
    onclone: (_doc, clone) => {
      clone.querySelectorAll<HTMLElement>(".device-shadow").forEach((el) => (el.style.boxShadow = "none"));
    },
  });
  return canvas.toDataURL("image/png");
}

/** The mark on Free screenshots: a strip added under the device, so it never covers the website. */
export async function addMark(dataUrl: string): Promise<string> {
  const image = new Image();
  image.src = dataUrl;
  await image.decode();
  const { naturalWidth: w, naturalHeight: h } = image;
  // Sized from the area, so it reads the same under a tall phone and a wide monitor.
  const size = Math.max(14, Math.round(Math.sqrt(w * h) * 0.026));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h + Math.round(size * 3);
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(image, 0, 0);
  ctx.font = `600 ${size}px Inter, system-ui, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const text = "Made with MockupVid";
  const pill = { w: Math.min(w, ctx.measureText(text).width + size * 2), h: size * 2 };
  const y = h + size * 0.75;
  ctx.fillStyle = "rgba(15,23,42,0.88)";
  ctx.beginPath();
  ctx.roundRect((w - pill.w) / 2, y, pill.w, pill.h, pill.h / 2);
  ctx.fill();
  ctx.fillStyle = "#fff";
  ctx.fillText(text, w / 2, y + pill.h / 2, pill.w - size);
  return canvas.toDataURL("image/png");
}

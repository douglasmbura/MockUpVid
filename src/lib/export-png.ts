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

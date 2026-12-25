export type DeviceType = "mobile" | "tablet" | "laptop" | "desktop";

/** Status bar strip on the phone, so the camera cutout never covers the website. */
export const PHONE_STATUS_BAR = 22;

/** Outer size and bezel of each device frame, in CSS px. */
export const FRAME_SIZES: Record<DeviceType, { width: number; height: number; bezel: number }> = {
  mobile: { width: 180, height: 372, bezel: 10 },
  tablet: { width: 280, height: 380, bezel: 16 },
  laptop: { width: 400, height: 260, bezel: 12 },
  desktop: { width: 480, height: 300, bezel: 16 },
};

/** The part of a frame that shows the website. */
export function screenSize(type: DeviceType): { width: number; height: number } {
  const { width, height, bezel } = FRAME_SIZES[type];
  return { width: width - bezel * 2, height: height - bezel * 2 - (type === "mobile" ? PHONE_STATUS_BAR : 0) };
}

/** Real browser widths, so each site picks the layout it has for that kind of device. */
const VIEWPORT_WIDTHS: Record<DeviceType, number> = { mobile: 390, tablet: 820, laptop: 1440, desktop: 1440 };

/** Browser window to capture for a device: a real width, with exactly the shape of the frame's screen. */
export function captureViewport(type: DeviceType): { width: number; height: number } {
  const screen = screenSize(type);
  const width = VIEWPORT_WIDTHS[type];
  return { width, height: Math.round((width * screen.height) / screen.width) };
}

"use client";

import { useEffect, useState } from "react";
import type { DeviceColorTheme } from "@/components/DeviceColorPicker";
import type { DeviceType } from "@/lib/devices";
import { addMark, elementToPng } from "@/lib/export-png";

export type DeviceAngle = "left" | "front" | "right";

const PREVIEW_PX = 1100;
const EXPORT_PX = 2800;

let queue: Promise<unknown> = Promise.resolve();

/** One device at a time: they share a single WebGL canvas. three.js is only downloaded when first needed. */
function draw(type: DeviceType, src: string, theme: DeviceColorTheme, angle: DeviceAngle, size: number): Promise<Blob> {
  const job = queue.then(async () => (await import("@/lib/3d/render-device")).renderDevice(type, src, theme, angle, size));
  queue = job.catch(() => undefined);
  return job;
}

/** The device with the screenshot on it as an image URL, or null while it is drawn or when 3-D isn't available. */
export function useDeviceImage(type: DeviceType, src: string | undefined, theme: DeviceColorTheme, angle: DeviceAngle): string | null {
  const [image, setImage] = useState<{ src: string; url: string } | null>(null);

  useEffect(() => {
    if (!src) return;
    let stale = false;
    draw(type, src, theme, angle, PREVIEW_PX)
      .then((blob) => {
        if (!stale) setImage({ src, url: URL.createObjectURL(blob) });
      })
      .catch((e) => {
        console.warn(`3-D ${type} not available, showing the flat frame:`, e);
        if (!stale) setImage(null);
      });
    return () => {
      stale = true;
    };
  }, [type, src, theme, angle]);

  useEffect(() => () => void (image && URL.revokeObjectURL(image.url)), [image]);

  // A new colour or angle keeps the old picture up until the next one is ready; a new website doesn't.
  return image && image.src === src ? image.url : null;
}

const toDataUrl = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });

/** Transparent high-resolution PNG of a device; a picture of the flat frame on the page when 3-D isn't available. */
export async function deviceToPng(
  element: HTMLElement,
  type: DeviceType,
  src: string | undefined,
  theme: DeviceColorTheme,
  angle: DeviceAngle,
  watermark = false,
): Promise<string> {
  const png = await drawDevice(element, type, src, theme, angle);
  return watermark ? addMark(png) : png;
}

async function drawDevice(element: HTMLElement, type: DeviceType, src: string | undefined, theme: DeviceColorTheme, angle: DeviceAngle): Promise<string> {
  if (src) {
    try {
      return await toDataUrl(await draw(type, src, theme, angle, EXPORT_PX));
    } catch (e) {
      console.warn(`3-D export of the ${type} failed, using the flat frame:`, e);
    }
  }
  return elementToPng(element);
}

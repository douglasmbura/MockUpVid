"use client";

import { Rotate3d } from "lucide-react";
import type { DeviceAngle } from "@/lib/device-image";
import { cn } from "@/lib/utils";

const ANGLES: Array<{ id: DeviceAngle; label: string }> = [
  { id: "left", label: "Left" },
  { id: "front", label: "Front" },
  { id: "right", label: "Right" },
];

/** Which way the 3-D devices are turned, on the page and in the exported PNGs. */
export function DeviceAnglePicker({ value, onChange }: { value: DeviceAngle; onChange: (angle: DeviceAngle) => void }) {
  return (
    <div className="flex items-center gap-3">
      <Rotate3d className="w-4 h-4 text-muted-foreground" aria-hidden />
      <div className="flex rounded-full border border-border/60 p-0.5" role="radiogroup" aria-label="Device angle">
        {ANGLES.map((a) => (
          <button
            key={a.id}
            type="button"
            role="radio"
            aria-checked={value === a.id}
            onClick={() => onChange(a.id)}
            className={cn("rounded-full px-3 py-1 text-xs transition-colors", value === a.id ? "bg-primary/15 text-foreground" : "text-muted-foreground hover:text-foreground")}
          >
            {a.label}
          </button>
        ))}
      </div>
    </div>
  );
}

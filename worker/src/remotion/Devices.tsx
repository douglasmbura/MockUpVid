import React from "react";
import { Img } from "remotion";
import type { TourPage } from "./types";

type ScreenLayer = { page: TourPage; scroll: number; x?: number; opacity?: number };

/** The visible part of one or more full-page screenshots inside a device screen. */
export const Screen: React.FC<{ width: number; height: number; layers: ScreenLayer[]; radius?: number; children?: React.ReactNode }> = ({
  width,
  height,
  layers,
  radius = 0,
  children,
}) => (
  <div style={{ position: "relative", width, height, overflow: "hidden", borderRadius: radius, background: "#fff" }}>
    {layers.map(({ page, scroll, x = 0, opacity = 1 }, i) => {
      const scale = width / page.viewportWidth;
      return (
        <Img
          key={`${page.src}-${i}`}
          src={page.src}
          style={{
            position: "absolute",
            left: 0,
            top: 0,
            width,
            transform: `translate3d(${x}px, ${-scroll * scale}px, 0)`,
            opacity,
          }}
        />
      );
    })}
    {children}
  </div>
);

export const BrowserWindow: React.FC<{
  width: number;
  url: string;
  layers: ScreenLayer[];
  dark?: boolean;
  viewport: { width: number; height: number };
  children?: React.ReactNode;
}> = ({ width, url, layers, dark, viewport, children }) => {
  const bar = Math.round(width * 0.032);
  const screenH = Math.round((width * viewport.height) / viewport.width);
  const display = url.replace(/^https?:\/\//, "").replace(/\/$/, "");
  return (
    <div
      style={{
        width,
        borderRadius: 14,
        overflow: "hidden",
        background: dark ? "#1b2230" : "#f4f5f7",
        boxShadow: "0 40px 120px rgba(0,0,0,0.35), 0 0 0 1px rgba(0,0,0,0.08)",
      }}
    >
      <div style={{ height: bar, display: "flex", alignItems: "center", gap: bar * 0.22, padding: `0 ${bar * 0.45}px` }}>
        {["#ff5f57", "#febc2e", "#28c840"].map((c) => (
          <div key={c} style={{ width: bar * 0.3, height: bar * 0.3, borderRadius: "50%", background: c }} />
        ))}
        <div
          style={{
            marginLeft: bar * 0.6,
            flex: 1,
            maxWidth: width * 0.5,
            height: bar * 0.62,
            borderRadius: bar,
            background: dark ? "#0f1520" : "#fff",
            color: dark ? "#9fb0c8" : "#5b6472",
            fontSize: bar * 0.36,
            display: "flex",
            alignItems: "center",
            padding: `0 ${bar * 0.4}px`,
            fontFamily: "Inter, system-ui, sans-serif",
            overflow: "hidden",
            whiteSpace: "nowrap",
          }}
        >
          🔒&nbsp;{display}
        </div>
      </div>
      <Screen width={width} height={screenH} layers={layers}>
        {children}
      </Screen>
    </div>
  );
};

export const Phone: React.FC<{ height: number; layers: ScreenLayer[]; viewport: { width: number; height: number } }> = ({
  height,
  layers,
  viewport,
}) => {
  const bezel = Math.round(height * 0.018);
  const screenH = height - bezel * 2;
  const screenW = Math.round((screenH * viewport.width) / viewport.height);
  const radius = Math.round(height * 0.07);
  return (
    <div
      style={{
        padding: bezel,
        borderRadius: radius,
        background: "linear-gradient(145deg,#2b2f36,#0c0e12)",
        boxShadow: "0 40px 100px rgba(0,0,0,0.45), inset 0 0 0 2px rgba(255,255,255,0.08)",
        position: "relative",
      }}
    >
      <Screen width={screenW} height={screenH} layers={layers} radius={radius - bezel}>
        <div
          style={{
            position: "absolute",
            top: screenH * 0.014,
            left: "50%",
            transform: "translateX(-50%)",
            width: screenW * 0.3,
            height: screenH * 0.04,
            borderRadius: 999,
            background: "#000",
          }}
        />
      </Screen>
    </div>
  );
};

export const Cursor: React.FC<{ x: number; y: number; size: number; pressed: number }> = ({ x, y, size, pressed }) => (
  <div style={{ position: "absolute", left: x, top: y, width: size, height: size, pointerEvents: "none", zIndex: 10 }}>
    {pressed > 0 && (
      <div
        style={{
          position: "absolute",
          left: -size * 1.2 * pressed,
          top: -size * 1.2 * pressed,
          width: size * 2.4 * pressed,
          height: size * 2.4 * pressed,
          borderRadius: "50%",
          border: `${Math.max(2, size * 0.08)}px solid rgba(45, 212, 191, ${1 - pressed})`,
        }}
      />
    )}
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      style={{ transform: `scale(${1 - pressed * 0.15})`, transformOrigin: "0 0", filter: "drop-shadow(0 2px 4px rgba(0,0,0,0.4))" }}
    >
      <path d="M3 2l7.5 19 2.6-7.4L21 11 3 2z" fill="#111" stroke="#fff" strokeWidth="1.6" strokeLinejoin="round" />
    </svg>
  </div>
);

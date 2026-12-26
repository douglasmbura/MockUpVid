import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { AbsoluteFill, cancelRender, continueRender, delayRender, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import * as THREE from "three";
import { createLaptop, createPhone, createStage, phoneShadow, type Laptop, type Phone, type Stage } from "./scene3d";
import { drawLaptopScreen, drawPhoneScreen, loadPage, type Layer, type PageBitmap } from "./screens3d";
import { devicesFor, introFrames, outroFrames, primaryPages } from "./timeline";
import type { Aspect, TourPage, WalkthroughProps } from "./types";
import { BrandLogo, Captions, FONT, Soundtrack, Watermark, clamp, ease, useTour } from "./Walkthrough";

type Style3D = "laptop3d" | "phone3d" | "duo3d";

const LOOK: Record<Style3D, { laptop: string; phone: string }> = {
  laptop3d: { laptop: "#e4e6ea", phone: "#e4e6ea" },
  phone3d: { laptop: "#e4e6ea", phone: "#d5d8dd" },
  duo3d: { laptop: "#e4e6ea", phone: "#d5d8dd" },
};

/** Studio backdrop in the site's own colour, lit from the middle. */
const backdrop = (tint: string) =>
  `radial-gradient(ellipse 80% 85% at 50% 42%, rgba(255,255,255,0.85) 0%, rgba(255,255,255,0.35) 50%, rgba(20,24,40,0.07) 100%), ${tint}`;

type World = { stage: Stage; laptop: Laptop | null; phone: Phone | null; shadow: THREE.Mesh | null; pages: Map<string, PageBitmap> };

const lerp = THREE.MathUtils.lerp;

/** Camera angle while page `i` is on screen; it keeps drifting slowly, and swaps sides when a laptop is alone. */
const pageYaw = (i: number, rel: number, pair: boolean) => {
  const drift = Math.min(rel, 600) * 0.0006;
  return pair ? (i % 2 ? -0.05 - drift * 0.6 : 0.24 - drift) : (i % 2 ? 1 : -1) * (0.36 - drift);
};

type Framing = { height: number; x: number; y: number };
/** What the camera frames during the tour, in units: visible height and the point it looks at. */
const FRAMING: Record<Aspect, { laptop: Framing; pair: Framing; phone: number }> = {
  "16:9": { laptop: { height: 2.9, x: 0, y: 0.96 }, pair: { height: 3.05, x: 0.42, y: 1.02 }, phone: 1.98 },
  "1:1": { laptop: { height: 3.9, x: 0, y: 0.95 }, pair: { height: 4.5, x: 0.3, y: 0.9 }, phone: 2.05 },
  "9:16": { laptop: { height: 6.6, x: 0, y: 0.95 }, pair: { height: 6.7, x: 0, y: 0.1 }, phone: 2.15 },
};

/** Where the phone stands next to the laptop. In a vertical video it stands in front and lower. */
const PHONE_SPOT: Record<Aspect, { x: number; y: number; z: number; scale: number }> = {
  "16:9": { x: 2.2, y: 0.98, z: 0.7, scale: 1.18 },
  "1:1": { x: 1.35, y: 0.62, z: 1.5, scale: 1.25 },
  "9:16": { x: 0, y: -1.35, z: 1.6, scale: 1.75 },
};

export const Walkthrough3D: React.FC<WalkthroughProps> = (props) => {
  const { aspect, watermark, siteTitle, siteUrl } = props;
  const style = props.style as Style3D;
  const look = LOOK[style];
  const { width, height, durationInFrames } = useVideoConfig();
  const frame = useCurrentFrame();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [world, setWorld] = useState<World | null>(null);
  const [handle] = useState(() => delayRender("Building the 3-D scene", { timeoutInMilliseconds: 90_000 }));

  const wants = devicesFor(props);
  const hasLaptop = wants.desktop && props.desktop.length > 0;
  const hasPhone = wants.mobile || !hasLaptop;
  const pages = primaryPages(props);
  const tour = useTour(pages, props.timing);
  const INTRO = introFrames(props.timing);
  const OUTRO = outroFrames(props.timing);
  const outroStart = durationInFrames - OUTRO;
  // A phone alone leaves half of a wide frame free: the title stays there for the whole video.
  const beside = !hasLaptop && aspect === "16:9";
  // Otherwise the device waits under the title until it has been read.
  const introStart = beside ? 0 : INTRO * 0.5;
  const intro = interpolate(frame, [introStart, INTRO + 22], [0, 1], { ...clamp, easing: ease });
  const outro = interpolate(frame, [outroStart, outroStart + 30], [0, 1], { ...clamp, easing: ease });
  // The phone beside a laptop tours its own page.
  const sidePage: TourPage | undefined = hasLaptop && hasPhone ? props.mobile[0] : undefined;

  useEffect(() => {
    let stage: Stage | null = null;
    let cancelled = false;
    (async () => {
      const used = sidePage ? [...pages, sidePage] : pages;
      const [bitmaps] = await Promise.all([Promise.all(used.map(loadPage)), document.fonts.ready]);
      if (cancelled || !canvasRef.current) return;
      stage = createStage(canvasRef.current, width, height);
      const laptop = hasLaptop ? createLaptop(look.laptop) : null;
      const phone = hasPhone ? createPhone(look.phone, sidePage ? 480 : 720) : null;
      const shadow = phone ? phoneShadow() : null;
      if (laptop) stage.scene.add(laptop.group);
      if (phone && shadow) stage.scene.add(phone.group, shadow);
      stage.simplify();
      setWorld({ stage, laptop, phone, shadow, pages: new Map(bitmaps.map((b) => [b.page.src, b])) });
    })().catch((e) => cancelRender(e));
    return () => {
      cancelled = true;
      stage?.dispose();
    };
    // The scene is built once per render tab; every frame below only moves it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const drawn = useRef(-1);
  useLayoutEffect(() => {
    if (!world || drawn.current === frame) return;
    drawn.current = frame;
    const { stage, laptop, phone, shadow } = world;
    const { seg, idx, rel, scroll, enter, prev, target, cursorT, pressed, focus } = tour;
    const layer = (page: TourPage, s: number, opacity = 1): Layer => ({ bitmap: world.pages.get(page.src)!, scroll: s, opacity });
    const layers = [...(prev && enter > 0 ? [layer(prev.page, 0)] : []), ...(seg ? [layer(seg.page, scroll, 1 - enter)] : [])];
    const pair = !!(laptop && phone);
    const framing = FRAMING[aspect];
    const shot = pair ? framing.pair : framing.laptop;
    const t = frame / 30;

    if (laptop) {
      const vw = seg?.page.viewportWidth ?? 1440;
      const to = target ? { x: target.x + target.width / 2, y: target.y + target.height / 2 } : null;
      const cursor =
        to && cursorT > 0
          ? { x: lerp(vw * 0.62, to.x, cursorT), y: lerp(560, to.y, cursorT) - Math.sin(cursorT * Math.PI) * 40, pressed }
          : null;
      drawLaptopScreen(laptop.screen, layers, cursor);
      laptop.setOpen(lerp(lerp(4, 112, interpolate(frame, [introStart, INTRO + 16], [0, 1], { ...clamp, easing: ease })), 6, outro));

      const turn = interpolate(rel, [0, 45], [0, 1], { ...clamp, easing: ease });
      const yaw = idx > 0 && prev ? lerp(pageYaw(idx - 1, prev.duration + rel, pair), pageYaw(idx, rel, pair), turn) : pageYaw(idx, Math.max(0, rel), pair);
      const wide = shot.height * (aspect === "9:16" ? 1 : 1.3);
      // Intro and outro sit lower in the frame to leave room for the title above.
      const titleShot = Math.max(1 - intro, outro);
      const center = new THREE.Vector3(shot.x * (1 - titleShot), lerp(shot.y, wide * (aspect === "9:16" ? 0.08 : 0.24), titleShot), 0);
      // `zoom` runs 1 → 1.32 while the cursor travels to a link, and back on the next page.
      const near = (tour.zoom - 1) / 0.32;
      if (focus && near > 0) {
        const p = laptop.pointOnScreen((focus.x + focus.width / 2) / vw, (focus.y + focus.height / 2) / (vw / 1.6));
        center.lerp(p, near * 0.45);
      }
      stage.aim(center, lerp(yaw, -0.62 + outro * 0.2, titleShot), lerp(0.09, 0.2, titleShot), lerp(shot.height, wide, titleShot) * (1 - near * 0.3));
    }

    if (phone && shadow) {
      if (sidePage) {
        const s = interpolate(frame, [INTRO, outroStart], [0, Math.max(0, sidePage.pageHeight - sidePage.viewportHeight)], { ...clamp, easing: ease });
        drawPhoneScreen(phone.screen, [layer(sidePage, s)]);
        const inT = interpolate(frame, [INTRO + 2, INTRO + 32], [0, 1], { ...clamp, easing: ease }) * (1 - outro);
        const spot = PHONE_SPOT[aspect];
        phone.group.scale.setScalar(spot.scale);
        phone.group.position.set(spot.x + (1 - inT) * (aspect === "16:9" ? 2.6 : 0), spot.y + Math.sin(t * 1.3) * 0.018 - (aspect === "16:9" ? 0 : (1 - inT) * 4), spot.z);
        phone.group.rotation.set(-0.03, -0.12 - (1 - inT) * 1.9 + Math.sin(t * 0.7) * 0.07, 0.015);
        // In front of the laptop (square and vertical videos) there is no floor to cast a shadow on.
        shadow.visible = aspect === "16:9";
        shadow.position.set(phone.group.position.x, 0.004, phone.group.position.z);
        (shadow.material as THREE.MeshBasicMaterial).opacity = 0.45 * inT;
      } else {
        drawPhoneScreen(phone.screen, layers);
        const x = beside ? 0.82 : 0;
        // Turns in from its back, sways while the page scrolls, and turns away at the end.
        const spin = (1 - intro) * -Math.PI * 1.15;
        const sway = -0.3 + Math.sin(t * 0.55) * 0.3;
        const room = beside ? 0 : Math.max(1 - intro, outro);
        phone.group.position.set(x, 0.95 + Math.sin(t * 1.2) * 0.018 + (beside ? (1 - intro) * 0.35 : 0) - room * 0.95, 0);
        phone.group.rotation.set(Math.sin(t * 0.4) * 0.05, sway + spin - outro * 0.35, 0.03 * Math.sin(t * 0.5));
        // The floor sinks with the phone when it makes room for a title.
        shadow.position.set(x, Math.min(0.004, phone.group.position.y - 0.9), 0);
        const visible = lerp(framing.phone * 1.25, framing.phone, intro) * (1 + outro * (beside ? 0 : 0.35));
        stage.aim(new THREE.Vector3(0, 0.93, 0), 0, 0.07, visible);
      }
    }
    stage.render();
    continueRender(handle);
  });

  // Titles
  const tint = world?.pages.get(pages[0]?.src ?? "")?.tint ?? "#e6eaf1";
  const accent = "#0d7f75";
  const ink = "#0f172a";
  const host = siteUrl.replace(/^https?:\/\//, "").replace(/\/$/, "");
  const titleIn = interpolate(frame, [0, 10], [0, 1], { ...clamp, easing: ease });
  const titleOut = interpolate(frame, [INTRO * 0.55, INTRO * 0.55 + 10], [1, 0], clamp);
  const outroIn = interpolate(frame, [outroStart + 12, outroStart + 30], [0, 1], { ...clamp, easing: ease });
  const shown = beside ? titleIn : Math.max(titleIn * titleOut, outroIn);
  const titleSize = width * (aspect === "16:9" ? (beside ? 0.044 : 0.04) : 0.068) * Math.min(1, 26 / Math.max(1, siteTitle.length) + 0.25);

  return (
    <AbsoluteFill style={{ fontFamily: FONT, background: backdrop(tint) }}>
      <canvas ref={canvasRef} width={width} height={height} style={{ position: "absolute", inset: 0, width, height }} />
      <div
        style={{
          position: "absolute",
          left: width * 0.08,
          width: beside ? width * 0.42 : width * 0.84,
          top: beside ? 0 : height * (aspect === "9:16" ? 0.13 : 0.1),
          height: beside ? height : undefined,
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          textAlign: beside ? "left" : "center",
          opacity: shown,
          transform: `translateY(${(1 - shown) * 24}px)`,
        }}
      >
        <div style={{ fontSize: Math.round(titleSize), fontWeight: 800, color: ink, letterSpacing: -titleSize * 0.025, lineHeight: 1.1 }}>{siteTitle}</div>
        <div style={{ fontSize: Math.round(width * (aspect === "16:9" ? 0.017 : 0.032)), marginTop: height * 0.016, color: accent, fontWeight: 600 }}>{host}</div>
      </div>

      {props.audio && <Soundtrack audio={props.audio} />}
      {props.audio?.captions && <Captions audio={props.audio} aspect={aspect} />}
      {props.logo ? <BrandLogo src={props.logo} /> : watermark && <Watermark dark={false} />}
    </AbsoluteFill>
  );
};

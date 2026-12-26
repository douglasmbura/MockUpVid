import React from "react";
import { AbsoluteFill, Easing, Html5Audio, Img, Sequence, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { BrowserWindow, Cursor, Phone } from "./Devices";
import { buildSegments, duckAmount, introFrames, outroFrames, type Segment } from "./timeline";
import type { Timing, TourPage, VideoAudio, WalkthroughProps } from "./types";

export const ease = Easing.bezier(0.45, 0, 0.2, 1);
export const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
export const FONT = "Inter, 'SF Pro Display', system-ui, sans-serif";

function scrollAt(seg: Segment, rel: number, isLast: boolean): number {
  if (rel < seg.scrollStart) return 0;
  if (rel < seg.scrollEnd) return interpolate(rel, [seg.scrollStart, seg.scrollEnd], [0, seg.scrollMax], { ...clamp, easing: ease });
  if (isLast) return seg.scrollMax;
  return interpolate(rel, [seg.scrollEnd, seg.scrollUpEnd], [seg.scrollMax, 0], { ...clamp, easing: ease });
}

/** Everything the screen, cursor and camera need for the current frame. */
export function useTour(pages: TourPage[], timing?: Timing) {
  const frame = useCurrentFrame();
  const segments = buildSegments(pages, timing);
  const idx = Math.max(0, segments.findLastIndex((s) => frame >= s.start));
  const seg = segments[idx];
  const rel = frame - (seg?.start ?? 0);
  const isLast = idx === segments.length - 1;
  const scroll = seg ? scrollAt(seg, rel, isLast) : 0;

  // New page slides in over the previous one.
  const enter = idx > 0 ? interpolate(rel, [0, 14], [1, 0], { ...clamp, easing: ease }) : 0;
  const prev = idx > 0 ? segments[idx - 1] : null;

  const target = seg?.page.next && !isLast ? seg.page.next : null;
  const cursorT = target ? interpolate(rel, [seg.scrollUpEnd, seg.cursorEnd], [0, 1], { ...clamp, easing: ease }) : 0;
  const pressed = target ? interpolate(rel, [seg.cursorEnd, seg.clickEnd], [0, 1], clamp) : 0;
  // Camera zooms toward the link while the cursor travels, then eases back on the next page.
  const zoomIn = target ? interpolate(rel, [seg.scrollUpEnd + 6, seg.clickEnd], [1, 1.32], { ...clamp, easing: ease }) : 1;
  const prevTarget = prev?.page.next;
  const zoomOut = prevTarget ? interpolate(rel, [0, 16], [1.32, 1], { ...clamp, easing: ease }) : 1;

  return { frame, seg, idx, rel, scroll, enter, prev, target, cursorT, pressed, zoom: target ? zoomIn : zoomOut, focus: target ?? prevTarget ?? null, segments };
}

const Background: React.FC<{ style: WalkthroughProps["style"] }> = ({ style }) => {
  const frame = useCurrentFrame();
  if (style === "clean") {
    return <AbsoluteFill style={{ background: "linear-gradient(160deg,#f7f9fc 0%,#e7edf6 100%)" }} />;
  }
  if (style === "midnight") {
    return (
      <AbsoluteFill style={{ background: "#070b14" }}>
        <AbsoluteFill
          style={{
            backgroundImage:
              "linear-gradient(rgba(45,212,191,0.07) 1px, transparent 1px), linear-gradient(90deg, rgba(45,212,191,0.07) 1px, transparent 1px)",
            backgroundSize: "64px 64px",
            maskImage: "radial-gradient(ellipse at center, black 30%, transparent 75%)",
          }}
        />
        <AbsoluteFill style={{ background: "radial-gradient(circle at 50% 55%, rgba(45,212,191,0.22), transparent 55%)" }} />
      </AbsoluteFill>
    );
  }
  // aurora + duo: slowly drifting colour blobs
  const t = frame / 30;
  const blob = (color: string, x: number, y: number, r: number) => (
    <div
      style={{
        position: "absolute",
        left: `${x}%`,
        top: `${y}%`,
        width: r,
        height: r,
        marginLeft: -r / 2,
        marginTop: -r / 2,
        // A soft radial gradient instead of CSS blur: same look, far cheaper to render.
        background: `radial-gradient(circle, ${color} 0%, ${color}88 25%, transparent 68%)`,
        opacity: 0.8,
      }}
    />
  );
  return (
    <AbsoluteFill style={{ background: "#0d1020", overflow: "hidden" }}>
      {blob("#2dd4bf", 20 + Math.sin(t * 0.5) * 8, 25 + Math.cos(t * 0.4) * 6, 1300)}
      {blob("#7c3aed", 80 + Math.cos(t * 0.45) * 8, 30 + Math.sin(t * 0.35) * 8, 1400)}
      {blob("#0ea5e9", 55 + Math.sin(t * 0.3) * 10, 90 + Math.cos(t * 0.5) * 6, 1300)}
    </AbsoluteFill>
  );
};

export const Watermark: React.FC<{ dark: boolean }> = ({ dark }) => (
  <div
    style={{
      position: "absolute",
      right: 36,
      bottom: 32,
      padding: "10px 18px",
      borderRadius: 999,
      fontFamily: FONT,
      fontSize: 24,
      fontWeight: 600,
      color: dark ? "rgba(255,255,255,0.9)" : "rgba(15,23,42,0.85)",
      background: dark ? "rgba(255,255,255,0.12)" : "rgba(255,255,255,0.8)",
      backdropFilter: "blur(8px)",
      zIndex: 50,
    }}
  >
    Made with MockupVid
  </div>
);

/** The customer's logo, on white so that any logo can be read on any background. */
export const BrandLogo: React.FC<{ src: string }> = ({ src }) => (
  <div style={{ position: "absolute", right: 36, bottom: 32, padding: "12px 18px", borderRadius: 18, background: "rgba(255,255,255,0.94)", zIndex: 50, display: "flex" }}>
    <Img src={src} style={{ height: 56, maxWidth: 260, objectFit: "contain" }} />
  </div>
);

// Music levels (tracks are pre-levelled to -18 LUFS, narration to -16 LUFS).
const MUSIC_ALONE = 0.85;
const MUSIC_BETWEEN_LINES = 0.55;
const MUSIC_UNDER_VOICE = 0.2;
/** Narration lines plus looped background music that ducks under the voice and fades at both ends. */
export const Soundtrack: React.FC<{ audio: VideoAudio }> = ({ audio }) => {
  const { durationInFrames, fps } = useVideoConfig();
  const voiced = audio.narration.length > 0;
  const musicVolume = (f: number) => {
    const fade = Math.min(interpolate(f, [0, fps * 0.8], [0, 1], clamp), interpolate(f, [durationInFrames - fps * 1.5, durationInFrames - 1], [1, 0], clamp));
    if (!voiced) return MUSIC_ALONE * fade;
    const d = duckAmount(f, audio.narration);
    return (MUSIC_BETWEEN_LINES - (MUSIC_BETWEEN_LINES - MUSIC_UNDER_VOICE) * d) * fade;
  };
  return (
    <>
      {audio.music && <Html5Audio src={audio.music.src} loop loopVolumeCurveBehavior="extend" volume={musicVolume} />}
      {audio.narration.map((c, i) => (
        <Sequence key={i} from={c.from} durationInFrames={c.frames + 3} layout="none">
          <Html5Audio src={c.src} />
        </Sequence>
      ))}
    </>
  );
};

/** The sentence being spoken, as a caption near the bottom of the frame. */
export const Captions: React.FC<{ audio: VideoAudio; aspect: WalkthroughProps["aspect"] }> = ({ audio, aspect }) => {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const clip = audio.narration.find((c) => frame >= c.from && frame < c.from + c.frames + 6);
  if (!clip) return null;
  const opacity = Math.min(interpolate(frame, [clip.from, clip.from + 5], [0, 1], clamp), interpolate(frame, [clip.from + clip.frames, clip.from + clip.frames + 6], [1, 0], clamp));
  return (
    <AbsoluteFill style={{ justifyContent: "flex-end", alignItems: "center", paddingBottom: aspect === "9:16" ? height * 0.13 : height * 0.07, pointerEvents: "none", zIndex: 40 }}>
      <div
        style={{
          maxWidth: width * (aspect === "16:9" ? 0.7 : 0.86),
          padding: `${Math.round(width * 0.008)}px ${Math.round(width * 0.016)}px`,
          borderRadius: 16,
          background: "rgba(7,11,20,0.78)",
          color: "#fff",
          fontSize: Math.round((aspect === "16:9" ? width * 0.019 : width * 0.036)),
          fontWeight: 600,
          lineHeight: 1.3,
          textAlign: "center",
          opacity,
          transform: `translateY(${(1 - opacity) * 10}px)`,
        }}
      >
        {clip.text}
      </div>
    </AbsoluteFill>
  );
};

export const Walkthrough: React.FC<WalkthroughProps> = (props) => {
  const { style, aspect, watermark, siteTitle, siteUrl } = props;
  const { width, height, fps, durationInFrames } = useVideoConfig();
  const frame = useCurrentFrame();
  const dark = style !== "clean";
  const phoneFirst = aspect === "9:16" && style !== "duo";
  const pages = phoneFirst ? (props.mobile.length ? props.mobile : props.desktop) : props.desktop.length ? props.desktop : props.mobile;
  const usePhone = phoneFirst || (!props.desktop.length && !!props.mobile.length);
  const tour = useTour(pages, props.timing);
  const INTRO = introFrames(props.timing);
  const OUTRO = outroFrames(props.timing);
  const { seg, scroll, enter, prev, target, cursorT, pressed, zoom, focus } = tour;

  // Intro and outro
  const rise = spring({ frame: frame - 4, fps, config: { damping: 200 }, durationInFrames: INTRO + 6 });
  const outroStart = durationInFrames - OUTRO;
  const outro = interpolate(frame, [outroStart, outroStart + 18], [0, 1], { ...clamp, easing: ease });
  const titleIn = interpolate(frame, [0, 14], [0, 1], clamp);
  const titleOut = interpolate(frame, [INTRO - 6, INTRO + 10], [1, 0], clamp);

  const viewport = pages[0] ? { width: pages[0].viewportWidth, height: pages[0].viewportHeight } : { width: 1440, height: 900 };
  const layers = [
    ...(prev && enter > 0 ? [{ page: prev.page, scroll: 0, x: 0 }] : []),
    ...(seg ? [{ page: seg.page, scroll, x: 0, opacity: 1 - enter }] : []),
  ];

  // Device sizes per layout
  const windowWidth = aspect === "1:1" ? Math.round(width * 0.86) : style === "duo" ? Math.round(width * 0.66) : Math.round(width * 0.74);
  const phoneHeight = aspect === "9:16" ? Math.round(height * 0.76) : style === "duo" ? Math.round(height * 0.74) : Math.round(height * 0.8);

  // Cursor in screen coordinates (desktop only).
  const screenScale = windowWidth / viewport.width;
  const bar = Math.round(windowWidth * 0.032);
  const cursorFrom = { x: windowWidth * 0.62, y: bar + (windowWidth * viewport.height) / viewport.width * 0.7 };
  const cursorTo = target
    ? { x: (target.x + target.width / 2) * screenScale, y: bar + (target.y + target.height / 2) * screenScale }
    : cursorFrom;
  const showCursor = !usePhone && !!target && cursorT > 0;
  const cx = interpolate(cursorT, [0, 1], [cursorFrom.x, cursorTo.x]);
  const cy = interpolate(cursorT, [0, 1], [cursorFrom.y, cursorTo.y]) - Math.sin(cursorT * Math.PI) * 40;
  const focusX = focus ? (focus.x + focus.width / 2) * screenScale : windowWidth / 2;
  const focusY = focus ? bar + (focus.y + focus.height / 2) * screenScale : 0;

  const tilt = style === "aurora" ? interpolate(frame, [0, durationInFrames], [-10, 4]) : 0;
  const deviceTransform = `translateY(${(1 - rise) * 260 + outro * -40}px) scale(${0.92 + rise * 0.08 - outro * 0.08})`;

  const duoPhone = style === "duo" && props.mobile.length > 0;
  const mobilePage = duoPhone ? props.mobile[0] : undefined;
  const mobileScroll = mobilePage
    ? interpolate(frame, [INTRO, durationInFrames - OUTRO], [0, Math.max(0, mobilePage.pageHeight - mobilePage.viewportHeight)], { ...clamp, easing: ease })
    : 0;

  return (
    <AbsoluteFill style={{ fontFamily: FONT }}>
      <Background style={style} />

      <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", perspective: 2400 }}>
        <div style={{ transform: deviceTransform, opacity: 1 - outro * 0.9, display: "flex", alignItems: "center", gap: 0 }}>
          {usePhone ? (
            <Phone height={phoneHeight} layers={layers} viewport={viewport} />
          ) : (
            <div
              style={{
                transform: `rotateY(${tilt}deg) rotateX(${tilt ? 4 : 0}deg) scale(${zoom})`,
                transformOrigin: `${focusX}px ${focusY}px`,
                position: "relative",
              }}
            >
              <BrowserWindow width={windowWidth} url={seg?.page.url ?? siteUrl} layers={layers} dark={dark} viewport={viewport} />
              {showCursor && <Cursor x={cx} y={cy} size={Math.round(windowWidth * 0.022)} pressed={pressed} />}
            </div>
          )}
          {duoPhone && mobilePage && (
            <div style={{ marginLeft: -windowWidth * 0.08, marginTop: height * 0.12, zIndex: 2 }}>
              <Phone
                height={phoneHeight * 0.82}
                layers={[{ page: mobilePage, scroll: mobileScroll }]}
                viewport={{ width: mobilePage.viewportWidth, height: mobilePage.viewportHeight }}
              />
            </div>
          )}
        </div>
      </AbsoluteFill>

      {/* Intro title */}
      <AbsoluteFill style={{ alignItems: "center", justifyContent: aspect === "9:16" ? "flex-start" : "center", paddingTop: aspect === "9:16" ? height * 0.08 : 0, opacity: titleIn * titleOut, pointerEvents: "none" }}>
        <div
          style={{
            padding: "28px 44px",
            borderRadius: 28,
            background: dark ? "rgba(7,11,20,0.72)" : "rgba(255,255,255,0.85)",
            backdropFilter: "blur(16px)",
            textAlign: "center",
            transform: `translateY(${(1 - titleIn) * 24}px)`,
          }}
        >
          <div style={{ fontSize: Math.round(width * 0.034), fontWeight: 800, color: dark ? "#fff" : "#0f172a", letterSpacing: -1 }}>{siteTitle}</div>
          <div style={{ fontSize: Math.round(width * 0.016), marginTop: 8, color: dark ? "#5eead4" : "#0d9488", fontWeight: 600 }}>
            {siteUrl.replace(/^https?:\/\//, "").replace(/\/$/, "")}
          </div>
        </div>
      </AbsoluteFill>

      {/* Outro */}
      <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", opacity: outro }}>
        <div style={{ textAlign: "center", transform: `scale(${0.94 + outro * 0.06})` }}>
          <div style={{ fontSize: Math.round(width * 0.042), fontWeight: 800, color: dark ? "#fff" : "#0f172a", letterSpacing: -1.5 }}>{siteTitle}</div>
          <div style={{ fontSize: Math.round(width * 0.02), marginTop: 12, color: dark ? "#5eead4" : "#0d9488", fontWeight: 600 }}>
            {siteUrl.replace(/^https?:\/\//, "").replace(/\/$/, "")}
          </div>
        </div>
      </AbsoluteFill>

      {props.audio && <Soundtrack audio={props.audio} />}
      {props.audio?.captions && <Captions audio={props.audio} aspect={aspect} />}
      {props.logo ? <BrandLogo src={props.logo} /> : watermark && <Watermark dark={dark} />}
    </AbsoluteFill>
  );
};

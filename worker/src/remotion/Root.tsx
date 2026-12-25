import React from "react";
import { Composition } from "remotion";
import { Walkthrough } from "./Walkthrough";
import { Walkthrough3D } from "./Walkthrough3D";
import { is3d, totalFrames } from "./timeline";
import { DIMENSIONS, FPS, type WalkthroughProps } from "./types";

const defaultProps: WalkthroughProps = {
  siteTitle: "Example",
  siteUrl: "https://example.com",
  style: "aurora",
  aspect: "16:9",
  watermark: true,
  desktop: [],
  mobile: [],
};

const Video: React.FC<WalkthroughProps> = (props) => (is3d(props.style) ? <Walkthrough3D {...props} /> : <Walkthrough {...props} />);

export const Root: React.FC = () => (
  <Composition
    id="Walkthrough"
    component={Video as unknown as React.FC<Record<string, unknown>>}
    fps={FPS}
    width={1920}
    height={1080}
    durationInFrames={300}
    defaultProps={defaultProps as unknown as Record<string, unknown>}
    calculateMetadata={({ props }) => {
      const p = props as unknown as WalkthroughProps;
      return { durationInFrames: totalFrames(p), ...DIMENSIONS[p.aspect] };
    }}
  />
);

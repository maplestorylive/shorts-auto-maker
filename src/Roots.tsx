import React from "react";
import { Composition } from "remotion";
import { ShortsVideo, ShortsProps } from "./ShortsVideo";

export const RemotionRoot: React.FC = () => {
  return (
    <Composition
      id="ShortsVideo"
      component={ShortsVideo}
      durationInFrames={300}
      fps={30}
      width={1080}
      height={1920}
      defaultProps={{
        topTitle: "캐나다 카페 주문 영어",
        scenes: [],
      }}
      calculateMetadata={({ props }: { props: ShortsProps }) => {
        const totalFrames = props.scenes.reduce(
          (sum, s) => sum + s.durationInFrames,
          0
        );
        return {
          durationInFrames: totalFrames > 0 ? totalFrames : 300,
        };
      }}
    />
  );
};

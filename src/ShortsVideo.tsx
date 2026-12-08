import React from "react";
import {
  AbsoluteFill,
  Audio,
  Img,
  Series,
  interpolate,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { loadFont } from "@remotion/google-fonts/NotoSansKR";

const { fontFamily } = loadFont();

export type SceneItem = {
  text: string;
  audioFile: string;
  imageFile: string;
  durationInFrames: number;
};

export type ShortsProps = {
  topTitle: string;
  scenes: SceneItem[];
};

const SceneView: React.FC<{ scene: SceneItem; index: number }> = ({
  scene,
  index,
}) => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();

  // 짝수/홀수 장면에 따라 부드럽게 확대·축소 교차
  const scale =
    index % 2 === 0
      ? interpolate(frame, [0, durationInFrames], [1, 1.08], {
          extrapolateRight: "clamp",
        })
      : interpolate(frame, [0, durationInFrames], [1.08, 1], {
          extrapolateRight: "clamp",
        });

  return (
    <AbsoluteFill>
      <Audio src={staticFile(scene.audioFile)} />

      {/* 하단 이미지 영역 */}
      <div
        style={{
          position: "absolute",
          top: 450,
          left: 0,
          width: 1080,
          height: 1470,
          overflow: "hidden",
        }}
      >
        <Img
          src={staticFile(scene.imageFile)}
          style={{
            width: "100%",
            height: "100%",
            objectFit: "cover",
            transform: `scale(${scale})`,
          }}
        />
        {/* 자막 가독성을 위한 은은한 어두운 그라데이션 */}
        <div
          style={{
            position: "absolute",
            inset: 0,
            background:
              "linear-gradient(to bottom, rgba(0,0,0,0.35) 0%, rgba(0,0,0,0) 35%, rgba(0,0,0,0.45) 100%)",
          }}
        />
      </div>

      {/* 2줄 깔끔한 자막 (단어 중간 끊김 방지) */}
      <div
        style={{
          position: "absolute",
          top: 860,
          left: 0,
          width: "100%",
          display: "flex",
          justifyContent: "center",
          padding: "0 70px",
          boxSizing: "border-box",
        }}
      >
        <div
          style={{
            fontFamily,
            fontSize: 58,
            fontWeight: 900,
            color: "#FFFFFF",
            textAlign: "center",
            lineHeight: 1.35,
            wordBreak: "keep-all",
            textShadow:
              "-4px -4px 0 #000, 4px -4px 0 #000, -4px 4px 0 #000, 4px 4px 0 #000, 0 6px 18px rgba(0,0,0,0.7)",
          }}
        >
          {scene.text}
        </div>
      </div>
    </AbsoluteFill>
  );
};

export const ShortsVideo: React.FC<ShortsProps> = ({ topTitle, scenes }) => {
  return (
    <AbsoluteFill style={{ backgroundColor: "#FBF8F1" }}>
      {/* 장면 순차 재생 */}
      <Series>
        {scenes.map((scene, index) => (
          <Series.Sequence
            key={index}
            durationInFrames={scene.durationInFrames}
          >
            <SceneView scene={scene} index={index} />
          </Series.Sequence>
        ))}
      </Series>

      {/* 상단 고정 노란 제목 영역 */}
      <div
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          width: 1080,
          height: 450,
          backgroundColor: "#FBF8F1",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: "110px 40px 20px 40px",
          boxSizing: "border-box",
        }}
      >
        <div
          style={{
            fontFamily,
            backgroundColor: "#F4D03F",
            color: "#111111",
            fontSize: 62,
            fontWeight: 900,
            padding: "20px 44px",
            borderRadius: 14,
            textAlign: "center",
            lineHeight: 1.2,
            wordBreak: "keep-all",
            boxShadow: "0 8px 20px rgba(0,0,0,0.08)",
          }}
        >
          {topTitle}
        </div>
      </div>
    </AbsoluteFill>
  );
};

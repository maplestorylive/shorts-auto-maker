import React from "react";
import {
  AbsoluteFill,
  Audio,
  Img,
  Series,
  interpolate,
  staticFile,
  useCurrentFrame,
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
  const sceneDuration = Math.max(scene.durationInFrames, 1);

  // 장면 길이에 맞춘 부드러운 줌인/줌아웃
  const scale =
    index % 2 === 0
      ? interpolate(frame, [0, sceneDuration], [1, 1.12], {
          extrapolateRight: "clamp",
        })
      : interpolate(frame, [0, sceneDuration], [1.12, 1], {
          extrapolateRight: "clamp",
        });

  // 문장 단위로 자막을 쪼개 글자 수 비율에 맞춰 순차 표시
  const rawSentences = scene.text
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const sentences = rawSentences.length > 0 ? rawSentences : [scene.text];
  const totalChars = sentences.reduce((acc, s) => acc + s.length, 0) || 1;

  let currentText = sentences[sentences.length - 1];
  let accumulatedFrames = 0;
  for (const s of sentences) {
    const segFrames = (s.length / totalChars) * sceneDuration;
    if (frame <= accumulatedFrames + segFrames) {
      currentText = s;
      break;
    }
    accumulatedFrames += segFrames;
  }

  return (
    <AbsoluteFill>
      <Audio src={staticFile(scene.audioFile)} />

      {/* 전체 화면 배경 이미지 */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          width: 1080,
          height: 1920,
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
        {/* 자막 가독성을 높인 중앙 강화 어두운 필터 */}
        <div
          style={{
            position: "absolute",
            inset: 0,
            background:
              "linear-gradient(to bottom, rgba(0,0,0,0.5) 0%, rgba(0,0,0,0.35) 30%, rgba(0,0,0,0.45) 60%, rgba(0,0,0,0.65) 100%)",
          }}
        />
      </div>

      {/* 중앙 2줄 자막 (문장별 자동 전환) */}
      <div
        style={{
          position: "absolute",
          top: 900,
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
            fontSize: 62,
            fontWeight: 900,
            color: "#FFFFFF",
            textAlign: "center",
            lineHeight: 1.35,
            wordBreak: "keep-all",
            textShadow:
              "-4px -4px 0 #000, 4px -4px 0 #000, -4px 4px 0 #000, 4px 4px 0 #000, 0 6px 18px rgba(0,0,0,0.85)",
          }}
        >
          {currentText}
        </div>
      </div>
    </AbsoluteFill>
  );
};

export const ShortsVideo: React.FC<ShortsProps> = ({ topTitle, scenes }) => {
  return (
    <AbsoluteFill style={{ backgroundColor: "#000000" }}>
      {/* 배경음악: public/bgm.mp3 업로드 후 아래 주석(//)을 해제하세요 */}
      {/* <Audio src={staticFile("bgm.mp3")} volume={0.12} loop /> */}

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

      {/* 상단 고정 노란 제목 */}
      <div
        style={{
          position: "absolute",
          top: 180,
          left: 0,
          width: 1080,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: "0 40px",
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
            boxShadow: "0 8px 24px rgba(0,0,0,0.35)",
          }}
        >
          {topTitle}
        </div>
      </div>
    </AbsoluteFill>
  );
};

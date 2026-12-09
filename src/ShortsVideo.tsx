import React from "react";
import {
  AbsoluteFill,
  Audio,
  Img,
  OffthreadVideo,
  Series,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { loadFont } from "@remotion/google-fonts/NotoSansKR";

const { fontFamily } = loadFont();

export type SubtitleCue = {
  text: string;
  startFrame: number;
  endFrame: number;
};

export type SceneItem = {
  text: string;
  audioFile: string;
  mediaType: "video" | "image";
  mediaFile: string;
  durationInFrames: number;
  cues?: SubtitleCue[];
};

export type ShortsProps = {
  topTitle: string;
  scenes: SceneItem[];
};

// 숫자·금액·날짜·영문 약어를 자동으로 노란색 강조
const HIGHLIGHT_REGEX =
  /([A-Z]{2,}[A-Za-z0-9]*|eSIM|\d[\d,.]*(?:%|달러|원|년|월|일|주|개월|시간|분|초|배|명|개|CAD|USD|KRW)?)/g;

const renderHighlightedText = (text: string) => {
  const parts = text.split(HIGHLIGHT_REGEX);
  return parts.map((part, i) => {
    if (!part) return null;
    const isHighlight = new RegExp(`^${HIGHLIGHT_REGEX.source}$`).test(part);
    return isHighlight ? (
      <span key={i} style={{ color: "#F4D03F" }}>
        {part}
      </span>
    ) : (
      <React.Fragment key={i}>{part}</React.Fragment>
    );
  });
};

const SceneView: React.FC<{ scene: SceneItem; index: number }> = ({
  scene,
  index,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const sceneDuration = Math.max(scene.durationInFrames, 1);

  // 이미지일 때만 줌인/줌아웃 적용 (영상은 자체 움직임 유지)
  const scale =
    scene.mediaType === "image"
      ? index % 2 === 0
        ? interpolate(frame, [0, sceneDuration], [1, 1.12], {
            extrapolateRight: "clamp",
          })
        : interpolate(frame, [0, sceneDuration], [1.12, 1], {
            extrapolateRight: "clamp",
          })
      : 1;

  // 현재 프레임에 맞는 칼싱크 자막 찾기
  const cues =
    scene.cues && scene.cues.length > 0
      ? scene.cues
      : [{ text: scene.text, startFrame: 0, endFrame: sceneDuration }];

  const activeCue =
    cues.find((c) => frame >= c.startFrame && frame <= c.endFrame) ||
    cues[cues.length - 1];

  // 자막 팝인(Pop-in) 애니메이션
  const pop = spring({
    frame: Math.max(0, frame - activeCue.startFrame),
    fps,
    config: { damping: 14, stiffness: 220, mass: 0.6 },
  });
  const textScale = interpolate(pop, [0, 1], [0.88, 1]);
  const textOpacity = interpolate(pop, [0, 1], [0.3, 1]);

  return (
    <AbsoluteFill>
      <Audio src={staticFile(scene.audioFile)} />

      {/* 전체 화면 배경 (영상 또는 이미지) */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          width: 1080,
          height: 1920,
          overflow: "hidden",
        }}
      >
        {scene.mediaType === "video" ? (
          <OffthreadVideo
            src={staticFile(scene.mediaFile)}
            muted
            style={{
              width: "100%",
              height: "100%",
              objectFit: "cover",
            }}
          />
        ) : (
          <Img
            src={staticFile(scene.mediaFile)}
            style={{
              width: "100%",
              height: "100%",
              objectFit: "cover",
              transform: `scale(${scale})`,
            }}
          />
        )}

        {/* 자막 가독성을 높이는 어두운 그라데이션 필터 */}
        <div
          style={{
            position: "absolute",
            inset: 0,
            background:
              "linear-gradient(to bottom, rgba(0,0,0,0.5) 0%, rgba(0,0,0,0.35) 30%, rgba(0,0,0,0.45) 60%, rgba(0,0,0,0.65) 100%)",
          }}
        />
      </div>

      {/* 중앙 칼싱크 팝인 자막 */}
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
            fontSize: 64,
            fontWeight: 900,
            color: "#FFFFFF",
            textAlign: "center",
            lineHeight: 1.35,
            wordBreak: "keep-all",
            transform: `scale(${textScale})`,
            opacity: textOpacity,
            textShadow:
              "-4px -4px 0 #000, 4px -4px 0 #000, -4px 4px 0 #000, 4px 4px 0 #000, 0 6px 18px rgba(0,0,0,0.85)",
          }}
        >
          {renderHighlightedText(activeCue.text)}
        </div>
      </div>
    </AbsoluteFill>
  );
};

export const ShortsVideo: React.FC<ShortsProps> = ({ topTitle, scenes }) => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const progress = Math.min(100, Math.max(0, (frame / durationInFrames) * 100));

  return (
    <AbsoluteFill style={{ backgroundColor: "#000000" }}>
      <Audio src={staticFile("bgm.mp3")} volume={0.12} loop />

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

      {/* 하단 진행 바 (Progress Bar) */}
      <div
        style={{
          position: "absolute",
          bottom: 0,
          left: 0,
          width: "100%",
          height: 14,
          backgroundColor: "rgba(255,255,255,0.2)",
        }}
      >
        <div
          style={{
            width: `${progress}%`,
            height: "100%",
            backgroundColor: "#F4D03F",
          }}
        />
      </div>
    </AbsoluteFill>
  );
};

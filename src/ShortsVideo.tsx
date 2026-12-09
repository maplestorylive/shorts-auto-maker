import React from "react";
import {
  AbsoluteFill,
  Audio,
  Html5Audio,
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
  /([A-Z]{2,}[A-Za-z0-9]*|eSIM|\$?\d[\d,.]*(?:%|달러|원|년|월|일|주|개월|시간|분|초|배|명|개|CAD|USD|KRW)?)/g;

// 장면에서 가장 임팩트 있는 핵심 수치 1개 추출 (글래스 카드용)
const STAT_BADGE_REGEX =
  /(\$?\d[\d,.]*(?:%|달러|원|년|월|일|개월|배|CAD|USD|KRW))/;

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

const SceneView: React.FC<{
  scene: SceneItem;
  index: number;
  totalScenes: number;
}> = ({ scene, index, totalScenes }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const sceneDuration = Math.max(scene.durationInFrames, 1);
  const isLastScene = index === totalScenes - 1;

  // 부드러운 장면 전환 페이드인
  const sceneFade = interpolate(frame, [0, 6], [0.4, 1], {
    extrapolateRight: "clamp",
  });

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

  // 핵심 숫자 글래스 카드 애니메이션
  const statMatch = scene.text.match(STAT_BADGE_REGEX);
  const heroStat = statMatch ? statMatch[1] : null;
  const badgePop = spring({
    frame: Math.max(0, frame - 4),
    fps,
    config: { damping: 12, stiffness: 180, mass: 0.7 },
  });
  const badgeScale = interpolate(badgePop, [0, 1], [0.7, 1]);
  const badgeY = interpolate(badgePop, [0, 1], [30, 0]);

  // 마지막 컷 CTA 배너 슬라이드업 애니메이션
  const ctaPop = spring({
    frame: Math.max(0, frame - 10),
    fps,
    config: { damping: 15, stiffness: 160, mass: 0.8 },
  });
  const ctaY = interpolate(ctaPop, [0, 1], [80, 0]);

  return (
    <AbsoluteFill style={{ opacity: sceneFade }}>
      <Audio src={staticFile(scene.audioFile)} />
      {/* 효과음(선택): public/pop.mp3 업로드 후 아래 주석 해제 */}
      {/* <Audio src={staticFile("pop.mp3")} volume={0.25} /> */}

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
              "linear-gradient(to bottom, rgba(0,0,0,0.55) 0%, rgba(0,0,0,0.35) 30%, rgba(0,0,0,0.48) 60%, rgba(0,0,0,0.72) 100%)",
          }}
        />
      </div>

      {/* 핵심 숫자 글래스모피즘 인포그래픽 카드 (수치가 있는 장면에만 자동 표시) */}
      {heroStat && (
        <div
          style={{
            position: "absolute",
            top: 670,
            left: 0,
            width: "100%",
            display: "flex",
            justifyContent: "center",
            transform: `translateY(${badgeY}px) scale(${badgeScale})`,
            opacity: badgePop,
          }}
        >
          <div
            style={{
              fontFamily,
              backgroundColor: "rgba(17, 17, 17, 0.72)",
              border: "3px solid #F4D03F",
              borderRadius: 24,
              padding: "18px 46px",
              color: "#F4D03F",
              fontSize: 78,
              fontWeight: 900,
              letterSpacing: "-1px",
              boxShadow: "0 12px 32px rgba(0,0,0,0.5)",
            }}
          >
            {heroStat}
          </div>
        </div>
      )}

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

      {/* 마지막 장면 전용 프로필 링크 CTA 배너 */}
      {isLastScene && (
        <div
          style={{
            position: "absolute",
            bottom: 240,
            left: 0,
            width: "100%",
            display: "flex",
            justifyContent: "center",
            padding: "0 60px",
            boxSizing: "border-box",
            transform: `translateY(${ctaY}px)`,
            opacity: ctaPop,
          }}
        >
          <div
            style={{
              fontFamily,
              backgroundColor: "rgba(244, 208, 63, 0.95)",
              color: "#111111",
              fontSize: 40,
              fontWeight: 900,
              padding: "22px 40px",
              borderRadius: 50,
              textAlign: "center",
              boxShadow: "0 10px 30px rgba(0,0,0,0.5)",
            }}
          >
            🍁 프로필 링크에서 혜택·필수템 바로 확인
          </div>
        </div>
      )}
    </AbsoluteFill>
  );
};

export const ShortsVideo: React.FC<ShortsProps> = ({ topTitle, scenes }) => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const progress = Math.min(100, Math.max(0, (frame / durationInFrames) * 100));

  // 현재 몇 번째 장면인지 계산 (진행 단계 배지용)
  let currentStep = 1;
  let acc = 0;
  for (let i = 0; i < scenes.length; i++) {
    acc += scenes[i].durationInFrames;
    if (frame < acc) {
      currentStep = i + 1;
      break;
    }
  }

  return (
    <AbsoluteFill style={{ backgroundColor: "#000000" }}>
      <Html5Audio src={staticFile("bgm.mp3")} volume={0.12} loop />

      <Series>
        {scenes.map((scene, index) => (
          <Series.Sequence
            key={index}
            durationInFrames={scene.durationInFrames}
          >
            <SceneView
              scene={scene}
              index={index}
              totalScenes={scenes.length}
            />
          </Series.Sequence>
        ))}
      </Series>

      {/* 상단 고정 노란 제목 + 단계 배지 */}
      <div
        style={{
          position: "absolute",
          top: 170,
          left: 0,
          width: 1080,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: 18,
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
        <div
          style={{
            fontFamily,
            backgroundColor: "rgba(0, 0, 0, 0.65)",
            border: "2px solid rgba(255, 255, 255, 0.35)",
            color: "#FFFFFF",
            fontSize: 30,
            fontWeight: 800,
            padding: "8px 26px",
            borderRadius: 30,
            letterSpacing: "2px",
          }}
        >
          {`0${currentStep} / 0${scenes.length}`}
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

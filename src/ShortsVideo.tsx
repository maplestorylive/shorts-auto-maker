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
  statLabel?: string | null;
};

export type ShortsProps = {
  topTitle: string;
  scenes: SceneItem[];
};

const HIGHLIGHT_REGEX =
  /([A-Z]{2,}[A-Za-z0-9]*|eSIM|\$?\d[\d,.]*(?:%|달러|원|년|월|일|주|개월|시간|분|초|배|명|개|V|CAD|USD|KRW)?)/g;

// 날짜(월/일)를 제외한 핵심 금액·한도·비율·전압 수치 우선 매칭
const STAT_MATCH_REGEX =
  /(\$?\d[\d,.]*(?:\s*(?:만|억)?\s*(?:달러|원|CAD|USD|KRW))|\d+(?:\.\d+)?\s*%|\d+\s*V)/i;

const DATE_ONLY_REGEX = /^\d{1,2}월\s*\d{1,2}일$/;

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

const AnimatedStatBadge: React.FC<{
  rawText: string;
  label?: string | null;
}> = ({ rawText, label }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const numMatch = rawText.match(/(\d+(?:[.,]\d+)?)/);
  if (!numMatch) return null;

  const targetNum = parseFloat(numMatch[1].replace(/,/g, ""));
  const hasDecimal = numMatch[1].includes(".");
  const decimals = hasDecimal ? numMatch[1].split(".")[1].length : 0;

  const numStartIdx = rawText.indexOf(numMatch[1]);
  const prefix = rawText.slice(0, numStartIdx);
  const suffix = rawText.slice(numStartIdx + numMatch[1].length);

  // 등장 애니메이션 (0~18프레임)
  const enterSpring = spring({
    frame: Math.max(0, frame - 3),
    fps,
    config: { damping: 13, stiffness: 200, mass: 0.65 },
  });

  // 0 -> 목표 수치 카운트업 (4~26프레임)
  const countProgress = interpolate(frame, [4, 26], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const easedCount = 1 - Math.pow(1 - countProgress, 3);
  const currentVal = targetNum * easedCount;
  const formattedNumber = hasDecimal
    ? currentVal.toFixed(decimals)
    : Math.round(currentVal).toLocaleString();

  // 등장 이후 미세한 리듬 펄스
  const pulse = 1 + Math.sin(frame * 0.18) * 0.025;
  const scale = interpolate(enterSpring, [0, 1], [0.72, 1]) * pulse;
  const translateY = interpolate(enterSpring, [0, 1], [36, 0]);

  return (
    <div
      style={{
        position: "absolute",
        top: 630,
        left: 0,
        width: "100%",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: 8,
        transform: `translateY(${translateY}px) scale(${scale})`,
        opacity: enterSpring,
        zIndex: 4,
      }}
    >
      {label && (
        <div
          style={{
            fontFamily,
            backgroundColor: "rgba(0, 0, 0, 0.78)",
            color: "#FFFFFF",
            fontSize: 28,
            fontWeight: 700,
            padding: "6px 20px",
            borderRadius: 999,
            letterSpacing: "0.5px",
          }}
        >
          {label}
        </div>
      )}
      <div
        style={{
          fontFamily,
          backgroundColor: "rgba(17, 17, 17, 0.86)",
          border: "3px solid #F4D03F",
          borderRadius: 24,
          padding: "16px 42px",
          color: "#F4D03F",
          fontSize: 74,
          fontWeight: 900,
          lineHeight: 1.05,
          letterSpacing: "-1px",
          boxShadow: "0 14px 34px rgba(0,0,0,0.55)",
        }}
      >
        {`${prefix}${formattedNumber}${suffix}`}
      </div>
    </div>
  );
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

  const sceneFade = interpolate(frame, [0, 6], [0.45, 1], {
    extrapolateRight: "clamp",
  });

  // 정적 이미지를 지루하지 않게 움직이는 줌/패닝 모션
  const zoomScale =
    scene.mediaType === "image"
      ? index % 2 === 0
        ? interpolate(frame, [0, sceneDuration], [1.02, 1.14], {
            extrapolateRight: "clamp",
          })
        : interpolate(frame, [0, sceneDuration], [1.14, 1.02], {
            extrapolateRight: "clamp",
          })
      : 1;

  const panX =
    scene.mediaType === "image"
      ? interpolate(frame, [0, sceneDuration], [-18, 18], {
          extrapolateRight: "clamp",
        })
      : 0;

  const cues =
    scene.cues && scene.cues.length > 0
      ? scene.cues
      : [{ text: scene.text, startFrame: 0, endFrame: sceneDuration }];

  const activeCue =
    cues.find((c) => frame >= c.startFrame && frame <= c.endFrame) ||
    cues[cues.length - 1];

  const cueLocalFrame = Math.max(0, frame - activeCue.startFrame);
  const pop = spring({
    frame: cueLocalFrame,
    fps,
    config: { damping: 14, stiffness: 230, mass: 0.6 },
  });
  const textScale = interpolate(pop, [0, 1], [0.9, 1]);
  const textOpacity = interpolate(pop, [0, 1], [0.25, 1]);
  const textY = interpolate(pop, [0, 1], [16, 0]);

  const rawStatMatch = scene.text.match(STAT_MATCH_REGEX);
  const validStatText =
    rawStatMatch && !DATE_ONLY_REGEX.test(rawStatMatch[0].trim())
      ? rawStatMatch[0].trim()
      : null;

  const subtitleTop = isLastScene ? 760 : validStatText ? 890 : 820;

  const ctaPop = spring({
    frame: Math.max(0, frame - 8),
    fps,
    config: { damping: 15, stiffness: 160, mass: 0.8 },
  });
  const ctaY = interpolate(ctaPop, [0, 1], [70, 0]);

  return (
    <AbsoluteFill style={{ opacity: sceneFade }}>
      <Audio src={staticFile(scene.audioFile)} />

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
              transform: `translateX(${panX}px) scale(${zoomScale})`,
            }}
          />
        )}

        {/* 상단 제목 및 중앙/하단 자막 가독성 강화 오버레이 */}
        <div
          style={{
            position: "absolute",
            inset: 0,
            background:
              "linear-gradient(to bottom, rgba(0,0,0,0.6) 0%, rgba(0,0,0,0.34) 28%, rgba(0,0,0,0.52) 62%, rgba(0,0,0,0.78) 100%)",
          }}
        />
      </div>

      {/* 핵심 수치 카운트업 배지 */}
      {!isLastScene && validStatText && (
        <AnimatedStatBadge rawText={validStatText} label={scene.statLabel} />
      )}

      {/* 중앙 칼싱크 자막 */}
      <div
        style={{
          position: "absolute",
          top: subtitleTop,
          left: 0,
          width: "100%",
          display: "flex",
          justifyContent: "center",
          padding: "0 64px",
          boxSizing: "border-box",
          zIndex: 3,
        }}
      >
        <div
          style={{
            fontFamily,
            fontSize: 58,
            fontWeight: 900,
            color: "#FFFFFF",
            textAlign: "center",
            lineHeight: 1.32,
            maxWidth: 940,
            wordBreak: "keep-all",
            transform: `translateY(${textY}px) scale(${textScale})`,
            opacity: textOpacity,
            textShadow:
              "-4px -4px 0 #000, 4px -4px 0 #000, -4px 4px 0 #000, 4px 4px 0 #000, 0 8px 22px rgba(0,0,0,0.9)",
          }}
        >
          {renderHighlightedText(activeCue.text)}
        </div>
      </div>

      {/* 마지막 장면 CTA */}
      {isLastScene && (
        <div
          style={{
            position: "absolute",
            bottom: 220,
            left: 0,
            width: "100%",
            display: "flex",
            justifyContent: "center",
            padding: "0 60px",
            boxSizing: "border-box",
            transform: `translateY(${ctaY}px)`,
            opacity: ctaPop,
            zIndex: 4,
          }}
        >
          <div
            style={{
              fontFamily,
              backgroundColor: "rgba(244, 208, 63, 0.96)",
              color: "#111111",
              fontSize: 38,
              fontWeight: 900,
              padding: "20px 38px",
              borderRadius: 50,
              textAlign: "center",
              boxShadow: "0 12px 32px rgba(0,0,0,0.55)",
            }}
          >
            🍁 프로필 링크에서 필수템·혜택 확인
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
    <AbsoluteFill style={{ backgroundColor: "#000000", overflow: "hidden" }}>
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

      {/* 상단 고정 제목 + 단계 배지 */}
      <div
        style={{
          position: "absolute",
          top: 155,
          left: 0,
          width: 1080,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: 14,
          padding: "0 40px",
          boxSizing: "border-box",
          zIndex: 5,
        }}
      >
        <div
          style={{
            fontFamily,
            backgroundColor: "#F4D03F",
            color: "#111111",
            fontSize: 58,
            fontWeight: 900,
            padding: "18px 40px",
            borderRadius: 14,
            textAlign: "center",
            lineHeight: 1.2,
            wordBreak: "keep-all",
            boxShadow: "0 8px 24px rgba(0,0,0,0.4)",
          }}
        >
          {topTitle}
        </div>
        <div
          style={{
            fontFamily,
            backgroundColor: "rgba(0, 0, 0, 0.72)",
            border: "2px solid rgba(255, 255, 255, 0.35)",
            color: "#FFFFFF",
            fontSize: 28,
            fontWeight: 800,
            padding: "7px 24px",
            borderRadius: 30,
            letterSpacing: "2px",
          }}
        >
          {`0${currentStep} / 0${scenes.length}`}
        </div>
      </div>

      {/* 하단 진행 바 */}
      <div
        style={{
          position: "absolute",
          bottom: 0,
          left: 0,
          width: "100%",
          height: 14,
          backgroundColor: "rgba(255,255,255,0.2)",
          zIndex: 6,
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

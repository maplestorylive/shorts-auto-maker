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
  /(증발|벌금|필수|마감|절세|환급|무료|주의|한도|저장|핵심|[A-Z]{2,}[A-Za-z0-9]*|eSIM|\$?\d[\d,.]*(?:%|달러|원|년|월|일|주|개월|시간|분|초|배|명|개|V|CAD|USD|KRW)?)/g;

const STAT_MATCH_REGEX =
  /(\$?\d[\d,.]*(?:\s*(?:만|억)?\s*(?:달러|원|CAD|USD|KRW))|\d+(?:\.\d+)?\s*%|\d+\s*V)/i;

const DATE_ONLY_REGEX = /^\d{1,2}월\s*\d{1,2}일$/;

const ESSENTIAL_ITEM_REGEX =
  /(보조배터리|돼지코|멀티탭|정수기|브리타|가습기|스테인리스|송금|Wise|와이즈|유심|eSIM)/i;

const DOC_RULE_REGEX =
  /(서류|양식|통지|고지|신청|접수|계정|인증|기한|규정|기준|조건|LTB|IRCC|CRA|GCKey|LMIA|SIN)/i;

const CONTRAST_ALERT_REGEX =
  /(반전|차이|예외|주의|위험|손해|불이익|손실|함정|증발|벌금|올랐|떨어)/i;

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

  const enterSpring = spring({
    frame: Math.max(0, frame - 3),
    fps,
    config: { damping: 13, stiffness: 200, mass: 0.65 },
  });

  const countProgress = interpolate(frame, [4, 26], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const easedCount = 1 - Math.pow(1 - countProgress, 3);
  const currentVal = targetNum * easedCount;
  const formattedNumber = hasDecimal
    ? currentVal.toFixed(decimals)
    : Math.round(currentVal).toLocaleString();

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

const ContextualMotionCard: React.FC<{
  text: string;
  index: number;
}> = ({ text, index }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const isDocRule = DOC_RULE_REGEX.test(text);
  const isContrast = CONTRAST_ALERT_REGEX.test(text);

  if (!isDocRule && !isContrast) return null;

  const enterSpring = spring({
    frame: Math.max(0, frame - 4),
    fps,
    config: { damping: 14, stiffness: 190, mass: 0.7 },
  });

  const barProgress = interpolate(frame, [6, 32], [0.15, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const badgeText = isDocRule
    ? "📋 공식 서류·절차 체크"
    : "⚡ 핵심 기준·주의 포인트";

  const accentColor = isDocRule ? "#38BDF8" : "#F4D03F";
  const slideX = interpolate(
    enterSpring,
    [0, 1],
    [index % 2 === 0 ? -40 : 40, 0]
  );

  return (
    <div
      style={{
        position: "absolute",
        top: 645,
        left: 0,
        width: "100%",
        display: "flex",
        justifyContent: "center",
        padding: "0 80px",
        boxSizing: "border-box",
        transform: `translateX(${slideX}px) scale(${interpolate(
          enterSpring,
          [0, 1],
          [0.88, 1]
        )})`,
        opacity: enterSpring,
        zIndex: 4,
      }}
    >
      <div
        style={{
          fontFamily,
          backgroundColor: "rgba(15, 23, 42, 0.88)",
          border: `2px solid ${accentColor}`,
          borderRadius: 20,
          padding: "14px 28px",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: 10,
          boxShadow: "0 12px 28px rgba(0,0,0,0.5)",
          minWidth: 340,
        }}
      >
        <div
          style={{
            color: accentColor,
            fontSize: 30,
            fontWeight: 900,
            letterSpacing: "0.2px",
          }}
        >
          {badgeText}
        </div>
        <div
          style={{
            width: "100%",
            height: 8,
            backgroundColor: "rgba(255,255,255,0.16)",
            borderRadius: 999,
            overflow: "hidden",
          }}
        >
          <div
            style={{
              width: `${Math.round(barProgress * 100)}%`,
              height: "100%",
              backgroundColor: accentColor,
              borderRadius: 999,
            }}
          />
        </div>
      </div>
    </div>
  );
};

const SceneView: React.FC<{
  scene: SceneItem;
  index: number;
  totalScenes: number;
  allScenesText: string;
}> = ({ scene, index, totalScenes, allScenesText }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const sceneDuration = Math.max(scene.durationInFrames, 1);
  const isLastScene = index === totalScenes - 1;

  const sceneFade = interpolate(frame, [0, 5], [0.5, 1], {
    extrapolateRight: "clamp",
  });

  const cues =
    scene.cues && scene.cues.length > 0
      ? scene.cues
      : [{ text: scene.text, startFrame: 0, endFrame: sceneDuration }];

  const activeCueIndex = cues.findIndex(
    (c) => frame >= c.startFrame && frame <= c.endFrame
  );
  const resolvedCueIndex =
    activeCueIndex >= 0 ? activeCueIndex : cues.length - 1;
  const activeCue = cues[resolvedCueIndex];

  const cueLocalFrame = Math.max(0, frame - activeCue.startFrame);
  const cueDuration = Math.max(activeCue.endFrame - activeCue.startFrame, 1);

  const motionSeed = index + resolvedCueIndex;
  const zoomIn = motionSeed % 2 === 0;
  const panDirection =
    motionSeed % 3 === 0 ? 1 : motionSeed % 3 === 1 ? -1 : 0.5;

  const cueZoom =
    scene.mediaType === "image"
      ? zoomIn
        ? interpolate(cueLocalFrame, [0, cueDuration], [1.03, 1.13], {
            extrapolateRight: "clamp",
          })
        : interpolate(cueLocalFrame, [0, cueDuration], [1.13, 1.03], {
            extrapolateRight: "clamp",
          })
      : zoomIn
      ? interpolate(cueLocalFrame, [0, cueDuration], [1.02, 1.07], {
          extrapolateRight: "clamp",
        })
      : interpolate(cueLocalFrame, [0, cueDuration], [1.07, 1.02], {
          extrapolateRight: "clamp",
        });

  const cuePanX = interpolate(
    cueLocalFrame,
    [0, cueDuration],
    [-16 * panDirection, 16 * panDirection],
    {
      extrapolateRight: "clamp",
    }
  );

  const longSceneMicroBump =
    sceneDuration >= 210 && frame > 15
      ? 1 + Math.sin((frame / sceneDuration) * Math.PI * 4) * 0.015
      : 1;

  const mediaScale = cueZoom * longSceneMicroBump;
  const mediaPanX = cuePanX;

  const pop = spring({
    frame: cueLocalFrame,
    fps,
    config: { damping: 14, stiffness: 240, mass: 0.55 },
  });
  const textScale = interpolate(pop, [0, 1], [0.91, 1]);
  const textOpacity = interpolate(pop, [0, 1], [0.28, 1]);
  const textY = interpolate(pop, [0, 1], [15, 0]);

  const rawStatMatch = scene.text.match(STAT_MATCH_REGEX);
  const validStatText =
    rawStatMatch && !DATE_ONLY_REGEX.test(rawStatMatch[0].trim())
      ? rawStatMatch[0].trim()
      : null;

  const hasContextualCard =
    !isLastScene &&
    !validStatText &&
    (DOC_RULE_REGEX.test(scene.text) || CONTRAST_ALERT_REGEX.test(scene.text));

  const subtitleTop = isLastScene
    ? 760
    : validStatText || hasContextualCard
    ? 890
    : 820;

  const ctaPop = spring({
    frame: Math.max(0, frame - 8),
    fps,
    config: { damping: 15, stiffness: 160, mass: 0.8 },
  });
  const ctaY = interpolate(ctaPop, [0, 1], [70, 0]);

  const isEssentialTopic = ESSENTIAL_ITEM_REGEX.test(allScenesText);
  const lastCtaLabel = isEssentialTopic
    ? "🍁 프로필 링크에서 필수템·혜택 확인"
    : "📌 설명란에서 체크리스트 확인 & 저장!";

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
              transform: `translateX(${mediaPanX}px) scale(${mediaScale})`,
            }}
          />
        ) : (
          <Img
            src={staticFile(scene.mediaFile)}
            style={{
              width: "100%",
              height: "100%",
              objectFit: "cover",
              transform: `translateX(${mediaPanX}px) scale(${mediaScale})`,
            }}
          />
        )}

        <div
          style={{
            position: "absolute",
            inset: 0,
            background:
              "linear-gradient(to bottom, rgba(0,0,0,0.6) 0%, rgba(0,0,0,0.34) 28%, rgba(0,0,0,0.52) 62%, rgba(0,0,0,0.78) 100%)",
          }}
        />
      </div>

      {!isLastScene && validStatText && (
        <AnimatedStatBadge rawText={validStatText} label={scene.statLabel} />
      )}

      {hasContextualCard && (
        <ContextualMotionCard text={scene.text} index={index} />
      )}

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
            {lastCtaLabel}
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
  const allScenesText = scenes.map((s) => s.text).join(" ");

  let currentStep = 1;
  let acc = 0;
  for (let i = 0; i < scenes.length; i++) {
    acc += scenes[i].durationInFrames;
    if (frame < acc) {
      currentStep = i + 1;
      break;
    }
  }

  const hookSpring = spring({
    frame,
    fps: 30,
    config: { damping: 13, stiffness: 210, mass: 0.65 },
  });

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
              allScenesText={allScenesText}
            />
          </Series.Sequence>
        ))}
      </Series>

      <div
        style={{
          position: "absolute",
          top: 155,
          left: 0,
          width: 1080,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: 12,
          padding: "0 40px",
          boxSizing: "border-box",
          zIndex: 5,
        }}
      >
        {currentStep === 1 && (
          <div
            style={{
              fontFamily,
              backgroundColor: "#E74C3C",
              color: "#FFFFFF",
              fontSize: 28,
              fontWeight: 900,
              padding: "7px 22px",
              borderRadius: 999,
              letterSpacing: "0.4px",
              boxShadow: "0 8px 20px rgba(0,0,0,0.45)",
              transform: `scale(${interpolate(hookSpring, [0, 1], [0.85, 1])})`,
            }}
          >
            🚨 놓치면 손해 · 핵심 체크
          </div>
        )}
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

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
  /(증발|벌금|필수|마감|절세|환급|무료|주의|한도|저장|핵심|자동화|에이전트|브라우저|클라우드|[A-Z]{2,}[A-Za-z0-9]*|eSIM|\$?\d[\d,.]*(?:%|달러|원|년|월|일|주|개월|시간|분|초|배|명|개|V|CAD|USD|KRW)?)/g;

const STAT_MATCH_REGEX =
  /(\$?\d[\d,.]*(?:\s*(?:만|억)?\s*(?:달러|원|CAD|USD|KRW))|\d+(?:\.\d+)?\s*%|\d+\s*V)/i;

const DATE_ONLY_REGEX = /^\d{1,2}월\s*\d{1,2}일$/;

const ESSENTIAL_ITEM_REGEX =
  /(보조배터리|돼지코|멀티탭|정수기|브리타|가습기|스테인리스|송금|Wise|와이즈|유심|eSIM)/i;

const splitToMaxTwoLines = (raw: string, maxCharsPerLine = 15): string[] => {
  const clean = raw.replace(/\s+/g, " ").trim();
  if (!clean) return [""];
  if (clean.length <= maxCharsPerLine) return [clean];

  const words = clean.split(" ");
  const lines: string[] = [];
  let current = "";

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length <= maxCharsPerLine) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);

  if (lines.length <= 2) return lines;

  return [lines[0], lines.slice(1).join(" ")];
};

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

const renderSubtitleBlock = (text: string) => {
  const lines = splitToMaxTwoLines(text, 15);
  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: 6,
      }}
    >
      {lines.map((line, idx) => (
        <div key={idx}>{renderHighlightedText(line)}</div>
      ))}
    </div>
  );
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
    config: { damping: 16, stiffness: 190, mass: 0.7 },
  });

  const countProgress = interpolate(frame, [4, 22], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const easedCount = 1 - Math.pow(1 - countProgress, 3);
  const currentVal = targetNum * easedCount;
  const formattedNumber = hasDecimal
    ? currentVal.toFixed(decimals)
    : Math.round(currentVal).toLocaleString();

  const translateY = interpolate(enterSpring, [0, 1], [16, 0]);

  return (
    <div
      style={{
        position: "absolute",
        top: 560,
        left: 0,
        width: "100%",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: 6,
        transform: `translateY(${translateY}px) scale(${interpolate(
          enterSpring,
          [0, 1],
          [0.9, 1]
        )})`,
        opacity: enterSpring,
        zIndex: 4,
      }}
    >
      {label && (
        <div
          style={{
            fontFamily,
            backgroundColor: "rgba(15, 23, 42, 0.85)",
            color: "#E2E8F0",
            fontSize: 22,
            fontWeight: 700,
            padding: "4px 14px",
            borderRadius: 999,
          }}
        >
          {label}
        </div>
      )}
      <div
        style={{
          fontFamily,
          backgroundColor: "rgba(15, 23, 42, 0.92)",
          border: "2px solid #F4D03F",
          borderRadius: 18,
          padding: "10px 28px",
          color: "#F4D03F",
          fontSize: 54,
          fontWeight: 900,
          lineHeight: 1.08,
          boxShadow: "0 10px 24px rgba(0,0,0,0.45)",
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
  allScenesText: string;
}> = ({ scene, index, totalScenes, allScenesText }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const sceneDuration = Math.max(scene.durationInFrames, 1);
  const isLastScene = index === totalScenes - 1;

  const sceneFade = interpolate(frame, [0, 5], [0.75, 1], {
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
    motionSeed % 3 === 0 ? 1 : motionSeed % 3 === 1 ? -1 : 0.35;

  const mediaScale = zoomIn
    ? interpolate(cueLocalFrame, [0, cueDuration], [1.01, 1.05], {
        extrapolateRight: "clamp",
      })
    : interpolate(cueLocalFrame, [0, cueDuration], [1.05, 1.01], {
        extrapolateRight: "clamp",
      });

  const mediaPanX = interpolate(
    cueLocalFrame,
    [0, cueDuration],
    [-8 * panDirection, 8 * panDirection],
    {
      extrapolateRight: "clamp",
    }
  );

  const pop = spring({
    frame: cueLocalFrame,
    fps,
    config: { damping: 17, stiffness: 220, mass: 0.6 },
  });
  const textScale = interpolate(pop, [0, 1], [0.96, 1]);
  const textOpacity = interpolate(pop, [0, 1], [0.45, 1]);
  const textY = interpolate(pop, [0, 1], [10, 0]);

  const rawStatMatch = scene.text.match(STAT_MATCH_REGEX);
  const validStatText =
    rawStatMatch && !DATE_ONLY_REGEX.test(rawStatMatch[0].trim())
      ? rawStatMatch[0].trim()
      : null;

  const subtitleTop = isLastScene ? 830 : validStatText ? 910 : 940;

  const ctaPop = spring({
    frame: Math.max(0, frame - 8),
    fps,
    config: { damping: 16, stiffness: 170, mass: 0.75 },
  });
  const ctaY = interpolate(ctaPop, [0, 1], [32, 0]);

  const isEssentialTopic = ESSENTIAL_ITEM_REGEX.test(allScenesText);
  const lastCtaLabel = isEssentialTopic
    ? "🍁 프로필 링크에서 필수템·혜택 확인"
    : "📌 설명란에서 체크리스트 확인 & 저장";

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
              "linear-gradient(to bottom, rgba(0,0,0,0.45) 0%, rgba(0,0,0,0.12) 34%, rgba(0,0,0,0.28) 66%, rgba(0,0,0,0.72) 100%)",
          }}
        />
      </div>

      {!isLastScene && validStatText && (
        <AnimatedStatBadge rawText={validStatText} label={scene.statLabel} />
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
            fontSize: 52,
            fontWeight: 900,
            color: "#FFFFFF",
            textAlign: "center",
            lineHeight: 1.28,
            maxWidth: 952,
            wordBreak: "keep-all",
            transform: `translateY(${textY}px) scale(${textScale})`,
            opacity: textOpacity,
            textShadow:
              "-3px -3px 0 rgba(0,0,0,0.92), 3px -3px 0 rgba(0,0,0,0.92), -3px 3px 0 rgba(0,0,0,0.92), 3px 3px 0 rgba(0,0,0,0.92), 0 8px 22px rgba(0,0,0,0.85)",
          }}
        >
          {renderSubtitleBlock(activeCue.text)}
        </div>
      </div>

      {isLastScene && (
        <div
          style={{
            position: "absolute",
            bottom: 210,
            left: 0,
            width: "100%",
            display: "flex",
            justifyContent: "center",
            padding: "0 64px",
            boxSizing: "border-box",
            transform: `translateY(${ctaY}px)`,
            opacity: ctaPop,
            zIndex: 4,
          }}
        >
          <div
            style={{
              fontFamily,
              backgroundColor: "#F4D03F",
              color: "#111111",
              fontSize: 34,
              fontWeight: 900,
              padding: "16px 34px",
              borderRadius: 999,
              textAlign: "center",
              boxShadow: "0 10px 26px rgba(0,0,0,0.5)",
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
          top: 165,
          left: 0,
          width: 1080,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: 10,
          padding: "0 48px",
          boxSizing: "border-box",
          zIndex: 5,
        }}
      >
        <div
          style={{
            fontFamily,
            backgroundColor: "#F4D03F",
            color: "#111111",
            fontSize: 50,
            fontWeight: 900,
            padding: "14px 32px",
            borderRadius: 14,
            textAlign: "center",
            lineHeight: 1.2,
            wordBreak: "keep-all",
            boxShadow: "0 8px 22px rgba(0,0,0,0.4)",
          }}
        >
          {topTitle}
        </div>
        <div
          style={{
            fontFamily,
            backgroundColor: "rgba(0, 0, 0, 0.65)",
            color: "#FFFFFF",
            fontSize: 24,
            fontWeight: 800,
            padding: "5px 18px",
            borderRadius: 999,
            letterSpacing: "1.5px",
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
          height: 10,
          backgroundColor: "rgba(255,255,255,0.18)",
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

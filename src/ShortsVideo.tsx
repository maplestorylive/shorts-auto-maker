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

type UiOverlayMode =
  | "none"
  | "uncheck_training"
  | "allow_once_toggle"
  | "price_alert_toggle"
  | "bank_link_off_toggle";

const HIGHLIGHT_REGEX =
  /(증발|벌금|필수|마감|절세|환급|무료|주의|한도|저장|핵심|자동화|에이전트|브라우저|클라우드|차단|해지|CJA7O6|[A-Z]{2,}[A-Za-z0-9]*|eSIM|\$?\d[\d,.]*(?:%|달러|원|년|월|일|주|개월|시간|분|초|배|명|개|V|CAD|USD|KRW)?)/g;

const STAT_MATCH_REGEX =
  /(\$?\d[\d,.]*(?:\s*(?:만|억)?\s*(?:달러|원|CAD|USD|KRW))|\d+(?:\.\d+)?\s*%|\d+\s*V)/i;

const DATE_ONLY_REGEX = /^\d{1,2}월\s*\d{1,2}일$/;

const ESSENTIAL_ITEM_REGEX =
  /(보조배터리|돼지코|멀티탭|정수기|브리타|가습기|스테인리스|송금|Wise|와이즈|유심|eSIM)/i;

const BANK_LINK_OFF_REGEX =
  /(은행\s*연동|계좌\s*연동|연동\s*피하|연동\s*해제|연동\s*끄|연동을\s*피하|연동을\s*끄)/i;

const PRICE_ALERT_TOGGLE_REGEX =
  /(가격\s*하락|하락\s*알림|세일\s*알림|가격\s*알림|알림)/i;

const ALLOW_ONCE_TOGGLE_REGEX =
  /(한\s*번만\s*허용|한번만\s*허용|결제\s*승인|승인\s*방식|토글|권한\s*설정)/i;

const UNCHECK_UI_REGEX =
  /(학습\s*옵션|데이터\s*학습|개인정보\s*학습|체크박스|옵션\s*끄|설정에서\s*끄|끄는)/i;

const detectUiOverlayMode = (cueText: string, sceneText: string): UiOverlayMode => {
  const matchFromSource = (src: string): UiOverlayMode => {
    if (BANK_LINK_OFF_REGEX.test(src)) return "bank_link_off_toggle";
    if (PRICE_ALERT_TOGGLE_REGEX.test(src)) return "price_alert_toggle";
    if (ALLOW_ONCE_TOGGLE_REGEX.test(src)) return "allow_once_toggle";
    if (UNCHECK_UI_REGEX.test(src)) return "uncheck_training";
    return "none";
  };

  const cueMode = matchFromSource(cueText);
  if (cueMode !== "none") return cueMode;
  return matchFromSource(sceneText);
};

const splitHeadlineTwoLines = (title: string): [string, string | null] => {
  const clean = title.replace(/\s+/g, " ").trim();
  if (!clean) return ["", null];

  if (clean.includes(",")) {
    const idx = clean.indexOf(",");
    const first = clean.slice(0, idx).trim();
    const second = clean.slice(idx + 1).trim();
    if (first && second) return [first, second];
  }

  const words = clean.split(" ");
  if (words.length >= 3) {
    const mid = Math.ceil(words.length / 2);
    return [words.slice(0, mid).join(" "), words.slice(mid).join(" ")];
  }

  return [clean, null];
};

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

const UiActionOverlay: React.FC<{ mode: Exclude<UiOverlayMode, "none"> }> = ({
  mode,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const cardEnter = spring({
    frame: Math.max(0, frame - 3),
    fps,
    config: { damping: 16, stiffness: 190, mass: 0.7 },
  });

  const actionProgress = interpolate(frame, [10, 24], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const easedAction = 1 - Math.pow(1 - actionProgress, 3);

  const isUncheck = mode === "uncheck_training";
  const isPriceAlert = mode === "price_alert_toggle";
  const isBankLinkOff = mode === "bank_link_off_toggle";

  const checkOpacity = isUncheck ? 1 - easedAction : 0;
  const toggleKnobX = isBankLinkOff
    ? (1 - easedAction) * 62
    : easedAction * 62;
  const isToggleActive = isBankLinkOff ? easedAction <= 0.5 : easedAction > 0.5;

  const headerLabel = isBankLinkOff
    ? "보안 · 금융 계좌 연동"
    : isPriceAlert
    ? "세일 · 가격 알림 설정"
    : isUncheck
    ? "설정 · 데이터 학습 관리"
    : "결제 승인 방식 설정";

  const statusLabel = isBankLinkOff
    ? easedAction > 0.5
      ? "연동 차단됨 (OFF)"
      : "연동 끄는 중..."
    : isPriceAlert
    ? easedAction > 0.5
      ? "알림 켜짐 (ON)"
      : "알림 켜는 중..."
    : isUncheck
    ? easedAction > 0.5
      ? "체크 해제 완료"
      : "체크 해제 중..."
    : easedAction > 0.5
    ? "한 번만 허용 선택"
    : "토글 변경 중...";

  const statusColor = isBankLinkOff
    ? easedAction > 0.5
      ? "#86EFAC"
      : "#FCA5A5"
    : isPriceAlert
    ? easedAction > 0.5
      ? "#F4D03F"
      : "#94A3B8"
    : isUncheck
    ? easedAction > 0.5
      ? "#86EFAC"
      : "#FCA5A5"
    : easedAction > 0.5
    ? "#F4D03F"
    : "#94A3B8";

  const titleLabel = isBankLinkOff
    ? "은행 계좌 자동 연동"
    : isPriceAlert
    ? "가격 하락 알림 받기"
    : isUncheck
    ? "모델 학습 옵션 사용"
    : "한 번만 허용";

  const descLabel = isBankLinkOff
    ? "AI 차단 정책 보호를 위해 계좌 연동 해제"
    : isPriceAlert
    ? "관심 상품 세일·가격 인하 시 즉시 알림"
    : isUncheck
    ? "네모 체크박스를 꺼서 데이터 학습 차단"
    : "매 결제 시 승인 후 1회만 허용";

  return (
    <div
      style={{
        position: "absolute",
        top: 475,
        left: 0,
        width: "100%",
        display: "flex",
        justifyContent: "center",
        padding: "0 72px",
        boxSizing: "border-box",
        zIndex: 4,
        transform: `translateY(${interpolate(cardEnter, [0, 1], [22, 0])}px) scale(${interpolate(
          cardEnter,
          [0, 1],
          [0.95, 1]
        )})`,
        opacity: cardEnter,
      }}
    >
      <div
        style={{
          width: "100%",
          maxWidth: 840,
          backgroundColor: "rgba(15, 23, 42, 0.96)",
          border: "2px solid rgba(244, 208, 63, 0.88)",
          borderRadius: 24,
          padding: "26px 30px",
          boxShadow: "0 18px 40px rgba(0, 0, 0, 0.58)",
          fontFamily,
          color: "#FFFFFF",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            marginBottom: 16,
          }}
        >
          <span
            style={{
              fontSize: 21,
              fontWeight: 800,
              color: "#F4D03F",
              letterSpacing: "0.5px",
            }}
          >
            {headerLabel}
          </span>
          <span
            style={{
              fontSize: 20,
              fontWeight: 700,
              color: statusColor,
            }}
          >
            {statusLabel}
          </span>
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            backgroundColor: "rgba(30, 41, 59, 0.95)",
            borderRadius: 18,
            padding: "20px 24px",
            border: "1px solid rgba(148, 163, 184, 0.25)",
          }}
        >
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <div style={{ fontSize: 30, fontWeight: 800, color: "#F8FAFC" }}>
              {titleLabel}
            </div>
            <div style={{ fontSize: 21, fontWeight: 500, color: "#CBD5E1" }}>
              {descLabel}
            </div>
          </div>

          {isUncheck ? (
            <div
              style={{
                width: 58,
                height: 58,
                borderRadius: 12,
                border: `3px solid ${easedAction > 0.5 ? "#94A3B8" : "#F4D03F"}`,
                backgroundColor:
                  easedAction > 0.5 ? "transparent" : "rgba(244, 208, 63, 0.2)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
              }}
            >
              <span
                style={{
                  fontSize: 36,
                  fontWeight: 900,
                  color: "#F4D03F",
                  opacity: checkOpacity,
                  lineHeight: 1,
                }}
              >
                ✓
              </span>
            </div>
          ) : (
            <div
              style={{
                width: 126,
                height: 64,
                borderRadius: 999,
                padding: 5,
                boxSizing: "border-box",
                backgroundColor: isToggleActive
                  ? "#F4D03F"
                  : "rgba(100, 116, 139, 0.7)",
                display: "flex",
                alignItems: "center",
                flexShrink: 0,
              }}
            >
              <div
                style={{
                  width: 54,
                  height: 54,
                  borderRadius: "50%",
                  backgroundColor: isToggleActive ? "#0F172A" : "#FFFFFF",
                  transform: `translateX(${toggleKnobX}px)`,
                  boxShadow: "0 4px 10px rgba(0,0,0,0.35)",
                }}
              />
            </div>
          )}
        </div>
      </div>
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

  const uiMode = detectUiOverlayMode(activeCue.text, scene.text);

  const rawStatMatch = scene.text.match(STAT_MATCH_REGEX);
  const validStatText =
    rawStatMatch && !DATE_ONLY_REGEX.test(rawStatMatch[0].trim())
      ? rawStatMatch[0].trim()
      : null;

  const subtitleTop = isLastScene
    ? 830
    : uiMode !== "none"
    ? 910
    : validStatText
    ? 910
    : 940;

  const ctaPop = spring({
    frame: Math.max(0, frame - 8),
    fps,
    config: { damping: 16, stiffness: 170, mass: 0.75 },
  });
  const ctaY = interpolate(ctaPop, [0, 1], [32, 0]);

  const isEssentialTopic = ESSENTIAL_ITEM_REGEX.test(allScenesText);
  const lastCtaLabel = isEssentialTopic
    ? "🍁 프로필 링크(litt.ly/maplestory_live) 확인"
    : "✨ 프로필 링크(litt.ly/maplestory_live) · CJA7O6";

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

      {!isLastScene && uiMode !== "none" && <UiActionOverlay mode={uiMode} />}

      {!isLastScene && uiMode === "none" && validStatText && (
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
              fontSize: 32,
              fontWeight: 900,
              padding: "16px 32px",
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
  const { durationInFrames, fps } = useVideoConfig();
  const progress = Math.min(100, Math.max(0, (frame / durationInFrames) * 100));
  const allScenesText = scenes.map((s) => s.text).join(" ");

  const titlePop = spring({
    frame,
    fps,
    config: { damping: 16, stiffness: 200, mass: 0.7 },
  });
  const [headlineTop, headlineBottom] = splitHeadlineTwoLines(topTitle);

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
          top: 150,
          left: 0,
          width: 1080,
          display: "flex",
          justifyContent: "center",
          padding: "0 48px",
          boxSizing: "border-box",
          zIndex: 5,
          transform: `translateY(${interpolate(titlePop, [0, 1], [-14, 0])}px) scale(${interpolate(
            titlePop,
            [0, 1],
            [0.95, 1]
          )})`,
          opacity: titlePop,
        }}
      >
        <div
          style={{
            width: "100%",
            maxWidth: 960,
            backgroundColor: "rgba(15, 23, 42, 0.88)",
            border: "2px solid rgba(244, 208, 63, 0.65)",
            borderTop: "6px solid #F4D03F",
            borderRadius: 22,
            padding: "20px 32px 24px",
            boxSizing: "border-box",
            boxShadow: "0 16px 36px rgba(0, 0, 0, 0.62)",
            fontFamily,
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              marginBottom: 12,
              paddingBottom: 10,
              borderBottom: "1px solid rgba(148, 163, 184, 0.22)",
            }}
          >
            <span
              style={{
                fontSize: 21,
                fontWeight: 800,
                color: "#94A3B8",
                letterSpacing: "1.2px",
              }}
            >
              CANADA BRIEFING
            </span>
            <span
              style={{
                backgroundColor: "rgba(244, 208, 63, 0.16)",
                border: "1px solid rgba(244, 208, 63, 0.55)",
                color: "#F4D03F",
                fontSize: 22,
                fontWeight: 900,
                padding: "3px 14px",
                borderRadius: 999,
                letterSpacing: "1.2px",
              }}
            >
              {`0${currentStep} / 0${scenes.length}`}
            </span>
          </div>

          <div
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              textAlign: "center",
              gap: 6,
              wordBreak: "keep-all",
            }}
          >
            <div
              style={{
                fontSize: headlineBottom ? 42 : 52,
                fontWeight: 800,
                color: headlineBottom ? "#F8FAFC" : "#F4D03F",
                lineHeight: 1.2,
              }}
            >
              {headlineTop}
            </div>
            {headlineBottom && (
              <div
                style={{
                  fontSize: 54,
                  fontWeight: 900,
                  color: "#F4D03F",
                  lineHeight: 1.18,
                }}
              >
                {headlineBottom}
              </div>
            )}
          </div>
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

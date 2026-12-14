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
  bgmFile?: string;
  heroBadge?: string;
  heroSubHook?: string;
};

type UiOverlayMode =
  | "none"
  | "cancel_subscription"
  | "price_alert_toggle"
  | "security_privacy_bundle"
  | "uncheck_training"
  | "allow_once_toggle"
  | "bank_link_off_toggle";

const HIGHLIGHT_REGEX =
  /(증발|벌금|필수|마감|절세|환급|무료|주의|한도|저장|핵심|자동화|에이전트|브라우저|클라우드|차단|해지|한\s*번만\s*허용|[A-Z]{2,}[A-Za-z0-9]*|eSIM|\$?\d[\d,.]*(?:%|달러|원|년|월|일|주|개월|시간|분|초|배|명|개|V|CAD|USD|KRW)?)/g;

const STAT_MATCH_REGEX =
  /(\$?\d[\d,.]*(?:\s*(?:만|억)?\s*(?:달러|원|CAD|USD|KRW))|\d+(?:\.\d+)?\s*%|\d+\s*V)/i;

const HERO_STAT_REGEX =
  /(최대\s*\$?\d[\d,.]*(?:\s*(?:만|억)?\s*(?:달러|원|CAD|USD|KRW))?|\$?\d[\d,.]*(?:\s*(?:만|억)?\s*(?:달러|원|CAD|USD|KRW))|\d+(?:\.\d+)?\s*%)/i;

const DATE_ONLY_REGEX = /^\d{1,2}월\s*\d{1,2}일$/;

const ESSENTIAL_ITEM_REGEX =
  /(보조배터리|돼지코|멀티탭|정수기|브리타|가습기|스테인리스|송금|Wise|와이즈|유심|eSIM)/i;

const AI_TECH_REGEX =
  /(AI|Muse|뮤즈|무스|자동화|에이전트|브라우저|클라우드|토큰|모델|앱|설정)/i;

const MONEY_TOPIC_REGEX =
  /(은행|계좌|결제|구독|세금|환급|절세|물가|장보기|마트|환율|송금|카드|예산)/i;

const SUBSCRIPTION_CANCEL_REGEX =
  /(안\s*쓰는\s*구독|구독\s*해지|해지해\s*줘|구독\s*취소|자동결제\s*해지|승인\s*후\s*해지|해지해\s*줍니다)/i;

const BANK_LINK_OFF_REGEX =
  /(은행.*연동|계좌.*연동|연동\s*피하|연동\s*해제|연동\s*끄|연동을\s*피하|연동을\s*끄|연동은\s*피하)/i;

const BANK_BLOCK_ONLY_REGEX =
  /(은행.*차단|AI를\s*차단|차단\s*중)/i;

const PRICE_ALERT_TOGGLE_REGEX =
  /(가격.*하락|하락.*알림|세일.*알림|가격.*알림|알림도\s*보|알림을\s*보)/i;

const ALLOW_ONCE_TOGGLE_REGEX =
  /(한\s*번만\s*허용|한번만\s*허용|결제\s*승인|승인\s*방식|권한\s*설정)/i;

const UNCHECK_UI_REGEX =
  /(학습\s*옵션|데이터\s*학습|개인정보\s*학습|체크박스|옵션\s*끄|설정에서\s*끄|끄세요)/i;

const getTopicLabel = (title: string, allText: string): string => {
  const combined = `${title} ${allText}`;
  if (AI_TECH_REGEX.test(combined)) return "CANADA AI · TECH";
  if (MONEY_TOPIC_REGEX.test(combined)) return "CANADA MONEY";
  if (ESSENTIAL_ITEM_REGEX.test(combined)) return "CANADA LIFE";
  return "CANADA BRIEFING";
};

const getStatePulse = (localFrame: number, triggerFrame: number): number => {
  const delta = localFrame - triggerFrame;
  if (delta < 0 || delta > 12) return 1;
  return interpolate(delta, [0, 5, 12], [1, 1.055, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
};

const resolveCueUiState = (
  cueText: string,
  _sceneText: string,
  _sceneIndex: number,
  _cueIndex: number,
  cueProgress: number
): { mode: UiOverlayMode; phaseFrameOffset: number } => {
  const hasBankLink = BANK_LINK_OFF_REGEX.test(cueText);
  const hasBankBlockOnly = BANK_BLOCK_ONLY_REGEX.test(cueText) && !hasBankLink;
  const hasAllowOnce = ALLOW_ONCE_TOGGLE_REGEX.test(cueText);
  const hasTraining = UNCHECK_UI_REGEX.test(cueText);
  const hasSubCancel = SUBSCRIPTION_CANCEL_REGEX.test(cueText);
  const hasPriceAlert = PRICE_ALERT_TOGGLE_REGEX.test(cueText);

  if (hasBankBlockOnly && !hasTraining && !hasAllowOnce) {
    return { mode: "none", phaseFrameOffset: 0 };
  }

  if (hasBankLink && hasTraining) {
    return { mode: "security_privacy_bundle", phaseFrameOffset: 0 };
  }

  if (hasBankLink && hasAllowOnce) {
    return cueProgress < 0.52
      ? { mode: "bank_link_off_toggle", phaseFrameOffset: 0 }
      : { mode: "allow_once_toggle", phaseFrameOffset: 1 };
  }

  if (hasSubCancel && hasPriceAlert) {
    return cueProgress < 0.52
      ? { mode: "cancel_subscription", phaseFrameOffset: 0 }
      : { mode: "price_alert_toggle", phaseFrameOffset: 1 };
  }

  if (hasBankLink) return { mode: "bank_link_off_toggle", phaseFrameOffset: 0 };
  if (hasAllowOnce) return { mode: "allow_once_toggle", phaseFrameOffset: 0 };
  if (hasTraining) return { mode: "uncheck_training", phaseFrameOffset: 0 };
  if (hasSubCancel) return { mode: "cancel_subscription", phaseFrameOffset: 0 };
  if (hasPriceAlert) return { mode: "price_alert_toggle", phaseFrameOffset: 0 };

  return { mode: "none", phaseFrameOffset: 0 };
};

const cleanCueSubtitleText = (raw: string): string => {
  return raw
    .replace(/\(https?:\/\/[^)]+\)/gi, "")
    .replace(/\(litt\.ly\/[^)]+\)/gi, "")
    .replace(/https?:\/\/\S+/gi, "")
    .replace(/litt\.ly\/\S+/gi, "")
    .replace(/\s+/g, " ")
    .trim();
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

const extractHeroParts = (
  topTitle: string,
  firstSceneText?: string,
  customSubHook?: string
): {
  mainLines: string[];
  accentStat: string | null;
  subHook: string;
} => {
  const cleanTitle = topTitle.replace(/\s+/g, " ").trim();
  const statMatch = cleanTitle.match(HERO_STAT_REGEX);
  const accentStat = statMatch ? statMatch[0].trim() : null;

  const titleWithoutStat = accentStat
    ? cleanTitle.replace(accentStat, "").replace(/\s+/g, " ").trim()
    : cleanTitle;

  const [line1, line2] = splitHeadlineTwoLines(titleWithoutStat || cleanTitle);
  const mainLines = [line1, line2].filter((v): v is string => Boolean(v && v.trim()));

  let subHook = (customSubHook || "").trim();
  if (!subHook && firstSceneText) {
    const firstSentence = firstSceneText
      .split(/(?<=[.!?])\s+/)[0]
      .replace(/\s+/g, " ")
      .trim();
    subHook = firstSentence;
  }

  return {
    mainLines,
    accentStat,
    subHook,
  };
};

const splitToBalancedTwoLines = (raw: string): string[] => {
  const clean = raw.replace(/\s+/g, " ").trim();
  if (!clean) return [""];
  if (clean.length <= 16) return [clean];

  const words = clean.split(" ");
  if (words.length === 1) {
    const mid = Math.ceil(clean.length / 2);
    return [clean.slice(0, mid), clean.slice(mid)];
  }

  const targetHalf = Math.ceil(clean.length / 2);
  let bestSplitIdx = 1;
  let bestDiff = Infinity;

  for (let i = 1; i < words.length; i++) {
    const firstPart = words.slice(0, i).join(" ");
    const diff = Math.abs(firstPart.length - targetHalf);
    if (diff < bestDiff) {
      bestDiff = diff;
      bestSplitIdx = i;
    }
  }

  return [
    words.slice(0, bestSplitIdx).join(" "),
    words.slice(bestSplitIdx).join(" "),
  ];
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
  const lines = splitToBalancedTwoLines(text);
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
        <div key={idx} style={{ whiteSpace: "nowrap" }}>
          {renderHighlightedText(line)}
        </div>
      ))}
    </div>
  );
};

const TogglePill: React.FC<{
  active: boolean;
  knobOffset: number;
  pulseScale?: number;
}> = ({ active, knobOffset, pulseScale = 1 }) => {
  return (
    <div
      style={{
        width: 122,
        height: 60,
        borderRadius: 999,
        padding: 5,
        boxSizing: "border-box",
        backgroundColor: active ? "#F4D03F" : "rgba(100, 116, 139, 0.7)",
        display: "flex",
        alignItems: "center",
        flexShrink: 0,
        transform: `scale(${pulseScale})`,
      }}
    >
      <div
        style={{
          width: 50,
          height: 50,
          borderRadius: "50%",
          backgroundColor: active ? "#0F172A" : "#FFFFFF",
          transform: `translateX(${knobOffset}px)`,
          boxShadow: "0 4px 10px rgba(0,0,0,0.35)",
        }}
      />
    </div>
  );
};

const HeroSampleOverlay: React.FC<{
  topTitle: string;
  firstSceneText?: string;
  badgeText: string;
  customSubHook?: string;
}> = ({ topTitle, firstSceneText, badgeText, customSubHook }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const enter = spring({
    frame,
    fps,
    config: { damping: 17, stiffness: 190, mass: 0.7 },
  });

  const { mainLines, accentStat, subHook } = extractHeroParts(
    topTitle,
    firstSceneText,
    customSubHook
  );

  const strokeShadow =
    "-4px -4px 0 #0B0F19, 4px -4px 0 #0B0F19, -4px 4px 0 #0B0F19, 4px 4px 0 #0B0F19, 0 10px 24px rgba(0,0,0,0.75)";

  return (
    <div
      style={{
        position: "absolute",
        top: 235,
        left: 74,
        right: 64,
        zIndex: 5,
        transform: `translateY(${interpolate(enter, [0, 1], [18, 0])}px)`,
        opacity: enter,
        fontFamily,
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "stretch",
          gap: 24,
        }}
      >
        {/* 샘플 좌측 붉은 수직 강조 라인 */}
        <div
          style={{
            width: 8,
            borderRadius: 999,
            backgroundColor: "#E11D2E",
            flexShrink: 0,
            boxShadow: "0 4px 14px rgba(225, 29, 46, 0.45)",
          }}
        />

        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: 14,
            wordBreak: "keep-all",
          }}
        >
          {/* 상단 고정 태그 */}
          <div
            style={{
              fontSize: 30,
              fontWeight: 700,
              color: "#F8FAFC",
              letterSpacing: "-0.3px",
              lineHeight: 1.25,
              textShadow:
                "-2px -2px 0 rgba(11,15,25,0.9), 2px -2px 0 rgba(11,15,25,0.9), -2px 2px 0 rgba(11,15,25,0.9), 2px 2px 0 rgba(11,15,25,0.9)",
            }}
          >
            {badgeText}
          </div>

          {/* 메인 타이틀 (굵은 흰색 글씨) */}
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: 6,
            }}
          >
            {mainLines.map((line, idx) => (
              <div
                key={idx}
                style={{
                  fontSize: 74,
                  fontWeight: 900,
                  color: "#FFFFFF",
                  lineHeight: 1.12,
                  letterSpacing: "-1.5px",
                  textShadow: strokeShadow,
                }}
              >
                {line}
              </div>
            ))}
          </div>

          {/* 핵심 수치/금액 노란색 강조 라인 */}
          {accentStat && (
            <div
              style={{
                fontSize: 76,
                fontWeight: 900,
                color: "#FFD400",
                lineHeight: 1.12,
                letterSpacing: "-1.2px",
                textShadow: strokeShadow,
              }}
            >
              {accentStat}
            </div>
          )}

          {/* 서브 훅 문구 (말줄임 없이 전체 노출) */}
          {subHook && (
            <div
              style={{
                fontSize: 34,
                fontWeight: 800,
                color: "#F8FAFC",
                lineHeight: 1.32,
                marginTop: 4,
                maxWidth: 860,
                textShadow:
                  "-3px -3px 0 #0B0F19, 3px -3px 0 #0B0F19, -3px 3px 0 #0B0F19, 3px 3px 0 #0B0F19, 0 8px 18px rgba(0,0,0,0.7)",
              }}
            >
              {subHook}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

const UiActionOverlay: React.FC<{
  mode: Exclude<UiOverlayMode, "none">;
  localFrame: number;
}> = ({ mode, localFrame }) => {
  const { fps } = useVideoConfig();

  const cardEnter = spring({
    frame: Math.max(0, localFrame),
    fps,
    config: { damping: 16, stiffness: 185, mass: 0.72 },
  });

  if (mode === "cancel_subscription") {
    const cancelProgress = interpolate(localFrame, [6, 26], [0, 1], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    });
    const easedCancel = 1 - Math.pow(1 - cancelProgress, 3);
    const isCanceled = easedCancel >= 0.55;
    const cancelPulse = getStatePulse(localFrame, 18);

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
            padding: "24px 30px",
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
              marginBottom: 14,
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
              구독 · 자동결제 관리
            </span>
            <span
              style={{
                fontSize: 20,
                fontWeight: 800,
                color: isCanceled ? "#86EFAC" : "#FDE047",
                transform: `scale(${cancelPulse})`,
              }}
            >
              {isCanceled ? "해지 완료 (CANCELLED)" : "승인 후 해지 중..."}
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
                미사용 정기구독 3건
              </div>
              <div style={{ fontSize: 21, fontWeight: 500, color: "#CBD5E1" }}>
                {isCanceled
                  ? "불필요한 자동결제 청구 차단됨"
                  : "사용자 승인 확인 후 구독 해지 진행"}
              </div>
            </div>

            <div
              style={{
                backgroundColor: isCanceled
                  ? "rgba(34, 197, 94, 0.2)"
                  : "#F4D03F",
                border: isCanceled
                  ? "2px solid #86EFAC"
                  : "2px solid #F4D03F",
                color: isCanceled ? "#86EFAC" : "#0F172A",
                fontSize: 24,
                fontWeight: 900,
                padding: "12px 22px",
                borderRadius:

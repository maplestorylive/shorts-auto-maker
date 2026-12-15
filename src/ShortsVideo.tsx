import React, { useMemo } from "react";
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

export type WordTiming = {
  word: string;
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
  words?: WordTiming[];
  statLabel?: string | null;
};

export type ShortsProps = {
  topTitle: string;
  scenes: SceneItem[];
  bgmFile?: string;
  heroBadge?: string;
  heroSubHook?: string;
  enableWordHighlight?: boolean;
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

const HERO_STAT_REGEX =
  /(최대\s*\$?\d[\d,.]*(?:\s*(?:만|억)?\s*(?:달러|원|CAD|USD|KRW))?|\$?\d[\d,.]*(?:\s*(?:만|억)?\s*(?:달러|원|CAD|USD|KRW))|\d+(?:\.\d+)?\s*%)/i;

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

const MAX_LINE_CHARS = 12;
const MAX_LINES = 2;
const SUBTITLE_BOTTOM_25_PCT = 480; // 1920px * 0.25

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
  const mainLines = [line1, line2].filter((v): v is string =>
    Boolean(v && v.trim())
  );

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

// 최대 2줄, 한 줄 최대 12자 규칙으로 문자열 분할
const splitToStrictLines = (
  raw: string,
  maxLineChars: number = MAX_LINE_CHARS,
  maxLines: number = MAX_LINES
): string[] => {
  const clean = cleanCueSubtitleText(raw);
  if (!clean) return [];

  const tokens = clean.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = "";

  const pushToken = (tok: string) => {
    if (tok.length > maxLineChars) {
      if (current) {
        lines.push(current);
        current = "";
      }
      for (let i = 0; i < tok.length; i += maxLineChars) {
        lines.push(tok.slice(i, i + maxLineChars));
      }
      return;
    }

    const candidate = current ? `${current} ${tok}` : tok;
    if (candidate.length <= maxLineChars) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = tok;
    }
  };

  for (const token of tokens) {
    pushToken(token);
  }
  if (current) lines.push(current);

  return lines.slice(0, maxLines);
};

// 단어 타이밍 배열을 최대 2줄(각 12자 이내) 페이지 단위로 묶음
type TimedWordItem = WordTiming & { index: number };

const buildWordPages = (
  words: WordTiming[],
  maxLineChars: number = MAX_LINE_CHARS,
  maxLines: number = MAX_LINES
): TimedWordItem[][] => {
  const valid = words
    .map((w, idx) => ({
      word: cleanCueSubtitleText(w.word),
      startFrame: w.startFrame,
      endFrame: w.endFrame,
      index: idx,
    }))
    .filter((w) => w.word.length > 0);

  if (valid.length === 0) return [];

  const pages: TimedWordItem[][] = [];
  let pageWords: TimedWordItem[] = [];
  let line1Len = 0;
  let line2Len = 0;
  let onSecondLine = false;

  for (const item of valid) {
    const wLen = item.word.length;
    const sep1 = line1Len > 0 ? 1 : 0;
    const sep2 = line2Len > 0 ? 1 : 0;

    if (!onSecondLine) {
      if (line1Len + sep1 + wLen <= maxLineChars) {
        line1Len += sep1 + wLen;
        pageWords.push(item);
      } else if (wLen <= maxLineChars) {
        onSecondLine = true;
        line2Len = wLen;
        pageWords.push(item);
      } else {
        if (pageWords.length > 0) {
          pages.push(pageWords);
          pageWords = [];
        }
        line1Len = 0;
        line2Len = 0;
        onSecondLine = false;
        pages.push([item]);
      }
    } else {
      if (line2Len + sep2 + wLen <= maxLineChars) {
        line2Len += sep2 + wLen;
        pageWords.push(item);
      } else {
        pages.push(pageWords);
        pageWords = [item];
        line1Len = wLen;
        line2Len = 0;
        onSecondLine = false;
      }
    }

    if (pages.length >= 20 && pageWords.length >= maxLines * 4) {
      pages.push(pageWords);
      pageWords = [];
      line1Len = 0;
      line2Len = 0;
      onSecondLine = false;
    }
  }

  if (pageWords.length > 0) {
    pages.push(pageWords);
  }

  return pages;
};

const groupPageIntoTwoLines = (
  pageWords: TimedWordItem[],
  maxLineChars: number = MAX_LINE_CHARS
): TimedWordItem[][] => {
  const line1: TimedWordItem[] = [];
  const line2: TimedWordItem[] = [];
  let len1 = 0;
  let len2 = 0;
  let second = false;

  for (const item of pageWords) {
    const wLen = item.word.length;
    const s1 = len1 > 0 ? 1 : 0;
    const s2 = len2 > 0 ? 1 : 0;
    if (!second && len1 + s1 + wLen <= maxLineChars) {
      line1.push(item);
      len1 += s1 + wLen;
    } else {
      second = true;
      if (len2 + s2 + wLen <= maxLineChars || line2.length === 0) {
        line2.push(item);
        len2 += s2 + wLen;
      }
    }
  }

  return [line1, line2].filter((l) => l.length > 0);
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

const renderFallbackSubtitleBlock = (raw: string) => {
  const lines = splitToStrictLines(raw, MAX_LINE_CHARS, MAX_LINES);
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

const WordHighlightSubtitle: React.FC<{
  words: WordTiming[];
  frame: number;
  fontSize: number;
}> = ({ words, frame, fontSize }) => {
  const pages = useMemo(() => buildWordPages(words), [words]);

  if (pages.length === 0) return null;

  let activeWordIdx = -1;
  for (let i = 0; i < words.length; i++) {
    if (frame >= words[i].startFrame && frame <= words[i].endFrame) {
      activeWordIdx = i;
      break;
    }
    if (frame > words[i].endFrame) {
      activeWordIdx = i;
    }
  }

  let activePage = pages[0];
  if (activeWordIdx >= 0) {
    const found = pages.find((pg) =>
      pg.some((item) => item.index === activeWordIdx)
    );
    if (found) activePage = found;
  }

  const rows = groupPageIntoTwoLines(activePage);
  const strokeOutline =
    "-3px -3px 0 #0B0F19, 3px -3px 0 #0B0F19, -3px 3px 0 #0B0F19, 3px 3px 0 #0B0F19, 0 -3px 0 #0B0F19, 0 3px 0 #0B0F19, -3px 0 0 #0B0F19, 3px 0 0 #0B0F19, 0 8px 20px rgba(0,0,0,0.88)";

  return (
    <div
      style={{
        fontFamily,
        fontSize,
        fontWeight: 900,
        lineHeight: 1.28,
        textAlign: "center",
        backgroundColor: "rgba(10, 15, 28, 0.72)",
        borderRadius: 20,
        padding: "14px 24px",
        boxShadow: "0 10px 28px rgba(0, 0, 0, 0.5)",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: 6,
      }}
    >
      {rows.map((rowWords, rowIdx) => (
        <div
          key={rowIdx}
          style={{
            display: "flex",
            flexWrap: "nowrap",
            justifyContent: "center",
            alignItems: "center",
            gap: 12,
            whiteSpace: "nowrap",
          }}
        >
          {rowWords.map((item) => {
            const isSpeaking = item.index === activeWordIdx;
            const isPast = activeWordIdx >= 0 && item.index < activeWordIdx;
            return (
              <span
                key={item.index}
                style={{
                  color: isSpeaking
                    ? "#F4D03F"
                    : isPast
                    ? "#FFFFFF"
                    : "rgba(255, 255, 255, 0.84)",
                  transform: isSpeaking ? "scale(1.06)" : "scale(1)",
                  display: "inline-block",
                  textShadow: strokeOutline,
                }}
              >
                {item.word}
              </span>
            );
          })}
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
  exitOpacity?: number;
}> = ({
  topTitle,
  firstSceneText,
  badgeText,
  customSubHook,
  exitOpacity = 1,
}) => {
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
        opacity: enter * exitOpacity,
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
                borderRadius: 14,
                flexShrink: 0,
                transform: `scale(${cancelPulse})`,
              }}
            >
              {isCanceled ? "✓ 해지됨" : "해지 승인"}
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (mode === "security_privacy_bundle") {
    const bankProgress = interpolate(localFrame, [6, 30], [0, 1], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    });
    const easedBank = 1 - Math.pow(1 - bankProgress, 2.5);

    const trainProgress = interpolate(localFrame, [18, 44], [0, 1], {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    });
    const easedTrain = 1 - Math.pow(1 - trainProgress, 2.5);

    const bankKnobX = (1 - easedBank) * 62;
    const bankActive = easedBank < 0.5;
    const bankPulse = getStatePulse(localFrame, 19);

    const trainKnobX = (1 - easedTrain) * 62;
    const trainActive = easedTrain < 0.5;
    const trainPulse = getStatePulse(localFrame, 32);

    return (
      <div
        style={{
          position: "absolute",
          top: 465,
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
            padding: "22px 28px",
            boxShadow: "0 18px 40px rgba(0, 0, 0, 0.58)",
            fontFamily,
            color: "#FFFFFF",
            display: "flex",
            flexDirection: "column",
            gap: 14,
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
            }}
          >
            <span
              style={{
                fontSize: 20,
                fontWeight: 800,
                color: "#F4D03F",
                letterSpacing: "0.5px",
              }}
            >
              보안 · 개인정보 필수 설정
            </span>
            <span
              style={{
                fontSize: 19,
                fontWeight: 700,
                color: easedTrain >= 0.5 ? "#86EFAC" : "#FCA5A5",
                transform: `scale(${trainPulse})`,
              }}
            >
              {easedTrain >= 0.5 ? "연동 차단 · 학습 OFF" : "설정 끄는 중..."}
            </span>
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              backgroundColor: "rgba(30, 41, 59, 0.95)",
              borderRadius: 16,
              padding: "16px 22px",
              border: "1px solid rgba(148, 163, 184, 0.25)",
            }}
          >
            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              <div style={{ fontSize: 27, fontWeight: 800, color: "#F8FAFC" }}>
                은행 계좌 자동 연동
              </div>
              <div style={{ fontSize: 19, fontWeight: 500, color: "#CBD5E1" }}>
                {easedBank >= 0.5 ? "차단 정책 보호를 위해 OFF" : "연동 해제 진행 중..."}
              </div>
            </div>
            <TogglePill
              active={bankActive}
              knobOffset={bankKnobX}
              pulseScale={bankPulse}
            />
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              backgroundColor: "rgba(30, 41, 59, 0.95)",
              borderRadius: 16,
              padding: "16px 22px",
              border: "1px solid rgba(148, 163, 184, 0.25)",
            }}
          >
            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              <div style={{ fontSize: 27, fontWeight: 800, color: "#F8FAFC" }}>
                AI 모델 학습 옵션
              </div>
              <div style={{ fontSize: 19, fontWeight: 500, color: "#CBD5E1" }}>
                {easedTrain >= 0.5 ? "내 데이터 학습 차단 완료 (OFF)" : "학습 옵션 끄는 중..."}
              </div>
            </div>
            <TogglePill
              active={trainActive}
              knobOffset={trainKnobX}
              pulseScale={trainPulse}
            />
          </div>
        </div>
      </div>
    );
  }

  const actionProgress = interpolate(localFrame, [6, 25], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const easedAction = 1 - Math.pow(1 - actionProgress, 2.5);
  const actionPulse = getStatePulse(localFrame, 17);

  const isUncheck = mode === "uncheck_training";
  const isPriceAlert = mode === "price_alert_toggle";
  const isBankLinkOff = mode === "bank_link_off_toggle";

  const checkOpacity = isUncheck ? 1 - easedAction : 0;
  const toggleKnobX = isBankLinkOff
    ? (1 - easedAction) * 62
    : easedAction * 62;
  const isToggleActive = isBankLinkOff ? easedAction < 0.5 : easedAction >= 0.5;

  const headerLabel = isBankLinkOff
    ? "보안 · 금융 계좌 연동"
    : isPriceAlert
    ? "세일 · 가격 알림 설정"
    : isUncheck
    ? "설정 · 데이터 학습 관리"
    : "결제 승인 방식 설정";

  const statusLabel = isBankLinkOff
    ? easedAction >= 0.5
      ? "연동 차단됨 (OFF)"
      : "연동 끄는 중..."
    : isPriceAlert
    ? easedAction >= 0.5
      ? "알림 켜짐 (ON)"
      : "알림 켜는 중..."
    : isUncheck
    ? easedAction >= 0.5
      ? "학습 옵션 OFF"
      : "옵션 끄는 중..."
    : easedAction >= 0.5
    ? "한 번만 허용 선택 (ON)"
    : "토글 켜는 중...";

  const statusColor = isBankLinkOff
    ? easedAction >= 0.5
      ? "#86EFAC"
      : "#FCA5A5"
    : isPriceAlert
    ? easedAction >= 0.5
      ? "#F4D03F"
      : "#94A3B8"
    : isUncheck
    ? easedAction >= 0.5
      ? "#86EFAC"
      : "#FCA5A5"
    : easedAction >= 0.5
    ? "#F4D03F"
    : "#94A3B8";

  const titleLabel = isBankLinkOff
    ? "은행 계좌 자동 연동"
    : isPriceAlert
    ? "가격 하락 알림 받기"
    : isUncheck
    ? "AI 모델 학습 옵션"
    : "결제 승인: 한 번만 허용";

  const descLabel = isBankLinkOff
    ? "AI 차단 정책 보호를 위해 계좌 연동 해제"
    : isPriceAlert
    ? "관심 상품 세일·가격 인하 시 즉시 알림"
    : isUncheck
    ? "설정에서 학습 옵션을 꺼서 데이터 보호"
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
              transform: `scale(${actionPulse})`,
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
                border: `3px solid ${easedAction >= 0.5 ? "#94A3B8" : "#F4D03F"}`,
                backgroundColor:
                  easedAction >= 0.5 ? "transparent" : "rgba(244, 208, 63, 0.2)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
                transform: `scale(${actionPulse})`,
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
            <TogglePill
              active={isToggleActive}
              knobOffset={toggleKnobX}
              pulseScale={actionPulse}
            />
          )}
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
  enableWordHighlight: boolean;
}> = ({ scene, index, totalScenes, allScenesText, enableWordHighlight }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const sceneDuration = Math.max(scene.durationInFrames, 1);
  const isFirstScene = index === 0;
  const isLastScene = index === totalScenes - 1;

  const sceneFade =
    index === 1
      ? interpolate(frame, [0, 12], [0.2, 1], {
          extrapolateLeft: "clamp",
          extrapolateRight: "clamp",
        })
      : interpolate(frame, [0, 5], [0.75, 1], {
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
  const cueProgress = Math.min(1, Math.max(0, cueLocalFrame / cueDuration));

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

  const { mode: uiMode, phaseFrameOffset } = resolveCueUiState(
    activeCue.text,
    scene.text,
    index,
    resolvedCueIndex,
    cueProgress
  );
  const phaseStartFrame =
    phaseFrameOffset === 1 ? Math.floor(cueDuration * 0.52) : 0;
  const overlayLocalFrame = Math.max(0, cueLocalFrame - phaseStartFrame);

  // 마지막 씬은 CTA(bottom: 210) 위쪽 여백 확보, 본문은 화면 아래에서 25%(480px) 기준 배치
  const subtitleBottom = isLastScene
    ? SUBTITLE_BOTTOM_25_PCT + 135
    : SUBTITLE_BOTTOM_25_PCT;

  const ctaPop = spring({
    frame: Math.max(0, frame - 8),
    fps,
    config: { damping: 16, stiffness: 170, mass: 0.75 },
  });
  const ctaY = interpolate(ctaPop, [0, 1], [32, 0]);

  const isEssentialTopic = ESSENTIAL_ITEM_REGEX.test(allScenesText);
  const lastCtaLabel = isEssentialTopic
    ? "🍁 프로필 링크(litt.ly/maplestory_live) 확인"
    : "✨ 프로필 링크(litt.ly/maplestory_live) 확인";

  const displaySubtitleText = cleanCueSubtitleText(activeCue.text);
  const subtitleFontSize = displaySubtitleText.length > 20 ? 44 : 50;

  const hasValidWordTimings =
    enableWordHighlight &&
    !isFirstScene &&
    Array.isArray(scene.words) &&
    scene.words.length > 0 &&
    scene.words.some((w) => cleanCueSubtitleText(w.word).length > 0);

  const backgroundOverlay = isFirstScene
    ? "linear-gradient(135deg, rgba(10,14,23,0.74) 0%, rgba(10,14,23,0.42) 55%, rgba(10,14,23,0.22) 100%), linear-gradient(to bottom, rgba(0,0,0,0.35) 0%, rgba(0,0,0,0.12) 45%, rgba(0,0,0,0.72) 100%)"
    : "linear-gradient(to bottom, rgba(0,0,0,0.52) 0%, rgba(0,0,0,0.22) 34%, rgba(0,0,0,0.34) 66%, rgba(0,0,0,0.78) 100%)";

  const strokeOutline =
    "-3px -3px 0 #0B0F19, 3px -3px 0 #0B0F19, -3px 3px 0 #0B0F19, 3px 3px 0 #0B0F19, 0 -3px 0 #0B0F19, 0 3px 0 #0B0F19, -3px 0 0 #0B0F19, 3px 0 0 #0B0F19, 0 8px 20px rgba(0,0,0,0.88)";

  return (
    <AbsoluteFill style={{ opacity: sceneFade }}>
      <Audio src={staticFile(scene.audioFile)} volume={1} />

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
            background: backgroundOverlay,
          }}
        />
      </div>

      {!isFirstScene && !isLastScene && uiMode !== "none" && (
        <UiActionOverlay mode={uiMode} localFrame={overlayLocalFrame} />
      )}

      {!isFirstScene && (hasValidWordTimings || displaySubtitleText) && (
        <div
          style={{
            position: "absolute",
            bottom: subtitleBottom,
            left: 0,
            width: "100%",
            display: "flex",
            justifyContent: "center",
            padding: "0 56px",
            boxSizing: "border-box",
            zIndex: 3,
          }}
        >
          {hasValidWordTimings ? (
            <WordHighlightSubtitle
              words={scene.words!}
              frame={frame}
              fontSize={subtitleFontSize}
            />
          ) : (
            <div
              style={{
                fontFamily,
                fontSize: subtitleFontSize,
                fontWeight: 900,
                color: "#FFFFFF",
                textAlign: "center",
                lineHeight: 1.28,
                maxWidth: 968,
                wordBreak: "keep-all",
                backgroundColor: "rgba(10, 15, 28, 0.72)",
                borderRadius: 20,
                padding: "14px 24px",
                boxShadow: "0 10px 28px rgba(0, 0, 0, 0.5)",
                transform: `translateY(${textY}px) scale(${textScale})`,
                opacity: textOpacity,
                textShadow: strokeOutline,
              }}
            >
              {renderFallbackSubtitleBlock(displaySubtitleText)}
            </div>
          )}
        </div>
      )}

      {isLastScene && (
        <div
          style={{
            position: "absolute",
            bottom: 150,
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

export const ShortsVideo: React.FC<ShortsProps> = ({
  topTitle,
  scenes,
  bgmFile,
  heroBadge = "캐나다 정착 실물정보",
  heroSubHook,
  enableWordHighlight = true,
}) => {
  const frame = useCurrentFrame();
  const { durationInFrames, fps } = useVideoConfig();
  const progress = Math.min(100, Math.max(0, (frame / durationInFrames) * 100));
  const allScenesText = scenes.map((s) => s.text).join(" ");
  const topicLabel = getTopicLabel(topTitle, allScenesText);

  const [headlineTop, headlineBottom] = splitHeadlineTwoLines(topTitle);

  let currentStep = 1;
  let currentSceneStart = 0;
  let acc = 0;
  let isFirstSceneActive = true;
  for (let i = 0; i < scenes.length; i++) {
    const startFrame = acc;
    acc += scenes[i].durationInFrames;
    if (frame < acc) {
      currentStep = i + 1;
      currentSceneStart = startFrame;
      isFirstSceneActive = i === 0 && frame >= startFrame;
      break;
    }
  }

  const isSixCutHeroFlow = scenes.length >= 6;
  const totalBodySteps = isSixCutHeroFlow
    ? Math.max(1, scenes.length - 1)
    : Math.max(1, scenes.length);
  const currentBodyStep = isSixCutHeroFlow
    ? Math.min(totalBodySteps, Math.max(1, currentStep - 1))
    : Math.min(totalBodySteps, Math.max(1, currentStep));

  const formatStep = (n: number) => String(n).padStart(2, "0");

  const heroEndFrame = scenes[0]?.durationInFrames ?? 60;
  const heroExitOpacity = isFirstSceneActive
    ? interpolate(frame, [Math.max(0, heroEndFrame - 10), heroEndFrame], [1, 0], {
        extrapolateLeft: "clamp",
        extrapolateRight: "clamp",
      })
    : 0;

  const bodyLocalFrame = Math.max(0, frame - currentSceneStart);
  const titlePop = spring({
    frame: isFirstSceneActive ? 0 : bodyLocalFrame,
    fps,
    config: { damping: 17, stiffness: 185, mass: 0.72 },
  });
  const bodyCardOpacity = isFirstSceneActive
    ? 0
    : interpolate(bodyLocalFrame, [0, 10], [0, 1], {
        extrapolateLeft: "clamp",
        extrapolateRight: "clamp",
      });

  return (
    <AbsoluteFill style={{ backgroundColor: "#000000", overflow: "hidden" }}>
      {bgmFile && <Audio src={staticFile(bgmFile)} volume={0.22} loop />}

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
              enableWordHighlight={enableWordHighlight}
            />
          </Series.Sequence>
        ))}
      </Series>

      {isFirstSceneActive ? (
        <HeroSampleOverlay
          topTitle={topTitle}
          firstSceneText={scenes[0]?.text}
          badgeText={heroBadge}
          customSubHook={heroSubHook}
          exitOpacity={heroExitOpacity}
        />
      ) : (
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
            transform: `translateY(${interpolate(titlePop, [0, 1], [-12, 0])}px) scale(${interpolate(
              titlePop,
              [0, 1],
              [0.96, 1]
            )})`,
            opacity: titlePop * bodyCardOpacity,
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
                {topicLabel}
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
                {`${formatStep(currentBodyStep)} / ${formatStep(totalBodySteps)}`}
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
      )}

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

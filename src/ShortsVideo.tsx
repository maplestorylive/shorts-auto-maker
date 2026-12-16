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

type SubtitlePage = {
  id: number;
  lines: string[];
  startFrame: number;
  endFrame: number;
  words: WordTiming[];
};

const HIGHLIGHT_REGEX =
  /(증발|벌금|필수|마감|절세|환급|무료|주의|한도|저장|핵심|자동화|에이전트|브라우저|클라우드|차단|해지|한\s*번만\s*허용|[A-Z]{2,}[A-Za-z0-9]*|eSIM|\$?\d[\d,.]*(?:%|달러|원|년|월|일|주|개월|시간|분|초|배|명|개|V|CAD|USD|KRW)?)/g;

const HERO_STAT_REGEX =
  /(최대\s*\$?\d[\d,.]*(?:\s*(?:만|억)?\s*(?:달러|원|CAD|USD|KRW))?|\$?\d[\d,.]*(?:\s*(?:만|억)?\s*(?:달러|원|CAD|USD|KRW))|\d+(?:\.\d+)?\s*%)/i;

const BODY_STAT_REGEX =
  /((?:최대\s*)?\$?\d[\d,.]*(?:\s*(?:만|억)?\s*(?:달러|원|종|건|개|배|명|년|월|일|주|개월|시간|분|초|%|V|CAD|USD|KRW))?)/;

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

const MAX_LINE_CHARS = 14;
const MAX_LINES = 2;
const SHORT_SENTENCE_MAX_CHARS = 28; // 28자 이하면 나누지 않고 한 화면에 표시
const MIN_SUB_CLAUSE_WORDS = 4; // 쉼표 뒤 나눈 조각 최소 단어 수
const MIN_TAIL_WORDS = 3; // 마지막 조각 최소 단어 수 (미만 시 앞 자막과 합침)
const MIN_SUBTITLE_FRAMES = 24;
const SUBTITLE_BOTTOM_25_PCT = 480;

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
    .replace(/에이닷을은/g, "에이닷은")
    .replace(/\s+/g, " ")
    .trim();
};

const sanitizeLastSceneSubtitle = (raw: string, isLastScene: boolean): string => {
  const cleaned = cleanCueSubtitleText(raw);
  if (!isLastScene) return cleaned;

  const withoutProfileLink = cleaned
    .replace(/[^.!?]*프로필\s*링크[^.!?]*[.!?]?/g, "")
    .replace(/\s+/g, " ")
    .trim();

  return withoutProfileLink || "오늘 정보도 꼭 챙겨보세요.";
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

// 2~6번 본문 제목: 첫째 줄 흰색(숫자만 노란색), 둘째 줄 노란색
const extractBodyFrameParts = (
  topTitle: string,
  scene: SceneItem
): {
  line1: string;
  line2: string | null;
} => {
  const cleanTitle = topTitle.replace(/\s+/g, " ").trim();
  const [raw1, raw2] = splitHeadlineTwoLines(cleanTitle);

  if (raw2) {
    return { line1: raw1, line2: raw2 };
  }

  const statMatch = raw1.match(HERO_STAT_REGEX);
  if (statMatch && statMatch[0]) {
    const statText = statMatch[0].trim();
    const restText = raw1.replace(statMatch[0], "").replace(/\s+/g, " ").trim();
    if (restText && statText) {
      return { line1: restText, line2: statText };
    }
  }

  if (scene.statLabel) {
    const numMatch = scene.text.match(HERO_STAT_REGEX);
    if (numMatch && numMatch[0]) {
      return { line1: raw1, line2: numMatch[0].trim() };
    }
  }

  return { line1: raw1, line2: null };
};

const renderBodyFirstLine = (text: string) => {
  const re = new RegExp(BODY_STAT_REGEX.source, "g");
  const parts = text.split(re);
  return parts.map((part, i) => {
    if (!part) return null;
    const isStat = new RegExp(`^${BODY_STAT_REGEX.source}$`).test(part);
    return isStat ? (
      <span key={i} style={{ color: "#FFD400" }}>
        {part}
      </span>
    ) : (
      <React.Fragment key={i}>{part}</React.Fragment>
    );
  });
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

// 숫자와 단위, 날짜, 전화번호를 한 의미 덩어리로 유지 (예: "3만 원", "12월 30일", "1532-1000", "$679")
const tokenizeMeaningChunks = (raw: string): string[] => {
  const cleaned = cleanCueSubtitleText(raw);
  if (!cleaned) return [];

  const tokens = cleaned.split(/\s+/).filter(Boolean);
  const merged: string[] = [];

  const isDateOrNumberStart = (s: string) =>
    /^(\$?\d[\d,.:-]*|\d{1,2}월|\d{4}년)$/.test(s);
  const isUnitOrDateContinuation = (s: string) =>
    /^(월|일|주|개월|년|원|달러|만|억|종|건|개|배|명|시간|분|초|%|V|CAD|USD|KRW|에서|부터|까지|만도|원도|달러도|은|는|이|가|을|를|의|에|로|으로|도|마다|씩|짜리)[.!?,"']?$/.test(
      s
    );

  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    if (
      merged.length > 0 &&
      isDateOrNumberStart(merged[merged.length - 1]) &&
      isUnitOrDateContinuation(tok)
    ) {
      merged[merged.length - 1] = `${merged[merged.length - 1]} ${tok}`;
    } else {
      merged.push(tok);
    }
  }

  return merged;
};

const countWords = (text: string): number => {
  return text
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;
};

// 의미 덩어리를 최대 2줄(한 줄 최대 MAX_LINE_CHARS)로 구성
const formatIntoTwoLines = (text: string, allowOverMax: boolean = false): string[] => {
  const clean = cleanCueSubtitleText(text);
  if (!clean) return [];

  if (clean.length <= MAX_LINE_CHARS) {
    return [clean];
  }

  const chunks = tokenizeMeaningChunks(clean);
  if (chunks.length <= 1) {
    return [clean];
  }

  const line1Parts: string[] = [];
  const line2Parts: string[] = [];
  let line1Len = 0;
  let line2Len = 0;
  let movedToLine2 = false;

  for (let i = 0; i < chunks.length; i++) {
    const ch = chunks[i];
    const sep1 = line1Parts.length > 0 ? 1 : 0;
    const sep2 = line2Parts.length > 0 ? 1 : 0;

    if (!movedToLine2 && line1Len + sep1 + ch.length <= MAX_LINE_CHARS) {
      line1Parts.push(ch);
      line1Len += sep1 + ch.length;
    } else {
      movedToLine2 = true;
      if (allowOverMax || line2Len + sep2 + ch.length <= MAX_LINE_CHARS + 4) {
        line2Parts.push(ch);
        line2Len += sep2 + ch.length;
      } else {
        line2Parts.push(ch);
      }
    }
  }

  if (line2Parts.length === 0) {
    return [line1Parts.join(" ")];
  }
  return [line1Parts.join(" "), line2Parts.join(" ")];
};

// 문장(., ?, !) 단위 -> 28자 이하 통째 표시 -> 긴 문장은 쉼표 뒤 우선 분할(뒤쪽 4단어 이상) -> 마지막 조각 3단어 미만 병합
const splitTextIntoPages = (rawText: string): string[][] => {
  const cleaned = cleanCueSubtitleText(rawText);
  if (!cleaned) return [];

  const sentences = cleaned
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const allPages: string[][] = [];

  for (const sentence of sentences) {
    // 3) 문장이 28자 이하면 나누지 않고 한 화면(최대 2줄)에 전부 표시
    if (sentence.length <= SHORT_SENTENCE_MAX_CHARS) {
      allPages.push(formatIntoTwoLines(sentence, true));
      continue;
    }

    // 4) 긴 문장은 쉼표 뒤에서만 나누고, 나눈 뒤쪽도 최소 4단어 이상이어야 함
    const commaParts = sentence.split(/(?<=,)\s+/).filter(Boolean);
    const segments: string[] = [];

    if (commaParts.length >= 2) {
      let currentSeg = commaParts[0].trim();
      for (let i = 1; i < commaParts.length; i++) {
        const nextPart = commaParts[i].trim();
        if (countWords(nextPart) >= MIN_SUB_CLAUSE_WORDS) {
          segments.push(currentSeg);
          currentSeg = nextPart;
        } else {
          currentSeg = `${currentSeg} ${nextPart}`.trim();
        }
      }
      if (currentSeg) segments.push(currentSeg);
    } else {
      segments.push(sentence);
    }

    const sentencePages: string[][] = [];
    for (const seg of segments) {
      if (seg.length <= SHORT_SENTENCE_MAX_CHARS + 8) {
        sentencePages.push(formatIntoTwoLines(seg, true));
      } else {
        // 쉼표가 없거나 매우 긴 세그먼트는 의미 덩어리 기준으로 2줄 블록 단위로 나눔
        const chunks = tokenizeMeaningChunks(seg);
        let buf: string[] = [];
        let bufLen = 0;

        for (const ch of chunks) {
          const addLen = (buf.length > 0 ? 1 : 0) + ch.length;
          if (bufLen + addLen <= SHORT_SENTENCE_MAX_CHARS) {
            buf.push(ch);
            bufLen += addLen;
          } else {
            if (buf.length > 0) {
              sentencePages.push(formatIntoTwoLines(buf.join(" "), true));
            }
            buf = [ch];
            bufLen = ch.length;
          }
        }
        if (buf.length > 0) {
          sentencePages.push(formatIntoTwoLines(buf.join(" "), true));
        }
      }
    }

    // 2) 마지막 조각이 3단어 미만이면 앞 자막과 합친다
    while (sentencePages.length >= 2) {
      const lastPage = sentencePages[sentencePages.length - 1];
      const lastText = lastPage.join(" ");
      if (countWords(lastText) < MIN_TAIL_WORDS) {
        const prevPage = sentencePages[sentencePages.length - 2];
        const mergedText = `${prevPage.join(" ")} ${lastText}`.trim();
        sentencePages.splice(
          sentencePages.length - 2,
          2,
          formatIntoTwoLines(mergedText, true)
        );
      } else {
        break;
      }
    }

    allPages.push(...sentencePages);
  }

  return allPages;
};

const buildSubtitlePagesWithTiming = (
  scene: SceneItem,
  sceneDuration: number,
  isLastScene: boolean
): SubtitlePage[] => {
  const rawSource =
    scene.cues && scene.cues.length > 0
      ? scene.cues.map((c) => c.text).join(" ")
      : scene.text;

  const sourceText = sanitizeLastSceneSubtitle(rawSource, isLastScene);
  const rawPages = splitTextIntoPages(sourceText);
  if (rawPages.length === 0) return [];

  const sceneWords =
    Array.isArray(scene.words) && scene.words.length > 0 ? scene.words : [];

  const basePages: SubtitlePage[] = [];
  const totalWeight =
    rawPages.reduce((sum, pg) => sum + pg.join(" ").length, 0) || 1;

  let cursor = 0;
  rawPages.forEach((lines, idx) => {
    const pageText = lines.join(" ");
    const weight = Math.max(pageText.length, 1);
    const rawSpan = Math.max(1, Math.round((weight / totalWeight) * sceneDuration));
    const startFrame =
      idx === 0 ? 0 : Math.min(cursor, Math.max(0, sceneDuration - 1));
    let endFrame =
      idx === rawPages.length - 1
        ? sceneDuration
        : Math.min(sceneDuration, startFrame + rawSpan);

    // 6) 한 화면 최소 표시 시간 보장
    if (endFrame - startFrame < MIN_SUBTITLE_FRAMES && idx < rawPages.length - 1) {
      endFrame = Math.min(sceneDuration, startFrame + MIN_SUBTITLE_FRAMES);
    }
    if (endFrame <= startFrame) {
      endFrame = Math.min(sceneDuration, startFrame + 1);
    }

    const pageTokens = tokenizeMeaningChunks(pageText);
    const matchedWords: WordTiming[] = [];

    if (sceneWords.length > 0) {
      const inRange = sceneWords.filter(
        (w) => w.endFrame > startFrame && w.startFrame < endFrame
      );
      if (inRange.length > 0) {
        inRange.forEach((w, wIdx) => {
          matchedWords.push({
            word: pageTokens[wIdx] || cleanCueSubtitleText(w.word),
            startFrame: Math.max(startFrame, w.startFrame),
            endFrame: Math.min(endFrame, Math.max(w.startFrame + 1, w.endFrame)),
          });
        });
      }
    }

    // 7) 단어 타이밍이 없을 때도 같은 자막/단어 분할 규칙으로 균등 타임스탬프 생성
    if (matchedWords.length === 0 && pageTokens.length > 0) {
      const span = Math.max(1, endFrame - startFrame);
      const step = span / pageTokens.length;
      pageTokens.forEach((tok, tIdx) => {
        const wStart = startFrame + Math.floor(tIdx * step);
        const wEnd =
          tIdx === pageTokens.length - 1
            ? endFrame
            : Math.max(wStart + 1, startFrame + Math.floor((tIdx + 1) * step));
        matchedWords.push({
          word: tok,
          startFrame: wStart,
          endFrame: Math.min(endFrame, wEnd),
        });
      });
    }

    basePages.push({
      id: idx,
      lines: lines.slice(0, MAX_LINES),
      startFrame,
      endFrame,
      words: matchedWords,
    });

    cursor = endFrame;
  });

  if (basePages.length > 0) {
    basePages[basePages.length - 1].endFrame = sceneDuration;
  }

  return basePages;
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

// 5) 단어 하이라이트는 현재 자막 페이지 안에서만 움직인다
const ActiveSubtitleView: React.FC<{
  page: SubtitlePage;
  frame: number;
  fontSize: number;
  enableWordHighlight: boolean;
}> = ({ page, frame, fontSize, enableWordHighlight }) => {
  const strokeOutline =
    "-3px -3px 0 #0B0F19, 3px -3px 0 #0B0F19, -3px 3px 0 #0B0F19, 3px 3px 0 #0B0F19, 0 -3px 0 #0B0F19, 0 3px 0 #0B0F19, -3px 0 0 #0B0F19, 3px 0 0 #0B0F19, 0 8px 20px rgba(0,0,0,0.88)";

  let activeLocalWordIdx = -1;
  if (enableWordHighlight && page.words.length > 0) {
    for (let i = 0; i < page.words.length; i++) {
      if (frame >= page.words[i].startFrame && frame <= page.words[i].endFrame) {
        activeLocalWordIdx = i;
        break;
      }
      if (frame > page.words[i].endFrame) {
        activeLocalWordIdx = i;
      }
    }
  }

  if (enableWordHighlight && page.words.length > 0) {
    let wordCursor = 0;
    const lineGroups = page.lines.map((lineText) => {
      const lineTokens = tokenizeMeaningChunks(lineText);
      const group: { word: string; idx: number }[] = [];
      for (let t = 0; t < lineTokens.length && wordCursor < page.words.length; t++) {
        group.push({
          word: page.words[wordCursor].word || lineTokens[t],
          idx: wordCursor,
        });
        wordCursor += 1;
      }
      if (group.length === 0) {
        group.push({ word: lineText, idx: -1 });
      }
      return group;
    });

    return (
      <div
        style={{
          fontFamily,
          fontSize,
          fontWeight: 900,
          lineHeight: 1.3,
          textAlign: "center",
          backgroundColor: "rgba(10, 15, 28, 0.68)",
          borderRadius: 20,
          padding: "14px 24px",
          boxShadow: "0 10px 28px rgba(0, 0, 0, 0.5)",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: 6,
          maxWidth: 968,
        }}
      >
        {lineGroups.map((rowItems, rowIdx) => (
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
            {rowItems.map((item, itemIdx) => {
              const isSpeaking =
                item.idx >= 0 && item.idx === activeLocalWordIdx;
              return (
                <span
                  key={`${rowIdx}-${itemIdx}`}
                  style={{
                    color: isSpeaking ? "#F4D03F" : "#FFFFFF",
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
  }

  return (
    <div
      style={{
        fontFamily,
        fontSize,
        fontWeight: 900,
        color: "#FFFFFF",
        textAlign: "center",
        lineHeight: 1.3,
        maxWidth: 968,
        wordBreak: "keep-all",
        backgroundColor: "rgba(10, 15, 28, 0.68)",
        borderRadius: 20,
        padding: "14px 24px",
        boxShadow: "0 10px 28px rgba(0, 0, 0, 0.5)",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: 6,
        textShadow: strokeOutline,
      }}
    >
      {page.lines.map((line, idx) => (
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
  exitOpacity?: number;
}> = ({
  topTitle,
  firstSceneText,
  badgeText,
  customSubHook,
  exitOpacity = 1,
}) => {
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
        opacity: exitOpacity,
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

const BodyCornerFrameHeader: React.FC<{
  topicLabel: string;
  stepText: string;
  line1: string;
  line2: string | null;
  scale: number;
  opacity: number;
}> = ({ topicLabel, stepText, line1, line2, scale, opacity }) => {
  const bracketColor = "#FFFFFF";
  const bracketThickness = 3;
  const bracketLength = 34;

  const textShadowOutline =
    "-2px -2px 0 #0B0F19, 2px -2px 0 #0B0F19, -2px 2px 0 #0B0F19, 2px 2px 0 #0B0F19, 0 -2px 0 #0B0F19, 0 2px 0 #0B0F19, -2px 0 0 #0B0F19, 2px 0 0 #0B0F19, 0 6px 14px rgba(0,0,0,0.85)";

  const line1FontSize = line1.length > 22 ? 23 : line1.length > 17 ? 25 : 27;
  const line2FontSize =
    line2 && line2.length > 18 ? 25 : line2 && line2.length > 13 ? 28 : 30;

  return (
    <div
      style={{
        position: "absolute",
        top: 165,
        left: 74,
        right: 74,
        zIndex: 5,
        opacity,
        transform: `scale(${scale})`,
        transformOrigin: "center top",
        fontFamily,
        pointerEvents: "none",
      }}
    >
      <div
        style={{
          position: "relative",
          padding: "20px 26px 24px",
          boxSizing: "border-box",
          overflow: "hidden",
        }}
      >
        <div
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            width: bracketLength,
            height: bracketLength,
            borderTop: `${bracketThickness}px solid ${bracketColor}`,
            borderLeft: `${bracketThickness}px solid ${bracketColor}`,
            borderTopLeftRadius: 4,
          }}
        />
        <div
          style={{
            position: "absolute",
            top: 0,
            right: 0,
            width: bracketLength,
            height: bracketLength,
            borderTop: `${bracketThickness}px solid ${bracketColor}`,
            borderRight: `${bracketThickness}px solid ${bracketColor}`,
            borderTopRightRadius: 4,
          }}
        />
        <div
          style={{
            position: "absolute",
            bottom: 0,
            left: 0,
            width: bracketLength,
            height: bracketLength,
            borderBottom: `${bracketThickness}px solid ${bracketColor}`,
            borderLeft: `${bracketThickness}px solid ${bracketColor}`,
            borderBottomLeftRadius: 4,
          }}
        />
        <div
          style={{
            position: "absolute",
            bottom: 0,
            right: 0,
            width: bracketLength,
            height: bracketLength,
            borderBottom: `${bracketThickness}px solid ${bracketColor}`,
            borderRight: `${bracketThickness}px solid ${bracketColor}`,
            borderBottomRightRadius: 4,
          }}
        />

        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            marginBottom: 10,
            gap: 12,
          }}
        >
          <span
            style={{
              fontSize: 18,
              fontWeight: 800,
              color: "#FFD400",
              letterSpacing: "0.8px",
              lineHeight: 1.2,
              textShadow: textShadowOutline,
            }}
          >
            {topicLabel}
          </span>
          <span
            style={{
              fontSize: 18,
              fontWeight: 800,
              color: "#FFFFFF",
              letterSpacing: "0.8px",
              lineHeight: 1.2,
              textShadow: textShadowOutline,
            }}
          >
            {stepText}
          </span>
        </div>

        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "flex-start",
            gap: 6,
            wordBreak: "keep-all",
          }}
        >
          <div
            style={{
              fontSize: line1FontSize,
              fontWeight: 700,
              color: "#FFFFFF",
              lineHeight: 1.25,
              letterSpacing: "-0.4px",
              textShadow: textShadowOutline,
            }}
          >
            {renderBodyFirstLine(line1)}
          </div>

          {line2 && (
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                alignItems: "flex-start",
                gap: 6,
              }}
            >
              <div
                style={{
                  fontSize: line2FontSize,
                  fontWeight: 900,
                  color: "#FFD400",
                  lineHeight: 1.2,
                  letterSpacing: "-0.5px",
                  textShadow: textShadowOutline,
                }}
              >
                {line2}
              </div>
              <div
                style={{
                  width: 116,
                  height: 4,
                  backgroundColor: "#E11D2E",
                  borderRadius: 999,
                  boxShadow: "0 3px 10px rgba(225, 29, 46, 0.5)",
                }}
              />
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

  const sceneFade = isFirstScene
    ? 1
    : index === 1
    ? interpolate(frame, [0, 12], [0.2, 1], {
        extrapolateLeft: "clamp",
        extrapolateRight: "clamp",
      })
    : interpolate(frame, [0, 5], [0.75, 1], {
        extrapolateRight: "clamp",
      });

  const subtitlePages = useMemo(
    () => buildSubtitlePagesWithTiming(scene, sceneDuration, isLastScene),
    [scene, sceneDuration, isLastScene]
  );

  const activePageIndex = subtitlePages.findIndex(
    (pg) => frame >= pg.startFrame && frame < pg.endFrame
  );
  const resolvedPage =
    subtitlePages[
      activePageIndex >= 0 ? activePageIndex : Math.max(0, subtitlePages.length - 1)
    ];

  const pageLocalFrame = resolvedPage
    ? Math.max(0, frame - resolvedPage.startFrame)
    : frame;
  const pageDuration = resolvedPage
    ? Math.max(resolvedPage.endFrame - resolvedPage.startFrame, 1)
    : sceneDuration;
  const pageProgress = Math.min(1, Math.max(0, pageLocalFrame / pageDuration));

  const motionSeed = index + (activePageIndex >= 0 ? activePageIndex : 0);
  const zoomIn = motionSeed % 2 === 0;
  const panDirection =
    motionSeed % 3 === 0 ? 1 : motionSeed % 3 === 1 ? -1 : 0.35;

  const mediaScale = zoomIn
    ? interpolate(pageLocalFrame, [0, pageDuration], [1.01, 1.05], {
        extrapolateRight: "clamp",
      })
    : interpolate(pageLocalFrame, [0, pageDuration], [1.05, 1.01], {
        extrapolateRight: "clamp",
      });

  const mediaPanX = interpolate(
    pageLocalFrame,
    [0, pageDuration],
    [-8 * panDirection, 8 * panDirection],
    {
      extrapolateRight: "clamp",
    }
  );

  const activePageText = resolvedPage ? resolvedPage.lines.join(" ") : scene.text;
  const { mode: uiMode, phaseFrameOffset } = resolveCueUiState(
    activePageText,
    scene.text,
    index,
    activePageIndex >= 0 ? activePageIndex : 0,
    pageProgress
  );
  const phaseStartFrame =
    phaseFrameOffset === 1 ? Math.floor(pageDuration * 0.52) : 0;
  const overlayLocalFrame = Math.max(0, pageLocalFrame - phaseStartFrame);

  // 모든 본문 씬 자막을 마지막 시나리오 자막 위치로 통일
  const subtitleBottom = SUBTITLE_BOTTOM_25_PCT + 135;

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

  const maxLineLen = resolvedPage
    ? Math.max(...resolvedPage.lines.map((l) => l.length), 0)
    : 0;
  const subtitleFontSize = maxLineLen > 12 ? 40 : 46;

  const backgroundOverlay = isFirstScene
    ? "linear-gradient(135deg, rgba(10,14,23,0.74) 0%, rgba(10,14,23,0.42) 55%, rgba(10,14,23,0.22) 100%), linear-gradient(to bottom, rgba(0,0,0,0.35) 0%, rgba(0,0,0,0.12) 45%, rgba(0,0,0,0.72) 100%)"
    : "linear-gradient(to bottom, rgba(0,0,0,0.52) 0%, rgba(0,0,0,0.22) 34%, rgba(0,0,0,0.34) 66%, rgba(0,0,0,0.78) 100%)";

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

      {!isFirstScene && resolvedPage && resolvedPage.lines.length > 0 && (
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
          <ActiveSubtitleView
            page={resolvedPage}
            frame={frame}
            fontSize={subtitleFontSize}
            enableWordHighlight={enableWordHighlight}
          />
        </div>
      )}

      {isLastScene && (
        <div
          style={{
            position: "absolute",
            bottom: 110,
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
  const { durationInFrames } = useVideoConfig();
  const progress = Math.min(100, Math.max(0, (frame / durationInFrames) * 100));
  const allScenesText = scenes.map((s) => s.text).join(" ");
  const topicLabel = getTopicLabel(topTitle, allScenesText);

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
  const frameScale = isFirstSceneActive
    ? 1
    : interpolate(bodyLocalFrame, [0, 12], [0.975, 1], {
        extrapolateLeft: "clamp",
        extrapolateRight: "clamp",
      });
  const bodyHeaderOpacity = isFirstSceneActive
    ? 0
    : interpolate(bodyLocalFrame, [0, 8], [0.35, 1], {
        extrapolateLeft: "clamp",
        extrapolateRight: "clamp",
      });

  const activeBodyScene =
    scenes[Math.min(scenes.length - 1, Math.max(0, currentStep - 1))];
  const { line1: bodyLine1, line2: bodyLine2 } = extractBodyFrameParts(
    topTitle,
    activeBodyScene || {
      text: "",
      audioFile: "",
      mediaType: "image",
      mediaFile: "",
      durationInFrames: 1,
    }
  );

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
        <BodyCornerFrameHeader
          topicLabel={topicLabel}
          stepText={`${formatStep(currentBodyStep)} / ${formatStep(totalBodySteps)}`}
          line1={bodyLine1}
          line2={bodyLine2}
          scale={frameScale}
          opacity={bodyHeaderOpacity}
        />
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

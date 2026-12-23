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
  characterRefFile?: string;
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

const INK_DARK = "#2B1E16";
const CREAM_CARD = "#FFFDF7";
const ACCENT_RED = "#C92A2A";
const ACCENT_SHADOW_RED = "#9E2A2B";
const ACCENT_YELLOW = "#FFD400";

// 노란색 강조는 숫자와 금액만 적용 (통신사 이름 및 영문 약어 제외)
const NUMBER_AMOUNT_REGEX =
  /(\$?\d[\d,.]*(?:\s*(?:만|억))?(?:\s*(?:%|달러|원|년|월|일|주|개월|시간|분|초|배|명|개|가지|건|종|점|GB|MB|TB|V|CAD|USD|KRW))?)/g;

const HERO_STAT_REGEX =
  /(최대\s*\$?\d[\d,.]*(?:\s*(?:만|억)?\s*(?:달러|원|CAD|USD|KRW))?|\$?\d[\d,.]*(?:\s*(?:만|억)?\s*(?:달러|원|CAD|USD|KRW))|\d+(?:\.\d+)?\s*%)/i;

const BODY_STAT_REGEX =
  /((?:최대\s*)?\$?\d[\d,.]*(?:\s*(?:만|억)?\s*(?:달러|원|종|건|개|배|명|년|월|일|주|개월|시간|분|초|가지|점|GB|MB|%|V|CAD|USD|KRW))?)/;

const MONEY_TOPIC_REGEX =
  /(폰요금|통신비|요금제|개통비|수수료|은행|계좌|결제|구독|세금|환급|절세|물가|장보기|마트|환율|송금|카드|예산|할인|절약)/i;

const ESSENTIAL_ITEM_REGEX =
  /(보조배터리|돼지코|멀티탭|정수기|브리타|가습기|스테인리스|유심|eSIM)/i;

const AI_TECH_REGEX =
  /(AI|Muse|뮤즈|무스|자동화|에이전트|브라우저|클라우드|토큰|모델)/i;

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

// 952px 박스(1080 - 128)에서 72px→64px 하한을 지키며 2줄로 수용하는 기준선
const MAX_LINE_CHARS = 16;
const MAX_SINGLE_LINE_64PX = 15;
const MAX_LINES = 2;
const SHORT_SENTENCE_MAX_CHARS = 28;
const MIN_SUB_CLAUSE_WORDS = 2;
const MIN_TAIL_WORDS = 2;
const MIN_SUBTITLE_FRAMES = 24;
const SUBTITLE_BOTTOM_25_PCT = 480;

const getTopicLabel = (title: string, allText: string): string => {
  const combined = `${title} ${allText}`;
  if (MONEY_TOPIC_REGEX.test(combined)) return "CANADA MONEY";
  if (ESSENTIAL_ITEM_REGEX.test(combined)) return "CANADA LIFE";
  if (AI_TECH_REGEX.test(combined)) return "CANADA AI · TECH";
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
    .replace(/[ \t]+/g, " ")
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
  const parts = text.split(new RegExp(BODY_STAT_REGEX.source, "g"));
  return parts.map((part, i) => {
    if (!part) return null;
    const isStat = new RegExp(`^${BODY_STAT_REGEX.source}$`).test(part);
    return isStat ? (
      <span key={i} style={{ color: "#D99B00" }}>
        {part}
      </span>
    ) : (
      <React.Fragment key={i}>{part}</React.Fragment>
    );
  });
};

const renderCardTitleText = (text: string) => {
  const tokens = text.split(new RegExp(NUMBER_AMOUNT_REGEX.source, "g"));
  return tokens.map((part, idx) => {
    if (!part) return null;
    const isNumberOrAmount = new RegExp(`^${NUMBER_AMOUNT_REGEX.source}$`).test(part);
    return (
      <span
        key={idx}
        style={{
          color: isNumberOrAmount ? "#D99B00" : INK_DARK,
          fontWeight: 900,
        }}
      >
        {part}
      </span>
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

const tokenizeMeaningChunks = (raw: string): string[] => {
  const cleaned = cleanCueSubtitleText(raw).replace(/\n+/g, " ");
  if (!cleaned) return [];

  const tokens = cleaned.split(/\s+/).filter(Boolean);
  const merged: string[] = [];

  const isDateOrNumberStart = (s: string) =>
    /^(\$?\d[\d,.:-]*|\d{1,2}월|\d{4}년)$/.test(s);
  const isUnitOrDateContinuation = (s: string) =>
    /^(월|일|주|개월|년|원|달러|만|억|종|건|개|배|명|시간|분|초|%|V|CAD|USD|KRW|에서|부터|까지|만도|원도|달러도|은|는|이|가|을|를|의|에|로|으로|도|마다|씩|짜리)[.!?,"']?$/.test(
      s
    );
  const isCommaListItem = (s: string) => /,$/.test(s);

  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    const prev = merged.length > 0 ? merged[merged.length - 1] : "";

    if (prev && isDateOrNumberStart(prev) && isUnitOrDateContinuation(tok)) {
      merged[merged.length - 1] = `${prev} ${tok}`;
    } else if (
      prev &&
      isCommaListItem(prev) &&
      `${prev} ${tok}`.length <= MAX_LINE_CHARS + 4
    ) {
      merged[merged.length - 1] = `${prev} ${tok}`;
    } else {
      merged.push(tok);
    }
  }

  return merged;
};

const countWords = (text: string): number =>
  text.trim().split(/\s+/).filter(Boolean).length;

const isDanglingListOnly = (text: string): boolean => {
  const clean = text.trim();
  return (
    /,$/.test(clean) &&
    !/[가-힣]{2,}(은|는|이|가|을|를|에|에서|로|으로|입니다|됩니다|하세요|보세요)/.test(
      clean
    )
  );
};

// 쉼표(,) 뒤 우선 분할 + 2줄 균형 + 명사/조사 단독 분리 방지
const formatIntoTwoLines = (text: string): string[] => {
  const cleaned = cleanCueSubtitleText(text);
  if (!cleaned) return [];

  if (cleaned.includes("\n")) {
    const explicitLines = cleaned
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean);
    if (explicitLines.length === 2) return explicitLines;
  }

  const single = cleaned.replace(/\s+/g, " ").trim();
  if (single.length <= MAX_LINE_CHARS) {
    return [single];
  }

  // 1순위: 쉼표(,) 뒤 의미 단위 분할 (첫 줄에 명사 1단어만 남지 않게)
  const commaIdx = single.indexOf(",");
  if (commaIdx > 0 && commaIdx < single.length - 2) {
    const left = single.slice(0, commaIdx + 1).trim();
    const right = single.slice(commaIdx + 1).trim();
    if (
      countWords(left) >= 2 &&
      left.length >= 5 &&
      countWords(right) >= 2 &&
      !isDanglingListOnly(left)
    ) {
      return [left, right];
    }
  }

  // 2순위: 어절 균형 분할 (조사/어미 직후 끊김 페널티 반영)
  const words = single.split(/\s+/);
  if (words.length <= 1) return [single];

  const tailParticleRe = /(은|는|이|가|을|를|에|에서|로|으로|도|만|의|과|와)$/;
  let bestIdx = 1;
  let bestScore = Infinity;
  for (let i = 1; i < words.length; i++) {
    const left = words.slice(0, i).join(" ");
    const right = words.slice(i).join(" ");
    let penalty = 0;
    if (i === 1 && left.length <= 4) penalty += 30;
    if (i === words.length - 1 && right.length <= 4) penalty += 30;
    if (left.endsWith(",")) penalty -= 12;
    if (tailParticleRe.test(words[i - 1]) && countWords(left) <= 2) penalty += 14;
    const score = Math.abs(left.length - right.length) + penalty;
    if (score < bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }

  return [
    words.slice(0, bestIdx).join(" "),
    words.slice(bestIdx).join(" "),
  ];
};

// 2단계: 64px 하한·952px 폭 기준 3줄로 넘어갈 긴 큐를 의미 단위 서브 큐 2개로 분할
const splitOverflowCueToSubCues = (text: string): string[] => {
  const clean = cleanCueSubtitleText(text).replace(/\n+/g, " ");
  if (!clean) return [];

  const lines = formatIntoTwoLines(clean);
  const needsSplit = lines.some((l) => l.trim().length > MAX_SINGLE_LINE_64PX);
  if (!needsSplit) return [clean];

  const words = clean.split(/\s+/).filter(Boolean);
  if (words.length < 4) return [clean];

  const commaIdx = clean.indexOf(",");
  if (commaIdx > 0 && commaIdx < clean.length - 2) {
    const left = clean.slice(0, commaIdx + 1).trim();
    const right = clean.slice(commaIdx + 1).trim();
    if (
      countWords(left) >= 2 &&
      countWords(right) >= 2 &&
      !isDanglingListOnly(left)
    ) {
      return [left, right];
    }
  }

  let bestIdx = Math.floor(words.length / 2);
  let bestScore = Infinity;
  for (let i = 2; i <= words.length - 2; i++) {
    const left = words.slice(0, i).join(" ");
    const right = words.slice(i).join(" ");
    const score = Math.abs(left.length - right.length);
    if (score < bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }
  const left = words.slice(0, bestIdx).join(" ");
  const right = words.slice(bestIdx).join(" ");
  return left && right ? [left, right] : [clean];
};

const splitTextIntoPages = (rawText: string): string[][] => {
  const cleaned = cleanCueSubtitleText(rawText);
  if (!cleaned) return [];

  const sentences = cleaned
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const allPages: string[][] = [];

  for (const sentence of sentences) {
    if (sentence.length <= SHORT_SENTENCE_MAX_CHARS) {
      allPages.push(formatIntoTwoLines(sentence));
      continue;
    }

    const commaParts = sentence.split(/(?<=,)\s+/).filter(Boolean);
    const segments: string[] = [];

    if (commaParts.length >= 2) {
      let currentSeg = commaParts[0].trim();
      for (let i = 1; i < commaParts.length; i++) {
        const nextPart = commaParts[i].trim();
        if (
          !isDanglingListOnly(currentSeg) &&
          countWords(currentSeg) >= 2 &&
          countWords(nextPart) >= MIN_SUB_CLAUSE_WORDS
        ) {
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
      if (seg.length <= SHORT_SENTENCE_MAX_CHARS + 6) {
        sentencePages.push(formatIntoTwoLines(seg));
      } else {
        const chunks = tokenizeMeaningChunks(seg);
        let buf: string[] = [];
        let bufLen = 0;

        for (const ch of chunks) {
          const addLen = (buf.length > 0 ? 1 : 0) + ch.length;
          if (bufLen + addLen <= SHORT_SENTENCE_MAX_CHARS) {
            buf.push(ch);
            bufLen += addLen;
          } else {
            const candidate = buf.join(" ");
            if (buf.length > 0 && !isDanglingListOnly(candidate)) {
              sentencePages.push(formatIntoTwoLines(candidate));
              buf = [ch];
              bufLen = ch.length;
            } else {
              buf.push(ch);
              bufLen += addLen;
            }
          }
        }
        if (buf.length > 0) {
          sentencePages.push(formatIntoTwoLines(buf.join(" ")));
        }
      }
    }

    while (sentencePages.length >= 2) {
      const lastPage = sentencePages[sentencePages.length - 1];
      const lastText = lastPage.join(" ");
      if (countWords(lastText) < MIN_TAIL_WORDS) {
        const prevPage = sentencePages[sentencePages.length - 2];
        const mergedText = `${prevPage.join(" ")} ${lastText}`.trim();
        sentencePages.splice(
          sentencePages.length - 2,
          2,
          formatIntoTwoLines(mergedText)
        );
      } else {
        break;
      }
    }

    allPages.push(...sentencePages);
  }

  return allPages;
};

// 1단계(정렬·중복 제거·겹침 보정) + 2단계(64px 기준 3줄 방지 큐 분할)
const buildSubtitlePagesWithTiming = (
  scene: SceneItem,
  sceneDuration: number
): SubtitlePage[] => {
  const sceneWords =
    Array.isArray(scene.words) && scene.words.length > 0 ? scene.words : [];

  const attachWords = (
    pageText: string,
    startFrame: number,
    endFrame: number
  ): WordTiming[] => {
    const pageTokens = tokenizeMeaningChunks(pageText);
    const inRange = sceneWords.filter(
      (w) => w.endFrame > startFrame && w.startFrame < endFrame
    );
    if (inRange.length > 0) {
      return inRange.map((w, wIdx) => ({
        word: pageTokens[wIdx] || cleanCueSubtitleText(w.word),
        startFrame: Math.max(startFrame, w.startFrame),
        endFrame: Math.min(endFrame, Math.max(w.startFrame + 1, w.endFrame)),
      }));
    }
    const span = Math.max(1, endFrame - startFrame);
    const step = span / Math.max(1, pageTokens.length);
    return pageTokens.map((tok, tIdx) => ({
      word: tok,
      startFrame: startFrame + Math.floor(tIdx * step),
      endFrame:
        tIdx === pageTokens.length - 1
          ? endFrame
          : Math.max(
              startFrame + Math.floor(tIdx * step) + 1,
              startFrame + Math.floor((tIdx + 1) * step)
            ),
    }));
  };

  if (scene.cues && scene.cues.length > 0) {
    const sortedCues = [...scene.cues]
      .map((c) => {
        const cStart = Math.max(0, Math.min(sceneDuration - 1, c.startFrame));
        const cEnd = Math.max(cStart + 1, Math.min(sceneDuration, c.endFrame));
        return {
          text: cleanCueSubtitleText(c.text || ""),
          startFrame: cStart,
          endFrame: cEnd,
        };
      })
      .filter((c) => c.text.length > 0)
      .sort((a, b) => a.startFrame - b.startFrame || a.endFrame - b.endFrame);

    const normalizedCues: SubtitleCue[] = [];
    for (const cue of sortedCues) {
      const prev = normalizedCues[normalizedCues.length - 1];
      if (prev && prev.text === cue.text && cue.startFrame <= prev.endFrame + 2) {
        prev.endFrame = Math.max(prev.endFrame, cue.endFrame);
        continue;
      }
      const startFrame = prev ? Math.max(cue.startFrame, prev.endFrame) : cue.startFrame;
      const endFrame = Math.max(startFrame + 1, Math.min(sceneDuration, cue.endFrame));
      if (startFrame >= sceneDuration) continue;
      normalizedCues.push({ text: cue.text, startFrame, endFrame });
    }

    const pages: SubtitlePage[] = [];
    let pageId = 0;

    for (const cue of normalizedCues) {
      const subTexts = splitOverflowCueToSubCues(cue.text);
      const totalLen =
        subTexts.reduce((acc, t) => acc + Math.max(1, t.length), 0) || 1;
      let cursor = cue.startFrame;

      subTexts.forEach((subText, idx) => {
        const sFrame = idx === 0 ? cue.startFrame : cursor;
        const eFrame =
          idx === subTexts.length - 1
            ? cue.endFrame
            : Math.min(
                cue.endFrame - 1,
                Math.max(
                  sFrame + 1,
                  sFrame +
                    Math.round(
                      ((cue.endFrame - cue.startFrame) * subText.length) /
                        totalLen
                    )
                )
              );
        const safeEnd = Math.max(sFrame + 1, eFrame);
        const lines = formatIntoTwoLines(subText).slice(0, MAX_LINES);
        pages.push({
          id: pageId++,
          lines,
          startFrame: sFrame,
          endFrame: safeEnd,
          words: attachWords(subText, sFrame, safeEnd),
        });
        cursor = safeEnd;
      });
    }

    if (pages.length > 0) {
      pages[pages.length - 1].endFrame = sceneDuration;
      return pages;
    }
  }

  const sourceText = cleanCueSubtitleText(scene.text);
  const rawPages = splitTextIntoPages(sourceText);
  if (rawPages.length === 0) return [];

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

    if (endFrame - startFrame < MIN_SUBTITLE_FRAMES && idx < rawPages.length - 1) {
      endFrame = Math.min(sceneDuration, startFrame + MIN_SUBTITLE_FRAMES);
    }
    if (endFrame <= startFrame) {
      endFrame = Math.min(sceneDuration, startFrame + 1);
    }

    basePages.push({
      id: idx,
      lines: lines.slice(0, MAX_LINES),
      startFrame,
      endFrame,
      words: attachWords(pageText, startFrame, endFrame),
    });

    cursor = endFrame;
  });

  if (basePages.length > 0) {
    basePages[basePages.length - 1].endFrame = sceneDuration;
  }

  return basePages;
};

const renderHighlightedText = (text: string) => {
  const parts = text.split(new RegExp(NUMBER_AMOUNT_REGEX.source, "g"));
  return parts.map((part, i) => {
    if (!part) return null;
    const isNumberOrAmount = new RegExp(`^${NUMBER_AMOUNT_REGEX.source}$`).test(part);
    return isNumberOrAmount ? (
      <span key={i} style={{ color: ACCENT_YELLOW }}>
        {part}
      </span>
    ) : (
      <React.Fragment key={i}>{part}</React.Fragment>
    );
  });
};

// 72px 시작 → 64px 하한 유지, 양쪽 64px 여백(952px), 검정 외곽선 4px 유지
const ActiveSubtitleView: React.FC<{
  page: SubtitlePage;
  fontSize: number;
}> = ({ page, fontSize }) => {
  const strokeOutline =
    "-4px -4px 0 #0B0F19, 4px -4px 0 #0B0F19, -4px 4px 0 #0B0F19, 4px 4px 0 #0B0F19, 0 -4px 0 #0B0F19, 0 4px 0 #0B0F19, -4px 0 0 #0B0F19, 4px 0 0 #0B0F19, 0 10px 24px rgba(0,0,0,0.9)";

  return (
    <div
      style={{
        fontFamily,
        fontSize,
        fontWeight: 900,
        color: "#FFFFFF",
        textAlign: "center",
        lineHeight: 1.24,
        width: "100%",
        maxWidth: 952,
        whiteSpace: "pre-line",
        wordBreak: "keep-all",
        overflowWrap: "break-word",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: 8,
        textShadow: strokeOutline,
      }}
    >
      {page.lines.slice(0, MAX_LINES).map((line, idx) => (
        <div key={idx} style={{ maxWidth: "100%" }}>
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

  return (
    <div
      style={{
        position: "absolute",
        top: 84,
        left: 64,
        right: 64,
        zIndex: 5,
        opacity: exitOpacity,
        fontFamily,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
      }}
    >
      <div
        style={{
          backgroundColor: ACCENT_RED,
          color: CREAM_CARD,
          border: `4px solid ${INK_DARK}`,
          borderRadius: 999,
          padding: "10px 28px",
          fontSize: 28,
          fontWeight: 800,
          letterSpacing: "-0.3px",
          boxShadow: `0 5px 0 ${INK_DARK}`,
          marginBottom: -18,
          zIndex: 6,
          whiteSpace: "nowrap",
        }}
      >
        {badgeText}
      </div>

      <div
        style={{
          width: "100%",
          backgroundColor: CREAM_CARD,
          border: `5px solid ${INK_DARK}`,
          borderRadius: 28,
          padding: "32px 24px 22px",
          boxShadow: `8px 10px 0 ${ACCENT_SHADOW_RED}`,
          textAlign: "center",
          wordBreak: "keep-all",
        }}
      >
        <div
          style={{
            fontSize: 96,
            fontWeight: 900,
            lineHeight: 1.08,
            letterSpacing: "-1.8px",
            color: INK_DARK,
          }}
        >
          {mainLines.map((line, idx) => (
            <div key={idx}>{renderCardTitleText(line)}</div>
          ))}
        </div>

        {accentStat && (
          <div
            style={{
              marginTop: 6,
              fontSize: 88,
              fontWeight: 900,
              color: "#D99B00",
              lineHeight: 1.08,
              letterSpacing: "-1.2px",
            }}
          >
            {accentStat}
          </div>
        )}

        {subHook && (
          <div
            style={{
              marginTop: 12,
              fontSize: 28,
              fontWeight: 700,
              color: "#5C4738",
              lineHeight: 1.28,
              letterSpacing: "-0.4px",
            }}
          >
            {subHook}
          </div>
        )}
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
  const titleFontSize =
    line1.length > 14 || (line2 && line2.length > 14) ? 44 : 52;

  return (
    <div
      style={{
        position: "absolute",
        top: 88,
        left: 64,
        right: 64,
        zIndex: 5,
        opacity,
        transform: `scale(${scale})`,
        transformOrigin: "center top",
        fontFamily,
        pointerEvents: "none",
        display: "flex",
        justifyContent: "center",
      }}
    >
      <div
        style={{
          width: "100%",
          backgroundColor: CREAM_CARD,
          border: `4px solid ${INK_DARK}`,
          borderRadius: 22,
          padding: "14px 22px 16px",
          boxShadow: `6px 8px 0 ${ACCENT_SHADOW_RED}`,
          wordBreak: "keep-all",
          boxSizing: "border-box",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            marginBottom: 6,
            gap: 12,
          }}
        >
          <span
            style={{
              fontSize: 20,
              fontWeight: 900,
              color: ACCENT_RED,
              letterSpacing: "0.6px",
              lineHeight: 1.15,
            }}
          >
            {topicLabel}
          </span>
          <span
            style={{
              fontSize: 20,
              fontWeight: 800,
              color: INK_DARK,
              letterSpacing: "0.6px",
              lineHeight: 1.15,
            }}
          >
            {stepText}
          </span>
        </div>

        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "stretch",
            gap: 4,
          }}
        >
          <div
            style={{
              fontSize: titleFontSize,
              fontWeight: 900,
              color: INK_DARK,
              lineHeight: 1.16,
              letterSpacing: "-0.8px",
            }}
          >
            {renderBodyFirstLine(line1)}
          </div>

          {line2 && (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 12,
              }}
            >
              <div
                style={{
                  fontSize: titleFontSize,
                  fontWeight: 900,
                  color: "#D99B00",
                  lineHeight: 1.16,
                  letterSpacing: "-0.8px",
                }}
              >
                {line2}
              </div>
              <div
                style={{
                  flex: 1,
                  height: 5,
                  backgroundColor: ACCENT_RED,
                  borderRadius: 999,
                  opacity: 0.85,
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
}> = ({ scene, index, totalScenes }) => {
  const frame = useCurrentFrame();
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
    () => buildSubtitlePagesWithTiming(scene, sceneDuration),
    [scene, sceneDuration]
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

  const subtitleBottom = SUBTITLE_BOTTOM_25_PCT;

  // 72px에서 시작해 64px 하한까지만 축소
  const maxLineLen = resolvedPage
    ? Math.max(...resolvedPage.lines.map((l) => l.trim().length), 0)
    : 0;
  const subtitleFontSize = maxLineLen > MAX_LINE_CHARS ? 64 : 72;

  const backgroundOverlay = isFirstScene
    ? "linear-gradient(to bottom, rgba(0,0,0,0.18) 0%, rgba(0,0,0,0.08) 45%, rgba(0,0,0,0.62) 100%)"
    : "linear-gradient(to bottom, rgba(0,0,0,0.22) 0%, rgba(0,0,0,0.1) 40%, rgba(0,0,0,0.68) 100%)";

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
            padding: "0 64px",
            boxSizing: "border-box",
            zIndex: 3,
          }}
        >
          <ActiveSubtitleView page={resolvedPage} fontSize={subtitleFontSize} />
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
}) => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const progress = Math.min(1, Math.max(0, frame / Math.max(1, durationInFrames)));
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
          overflow: "hidden",
        }}
      >
        <div
          style={{
            width: "100%",
            height: "100%",
            backgroundColor: ACCENT_YELLOW,
            transform: `scaleX(${progress})`,
            transformOrigin: "left center",
            visibility: progress > 0 ? "visible" : "hidden",
          }}
        />
      </div>
    </AbsoluteFill>
  );
};

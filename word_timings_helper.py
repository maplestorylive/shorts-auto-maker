import os
import re
from typing import Any

# 환경변수로 입출력 파일명과 무료 Whisper 모델 설정을 분리
AUDIO_INPUT_PATH = os.environ.get("NARRATION_AUDIO_PATH", "public/audio_1.mp3")
PROPS_OUTPUT_PATH = os.environ.get("SHORTS_PROPS_OUTPUT", "public/props.json")
WHISPER_MODEL_SIZE = os.environ.get("WHISPER_MODEL_SIZE", "base")
WHISPER_DEVICE = os.environ.get("WHISPER_DEVICE", "cpu")
WHISPER_COMPUTE_TYPE = os.environ.get("WHISPER_COMPUTE_TYPE", "int8")


def _tokenize_display_words(display_text: str) -> list[str]:
    cleaned = re.sub(r"https?://\S+|litt\.ly/\S+", "", display_text).strip()
    return [w for w in re.split(r"\s+", cleaned) if w]


def extract_word_timings_faster_whisper(
    audio_path: str,
    display_text: str,
    fps: int = 30,
    duration_frames: int = 1,
) -> list[dict[str, Any]]:
    """무료 로컬 faster-whisper로 음성에서 단어별 시작/종료 프레임을 추출한다."""
    display_words = _tokenize_display_words(display_text)
    if not display_words or not os.path.exists(audio_path):
        return []

    try:
        from faster_whisper import WhisperModel  # type: ignore

        model = WhisperModel(
            WHISPER_MODEL_SIZE,
            device=WHISPER_DEVICE,
            compute_type=WHISPER_COMPUTE_TYPE,
        )
        segments, _ = model.transcribe(
            audio_path,
            language="ko",
            word_timestamps=True,
            vad_filter=True,
        )

        whisper_words: list[tuple[float, float]] = []
        for seg in segments:
            for w in getattr(seg, "words", None) or []:
                token = (getattr(w, "word", "") or "").strip()
                if token:
                    whisper_words.append((float(w.start), float(w.end)))

        if not whisper_words:
            return []

        result: list[dict[str, Any]] = []
        n_disp = len(display_words)
        n_wh = len(whisper_words)

        for idx, disp_word in enumerate(display_words):
            mapped_idx = min(n_wh - 1, int(round((idx / max(n_disp, 1)) * n_wh)))
            start_s, end_s = whisper_words[mapped_idx]
            start_f = max(0, min(duration_frames - 1, int(round(start_s * fps))))
            end_f = max(start_f + 1, min(duration_frames, int(round(end_s * fps))))
            result.append({
                "word": disp_word,
                "startFrame": start_f,
                "endFrame": end_f,
            })

        for i in range(1, len(result)):
            if result[i]["startFrame"] < result[i - 1]["endFrame"]:
                result[i]["startFrame"] = result[i - 1]["endFrame"]
            if result[i]["endFrame"] <= result[i]["startFrame"]:
                result[i]["endFrame"] = min(duration_frames, result[i]["startFrame"] + 1)

        return result
    except Exception as e:
        print(f"[word_timings_helper] faster-whisper 추출 실패 -> fallback 전환: {e}")
        return []


def estimate_word_timings_fallback(
    display_text: str,
    duration_frames: int,
    fps: int = 30,
) -> list[dict[str, Any]]:
    """Whisper 불가 시 글자 비중과 문장부호 휴지로 단어 타이밍을 추정한다."""
    display_words = _tokenize_display_words(display_text)
    if not display_words or duration_frames <= 0:
        return []

    weights: list[int] = []
    for w in display_words:
        base = max(len(w), 2)
        pause = int(round(fps * 0.12)) if re.search(r"[,..?!…·—-]$", w) else 0
        weights.append(base + pause)

    total_w = sum(weights) or 1
    out: list[dict[str, Any]] = []
    cursor = 0
    for i, word in enumerate(display_words):
        span = max(1, int(round((weights[i] / total_w) * duration_frames)))
        start_f = min(cursor, max(duration_frames - 1, 0))
        end_f = duration_frames if i == len(display_words) - 1 else min(duration_frames, start_f + span)
        end_f = max(start_f + 1, end_f)
        out.append({"word": word, "startFrame": start_f, "endFrame": end_f})
        cursor = end_f

    return out


def build_scene_words(
    audio_path: str,
    display_text: str,
    duration_frames: int,
    fps: int = 30,
) -> list[dict[str, Any]]:
    """단어 하이라이트용 타이밍 생성. 완전 실패 시 빈 리스트를 반환해 기존 자막으로 복귀."""
    try:
        words = extract_word_timings_faster_whisper(
            audio_path=audio_path,
            display_text=display_text,
            fps=fps,
            duration_frames=duration_frames,
        )
        if words:
            return words
        return estimate_word_timings_fallback(
            display_text=display_text,
            duration_frames=duration_frames,
            fps=fps,
        )
    except Exception as e:
        print(f"[word_timings_helper] 전체 타이밍 생성 실패 -> 원래 자막 복귀: {e}")
        return []

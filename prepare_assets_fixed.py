import json
import os
import re
import subprocess
from pathlib import Path
import azure.cognitiveservices.speech as speechsdk

PUBLIC_DIR = Path("public")
PUBLIC_DIR.mkdir(parents=True, exist_ok=True)

TTS_PRESERVE_TOKENS = {
    "PR",
    "LMIA",
    "GST",
    "CRA",
    "HR",
    "Bell",
    "Rogers",
    "TELUS",
    "AI",
    "TTS",
    "SNS",
    "SIN",  # 별도 규칙으로 '신' 치환
}

NON_BREAKING_TAILS = (
    "은", "는", "이", "가", "을", "를", "도", "만", "의", "에", "에서",
    "로", "으로", "와", "과", "랑", "하고", "부터", "까지", "보다", "께",
    "없다면", "있다면", "없으면", "있으면", "해야", "하세요", "마세요",
)


def normalize_spaces(text: str) -> str:
    return re.sub(r"\s+", " ", (text or "")).strip()


def to_tts_text(text: str) -> str:
    """자막 표기는 유지하고 TTS 입력에서만 SIN -> 신 변환(예외 토큰 보호)."""
    s = normalize_spaces(text)
    if not s:
        return ""

    protected = {}

    def _protect(match: re.Match) -> str:
        token = match.group(0)
        key = f"__TOKEN_{len(protected)}__"
        protected[key] = token
        return key

    preserve_pattern = r"\b(?:" + "|".join(
        re.escape(t) for t in sorted(TTS_PRESERVE_TOKENS - {"SIN"}, key=len, reverse=True)
    ) + r")\b"
    s = re.sub(preserve_pattern, _protect, s)

    # SIN 단독/조사 결합 형태만 '신'으로 변환
    s = re.sub(r"\bSIN(?=(?:은|는|이|가|을|를|도|만|의|에|에서|로|으로|와|과)?(?:\s|[.,!?]|$))", "신", s)

    for key, token in protected.items():
        s = s.replace(key, token)

    return s


def split_subtitle_lines(text: str, max_chars: int = 12, max_lines: int = 2) -> list[str]:
    """조사·어미에서 끊기지 않도록 의미 단위 자막(최대 2줄) 생성."""
    clean = normalize_spaces(text)
    if not clean:
        return []

    words = clean.split(" ")
    chunks: list[str] = []
    cur = ""

    for w in words:
        candidate = f"{cur} {w}".strip() if cur else w
        if len(candidate) <= max_chars:
            cur = candidate
            continue

        # 직전 단어가 짧은 조사/어미면 다음 줄과 붙이기 위해 당김
        if cur and any(cur.endswith(tail) for tail in NON_BREAKING_TAILS) and len(chunks) < max_lines - 1:
            chunks.append(cur)
            cur = w
        else:
            if cur:
                chunks.append(cur)
            cur = w

    if cur:
        chunks.append(cur)

    if len(chunks) <= max_lines:
        return chunks

    merged = chunks[: max_lines - 1]
    merged.append(" ".join(chunks[max_lines - 1 :]))
    return merged


def load_payload() -> dict:
    raw = os.environ.get("PAYLOAD_JSON", "").strip()
    if not raw or raw in ("null", "{}"):
        return {}
    try:
        return json.loads(raw)
    except json.JSONDecodeError:
        return {}


def synthesize_tts(text: str, out_path: Path) -> None:
    key = os.environ.get("AZURE_SPEECH_KEY", "").strip()
    region = os.environ.get("AZURE_SPEECH_REGION", "").strip()
    tts_text = to_tts_text(text)

    if not key or not region or not tts_text:
        subprocess.run(
            ["ffmpeg", "-y", "-f", "lavfi", "-i", "anullsrc=r=44100:cl=mono", "-t", "2.0", str(out_path)],
            check=True,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        return

    speech_config = speechsdk.SpeechConfig(subscription=key, region=region)
    speech_config.speech_synthesis_voice_name = "ko-KR-SunHiNeural"
    audio_config = speechsdk.audio.AudioOutputConfig(filename=str(out_path))
    synthesizer = speechsdk.SpeechSynthesizer(speech_config=speech_config, audio_config=audio_config)
    ssml = (
        "<speak version='1.0' xml:lang='ko-KR'>"
        "<voice name='ko-KR-SunHiNeural'>"
        "<prosody rate='+8%' pitch='+0%'>"
        f"{tts_text}"
        "</prosody></voice></speak>"
    )
    result = synthesizer.speak_ssml_async(ssml).get()
    if result.reason != speechsdk.ResultReason.SynthesizingAudioCompleted:
        raise RuntimeError(f"TTS failed: {result.reason}")


def main() -> None:
    payload = load_payload()
    sections = payload.get("sections") or [
        "이력서 100개 넣어도 답장이 없다면 경력 문제일 수 있습니다.",
        "영문 이력서 양식부터 현지 기준으로 다시 맞춰보세요.",
        "이력서에 SIN은 절대 넣지 마세요. 일 시작한 뒤 3일 안에 내요.",
        "지원한 회사명과 날짜는 표로 남겨 헷갈리지 않게 관리하세요.",
        "보내기 전 체크할 수 있게 저장해 두세요.",
    ]

    narration_items = []
    for idx, raw_line in enumerate(sections[:5], start=1):
        wav_path = PUBLIC_DIR / f"voice_{idx}.wav"
        synthesize_tts(raw_line, wav_path)
        narration_items.append(
            {
                "index": idx,
                "text": raw_line,
                "tts_text": to_tts_text(raw_line),
                "lines": split_subtitle_lines(raw_line),
                "audio": f"voice_{idx}.wav",
            }
        )

    props = {
        "topBadge": payload.get("top_badge") or "캐나다 정착 실물정보",
        "heroTitle": payload.get("top_title") or "캐나다 이력서\n합격 체크리스트",
        "introSeconds": 1.0,
        "bgmSrc": "bgm_clean.mp3",
        "sections": narration_items,
    }
    (PUBLIC_DIR / "props.json").write_text(json.dumps(props, ensure_ascii=False, indent=2), encoding="utf-8")


if __name__ == "__main__":
    main()

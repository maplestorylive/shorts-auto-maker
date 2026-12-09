import asyncio
import json
import os
import re
import subprocess
import urllib.parse
import urllib.request
import edge_tts

os.makedirs("public", exist_ok=True)

raw_payload = os.environ.get("PAYLOAD_JSON", "").strip()
if raw_payload and raw_payload not in ("null", "{}"):
    data = json.loads(raw_payload)
else:
    data = {
        "top_title": "캐나다 연말 절세 팁",
        "narration1": "12월 31일 지나면 8,000달러 한도가 증발합니다.",
        "prompt1": "toronto skyline winter city",
        "narration2": "TFSA 새 한도는 1월 1일부터 넣어야 벌금이 없어요.",
        "prompt2": "budget calculator notebook desk",
        "narration3": "무주택자라면 FHSA 계좌를 올해 꼭 열어 두세요.",
        "prompt3": "modern suburban house front",
        "narration4": "지금 CRA My Account에서 내 한도를 조회하세요.",
        "prompt4": "person typing laptop coffee",
        "narration5": "더 많은 캐나다 정착 꿀팁은 프로필 링크를 확인해 주세요!",
        "prompt5": "canada money wallet coin",
    }

VOICE = "en-US-AvaMultilingualNeural"
FPS = 30
PIXABAY_API_KEY = os.environ.get("PIXABAY_API_KEY", "").strip()
used_urls = set()

TERM_REPLACEMENTS = {
    r"\bBTA\b": "BRITA",
    r"브리타\s*정수기": "BRITA 정수기",
    r"스테일리스": "스테인리스",
    r"멀티텍": "멀티탭",
    r"돼지콘": "돼지코",
}

FALLBACK_QUERIES = [
    "canada city winter street",
    "cozy home living room indoor",
    "drinking water glass kitchen",
    "power plug charger cable",
    "smartphone screen hand",
]


def normalize_text(text: str) -> str:
    cleaned = text.strip()
    for pattern, repl in TERM_REPLACEMENTS.items():
        cleaned = re.sub(pattern, repl, cleaned, flags=re.IGNORECASE)
    return re.sub(r"\s+", " ", cleaned)


def infer_stat_label(text: str) -> str | None:
    if "%" in text or "습도" in text:
        return "실내 습도"
    if "8,000" in text or "한도" in text:
        return "연간 한도"
    if "110V" in text or "220V" in text or "볼트" in text:
        return "전압 기준"
    if "$" in text or "달러" in text or "CAD" in text or "USD" in text:
        return "핵심 금액"
    return None


def get_duration(file_path: str) -> float:
    cmd = [
        "ffprobe",
        "-v",
        "error",
        "-show_entries",
        "format=duration",
        "-of",
        "default=noprint_wrappers=1:nokey=1",
        file_path,
    ]
    result = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
    return float(result.stdout.strip())


def download_file(url: str, save_path: str):
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    with urllib.request.urlopen(req, timeout=60) as resp, open(save_path, "wb") as out:
        out.write(resp.read())


def search_pixabay_photo(query: str) -> str | None:
    if not PIXABAY_API_KEY:
        return None
    encoded = urllib.parse.quote(query)
    img_api = (
        f"https://pixabay.com/api/?key={PIXABAY_API_KEY}"
        f"&q={encoded}&image_type=photo&orientation=vertical"
        f"&order=popular&safesearch=true&per_page=15"
    )
    try:
        req = urllib.request.Request(img_api, headers={"User-Agent": "Mozilla/5.0"})
        with urllib.request.urlopen(req, timeout=30) as resp:
            res_data = json.loads(resp.read().decode("utf-8"))
            for hit in res_data.get("hits", []):
                candidate = hit.get("largeImageURL") or hit.get("webformatURL")
                if candidate and candidate not in used_urls:
                    used_urls.add(candidate)
                    return candidate
    except Exception as e:
        print(f"Pixabay 이미지 검색 실패 ({query}):", e)
    return None


def search_pixabay_video(query: str, min_duration: float) -> str | None:
    if not PIXABAY_API_KEY:
        return None
    encoded = urllib.parse.quote(query)
    video_api = (
        f"https://pixabay.com/api/videos/?key={PIXABAY_API_KEY}"
        f"&q={encoded}&safesearch=true&per_page=12"
    )
    try:
        req = urllib.request.Request(video_api, headers={"User-Agent": "Mozilla/5.0"})
        with urllib.request.urlopen(req, timeout=30) as resp:
            res_data = json.loads(resp.read().decode("utf-8"))
            for hit in res_data.get("hits", []):
                if hit.get("duration", 0) < max(3, min_duration * 0.7):
                    continue
                videos = hit.get("videos", {})
                # 세로/정방형에 가까운 해상도 우선, 없으면 medium/small 선택
                for key in ("medium", "small", "tiny"):
                    v = videos.get(key, {})
                    url = v.get("url")
                    w = v.get("width", 0)
                    h = v.get("height", 0)
                    if url and url not in used_urls and (h >= w * 0.8 or key in ("medium", "small")):
                        used_urls.add(url)
                        return url
    except Exception as e:
        print(f"Pixabay 영상 검색 실패 ({query}):", e)
    return None


def fetch_media(query: str, index: int, min_duration: float):
    clean_query = " ".join(re.sub(r"[^\w\s]", " ", query).split()[:4]).strip()
    queries_to_try = [q for q in [clean_query, FALLBACK_QUERIES[(index - 1) % len(FALLBACK_QUERIES)]] if q]

    # 1순위: 세로형 고화질 사진 (9:16 쇼츠 구도에서 화면 잘림이 적음)
    for q in queries_to_try:
        img_url = search_pixabay_photo(q)
        if img_url:
            save_path = f"public/media_{index}.jpg"
            download_file(img_url, save_path)
            return "image", f"media_{index}.jpg"

    # 2순위: Pixabay 영상
    for q in queries_to_try:
        vid_url = search_pixabay_video(q, min_duration)
        if vid_url:
            save_path = f"public/media_{index}.mp4"
            download_file(vid_url, save_path)
            return "video", f"media_{index}.mp4"

    # 3순위: 최후 폴백
    fallback_url = f"https://picsum.photos/1080/1920?random={index}"
    save_path = f"public/media_{index}.jpg"
    download_file(fallback_url, save_path)
    return "image", f"media_{index}.jpg"


def build_fallback_cues(text: str, duration_frames: int):
    chunks = [c.strip() for c in re.split(r"(?<=[.!?,])\s+", text) if c.strip()]
    if not chunks:
        chunks = [text]
    total_chars = sum(len(c) for c in chunks) or 1
    cues = []
    acc = 0
    for idx, c in enumerate(chunks):
        seg = int((len(c) / total_chars) * duration_frames)
        end = duration_frames if idx == len(chunks) - 1 else min(duration_frames, acc + seg)
        cues.append({"text": c, "startFrame": acc, "endFrame": max(acc + 1, end)})
        acc = end
    return cues


async def generate_audio_and_cues(text: str, audio_path: str):
    communicate = edge_tts.Communicate(text, VOICE, rate="+12%")
    words = []

    with open(audio_path, "wb") as f:
        async for chunk in communicate.stream():
            if chunk["type"] == "audio":
                f.write(chunk["data"])
            elif chunk["type"] == "WordBoundary":
                start_sec = chunk["offset"] / 10_000_000
                dur_sec = chunk["duration"] / 10_000_000
                words.append({
                    "text": chunk["text"],
                    "start": start_sec,
                    "end": start_sec + dur_sec,
                })

    duration_sec = get_duration(audio_path) + 0.15
    duration_frames = max(int(duration_sec * FPS), 1)

    if not words:
        return duration_sec, duration_frames, build_fallback_cues(text, duration_frames)

    cues = []
    buf_words = []
    buf_start = words[0]["start"]

    for w in words:
        if not buf_words:
            buf_start = w["start"]
        buf_words.append(w["text"])
        joined = " ".join(buf_words)
        ends_punct = bool(re.search(r"[.!?]$", w["text"]))

        # 한 자막 덩어리를 16~20자 내외로 짧게 끊어 화면 답답함을 줄임
        if ends_punct or len(joined) >= 18:
            cues.append({
                "text": joined,
                "startFrame": int(buf_start * FPS),
                "endFrame": max(int(w["end"] * FPS), int(buf_start * FPS) + 1),
            })
            buf_words = []

    if buf_words:
        cues.append({
            "text": " ".join(buf_words),
            "startFrame": int(buf_start * FPS),
            "endFrame": duration_frames,
        })

    for idx in range(len(cues) - 1):
        cues[idx]["endFrame"] = max(cues[idx]["endFrame"], cues[idx + 1]["startFrame"])
    cues[-1]["endFrame"] = duration_frames

    return duration_sec, duration_frames, cues


async def main():
    scenes = []
    script = data.get("script", data)
    for i in range(1, 6):
        raw_text = script.get(f"narration{i}", "").strip()
        text = normalize_text(raw_text)
        prompt = script.get(f"prompt{i}", "").strip()
        if not text:
            continue

        audio_path = f"public/audio_{i}.mp3"
        duration_sec, duration_frames, cues = await generate_audio_and_cues(text, audio_path)

        media_type, media_file = fetch_media(prompt, i, duration_sec)

        scenes.append({
            "text": text,
            "audioFile": f"audio_{i}.mp3",
            "mediaType": media_type,
            "mediaFile": media_file,
            "durationInFrames": duration_frames,
            "cues": cues,
            "statLabel": infer_stat_label(text),
        })

    props = {
        "topTitle": normalize_text(data.get("top_title", "오늘의 핵심 정보")),
        "scenes": scenes,
    }
    with open("public/props.json", "w", encoding="utf-8") as f:
        json.dump(props, f, ensure_ascii=False, indent=2)
    print("에셋 생성 완료:", len(scenes), "개 장면")


asyncio.run(main())

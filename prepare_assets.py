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
        "prompt1": "toronto skyline",
        "narration2": "TFSA 새 한도는 1월 1일부터 넣어야 벌금이 없어요.",
        "prompt2": "calculator finance desk",
        "narration3": "무주택자라면 FHSA 계좌를 올해 꼭 열어 두세요.",
        "prompt3": "modern house exterior",
        "narration4": "지금 CRA My Account에서 내 한도를 조회하세요.",
        "prompt4": "laptop office work",
        "narration5": "더 많은 캐나다 정착 꿀팁은 프로필 링크를 확인해 주세요!",
        "prompt5": "canadian dollar"
    }

VOICE = "en-US-AvaMultilingualNeural"
FPS = 30
PIXABAY_API_KEY = os.environ.get("PIXABAY_API_KEY", "").strip()
used_urls = set()


def get_duration(file_path):
    cmd = [
        "ffprobe", "-v", "error", "-show_entries", "format=duration",
        "-of", "default=noprint_wrappers=1:nokey=1", file_path
    ]
    result = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
    return float(result.stdout.strip())


def download_file(url, save_path):
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    with urllib.request.urlopen(req, timeout=60) as resp, open(save_path, "wb") as out:
        out.write(resp.read())


def fetch_pixabay_media(query, index, min_duration):
    short_query = " ".join(query.replace(",", " ").split()[:3])
    encoded = urllib.parse.quote(short_query)

    # 1순위: Pixabay 무료 스톡 영상
    if PIXABAY_API_KEY:
        video_api = (
            f"https://pixabay.com/api/videos/?key={PIXABAY_API_KEY}"
            f"&q={encoded}&safesearch=true&per_page=10"
        )
        try:
            req = urllib.request.Request(video_api, headers={"User-Agent": "Mozilla/5.0"})
            with urllib.request.urlopen(req, timeout=30) as resp:
                res_data = json.loads(resp.read().decode("utf-8"))
                for hit in res_data.get("hits", []):
                    if hit.get("duration", 0) < min_duration:
                        continue
                    videos = hit.get("videos", {})
                    candidate = (
                        videos.get("medium", {}).get("url")
                        or videos.get("small", {}).get("url")
                    )
                    if candidate and candidate not in used_urls:
                        used_urls.add(candidate)
                        save_path = f"public/media_{index}.mp4"
                        download_file(candidate, save_path)
                        return "video", f"media_{index}.mp4"
        except Exception as e:
            print(f"Pixabay 영상 검색 실패 ({short_query}):", e)

    # 2순위: Pixabay 세로형 고화질 사진
    img_url = None
    if PIXABAY_API_KEY:
        img_api = (
            f"https://pixabay.com/api/?key={PIXABAY_API_KEY}"
            f"&q={encoded}&image_type=photo&orientation=vertical"
            f"&order=popular&safesearch=true&per_page=10"
        )
        try:
            req = urllib.request.Request(img_api, headers={"User-Agent": "Mozilla/5.0"})
            with urllib.request.urlopen(req, timeout=30) as resp:
                res_data = json.loads(resp.read().decode("utf-8"))
                for hit in res_data.get("hits", []):
                    candidate = hit.get("largeImageURL")
                    if candidate and candidate not in used_urls:
                        img_url = candidate
                        used_urls.add(candidate)
                        break
        except Exception as e:
            print(f"Pixabay 이미지 검색 실패 ({short_query}):", e)

    if not img_url:
        img_url = f"https://picsum.photos/1080/1920?random={index}"

    save_path = f"public/media_{index}.jpg"
    download_file(img_url, save_path)
    return "image", f"media_{index}.jpg"


def build_fallback_cues(text, duration_frames):
    sentences = [s.strip() for s in re.split(r"(?<=[.!?])\s+", text) if s.strip()]
    if not sentences:
        sentences = [text]
    total_chars = sum(len(s) for s in sentences) or 1
    cues = []
    acc = 0
    for idx, s in enumerate(sentences):
        seg = int((len(s) / total_chars) * duration_frames)
        end = duration_frames if idx == len(sentences) - 1 else min(duration_frames, acc + seg)
        cues.append({"text": s, "startFrame": acc, "endFrame": max(acc + 1, end)})
        acc = end
    return cues


async def generate_audio_and_cues(text, audio_path):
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

    # 단어 타임스탬프를 1~2줄(약 18~22자) 또는 문장 부호 기준으로 깔끔하게 묶기
    cues = []
    buf_words = []
    buf_start = words[0]["start"]

    for w in words:
        if not buf_words:
            buf_start = w["start"]
        buf_words.append(w["text"])
        joined = " ".join(buf_words)
        ends_sentence = bool(re.search(r"[.!?]$", w["text"]))

        if ends_sentence or len(joined) >= 20:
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

    # 자막 사이 빈 틈이 생기지 않도록 다음 자막 시작 전까지 자연스럽게 연결
    for idx in range(len(cues) - 1):
        cues[idx]["endFrame"] = max(cues[idx]["endFrame"], cues[idx + 1]["startFrame"])
    cues[-1]["endFrame"] = duration_frames

    return duration_sec, duration_frames, cues


async def main():
    scenes = []
    script = data.get("script", data)
    for i in range(1, 6):
        text = script.get(f"narration{i}", "").strip()
        prompt = script.get(f"prompt{i}", "toronto skyline").strip()
        if not text:
            continue

        audio_path = f"public/audio_{i}.mp3"
        duration_sec, duration_frames, cues = await generate_audio_and_cues(text, audio_path)

        media_type, media_file = fetch_pixabay_media(prompt, i, duration_sec)

        scenes.append({
            "text": text,
            "audioFile": f"audio_{i}.mp3",
            "mediaType": media_type,
            "mediaFile": media_file,
            "durationInFrames": duration_frames,
            "cues": cues,
        })

    props = {
        "topTitle": data.get("top_title", "오늘의 핵심 정보"),
        "scenes": scenes,
    }
    with open("public/props.json", "w", encoding="utf-8") as f:
        json.dump(props, f, ensure_ascii=False, indent=2)
    print("에셋 생성 완료:", len(scenes), "개 장면")


asyncio.run(main())

import asyncio
import json
import os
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

def fetch_pixabay_image(query, save_path, index):
    short_query = " ".join(query.replace(",", " ").split()[:3])
    encoded = urllib.parse.quote(short_query)
    url = (
        f"https://pixabay.com/api/?key={PIXABAY_API_KEY}"
        f"&q={encoded}&image_type=photo&orientation=vertical"
        f"&order=popular&safesearch=true&per_page=10"
    )

    img_url = None
    if PIXABAY_API_KEY:
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
            with urllib.request.urlopen(req, timeout=30) as resp:
                res_data = json.loads(resp.read().decode("utf-8"))
                for hit in res_data.get("hits", []):
                    candidate = hit.get("largeImageURL")
                    if candidate and candidate not in used_urls:
                        img_url = candidate
                        used_urls.add(candidate)
                        break
        except Exception as e:
            print(f"Pixabay 검색 실패 ({short_query}):", e)

    if not img_url:
        img_url = f"https://picsum.photos/1080/1920?random={index}"

    req_img = urllib.request.Request(img_url, headers={"User-Agent": "Mozilla/5.0"})
    with urllib.request.urlopen(req_img, timeout=60) as resp, open(save_path, "wb") as out:
        out.write(resp.read())

async def main():
    scenes = []
    script = data.get("script", data)
    for i in range(1, 6):
        text = script.get(f"narration{i}", "").strip()
        prompt = script.get(f"prompt{i}", "toronto skyline").strip()
        if not text:
            continue

        audio_path = f"public/audio_{i}.mp3"
        communicate = edge_tts.Communicate(text, VOICE, rate="+12%")
        await communicate.save(audio_path)

        duration_sec = get_duration(audio_path) + 0.15
        duration_frames = int(duration_sec * FPS)

        img_path = f"public/img_{i}.jpg"
        fetch_pixabay_image(prompt, img_path, i)

        scenes.append({
            "text": text,
            "audioFile": f"audio_{i}.mp3",
            "imageFile": f"img_{i}.jpg",
            "durationInFrames": duration_frames
        })

    props = {
        "topTitle": data.get("top_title", "오늘의 핵심 정보"),
        "scenes": scenes
    }
    with open("public/props.json", "w", encoding="utf-8") as f:
        json.dump(props, f, ensure_ascii=False, indent=2)
    print("에셋 생성 완료:", len(scenes), "개 장면")

asyncio.run(main())

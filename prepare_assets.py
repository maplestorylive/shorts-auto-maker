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
        "top_title": "캐나다 카페 주문 영어",
        "narration1": "캐나다 카페에서 아메리카노 달라고 할 때 이렇게 말하세요.",
        "prompt1": "coffee shop barista",
        "narration2": "Give me 대신 Can I get을 쓰면 훨씬 자연스럽습니다.",
        "prompt2": "iced coffee",
        "narration3": "따뜻한 건 hot, 차가운 건 iced를 음료 앞에 붙이세요.",
        "prompt3": "coffee cup cafe",
        "narration4": "마지막에 please 한 마디만 붙여도 인상이 확 달라집니다.",
        "prompt4": "cafe smiling",
        "narration5": "오늘 카페 가시면 Can I get으로 바로 주문해 보세요!",
        "prompt5": "city street coffee"
    }

VOICE = "en-US-AvaMultilingualNeural"
FPS = 30
PIXABAY_API_KEY = os.environ.get("PIXABAY_API_KEY", "").strip()

def get_duration(file_path):
    cmd = [
        "ffprobe", "-v", "error", "-show_entries", "format=duration",
        "-of", "default=noprint_wrappers=1:nokey=1", file_path
    ]
    result = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
    return float(result.stdout.strip())

def fetch_pixabay_image(query, save_path, index):
    # Pixabay는 2~3단어 짧은 키워드일 때 검색 성공률이 높음
    short_query = " ".join(query.replace(",", " ").split()[:3])
    encoded = urllib.parse.quote(short_query)
    url = f"https://pixabay.com/api/?key={PIXABAY_API_KEY}&q={encoded}&image_type=photo&orientation=vertical&per_page=3"

    img_url = None
    if PIXABAY_API_KEY:
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
            with urllib.request.urlopen(req, timeout=30) as resp:
                res_data = json.loads(resp.read().decode("utf-8"))
                if res_data.get("hits"):
                    img_url = res_data["hits"][0]["largeImageURL"]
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
        prompt = script.get(f"prompt{i}", "modern city").strip()
        if not text:
            continue

        audio_path = f"public/audio_{i}.mp3"
        communicate = edge_tts.Communicate(text, VOICE, rate="+5%")
        await communicate.save(audio_path)

        duration_sec = get_duration(audio_path) + 0.3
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

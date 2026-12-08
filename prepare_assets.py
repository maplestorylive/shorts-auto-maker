import asyncio
import json
import os
import subprocess
import urllib.parse
import urllib.request
import edge_tts

os.makedirs("public", exist_ok=True)

# Make.com에서 받은 데이터 로드 (수동 테스트 시 기본 샘플 사용)
raw_payload = os.environ.get("PAYLOAD_JSON", "").strip()
if raw_payload and raw_payload not in ("null", "{}"):
    data = json.loads(raw_payload)
else:
    data = {
        "top_title": "캐나다 카페 주문 영어",
        "narration1": "캐나다 카페에서 아메리카노 달라고 할 때 이렇게 말하세요.",
        "prompt1": "cozy canadian coffee shop counter, barista smiling, cinematic lighting, realistic photography, no text",
        "narration2": "Give me 대신 Can I get을 쓰면 훨씬 자연스럽습니다.",
        "prompt2": "close up of iced americano on wooden cafe table, warm sunlight, realistic photography, no text",
        "narration3": "따뜻한 건 hot, 차가운 건 iced를 음료 앞에 붙이세요.",
        "prompt3": "two coffee cups hot and iced side by side in modern cafe, high detail, no text",
        "narration4": "마지막에 please 한 마디만 붙여도 인상이 확 달라집니다.",
        "prompt4": "friendly customer receiving coffee cup at toronto cafe, warm atmosphere, no text",
        "narration5": "오늘 카페 가시면 Can I get으로 바로 주문해 보세요!",
        "prompt5": "person walking out of cafe holding coffee cup in toronto street, sunny day, no text"
    }

VOICE = "ko-KR-SunHiNeural"
FPS = 30

def get_duration(file_path):
    cmd = [
        "ffprobe", "-v", "error", "-show_entries", "format=duration",
        "-of", "default=noprint_wrappers=1:nokey=1", file_path
    ]
    result = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
    return float(result.stdout.strip())

async def main():
    scenes = []
    for i in range(1, 6):
        text = data.get(f"narration{i}", "").strip()
        prompt = data.get(f"prompt{i}", "modern city aesthetic, cinematic lighting, no text").strip()
        if not text:
            continue

        # 1. 무료 음성 생성 (edge-tts)
        audio_path = f"public/audio_{i}.mp3"
        communicate = edge_tts.Communicate(text, VOICE, rate="+5%")
        await communicate.save(audio_path)

        # 2. 음성 길이 측정 (여유 0.3초 추가)
        duration_sec = get_duration(audio_path) + 0.3
        duration_frames = int(duration_sec * FPS)

        # 3. 무료 AI 이미지 다운로드 (Pollinations.ai)
        img_path = f"public/img_{i}.jpg"
        encoded_prompt = urllib.parse.quote(prompt)
        img_url = f"https://image.pollinations.ai/prompt/{encoded_prompt}?width=1080&height=1470&nologo=true&seed={i*17}"
        req = urllib.request.Request(img_url, headers={"User-Agent": "Mozilla/5.0"})
        with urllib.request.urlopen(req, timeout=60) as resp, open(img_path, "wb") as out:
            out.write(resp.read())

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

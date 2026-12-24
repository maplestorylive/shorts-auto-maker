import asyncio
import base64
import json
import os
import random
import re
import shutil
import subprocess
import time
import urllib.parse
import urllib.request
import wave
import xml.sax.saxutils as saxutils
import azure.cognitiveservices.speech as speechsdk

from word_timings_helper import PROPS_OUTPUT_PATH, build_scene_words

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
        "prompt4": "person typing laptop desk",
        "narration5": "더 많은 캐나다 꿀팁은 프로필 링크와 본문을 확인해주세요.",
        "prompt5": "notebook pen wooden desk",
    }

VOICE = "ko-KR-YuJinNeural"
PITCH = "+3%"
RATE = "+10%"
FPS = 30
HERO_INTRO_SEC = 1.0
GEMINI_API_KEY = os.environ.get("GEMINI_API_KEY", "").strip()
GEMINI_TTS_MODEL = "gemini-2.5-flash-preview-tts"
GEMINI_TTS_VOICE = "Aoede"
AZURE_SPEECH_KEY = os.environ.get("AZURE_SPEECH_KEY", "").strip()
AZURE_SPEECH_REGION = os.environ.get("AZURE_SPEECH_REGION", "").strip()
PIXABAY_API_KEY = os.environ.get("PIXABAY_API_KEY", "").strip()
FREESOUND_API_KEY = os.environ.get("FREESOUND_API_KEY", "").strip()
CF_ACCOUNT_ID = os.environ.get("CF_ACCOUNT_ID", "").strip()
CF_API_TOKEN = os.environ.get("CF_API_TOKEN", "").strip()
CHARACTER_REF_URL = os.environ.get("CHARACTER_REF_URL", "").strip()

CUSTOM_BGM_URLS = [
    u.strip()
    for u in os.environ.get("BGM_URLS", "").split(",")
    if u.strip()
]
BGM_QUERIES = [
    "lofi chill beat",
    "calm acoustic background",
    "soft piano instrumental",
]
# BGM은 python에서 loudnorm=I=-18로 정규화만 하고, 최종 볼륨은 Remotion TSX에서 1회만 제어
BGM_VOLUME = 1.0

BLOCKED_BGM_TERMS = [
    "ocean",
    "wave",
    "waves",
    "sea",
    "beach",
    "surf",
    "rain",
    "thunder",
    "wind",
    "noise",
    "white noise",
    "ambience",
    "ambient",
    "field recording",
    "foley",
    "sfx",
]

# 고정 캐릭터 및 @canada_shorts_infographic 스타일 앵커
CHARACTER_STYLE_ANCHOR = (
    "cute chibi Korean-Canadian guide girl wearing a tan woven straw hat with a red maple leaf pin, "
    "brown bob hair with a small wooden leaf hairclip, red knitted scarf, cream long-sleeve shirt, "
    "red-brown pleated skirt, and woven brown backpack, animatedly explaining with expressive friendly gestures, "
    "warm pastel and earth-tone colored-pencil and digital illustration style, bold dark brown outlines, "
    "warm cream white (#FFFDF7), crimson red (#D92B2B), and golden yellow (#FFD400) accents, "
    "vertical 9:16 framing, soft golden sunlit cozy background, no text, no letters, no speech bubbles, no watermarks"
)

used_urls = set()
used_queries = set()

TERM_REPLACEMENTS = {
    r"\bBTA\b": "BRITA",
    r"브리타\s*정수기": "BRITA 정수기",
    r"스테일리스": "스테인리스",
    r"스테이리스": "스테인리스",
    r"멀티텍": "멀티탭",
    r"돼지콘": "돼지코",
}

TTS_PRONUNCIATION_MAP = {
    r"Ontario\.ca": "온타리오 닷 씨에이",
    r"\bOntario\b": "온타리오",
    r"\bLTB\b": "엘티비",
    r"\bIRCC\b": "아이알씨씨",
    r"\bCRS\b": "씨알에스",
    r"\bCEC\b": "씨이씨",
    r"\bPR\b": "피알",
    r"\bGCKey\b": "지씨키",
    r"\bLMIA\b": "엘엠아이에이",
    r"\bSIN(?=(?:은|는|이|가|을|를|도|만|의|에|에서|로|으로|와|과)?(?:\s|[.,!?]|$))": "신",
    r"\bNOC\b": "엔오씨",
    r"\bCRA\b": "씨알에이",
    r"\bTFSA\b": "티에프에스에이",
    r"\bFHSA\b": "에프에이치에스에이",
    r"\bRRSP\b": "알알에스피",
    r"\beSIM\b": "이심",
    r"\bBRITA\b": "브리타",
    r"스테인리스": "스테인리스",
    r"\bTelecom\s+Decision\b": "텔레콤 디시전",
    r"\bNo\s+credit\s+checks?\b": "노 크레딧 체크",
    r"\bPublic\s+Mobile\b": "퍼블릭 모바일",
    r"\bVirgin\s+Plus\b": "버진 플러스",
    r"\bAuto-?Pay\b": "오토페이",
    r"\bSIM\s+fee\b": "심 피",
    r"\bRogers\b": "로저스",
    r"\bTELUS\b": "텔러스",
    r"\bKoodo\b": "쿠도",
    r"\bchatr\b": "채터",
    r"\bBell\b": "벨",
    r"\bCRTC\b": "씨알티씨",
    r"\bCCTS\b": "씨씨티에스",
    r"(\d+)\s*GB\b": r"\1기가",
}

_KO_DIGITS = {
    "0": "영",
    "1": "일",
    "2": "이",
    "3": "삼",
    "4": "사",
    "5": "오",
    "6": "육",
    "7": "칠",
    "8": "팔",
    "9": "구",
}

BLOCKED_MEDIA_TERMS = [
    "flag",
    "flags",
    "wedding",
    "casino",
    "gambling",
    "qr",
    "bokeh",
    "sparkle",
    "glitter",
    "abstract",
    "neon",
    "particle",
]

FALLBACK_QUERIES = [
    "smartphone screen hand",
    "grocery shopping cart",
    "credit card payment",
    "laptop keyboard desk",
    "city street buildings",
]


def _int_to_korean(n: int) -> str:
    if n == 0:
        return "영"
    units = ["", "십", "백", "천"]
    big_units = ["", "만", "억", "조"]
    result = []
    big_idx = 0
    while n > 0:
        chunk = n % 10000
        if chunk > 0:
            chunk_str = []
            for i in range(4):
                digit = chunk % 10
                if digit > 0:
                    if digit == 1 and i > 0:
                        chunk_str.append(units[i])
                    else:
                        chunk_str.append(_KO_DIGITS[str(digit)] + units[i])
                chunk //= 10
            result.append("".join(reversed(chunk_str)) + big_units[big_idx])
        n //= 10000
        big_idx += 1
    return "".join(reversed(result))


def number_to_korean_price(num_str: str) -> str:
    cleaned = num_str.replace(",", "").strip()
    if "." in cleaned:
        int_part, dec_part = cleaned.split(".", 1)
        int_val = int(int_part) if int_part else 0
        dec_trimmed = dec_part.rstrip("0")
        ko_int = _int_to_korean(int_val)
        if not dec_trimmed:
            return ko_int
        ko_dec = "".join(_KO_DIGITS[d] for d in dec_trimmed if d in _KO_DIGITS)
        return f"{ko_int} 점 {ko_dec}"
    return _int_to_korean(int(cleaned))


def normalize_text(text: str) -> str:
    cleaned = text.strip()
    for pattern, repl in TERM_REPLACEMENTS.items():
        cleaned = re.sub(pattern, repl, cleaned, flags=re.IGNORECASE)
    return re.sub(r"\s+", " ", cleaned)


def build_tts_text(display_text: str) -> str:
    spoken = display_text

    # 1) CAN$, CAD$, CDN$, CA$ + 숫자 → 한글 숫자 + 캐나다달러
    def _repl_cad(match: re.Match) -> str:
        num = match.group(1)
        return f"{number_to_korean_price(num)} 캐나다달러"

    spoken = re.sub(
        r"(?:CAN|CAD|CDN|CA)\s*\$\s*([\d,]+(?:\.\d+)?)",
        _repl_cad,
        spoken,
        flags=re.IGNORECASE,
    )

    # 2) 남은 $ + 숫자 → 한글 숫자 + 달러
    def _repl_dollar(match: re.Match) -> str:
        num = match.group(1)
        return f"{number_to_korean_price(num)} 달러"

    spoken = re.sub(r"\$\s*([\d,]+(?:\.\d+)?)", _repl_dollar, spoken)

    # 3) 단독 통화 기호/약어 폴백
    spoken = re.sub(r"(?:CAN|CAD|CDN|CA)\s*\$", "캐나다달러", spoken, flags=re.IGNORECASE)
    spoken = spoken.replace("$", "달러")

    # 4) 숫자 뒤에 붙은 kg / L만 단위로 변환 (영문 약어 오변환 방지)
    spoken = re.sub(r"(\d+(?:\.\d+)?)\s*kg\b", r"\1킬로그램", spoken, flags=re.IGNORECASE)
    spoken = re.sub(r"(\d+(?:\.\d+)?)\s*L\b", r"\1리터", spoken)

    # 5) 기존 발음 사전 적용
    for pattern, repl in TTS_PRONUNCIATION_MAP.items():
        spoken = re.sub(pattern, repl, spoken, flags=re.IGNORECASE)

    return re.sub(r"\s+", " ", spoken).strip()


def infer_stat_label(text: str) -> str | None:
    text_without_dates = re.sub(r"\d{1,2}월\s*\d{1,2}일", "", text)
    if re.search(r"\d+(?:\.\d+)?\s*%", text_without_dates):
        return "핵심 수치"
    if re.search(r"한도|8,000|10억|1억", text_without_dates):
        return "핵심 한도"
    if re.search(r"110V|220V|볼트", text_without_dates, flags=re.IGNORECASE):
        return "전압 기준"
    if re.search(r"\$\s*\d|\d+\s*(?:달러|원|CAD|USD|KRW)", text_without_dates, flags=re.IGNORECASE):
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
    try:
        val = float(result.stdout.strip())
        return val if val > 0 else 2.0
    except Exception:
        return 2.0


def normalize_drive_download_url(url: str) -> str:
    u = url.strip()
    m_file = re.search(r"drive\.google\.com/file/d/([a-zA-Z0-9_-]+)", u)
    if m_file:
        return f"https://drive.google.com/uc?export=download&id={m_file.group(1)}"
    m_open = re.search(r"drive\.google\.com/open\?id=([a-zA-Z0-9_-]+)", u)
    if m_open:
        return f"https://drive.google.com/uc?export=download&id={m_open.group(1)}"
    return u


def is_valid_image_file(file_path: str) -> tuple[bool, str]:
    if not os.path.exists(file_path) or os.path.getsize(file_path) < 5_000:
        return False, "jpg"
    try:
        with open(file_path, "rb") as f:
            header = f.read(16)
        if header.startswith(b"\x89PNG\r\n\x1a\n"):
            return True, "png"
        if header.startswith(b"\xff\xd8\xff"):
            return True, "jpg"
        if header.startswith(b"RIFF") and header[8:12] == b"WEBP":
            return True, "webp"
    except Exception:
        pass
    return False, "jpg"


def prepare_character_reference(payload_dict: dict) -> str | None:
    ref_src = (
        payload_dict.get("character_ref_url")
        or payload_dict.get("character_ref")
        or CHARACTER_REF_URL
    )
    if not ref_src or not isinstance(ref_src, str):
        return None

    tmp_path = "/tmp/character_ref_dl.bin"
    try:
        if os.path.exists(ref_src) and os.path.getsize(ref_src) > 5_000:
            shutil.copyfile(ref_src, tmp_path)
        elif ref_src.startswith(("http://", "https://")):
            dl_url = normalize_drive_download_url(ref_src)
            req = urllib.request.Request(dl_url, headers={"User-Agent": "Mozilla/5.0"})
            with urllib.request.urlopen(req, timeout=60) as resp, open(tmp_path, "wb") as out:
                out.write(resp.read())
        else:
            return None

        ok, ext = is_valid_image_file(tmp_path)
        if not ok:
            print("고정 캐릭터 레퍼런스 유효성 검증 실패")
            return None

        final_name = f"character_ref.{ext}"
        shutil.move(tmp_path, os.path.join("public", final_name))
        print(f"고정 캐릭터 레퍼런스 준비 완료: {final_name}")
        return final_name
    except Exception as e:
        print("고정 캐릭터 레퍼런스 준비 실패:", e)
        return None
    finally:
        if os.path.exists(tmp_path):
            try:
                os.remove(tmp_path)
            except Exception:
                pass


def extract_nanobanana_sources(payload_dict: dict) -> dict[int, str]:
    sources: dict[int, str] = {}
    script_obj = payload_dict.get("script") if isinstance(payload_dict.get("script"), dict) else {}

    for key in ("nanobanana_images", "nanobanana_urls", "image_urls"):
        arr = payload_dict.get(key) or script_obj.get(key)
        if isinstance(arr, list):
            for idx, val in enumerate(arr[:6], start=1):
                if isinstance(val, str) and val.strip():
                    sources[idx] = val.strip()

    for i in range(1, 7):
        for prefix in ("nanobanana", "nanobanana_url", "nanobanana_image", "image_url"):
            val = (
                payload_dict.get(f"{prefix}{i}")
                or payload_dict.get(f"{prefix}_{i}")
                or script_obj.get(f"{prefix}{i}")
                or script_obj.get(f"{prefix}_{i}")
            )
            if isinstance(val, str) and val.strip():
                sources[i] = val.strip()
                break

    return sources


def try_fetch_nanobanana_image(source: str, index: int) -> str | None:
    if not source:
        return None

    tmp_path = f"/tmp/nanobanana_{index}.bin"
    try:
        if os.path.exists(source) and os.path.getsize(source) > 5_000:
            shutil.copyfile(source, tmp_path)
        elif source.startswith(("http://", "https://")):
            dl_url = normalize_drive_download_url(source)
            req = urllib.request.Request(dl_url, headers={"User-Agent": "Mozilla/5.0"})
            with urllib.request.urlopen(req, timeout=60) as resp, open(tmp_path, "wb") as out:
                out.write(resp.read())
        else:
            return None

        ok, ext = is_valid_image_file(tmp_path)
        if not ok:
            print(f"나노바나나3 파일 유효성 실패 ({index}) -> 비상 백업으로 전환")
            return None

        final_name = f"nanobanana_{index}.{ext}"
        final_path = os.path.join("public", final_name)
        shutil.move(tmp_path, final_path)
        print(f"나노바나나3 이미지 적용 완료 ({index}): {final_name}")
        return final_name
    except Exception as e:
        print(f"나노바나나3 이미지 가져오기 실패 ({index}):", e)
        return None
    finally:
        if os.path.exists(tmp_path):
            try:
                os.remove(tmp_path)
            except Exception:
                pass


def create_silent_audio(audio_path: str, duration_sec: float = HERO_INTRO_SEC):
    cmd = [
        "ffmpeg",
        "-y",
        "-f",
        "lavfi",
        "-i",
        "anullsrc=r=24000:cl=mono",
        "-t",
        f"{duration_sec:.2f}",
        "-q:a",
        "9",
        "-acodec",
        "libmp3lame",
        audio_path,
    ]
    subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=True)


def download_file(url: str, save_path: str) -> bool:
    try:
        req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
        with urllib.request.urlopen(req, timeout=60) as resp, open(save_path, "wb") as out:
            out.write(resp.read())
        return os.path.exists(save_path) and os.path.getsize(save_path) > 5_000
    except Exception as e:
        print(f"파일 다운로드 실패 ({url}):", e)
        return False


def create_clean_slate_fallback(save_path: str) -> bool:
    cmd = [
        "ffmpeg",
        "-y",
        "-f",
        "lavfi",
        "-i",
        "color=c=0x111827:s=1080x1920:d=1",
        "-vf",
        "geq=r='17+10*(Y/H)':g='24+12*(Y/H)':b='39+16*(Y/H)'",
        "-frames:v",
        "1",
        save_path,
    ]
    subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=True)
    return os.path.exists(save_path) and os.path.getsize(save_path) > 5_000


def is_irrelevant_media(url: str, tags: str) -> bool:
    combined = f"{url} {tags}".lower()
    return any(term in combined for term in BLOCKED_MEDIA_TERMS)


def ensure_diverse_query(query: str, index: int) -> str:
    clean_query = " ".join(re.sub(r"[^\w\s]", " ", query).lower().split()[:4]).strip()
    if not clean_query:
        clean_query = FALLBACK_QUERIES[(index - 1) % len(FALLBACK_QUERIES)]
    if clean_query not in used_queries:
        used_queries.add(clean_query)
        return clean_query
    fallback_word = FALLBACK_QUERIES[(index - 1) % len(FALLBACK_QUERIES)].split()[0]
    diversified = f"{clean_query} {fallback_word}".strip()
    used_queries.add(diversified)
    return diversified


def get_context_keywords(narration: str) -> list[str]:
    matched = []
    if re.search(
        r"비자|유학|쿼터|발표|연장|입학|PAL|이민|정착|서류|컬리지|대학|컷오프|영주권|PR|CRS|CEC|대기자|추첨",
        narration,
        flags=re.IGNORECASE,
    ):
        matched.extend(["university campus", "study desk", "city building", "document notebook"])
    if re.search(r"알림|세일|가격|구독|해지|결제|카드|계좌|은행", narration):
        matched.extend(["smartphone screen", "credit card", "finance desk"])
    if re.search(r"설정|옵션|보안|잠금|권한|토큰|초대코드", narration):
        matched.extend(["laptop desk", "digital tablet", "modern workspace"])
    if re.search(r"장보기|마트|식료품", narration):
        matched.extend(["grocery store", "shopping basket"])
    return matched


def build_pixabay_fallback_queries(query: str, narration: str, index: int) -> list[str]:
    if index >= 5:
        return [
            "city street buildings",
            "notebook pen wooden desk",
            "city street",
            "minimal desk",
        ]

    candidates = []
    context_kw = get_context_keywords(narration)
    candidates.extend(context_kw)

    words = [w for w in re.sub(r"[^\w\s]", " ", query).lower().split() if len(w) > 1]
    if query.strip():
        candidates.append(query.strip())
    if len(words) >= 2:
        candidates.append(" ".join(words[:2]))
        candidates.append(" ".join(words[-2:]))
    for w in words:
        if w not in ("vertical", "image", "photo", "screen", "view"):
            candidates.append(w)

    candidates.append(FALLBACK_QUERIES[(index - 1) % len(FALLBACK_QUERIES)])

    deduped = []
    seen = set()
    for c in candidates:
        c_clean = " ".join(c.lower().split()).strip()
        if c_clean and c_clean not in seen:
            seen.add(c_clean)
            deduped.append(c_clean)
    return deduped


def build_tailored_visual_prompt(query: str, narration: str, index: int) -> str:
    scene_hints = []
    if re.search(
        r"비자|유학|쿼터|발표|연장|입학|PAL|이민|정착|서류|컬리지|대학|컷오프|영주권|PR|CRS|CEC|대기자|추첨",
        narration,
        flags=re.IGNORECASE,
    ):
        scene_hints.append("pointing toward Canadian university campus documents and study desk")
    if re.search(r"장보기|마트|식료품|카트|장바구니|로블로", narration):
        scene_hints.append("holding a grocery shopping list and fresh produce basket in a bright market")
    if re.search(r"알림|세일|가격|구독|해지|폰|요금", narration):
        scene_hints.append("explaining a smartphone screen and Canadian mobile bill on a wooden desk")
    if re.search(r"은행|연동|차단|결제|카드|송금|계좌|한도|세금", narration):
        scene_hints.append("pointing at a payment card, calculator, and financial notebook on a desk")
    if re.search(r"설정|옵션|보안|잠금|권한|토큰|초대코드", narration):
        scene_hints.append("demonstrating settings on a tablet and laptop at a cozy wooden desk")

    if index >= 5 and not scene_hints:
        scene_hints.append("waving warmly beside a wooden desk with a maple leaf notebook and Canadian city window")

    hint_text = ", ".join(scene_hints) if scene_hints else f"explaining {query}"
    return f"{CHARACTER_STYLE_ANCHOR}, scene context: {hint_text}, {query}"


def generate_cloudflare_flux_image(
    prompt: str,
    index: int,
    narration: str = "",
    retries: int = 3,
) -> str | None:
    if not CF_ACCOUNT_ID or not CF_API_TOKEN:
        return None

    api_url = (
        f"https://api.cloudflare.com/client/v4/accounts/{CF_ACCOUNT_ID}"
        f"/ai/run/@cf/black-forest-labs/flux-1-schnell"
    )
    enriched_prompt = build_tailored_visual_prompt(prompt, narration, index)
    payload = json.dumps({
        "prompt": enriched_prompt,
        "steps": 4,
    }).encode("utf-8")

    save_path = f"public/media_{index}.jpg"
    for attempt in range(retries + 1):
        req = urllib.request.Request(
            api_url,
            data=payload,
            headers={
                "Authorization": f"Bearer {CF_API_TOKEN}",
                "Content-Type": "application/json",
                "User-Agent": "Mozilla/5.0",
            },
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=60) as resp:
                res_json = json.loads(resp.read().decode("utf-8"))
            b64_img = res_json.get("result", {}).get("image")
            if b64_img:
                with open(save_path, "wb") as f:
                    f.write(base64.b64decode(b64_img))
                if os.path.exists(save_path) and os.path.getsize(save_path) > 5_000:
                    print(f"Cloudflare FLUX 캐릭터 일러스트 생성 완료 ({index}): {prompt}")
                    return f"media_{index}.jpg"
            print(f"Cloudflare FLUX 빈 응답 ({index}, 시도 {attempt + 1}/{retries + 1})")
        except Exception as e:
            print(
                f"Cloudflare FLUX 이미지 생성 실패 "
                f"({index}, 시도 {attempt + 1}/{retries + 1}, {prompt}):",
                e,
            )

        if attempt < retries:
            time.sleep(1.5 * (attempt + 1))
    return None


def search_pixabay_photo(
    query: str,
    allow_reuse: bool = False,
    ignore_orientation: bool = False,
) -> str | None:
    if not PIXABAY_API_KEY:
        return None
    encoded = urllib.parse.quote(query)
    orientation_param = "" if ignore_orientation else "&orientation=vertical"
    img_api = (
        f"https://pixabay.com/api/?key={PIXABAY_API_KEY}"
        f"&q={encoded}&image_type=photo{orientation_param}"
        f"&order=popular&safesearch=true&per_page=15"
    )
    try:
        req = urllib.request.Request(img_api, headers={"User-Agent": "Mozilla/5.0"})
        with urllib.request.urlopen(req, timeout=30) as resp:
            res_data = json.loads(resp.read().decode("utf-8"))
            for hit in res_data.get("hits", []):
                candidate = hit.get("largeImageURL") or hit.get("webformatURL")
                tags = hit.get("tags", "")
                if not candidate or is_irrelevant_media(candidate, tags):
                    continue
                if allow_reuse or candidate not in used_urls:
                    used_urls.add(candidate)
                    return candidate
    except Exception as e:
        print(f"Pixabay 이미지 검색 실패 ({query}):", e)
    return None


def search_pixabay_video(query: str, min_duration: float, allow_reuse: bool = False) -> str | None:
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
                tags = hit.get("tags", "")
                if is_irrelevant_media("", tags):
                    continue
                videos = hit.get("videos", {})
                for key in ("medium", "small", "tiny"):
                    v = videos.get(key, {})
                    url = v.get("url")
                    w = v.get("width", 0)
                    h = v.get("height", 0)
                    if not url or not (h >= w * 0.8 or key in ("medium", "small")):
                        continue
                    if allow_reuse or url not in used_urls:
                        used_urls.add(url)
                        return url
    except Exception as e:
        print(f"Pixabay 영상 검색 실패 ({query}):", e)
    return None


def search_pixabay_best_fallback(query: str, min_duration: float, index: int, narration: str = ""):
    fallback_queries = build_pixabay_fallback_queries(query, narration, index)

    for reuse_flag in (False, True):
        for q in fallback_queries:
            vid_url = search_pixabay_video(q, min_duration, allow_reuse=reuse_flag)
            if vid_url:
                save_path = f"public/media_{index}.mp4"
                if download_file(vid_url, save_path):
                    print(f"백업 -> Pixabay 영상 폴백 확보 ({index}): {q}")
                    return "video", f"media_{index}.mp4"

        for q in fallback_queries:
            img_url = search_pixabay_photo(q, allow_reuse=reuse_flag, ignore_orientation=False)
            if img_url:
                save_path = f"public/media_{index}.jpg"
                if download_file(img_url, save_path):
                    print(f"백업 -> Pixabay 세로 사진 폴백 확보 ({index}): {q}")
                    return "image", f"media_{index}.jpg"

    for q in fallback_queries:
        img_url = search_pixabay_photo(q, allow_reuse=True, ignore_orientation=True)
        if img_url:
            save_path = f"public/media_{index}.jpg"
            if download_file(img_url, save_path):
                print(f"백업 -> Pixabay 일반 사진 폴백 확보 ({index}): {q}")
                return "image", f"media_{index}.jpg"

    return None


def should_prefer_generated_image(query: str, narration: str, index: int = 0) -> bool:
    # 전 컷 캐릭터·인포그래픽 일러스트 일관성을 위해 AI 일러스트 우선 사용
    return True


def fetch_media(query: str, index: int, min_duration: float, narration: str = "", nanobanana_src: str = ""):
    nb_file = try_fetch_nanobanana_image(nanobanana_src, index)
    if nb_file:
        return "image", nb_file

    primary_query = ensure_diverse_query(query, index)

    if should_prefer_generated_image(primary_query, narration, index=index):
        ai_img = generate_cloudflare_flux_image(primary_query, index, narration=narration)
        if ai_img:
            return "image", ai_img
        pixabay_hit = search_pixabay_best_fallback(primary_query, min_duration, index, narration=narration)
        if pixabay_hit:
            return pixabay_hit

    vid_url = search_pixabay_video(primary_query, min_duration)
    if vid_url:
        save_path = f"public/media_{index}.mp4"
        if download_file(vid_url, save_path):
            return "video", f"media_{index}.mp4"

    img_url = search_pixabay_photo(primary_query)
    if img_url:
        save_path = f"public/media_{index}.jpg"
        if download_file(img_url, save_path):
            return "image", f"media_{index}.jpg"

    ai_img = generate_cloudflare_flux_image(primary_query, index, narration=narration)
    if ai_img:
        return "image", ai_img

    pixabay_hit = search_pixabay_best_fallback(primary_query, min_duration, index, narration=narration)
    if pixabay_hit:
        return pixabay_hit

    save_path = f"public/media_{index}.jpg"
    create_clean_slate_fallback(save_path)
    print(f"단색 슬레이트 폴백 생성 완료 ({index}): {save_path}")
    return "image", f"media_{index}.jpg"


def is_noisy_bgm_track(name: str, tags: str) -> bool:
    combined = f"{name} {tags}".lower()
    return any(term in combined for term in BLOCKED_BGM_TERMS)


def fetch_freesound_bgm(save_path: str) -> bool:
    if not FREESOUND_API_KEY:
        return False
    query = random.choice(BGM_QUERIES)
    encoded = urllib.parse.quote(query)
    api_url = (
        f"https://freesound.org/apiv2/search/"
        f"?query={encoded}&filter=duration:[20%20TO%20300]"
        f"&fields=id,name,tags,duration,previews,license&page_size=15&token={FREESOUND_API_KEY}"
    )
    try:
        req = urllib.request.Request(api_url, headers={"User-Agent": "Mozilla/5.0"})
        with urllib.request.urlopen(req, timeout=30) as resp:
            payload = json.loads(resp.read().decode("utf-8"))
        results = payload.get("results", [])
        random.shuffle(results)
        for item in results:
            if float(item.get("duration", 0)) < 20:
                continue
            name = str(item.get("name", ""))
            tags = " ".join(item.get("tags", [])) if isinstance(item.get("tags"), list) else str(item.get("tags", ""))
            if is_noisy_bgm_track(name, tags):
                continue
            previews = item.get("previews", {})
            mp3_url = previews.get("preview-hq-mp3") or previews.get("preview-lq-mp3")
            if mp3_url and download_file(mp3_url, save_path) and os.path.getsize(save_path) > 10_000:
                print(
                    f"Freesound BGM 다운로드 완료 ({query}): "
                    f"{name} [{item.get('license', 'unknown')}]"
                )
                return True
    except Exception as e:
        print(f"Freesound BGM 검색/다운로드 실패 ({query}):", e)
    return False


def fetch_url_bgm(save_path: str) -> bool:
    urls = CUSTOM_BGM_URLS[:]
    random.shuffle(urls)
    for url in urls:
        if download_file(url, save_path) and os.path.getsize(save_path) > 10_000:
            print("커스텀 URL BGM 다운로드 완료:", url)
            return True
    return False


def prepare_auto_bgm(total_duration_sec: float, output_path: str = "public/bgm.mp3", volume: float = BGM_VOLUME):
    raw_bgm_path = "/tmp/raw_bgm.mp3"
    downloaded = fetch_freesound_bgm(raw_bgm_path) or fetch_url_bgm(raw_bgm_path)

    source_input = raw_bgm_path if downloaded else (output_path if os.path.exists(output_path) else None)
    if not source_input:
        print("사용 가능한 BGM 소스가 없어 BGM 준비를 건너뜁니다.")
        return

    mixed_tmp = "/tmp/mixed_bgm.mp3"
    fade_out_start = max(0.0, total_duration_sec - 1.0)
    cmd = [
        "ffmpeg",
        "-y",
        "-stream_loop",
        "-1",
        "-i",
        source_input,
        "-t",
        f"{total_duration_sec:.2f}",
        "-af",
        f"loudnorm=I=-18:TP=-2.0:LRA=7,volume={volume},afade=t=in:st=0:d=0.5,afade=t=out:st={fade_out_start:.2f}:d=1.0",
        "-ar",
        "44100",
        "-ac",
        "2",
        "-b:a",
        "192k",
        mixed_tmp,
    ]
    subprocess.run(cmd, check=True)
    shutil.move(mixed_tmp, output_path)
    print(f"BGM 준비 완료 (loudnorm=-18dB, volume={volume}, duration={total_duration_sec:.2f}s) -> {output_path}")


def generate_pop_sfx(sfx_path: str = "/tmp/sfx_pop.wav"):
    cmd = [
        "ffmpeg",
        "-y",
        "-f",
        "lavfi",
        "-i",
        "sine=frequency=520:duration=0.06",
        "-f",
        "lavfi",
        "-i",
        "sine=frequency=780:duration=0.06",
        "-filter_complex",
        "[0:a]afade=t=in:st=0:d=0.01,afade=t=out:st=0.03:d=0.03,volume=0.14[a0];"
        "[1:a]afade=t=in:st=0:d=0.01,afade=t=out:st=0.03:d=0.03,volume=0.14[a1];"
        "[a0][a1]concat=n=2:v=0:a=1[out]",
        "-map",
        "[out]",
        sfx_path,
    ]
    subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=True)
    return sfx_path


def mix_scene_transition_sfx(scenes: list[dict], output_sfx_track: str = "public/sfx_track.mp3") -> bool:
    if len(scenes) < 2:
        return False
    pop_path = generate_pop_sfx()
    total_sec = sum(s["durationInFrames"] for s in scenes) / FPS

    delays_ms = []
    acc_ms = 0
    for idx, s in enumerate(scenes):
        if idx > 0:
            delays_ms.append(max(0, acc_ms))
        acc_ms += int(round((s["durationInFrames"] / FPS) * 1000))

    filter_parts = [f"aevalsrc=0:d={total_sec:.3f}[base]"]
    mix_inputs = ["[base]"]
    for i, delay in enumerate(delays_ms):
        label = f"sfx{i}"
        filter_parts.append(
            f"amovie={pop_path},adelay={delay}|{delay},volume=0.65[{label}]"
        )
        mix_inputs.append(f"[{label}]")

    filter_parts.append(
        f"{''.join(mix_inputs)}amix=inputs={len(mix_inputs)}:duration=first:normalize=0[aout]"
    )

    cmd = [
        "ffmpeg",
        "-y",
        "-filter_complex",
        ";".join(filter_parts),
        "-map",
        "[aout]",
        "-ar",
        "44100",
        "-ac",
        "2",
        "-b:a",
        "192k",
        output_sfx_track,
    ]
    subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=True)
    print(f"장면 전환 SFX 트랙 생성 완료 ({len(delays_ms)}개 전환) -> {output_sfx_track}")
    return os.path.exists(output_sfx_track)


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


def _normalize_cue_timeline(cues: list[dict], duration_frames: int) -> list[dict]:
    """startFrame 기준 정렬, 연속 중복 제거, 구간 역전/겹침을 보정한다."""
    cleaned: list[dict] = []
    for c in cues:
        txt = re.sub(r"[ \t]+", " ", str(c.get("text", ""))).strip()
        if not txt:
            continue
        start_f = max(0, min(duration_frames - 1, int(c.get("startFrame", 0))))
        end_f = max(start_f + 1, min(duration_frames, int(c.get("endFrame", start_f + 1))))
        cleaned.append({"text": txt, "startFrame": start_f, "endFrame": end_f})

    cleaned.sort(key=lambda x: (x["startFrame"], x["endFrame"]))

    deduped: list[dict] = []
    for item in cleaned:
        item_cmp = re.sub(r"\s+", " ", item["text"].replace("\n", " ")).strip()
        if deduped:
            prev_cmp = re.sub(r"\s+", " ", deduped[-1]["text"].replace("\n", " ")).strip()
            if item_cmp == prev_cmp and item["startFrame"] <= deduped[-1]["endFrame"] + 2:
                deduped[-1]["endFrame"] = max(deduped[-1]["endFrame"], item["endFrame"])
                continue
            if item["startFrame"] < deduped[-1]["endFrame"]:
                item["startFrame"] = deduped[-1]["endFrame"]
                if item["endFrame"] <= item["startFrame"]:
                    continue
        deduped.append(item)

    if deduped:
        deduped[0]["startFrame"] = 0
        deduped[-1]["endFrame"] = max(deduped[-1]["startFrame"] + 1, duration_frames)
    return deduped


def _split_cue_for_two_line_64px(text: str) -> list[str]:
    """64px 하한·952px 폭 기준 2줄을 넘길 가능성이 큰 문장을 의미 단위 큐 2개로 나눈다."""
    s = re.sub(r"\s+", " ", text).strip()
    if len(s) <= 28:
        return [s]

    m = re.search(r"^(.{8,26}?,)\s+(.+)$", s)
    if m and len(m.group(1).split()) >= 2 and len(m.group(2).split()) >= 2:
        return [m.group(1).strip(), m.group(2).strip()]

    words = s.split()
    if len(words) < 4:
        return [s]

    good_break_re = re.compile(r"(다면|으면|니까|지만|는데|해서|하고|하며|거나|은|는|이|가|을|를|에|에서|으로|로|,)$")
    avoid_start_re = re.compile(r"^(없다면|있다면|없으면|있으면|못|안|잘|꼭|더|좀|다)$")

    best_i = len(words) // 2
    best_score = float("inf")
    for i in range(2, len(words) - 1):
        left = " ".join(words[:i])
        right = " ".join(words[i:])
        score = float(abs(len(left) - len(right)))
        if good_break_re.search(words[i - 1]):
            score -= 6.0
        if avoid_start_re.match(words[i]):
            score += 8.0
        if score < best_score:
            best_score = score
            best_i = i
    return [" ".join(words[:best_i]), " ".join(words[best_i:])]


def _merge_short_cues_preserve_timing(cues: list[dict]) -> list[dict]:
    if len(cues) <= 1:
        return cues

    merged: list[dict] = []
    for cue in cues:
        txt = cue["text"].strip()
        is_short = len(txt.replace("\n", " ").split()) <= 1 or len(txt.replace("\n", " ")) <= 4
        if merged and is_short:
            prev = merged[-1]
            prev["text"] = f"{prev['text']} {txt}".strip()
            prev["endFrame"] = max(prev["endFrame"], cue["endFrame"])
        else:
            merged.append(dict(cue))

    if len(merged) >= 2:
        first_txt = merged[0]["text"].replace("\n", " ").strip()
        if len(first_txt.split()) <= 1 or len(first_txt) <= 4:
            second = merged[1]
            second["text"] = f"{first_txt} {second['text']}".strip()
            second["startFrame"] = min(merged[0]["startFrame"], second["startFrame"])
            merged = merged[1:]

    return merged


def build_cues_from_original_text(
    original_text: str,
    word_boundaries: list[dict],
    duration_frames: int,
):
    if not original_text.strip():
        return [{"text": "", "startFrame": 0, "endFrame": max(duration_frames, 1)}]

    if not word_boundaries:
        return _normalize_cue_timeline(build_fallback_cues(original_text, duration_frames), duration_frames)

    sentences = [c.strip() for c in re.split(r"(?<=[.!?])\s+", original_text.strip()) if c.strip()]
    if not sentences:
        sentences = [original_text.strip()]

    refined_chunks: list[str] = []
    for sent in sentences:
        refined_chunks.extend(_split_cue_for_two_line_64px(sent))

    def _norm_token(s: str) -> str:
        return re.sub(r"[^\w가-힣]+", "", s).lower()

    norm_words = []
    for wb in word_boundaries:
        tok = _norm_token(str(wb.get("text", "")))
        if tok:
            start_sec = float(wb.get("start", 0.0))
            end_sec = float(wb.get("end", start_sec))
            start_f = max(0, min(duration_frames - 1, int(round(start_sec * FPS))))
            end_f = max(start_f + 1, min(duration_frames, int(round(end_sec * FPS))))
            norm_words.append({"tok": tok, "start_f": start_f, "end_f": end_f})

    if not norm_words:
        return _normalize_cue_timeline(build_fallback_cues(original_text, duration_frames), duration_frames)

    cues = []
    search_idx = 0
    prev_end = 0

    for idx, chunk_text in enumerate(refined_chunks):
        chunk_tokens = [t for t in (_norm_token(tok) for tok in chunk_text.replace("\n", " ").split()) if t]
        matched = []
        scan = search_idx
        for ct in chunk_tokens:
            found_at = None
            for k in range(scan, min(len(norm_words), scan + 6)):
                w_tok = norm_words[k]["tok"]
                if w_tok == ct or (len(ct) >= 3 and (ct in w_tok or w_tok in ct)):
                    found_at = k
                    break
            if found_at is not None:
                matched.append(norm_words[found_at])
                scan = found_at + 1

        if matched:
            start_f = max(prev_end, min(duration_frames - 1, matched[0]["start_f"]))
            end_f = max(start_f + 1, min(duration_frames, matched[-1]["end_f"]))
            search_idx = max(search_idx, scan)
        else:
            start_f = max(prev_end, min(duration_frames - 1, prev_end))
            rem_chunks = max(1, len(refined_chunks) - idx)
            rem_frames = max(1, duration_frames - start_f)
            end_f = max(start_f + 1, min(duration_frames, start_f + max(1, rem_frames // rem_chunks)))

        if idx == len(refined_chunks) - 1:
            end_f = duration_frames

        cues.append({"text": chunk_text, "startFrame": start_f, "endFrame": end_f})
        prev_end = end_f

    merged_cues = _merge_short_cues_preserve_timing(cues)
    return _normalize_cue_timeline(merged_cues, duration_frames)


def generate_gemini_tts_mp3(
    spoken_text: str,
    audio_path: str,
    voice: str = GEMINI_TTS_VOICE,
    retries: int = 1,
) -> None:
    if not GEMINI_API_KEY:
        raise RuntimeError("GEMINI_API_KEY 환경 변수가 설정되지 않았습니다.")

    url = (
        f"https://generativelanguage.googleapis.com/v1beta/models/"
        f"{GEMINI_TTS_MODEL}:generateContent?key={GEMINI_API_KEY}"
    )
    prompt_text = (
        "자연스럽고 밝은 한국어 여성 쇼츠 내레이션 톤으로 또박또박하지만 딱딱하지 않게 읽어줘.\n\n"
        f"{spoken_text}"
    )
    payload = {
        "contents": [{"parts": [{"text": prompt_text}]}],
        "generationConfig": {
            "responseModalities": ["AUDIO"],
            "speechConfig": {
                "voiceConfig": {
                    "prebuiltVoiceConfig": {"voiceName": voice}
                }
            },
        },
    }

    last_err = None
    tmp_wav = f"/tmp/gemini_tts_{os.getpid()}_{int(time.time() * 1000)}.wav"
    try:
        for attempt in range(retries + 1):
            try:
                req = urllib.request.Request(
                    url,
                    data=json.dumps(payload).encode("utf-8"),
                    headers={"Content-Type": "application/json"},
                    method="POST",
                )
                with urllib.request.urlopen(req, timeout=120) as resp:
                    res_data = json.loads(resp.read().decode("utf-8"))

                part = res_data["candidates"][0]["content"]["parts"][0]["inlineData"]
                pcm = base64.b64decode(part["data"])
                with wave.open(tmp_wav, "wb") as wf:
                    wf.setnchannels(1)
                    wf.setsampwidth(2)
                    wf.setframerate(24000)
                    wf.writeframes(pcm)

                cmd = [
                    "ffmpeg",
                    "-y",
                    "-i",
                    tmp_wav,
                    "-ar",
                    "24000",
                    "-ac",
                    "1",
                    "-b:a",
                    "96k",
                    audio_path,
                ]
                subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=True)
                if os.path.exists(audio_path) and os.path.getsize(audio_path) > 1_000:
                    return
                raise RuntimeError("변환된 MP3 파일이 비어 있습니다.")
            except Exception as e:
                last_err = e
                if attempt < retries:
                    time.sleep(1.5 * (attempt + 1))
        raise RuntimeError(f"Gemini TTS 합성 실패: {last_err}")
    finally:
        if os.path.exists(tmp_wav):
            try:
                os.remove(tmp_wav)
            except Exception:
                pass


def generate_azure_tts_mp3(spoken_text: str, audio_path: str) -> list[dict]:
    if not AZURE_SPEECH_KEY or not AZURE_SPEECH_REGION:
        raise RuntimeError(
            "AZURE_SPEECH_KEY 또는 AZURE_SPEECH_REGION 환경 변수가 설정되지 않았습니다."
        )

    speech_config = speechsdk.SpeechConfig(
        subscription=AZURE_SPEECH_KEY,
        region=AZURE_SPEECH_REGION,
    )
    speech_config.speech_synthesis_voice_name = VOICE
    speech_config.set_speech_synthesis_output_format(
        speechsdk.SpeechSynthesisOutputFormat.Audio24Khz96KBitRateMonoMp3
    )

    audio_config = speechsdk.audio.AudioOutputConfig(filename=audio_path)
    synthesizer = speechsdk.SpeechSynthesizer(
        speech_config=speech_config,
        audio_config=audio_config,
    )

    words = []

    def on_word_boundary(evt: speechsdk.SpeechSynthesisWordBoundaryEventArgs):
        start_sec = evt.audio_offset / 10_000_000
        dur_sec = evt.duration.total_seconds()
        words.append({
            "text": evt.text,
            "start": start_sec,
            "end": start_sec + dur_sec,
        })

    synthesizer.synthesis_word_boundary.connect(on_word_boundary)

    escaped_text = saxutils.escape(spoken_text)
    ssml = (
        f'<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="ko-KR">'
        f'  <voice name="{VOICE}">'
        f'    <prosody pitch="{PITCH}" rate="{RATE}">{escaped_text}</prosody>'
        f'  </voice>'
        f'</speak>'
    )

    result = synthesizer.speak_ssml_async(ssml).get()
    if result.reason != speechsdk.ResultReason.SynthesizingAudioCompleted:
        details = ""
        if result.reason == speechsdk.ResultReason.Canceled:
            cancellation = result.cancellation_details
            details = f"reason={cancellation.reason}, error={cancellation.error_details}"
        raise RuntimeError(f"Azure Speech TTS 합성 실패: {result.reason} {details}")

    return words


async def generate_audio_and_cues(
    display_text: str,
    spoken_text: str,
    audio_path: str,
    tail_padding_sec: float = 0.15,
):
    words: list[dict] = []
    print(f"[TTS 입력] {spoken_text}")

    try:
        generate_gemini_tts_mp3(
            spoken_text=spoken_text,
            audio_path=audio_path,
            voice=GEMINI_TTS_VOICE,
        )
        print(f"[TTS] Gemini ({GEMINI_TTS_VOICE}) 생성 완료 -> {audio_path}")
    except Exception as e:
        print(f"[TTS] Gemini 실패({e}) -> Azure 폴백 시도")
        words = generate_azure_tts_mp3(spoken_text=spoken_text, audio_path=audio_path)
        print(f"[TTS] Azure ({VOICE}) 폴백 완료 -> {audio_path}")

    duration_sec = get_duration(audio_path) + tail_padding_sec
    duration_frames = max(int(round(duration_sec * FPS)), 1)
    cues = build_cues_from_original_text(display_text, words, duration_frames)
    word_timings = build_scene_words(
        audio_path=audio_path,
        display_text=display_text,
        duration_frames=duration_frames,
        fps=FPS,
    )

    return duration_sec, duration_frames, cues, word_timings


async def main():
    scenes = []
    script = data.get("script", data)
    character_ref_file = prepare_character_reference(data)
    nanobanana_map = extract_nanobanana_sources(data)
    use_six_cut_mode = len(nanobanana_map) >= 6

    first_narration = normalize_text(script.get("narration1", "").strip())
    first_prompt = script.get("prompt1", "").strip()

    if use_six_cut_mode:
        hero_audio_path = "public/audio_0.mp3"
        create_silent_audio(hero_audio_path, duration_sec=HERO_INTRO_SEC)
        hero_frames = max(int(round(HERO_INTRO_SEC * FPS)), 1)
        hero_media_type, hero_media_file = fetch_media(
            first_prompt or data.get("top_title", "canada briefing"),
            0,
            HERO_INTRO_SEC,
            narration=first_narration,
            nanobanana_src=nanobanana_map.get(1, ""),
        )
        scenes.append({
            "text": first_narration,
            "audioFile": "audio_0.mp3",
            "mediaType": hero_media_type,
            "mediaFile": hero_media_file,
            "durationInFrames": hero_frames,
            "cues": [{"text": "", "startFrame": 0, "endFrame": hero_frames}],
            "words": [],
            "statLabel": None,
        })

    for i in range(1, 6):
        raw_text = script.get(f"narration{i}", "").strip()
        text = normalize_text(raw_text)
        spoken_text = build_tts_text(text)
        prompt = script.get(f"prompt{i}", "").strip()
        if not text:
            continue

        tail_pad = 0.35 if i == 5 else 0.15
        audio_path = f"public/audio_{i}.mp3"
        duration_sec, duration_frames, cues, word_timings = await generate_audio_and_cues(
            display_text=text,
            spoken_text=spoken_text,
            audio_path=audio_path,
            tail_padding_sec=tail_pad,
        )

        nb_index = (i + 1) if use_six_cut_mode else i
        media_type, media_file = fetch_media(
            prompt,
            nb_index,
            duration_sec,
            narration=text,
            nanobanana_src=nanobanana_map.get(nb_index, ""),
        )

        scenes.append({
            "text": text,
            "audioFile": f"audio_{i}.mp3",
            "mediaType": media_type,
            "mediaFile": media_file,
            "durationInFrames": duration_frames,
            "cues": cues,
            "words": word_timings,
            "statLabel": infer_stat_label(text),
        })

    total_frames = sum(s["durationInFrames"] for s in scenes)
    total_duration_sec = max(total_frames / FPS, 1.0)
    prepare_auto_bgm(total_duration_sec, output_path="public/bgm.mp3", volume=BGM_VOLUME)
    bgm_file = "bgm.mp3" if os.path.exists("public/bgm.mp3") and os.path.getsize("public/bgm.mp3") > 10_000 else None
    mix_scene_transition_sfx(scenes, output_sfx_track="public/sfx_track.mp3")

    props = {
        "topTitle": normalize_text(data.get("top_title", "오늘의 핵심 정보")),
        "heroSubHook": normalize_text(data.get("hero_sub_hook", "")),
        "characterRefFile": character_ref_file,
        "bgmFile": bgm_file,
        "scenes": scenes,
    }
    with open(PROPS_OUTPUT_PATH, "w", encoding="utf-8") as f:
        json.dump(props, f, ensure_ascii=False, indent=2)
    print("에셋 생성 완료:", len(scenes), "개 장면")


asyncio.run(main())

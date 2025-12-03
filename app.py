import os
import json
from datetime import datetime
from pathlib import Path

import requests
from dotenv import load_dotenv
from flask import (
    Flask,
    render_template,
    request,
    jsonify,
    redirect,
    url_for,
)
from openai import OpenAI

# ---------- 환경 변수 ----------
load_dotenv()

OPENAI_API_KEY = os.getenv("OPENAI_API_KEY")
WEATHER_API_KEY = os.getenv("WEATHER_API_KEY")
UNSPLASH_ACCESS_KEY = os.getenv("UNSPLASH_ACCESS_KEY")

BASE_DIR = Path(__file__).resolve().parent
CLOSET_FILE = BASE_DIR / "closet.json"
HISTORY_FILE = BASE_DIR / "recommendations.json"

app = Flask(__name__)
client = OpenAI(api_key=OPENAI_API_KEY)


# ---------- JSON 유틸 ----------

def load_json(path: Path, default):
    if not path.exists():
        return default
    try:
        with path.open("r", encoding="utf-8") as f:
            return json.load(f)
    except json.JSONDecodeError:
        return default


def save_json(path: Path, data):
    with path.open("w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)


def init_files():
    if not CLOSET_FILE.exists():
        save_json(CLOSET_FILE, [])
    if not HISTORY_FILE.exists():
        save_json(HISTORY_FILE, [])


# ---------- 라우트: 페이지 ----------

@app.route("/")
def root_redirect():
    return redirect(url_for("closet_page"))


@app.route("/closet")
def closet_page():
    return render_template("Closet.html")


@app.route("/coordi")
def coordi_page():
    return render_template("Coordinator.html")


@app.route("/shopping")
def shopping_page():
    return render_template("Shopping.html")


# ---------- Closet API ----------

@app.route("/api/closet", methods=["GET"])
def get_closet():
    closet = load_json(CLOSET_FILE, [])
    return jsonify({"items": closet})


@app.route("/api/closet", methods=["POST"])
def add_closet_item():
    closet = load_json(CLOSET_FILE, [])
    data = request.get_json() or {}
    new_id = (
        max((item.get("id", 0) for item in closet), default=0) + 1
        if closet else 1
    )

    item = {
        "id": new_id,
        "category": data.get("category", ""),
        "name": data.get("name", ""),
        "item_type": data.get("item_type", ""),
        "features": data.get("features", ""),
        "seasons": data.get("seasons", []),
        "style": data.get("style", ""),
        "etc": data.get("etc", ""),
    }
    closet.append(item)
    save_json(CLOSET_FILE, closet)
    return jsonify({"item": item, "items": closet})


@app.route("/api/closet/<int:item_id>", methods=["PUT"])
def update_closet_item(item_id):
    closet = load_json(CLOSET_FILE, [])
    data = request.get_json() or {}
    updated = None

    for item in closet:
        if item.get("id") == item_id:
            item.update({
                "category": data.get("category", item.get("category")),
                "name": data.get("name", item.get("name")),
                "item_type": data.get("item_type", item.get("item_type")),
                "features": data.get("features", item.get("features")),
                "seasons": data.get("seasons", item.get("seasons")),
                "style": data.get("style", item.get("style")),
                "etc": data.get("etc", item.get("etc")),
            })
            updated = item
            break

    save_json(CLOSET_FILE, closet)
    if updated is None:
        return jsonify({"error": "item not found"}), 404
    return jsonify({"item": updated, "items": closet})


@app.route("/api/closet/<int:item_id>", methods=["DELETE"])
def delete_closet_item(item_id):
    closet = load_json(CLOSET_FILE, [])
    new_closet = [item for item in closet if item.get("id") != item_id]
    save_json(CLOSET_FILE, new_closet)
    return jsonify({"items": new_closet})


# ---------- 날씨 & Unsplash ----------

def fetch_weather(city: str):
    if not city or not WEATHER_API_KEY:
        return None, "날씨 정보를 불러올 수 없습니다."
    try:
        url = "https://api.openweathermap.org/data/2.5/weather"
        params = {"q": city, "appid": WEATHER_API_KEY, "units": "metric", "lang": "kr"}
        resp = requests.get(url, params=params, timeout=10)
        resp.raise_for_status()
        data = resp.json()
        temp = data["main"]["temp"]
        feels = data["main"].get("feels_like", temp)
        desc = data["weather"][0]["description"]
        summary = f"{temp:.1f}℃ (체감 {feels:.1f}℃), {desc}"
        return data, summary
    except Exception:
        return None, "날씨 정보를 불러오는 중 오류가 발생했습니다."


def fetch_unsplash_images(keyword: str):
    if not UNSPLASH_ACCESS_KEY or not keyword:
        return []
    try:
        url = "https://api.unsplash.com/search/photos"
        params = {"query": keyword, "per_page": 3, "orientation": "portrait"}
        headers = {"Authorization": f"Client-ID {UNSPLASH_ACCESS_KEY}"}
        resp = requests.get(url, params=params, headers=headers, timeout=10)
        resp.raise_for_status()
        data = resp.json()
        results = data.get("results", [])
        urls = [r["urls"]["regular"] for r in results[:3] if "urls" in r]
        return urls
    except Exception:
        return []


# ---------- AI 코디 추천 ----------

@app.route("/api/recommend", methods=["POST"])
def recommend():
    data = request.get_json() or {}
    city = data.get("city", "").strip()
    note = data.get("note", "").strip()

    closet = load_json(CLOSET_FILE, [])
    history = load_json(HISTORY_FILE, [])

    # 최근 기록에서 "얼마나 자주 입었는지" usage_stats 계산 (마지막 20회 기준)
    usage_stats = {}
    for rec in history[-20:]:
        advice = rec.get("advice", {})
        items = advice.get("items") or []
        for it in items:
            name = it.get("name")
            if not name:
                continue
            usage_stats[name] = usage_stats.get(name, 0) + 1

    weather_raw, weather_summary = fetch_weather(city)

    system_message = """
    You are an AI fashion stylist.

    You receive:
    - closet: an array of clothing items. Each item has:
      { "id", "category", "name", "item_type", "features", "seasons", "style", "etc" }
      where category is one of: "상의", "하의", "겉옷", "신발", "기타".
    - weather_summary: Korean string describing today's weather.
    - note: short Korean text about what the user is doing or the desired mood.
    - usage_stats: a mapping from clothing name to how many times it was used in recent outfits.

    Rules:
    - You MUST select items ONLY from the given closet array. Do not invent new clothes.
    - Try to avoid using the same clothes too often:
      prefer items with a lower usage count in usage_stats.
      It's okay to reuse items sometimes, but balance variety.
    - Make an outfit suitable for the weather and situation in Korea.

    Output a JSON object with the following keys:

    {
      "summary": "짧은 한국어 한 줄 코디 요약",
      "items": [
         { "category": "상의", "name": "스투시 후드집업" },
         { "category": "하의", "name": "흑청 일자 청바지" },
         { "category": "겉옷", "name": "롱패딩" },
         { "category": "신발", "name": "운동화" },
         { "category": "기타", "name": "시계" }
      ],
      "extra_tips": ["한국어 팁1", "한국어 팁2", "..."],
      "image_keyword": "short English keyword for outfit image search"
    }

    - "category" must be exactly one of "상의", "하의", "겉옷", "신발", "기타".
    - "name" must match exactly one of the "name" values from the closet whenever possible.
    - If there is nothing appropriate for some category, simply omit that category from items.
    - Respond with VALID JSON only. No markdown, no extra text.
    """

    user_message = {
        "city": city,
        "weather_summary": weather_summary,
        "note": note,
        "closet": closet,
        "usage_stats": usage_stats,
    }

    try:
        response = client.responses.create(
            model="gpt-4.1-mini",
            input=[
                {"role": "system", "content": system_message},
                {"role": "user", "content": json.dumps(user_message, ensure_ascii=False)},
            ],
        )
        raw_text = response.output[0].content[0].text
        advice = json.loads(raw_text)
    except Exception as e:
        print("LLM error:", e)
        return jsonify({"error": "AI 코디 추천 중 오류가 발생했습니다."}), 500

    # 이미지 검색
    image_keyword = advice.get("image_keyword") or ""
    image_urls = fetch_unsplash_images(image_keyword)
    advice["image_urls"] = image_urls

    # 기록 저장
    record = {
        "datetime": datetime.now().strftime("%Y-%m-%d %H:%M"),
        "city": city,
        "weather_summary": weather_summary,
        "advice_summary": advice.get("summary", ""),
        "advice": advice,
    }
    history.append(record)
    save_json(HISTORY_FILE, history)

    return jsonify({"advice": advice, "record": record})


# ---------- 추천 기록 조회 ----------

@app.route("/api/history", methods=["GET"])
def get_history():
    history = load_json(HISTORY_FILE, [])
    history_sorted = sorted(history, key=lambda r: r.get("datetime", ""), reverse=True)
    return jsonify({"history": history_sorted})


# ---------- AI 쇼핑 도우미 ----------

@app.route("/api/shopping", methods=["POST"])
def shopping_assistant():
    data = request.get_json() or {}
    question = data.get("question", "").strip()
    if not question:
        return jsonify({"error": "쇼핑 고민을 입력해 주세요."}), 400

    closet = load_json(CLOSET_FILE, [])

    system_message = """
    You are an AI shopping advisor.
    The user is hesitating between one or more fashion items to buy.

    Consider:
    - price and cost-effectiveness,
    - versatility and how often the item can be worn,
    - how well it matches the user's existing closet (colors, style, season),
    - practicality for the user's climate (assume Korea),
    - long-term satisfaction.

    Choose exactly ONE option as the final recommendation.

    Output a JSON object with:
    - recommended_item: short Korean sentence naming which item to buy.
    - reasoning: array of short Korean bullet-point reasons.
    - match_with_closet: Korean explanation of how it fits with existing clothes.
    - price_efficiency: Korean explanation focusing on budget and value.
    - caution: Korean advice about anything to be careful about.

    Respond with VALID JSON only. No markdown, no extra text.
    """

    user_payload = {
        "question": question,
        "closet": closet,
    }

    try:
        response = client.responses.create(
            model="gpt-4.1-mini",
            input=[
                {"role": "system", "content": system_message},
                {"role": "user", "content": json.dumps(user_payload, ensure_ascii=False)},
            ],
        )
        raw_text = response.output[0].content[0].text
        result = json.loads(raw_text)
        return jsonify(result)
    except Exception as e:
        print("Shopping LLM error:", e)
        return jsonify({"error": "AI 쇼핑 도우미 사용 중 오류가 발생했습니다."}), 500


# ---------- main ----------

if __name__ == "__main__":
    init_files()
    app.run(host="0.0.0.0", port=5000, debug=True)

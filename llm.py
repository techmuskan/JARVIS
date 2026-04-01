import os
import json
import urllib.error
import urllib.request
from pathlib import Path

from openai import OpenAI


def _load_env_value(*names):
    for name in names:
        value = os.getenv(name)
        if value:
            return value

    env_candidates = [Path(".env"), Path("server/.env")]
    for env_path in env_candidates:
        if not env_path.exists():
            continue

        for line in env_path.read_text(encoding="utf-8").splitlines():
            for name in names:
                if line.startswith(f"{name}="):
                    value = line.split("=", 1)[1].strip().strip('"').strip("'")
                    if value:
                        os.environ[name] = value
                        return value

    return None


def _get_provider():
    gemini_key = _load_env_value("GEMINI_API_KEY", "GOOGLE_API_KEY")
    if gemini_key:
        return "gemini", gemini_key

    openai_key = _load_env_value("OPENAI_API_KEY")
    if openai_key:
        return "openai", openai_key

    return None, None


def _get_gemini_response(prompt, api_key):
    model = os.getenv("GEMINI_MODEL", "gemini-2.5-flash")
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent?key={api_key}"
    payload = json.dumps({
        "systemInstruction": {
            "parts": [{"text": "You are JARVIS, a helpful AI assistant."}]
        },
        "contents": [
            {
                "role": "user",
                "parts": [{"text": prompt}]
            }
        ]
    }).encode("utf-8")
    request = urllib.request.Request(
        url,
        data=payload,
        headers={"Content-Type": "application/json"},
        method="POST",
    )

    with urllib.request.urlopen(request, timeout=30) as response:
        data = json.loads(response.read().decode("utf-8"))

    parts = data.get("candidates", [{}])[0].get("content", {}).get("parts", [])
    text = "".join(part.get("text", "") for part in parts).strip()
    return text or "I was not able to generate a response."


def get_llm_response(prompt):
    provider, api_key = _get_provider()
    if not api_key:
        return "No AI API key found. Add GEMINI_API_KEY or OPENAI_API_KEY to server/.env."

    try:
        if provider == "gemini":
            return _get_gemini_response(prompt, api_key)

        client = OpenAI(api_key=api_key)
        response = client.chat.completions.create(
            model="gpt-4.1-mini",
            messages=[
                {"role": "system", "content": "You are JARVIS, a helpful AI assistant."},
                {"role": "user", "content": prompt}
            ],
            max_tokens=300
        )
        return response.choices[0].message.content.strip()
    except urllib.error.HTTPError as e:
        try:
            details = json.loads(e.read().decode("utf-8"))
            error_text = details.get("error", {}).get("message", str(e))
        except Exception:
            error_text = str(e)

        lowered = error_text.lower()
        if e.code == 429 or "quota" in lowered or "resource has been exhausted" in lowered:
            return "Your Gemini quota is exhausted right now. Add billing or use another Gemini key, then try again."

        if e.code in (401, 403) or "api key not valid" in lowered:
            return "The Gemini API key is invalid. Update the key in server/.env and try again."

        return "Sorry, I couldn't process that request right now."
    except Exception as e:
        error_text = str(e)
        lowered = error_text.lower()

        if "insufficient_quota" in lowered or "quota" in lowered or "429" in lowered:
            return "Your OpenAI quota is exhausted right now. Please add billing or use a fresh API key, then try again."

        if "invalid_api_key" in lowered or "incorrect api key" in lowered:
            return "The OpenAI API key is invalid. Update the key in server/.env and try again."

        return "Sorry, I couldn't process that request right now."

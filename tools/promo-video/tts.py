"""MiniMax 语音合成（t2a_v2）。密钥只从 tools/promo-video/.env 读取，不打印。

  python -I tts.py <voice_id> <out.mp3> <text|@file> [--speed 1.0] [--emotion happy] [--model speech-2.8-hd]
  同时写出 <out>.json：接口返回的时长、字数与（若有）字幕时间戳。
"""
import argparse, binascii, json, pathlib, sys, urllib.request

HERE = pathlib.Path(__file__).resolve().parent
env = dict(l.split("=", 1) for l in (HERE / ".env").read_text(encoding="utf-8").splitlines() if "=" in l)
KEY, BASE = env["MINIMAX_API_KEY"].strip(), env.get("MINIMAX_BASE", "https://api.minimaxi.com").strip()

ap = argparse.ArgumentParser()
ap.add_argument("voice"); ap.add_argument("out"); ap.add_argument("text")
ap.add_argument("--speed", type=float, default=1.0); ap.add_argument("--pitch", type=int, default=0)
ap.add_argument("--emotion"); ap.add_argument("--model", default="speech-2.8-hd")
a = ap.parse_args()
text = pathlib.Path(a.text[1:]).read_text(encoding="utf-8").strip() if a.text.startswith("@") else a.text
voice = {"voice_id": a.voice, "speed": a.speed, "vol": 1, "pitch": a.pitch}
if a.emotion: voice["emotion"] = a.emotion
body = {"model": a.model, "text": text, "stream": False, "voice_setting": voice, "subtitle_enable": True,
        "audio_setting": {"sample_rate": 44100, "bitrate": 256000, "format": "mp3", "channel": 1}}
req = urllib.request.Request(BASE + "/v1/t2a_v2", data=json.dumps(body).encode(), method="POST",
                             headers={"Authorization": "Bearer " + KEY, "Content-Type": "application/json"})
j = json.loads(urllib.request.urlopen(req, timeout=120).read())
br = j.get("base_resp") or {}
if br.get("status_code") != 0:
    sys.exit(f"tts failed: {br}")
out = pathlib.Path(a.out); out.parent.mkdir(parents=True, exist_ok=True)
out.write_bytes(binascii.unhexlify(j["data"]["audio"]))
meta = {"voice": a.voice, "model": a.model, "speed": a.speed, "emotion": a.emotion, "text": text, "extra": j.get("extra_info")}
sub = (j.get("data") or {}).get("subtitle_file")
if sub:
    try: meta["subtitles"] = json.loads(urllib.request.urlopen(sub, timeout=60).read())
    except Exception as e: meta["subtitles_error"] = str(e)
out.with_suffix(".json").write_text(json.dumps(meta, ensure_ascii=False, indent=1), encoding="utf-8")
print("ok", out.name, round((j.get("extra_info") or {}).get("audio_length", 0) / 1000, 2), "s")

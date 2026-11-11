"""字幕时间轴：把每句配音按标点切成短语，用 ffmpeg 检测停顿对齐短语边界（不够就按字数比例）。

  python -I cues.py <voice_dir>      → <voice_dir>/cues.json
"""
import json, pathlib, re, subprocess, sys

d = pathlib.Path(sys.argv[1])
script = json.loads((pathlib.Path(__file__).parent / "script.json").read_text(encoding="utf-8"))
out = {}
for line in script["lines"]:
    f = d / f"{line['id']}.mp3"
    text = re.sub(r"<#[\d.]+#>", "，", line["text"])
    phrases = [p for p in re.split(r"[，。；？！、…—]+", text) if p.strip()]
    # 屏幕上一条字幕不宜太短：把过短的短语并到下一条
    merged = []
    for p in phrases:
        if merged and len(merged[-1]) < 5: merged[-1] += "，" + p
        else: merged.append(p)
    if len(merged) > 1 and len(merged[-1]) < 4: merged[-2] += "，" + merged.pop()
    dur = float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(f)], capture_output=True, text=True).stdout)
    log = subprocess.run(["ffmpeg", "-i", str(f), "-af", "silencedetect=n=-32dB:d=0.12", "-f", "null", "-"], capture_output=True, text=True, encoding="utf-8", errors="replace").stderr
    starts = [float(x) for x in re.findall(r"silence_start: ([\d.]+)", log)]
    ends = [float(x) for x in re.findall(r"silence_end: ([\d.]+)", log)]
    sil = [(s, e) for s, e in zip(starts, ends) if 0.15 < s and e < dur - 0.05]
    lead = ends[0] if starts and starts[0] < 0.02 and ends else 0.0
    total = sum(len(p) for p in merged)
    bounds, acc = [], 0
    for p in merged[:-1]:
        acc += len(p)
        want = lead + (dur - lead) * acc / total
        best = min(sil, key=lambda se: abs((se[0] + se[1]) / 2 - want), default=None)
        bounds.append((best[0] + best[1]) / 2 if best and abs((best[0] + best[1]) / 2 - want) < 1.2 else want)
    edges = [lead] + bounds + [dur]
    out[line["id"]] = {"dur": round(dur, 3), "cues": [{"text": p, "start": round(edges[i], 3), "end": round(edges[i + 1], 3)} for i, p in enumerate(merged)]}
(d / "cues.json").write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
print("cues", {k: len(v["cues"]) for k, v in out.items()})

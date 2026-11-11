"""Summarise candidate tracks: tempo, beat grid, loudness curve and brightness.

Usage: uv run --python 3.12 --with librosa python analyze_music.py <dir> <out.json>
"""
import json, sys, pathlib
import numpy as np, librosa

root = pathlib.Path(sys.argv[1]); out = {}
for f in sorted(root.rglob("*")):
    if f.suffix.lower() not in (".mp3", ".ogg", ".wav", ".flac") or "_0" in f.stem or f.suffix == ".flac" and f.with_name(f.stem + "_0.mp3").exists():
        continue
    y, sr = librosa.load(f, sr=22050, mono=True)
    tempo, beats = librosa.beat.beat_track(y=y, sr=sr)
    rms = librosa.feature.rms(y=y)[0]
    t = librosa.frames_to_time(np.arange(len(rms)), sr=sr)
    per5 = [round(float(20 * np.log10(rms[(t >= s) & (t < s + 5)].mean() + 1e-6)), 1) for s in range(0, int(t[-1]), 5)]
    cent = float(librosa.feature.spectral_centroid(y=y, sr=sr).mean())
    onset = float(librosa.onset.onset_strength(y=y, sr=sr).mean())
    key = str(f.relative_to(root)).replace("\\", "/")
    out[key] = {"dur": round(len(y) / sr, 1), "bpm": round(float(np.atleast_1d(tempo)[0]), 1),
                "brightness_hz": round(cent), "busyness": round(onset, 2), "db_per5s": per5,
                "beats": [round(float(b), 3) for b in librosa.frames_to_time(beats, sr=sr)]}
    print(f"{key:58s} {out[key]['dur']:6.1f}s {out[key]['bpm']:6.1f}bpm bright {out[key]['brightness_hz']:5d} busy {out[key]['busyness']:.2f}  dB/5s {per5[:20]}")
pathlib.Path(sys.argv[2]).write_text(json.dumps(out, ensure_ascii=False), encoding="utf-8")

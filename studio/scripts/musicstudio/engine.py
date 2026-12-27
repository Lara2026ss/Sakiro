"""Zulvako MusicStudio Engine v1.0 (Headless 48kHz Stereo Synthesis & Mixing).
Zero external DAW required (no FL Studio GUI). Supports customizable BPM, keys,
scales, moods, multi-act progressions, instruments, sidechain ducking, stereo reverb,
brand sonic signatures, non-repetitive SFX pack generation, and stem library management.
"""
import json
import math
import os
import shutil
import subprocess
import sys
import wave
import numpy as np

SR = 48000

NOTE_BASE_HZ = {
    "C": 261.63, "C#": 277.18, "Db": 277.18, "D": 293.66, "D#": 311.13, "Eb": 311.13,
    "E": 329.63, "F": 349.23, "F#": 369.99, "Gb": 369.99, "G": 392.00, "G#": 415.30,
    "Ab": 415.30, "A": 440.00, "A#": 466.16, "Bb": 466.16, "B": 493.88,
}

SCALES = {
    "major": [0, 2, 4, 5, 7, 9, 11],
    "minor": [0, 2, 3, 5, 7, 8, 10],
    "dorian": [0, 2, 3, 5, 7, 9, 10],
    "lydian": [0, 2, 4, 6, 7, 9, 11],
    "pentatonic": [0, 2, 4, 7, 9],
}

MOOD_PRESETS = {
    "corporate_tech": {"bpm": 120, "scale": "major", "cutoff": 1050.0, "sidechain": 0.34, "reverb": 0.26, "drive": 1.18, "prog": [0, 2, 3, 4, 5, 3, 4, 0], "lra": 9, "drone": 0.0},
    "apple_minimal": {"bpm": 112, "scale": "lydian", "cutoff": 880.0, "sidechain": 0.24, "reverb": 0.34, "drive": 1.10, "prog": [0, 4, 1, 3, 0, 5, 4, 0], "lra": 11, "drone": 0.04},
    "cinematic_epic": {"bpm": 100, "scale": "minor", "cutoff": 760.0, "sidechain": 0.28, "reverb": 0.42, "drive": 1.26, "prog": [0, 5, 3, 4, 0, 6, 3, 4], "lra": 12, "drone": 0.14},
    "lofi_editorial": {"bpm": 88, "scale": "dorian", "cutoff": 620.0, "sidechain": 0.38, "reverb": 0.30, "drive": 1.22, "prog": [0, 3, 2, 5, 0, 1, 3, 4], "lra": 9, "drone": 0.03},
    "dark_cyber": {"bpm": 124, "scale": "minor", "cutoff": 1350.0, "sidechain": 0.45, "reverb": 0.22, "drive": 1.32, "prog": [0, 0, 5, 3, 0, 6, 4, 0], "lra": 10, "drone": 0.10},
    "upbeat_saas": {"bpm": 126, "scale": "pentatonic", "cutoff": 1200.0, "sidechain": 0.36, "reverb": 0.24, "drive": 1.16, "prog": [0, 2, 4, 3, 0, 3, 4, 0], "lra": 8, "drone": 0.0},
    "trailer_cinema": {"bpm": 92, "scale": "minor", "cutoff": 680.0, "sidechain": 0.32, "reverb": 0.48, "drive": 1.30, "prog": [0, 5, 6, 3, 0, 5, 4, 0], "lra": 14, "drone": 0.22},
    "game_action_trailer": {"bpm": 138, "scale": "minor", "cutoff": 1520.0, "sidechain": 0.50, "reverb": 0.26, "drive": 1.38, "prog": [0, 0, 3, 5, 0, 6, 4, 0], "lra": 12, "drone": 0.15},
    "ambient_atmosphere": {"bpm": 72, "scale": "lydian", "cutoff": 540.0, "sidechain": 0.10, "reverb": 0.55, "drive": 1.04, "prog": [0, 3, 4, 1, 0, 5, 3, 0], "lra": 14, "drone": 0.26},
    "short_punchy": {"bpm": 128, "scale": "pentatonic", "cutoff": 1380.0, "sidechain": 0.46, "reverb": 0.20, "drive": 1.24, "prog": [0, 3, 4, 2, 0, 4, 3, 0], "lra": 9, "drone": 0.0},
    "greeting_warm": {"bpm": 104, "scale": "major", "cutoff": 920.0, "sidechain": 0.18, "reverb": 0.36, "drive": 1.08, "prog": [0, 4, 5, 3, 0, 2, 3, 0], "lra": 10, "drone": 0.04},
    "documentary_narrative": {"bpm": 84, "scale": "dorian", "cutoff": 700.0, "sidechain": 0.22, "reverb": 0.38, "drive": 1.12, "prog": [0, 5, 3, 2, 0, 4, 5, 0], "lra": 12, "drone": 0.12},
}

SFX_CATEGORIES = [
    "whoosh_light", "whoosh_deep", "glass_slide", "click_soft",
    "ui_pop", "sub_impact", "riser_tension", "chime_resolve",
    "braam_horn", "heartbeat_pulse", "reverse_cymbal", "shatter_hit",
    "glitch_stutter", "swoosh_whip", "camera_shutter", "tape_stop",
    "atmosphere_drone", "tick_countdown",
]


def fft_lp(sig, cutoff_hz, sr=SR):
    if len(sig) < 4:
        return sig
    freqs = np.fft.rfftfreq(len(sig), d=1.0 / sr)
    spec = np.fft.rfft(sig)
    resp = 1.0 / np.sqrt(1.0 + (freqs / max(20.0, cutoff_hz)) ** 4)
    return np.fft.irfft(spec * resp, n=len(sig))


def fft_bp(sig, f_lo, f_hi, sr=SR):
    if len(sig) < 4:
        return sig
    freqs = np.fft.rfftfreq(len(sig), d=1.0 / sr)
    spec = np.fft.rfft(sig)
    hp = 1.0 / np.sqrt(1.0 + (max(10.0, f_lo) / np.maximum(freqs, 1.0)) ** 4)
    lp = 1.0 / np.sqrt(1.0 + (freqs / max(40.0, f_hi)) ** 4)
    return np.fft.irfft(spec * hp * lp, n=len(sig))


def add_stereo_reverb(sig_l, sig_r, wet=0.26, sr=SR):
    if wet <= 0.001:
        return sig_l, sig_r
    taps = [
        (0.031, 0.34, 0.24), (0.053, 0.22, 0.31), (0.089, 0.26, 0.19),
        (0.137, 0.16, 0.22), (0.211, 0.14, 0.12), (0.317, 0.09, 0.11),
    ]
    n = len(sig_l)
    rl = np.zeros(n, dtype=np.float64)
    rr = np.zeros(n, dtype=np.float64)
    for dt, gl, gr in taps:
        s = int(dt * sr)
        if s < n:
            rl[s:] += sig_l[:-s] * gl + sig_r[:-s] * (gl * 0.35)
            rr[s:] += sig_r[:-s] * gr + sig_l[:-s] * (gr * 0.35)
    return sig_l + fft_lp(rl, 2800.0, sr) * wet, sig_r + fft_lp(rr, 2800.0, sr) * wet


def karplus_strong_pluck(freq, dur_s, decay=0.9968, seed=1, sr=SR):
    n_samples = max(16, int(dur_s * sr))
    period = max(2, int(round(sr / max(30.0, freq))))
    rng = np.random.default_rng(seed)
    buf = rng.uniform(-1.0, 1.0, period)
    buf -= np.mean(buf)
    buf = np.convolve(buf, [0.25, 0.5, 0.25], mode="same")
    out = np.zeros(n_samples, dtype=np.float64)
    for i in range(n_samples):
        idx = i % period
        nxt = (idx + 1) % period
        val = buf[idx]
        out[i] = val
        buf[idx] = decay * 0.5 * (val + buf[nxt])
    t = np.arange(n_samples, dtype=np.float64) / sr
    return out * np.minimum(1.0, t / 0.006) * np.exp(-2.4 * t)


def write_wav_stereo(path, sig_l, sig_r, sr=SR):
    os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
    stereo = np.stack([sig_l, sig_r], axis=1)
    pcm = np.clip(stereo * 32767.0, -32768, 32767).astype(np.int16)
    with wave.open(path, "wb") as wf:
        wf.setnchannels(2)
        wf.setsampwidth(2)
        wf.setframerate(sr)
        wf.writeframes(pcm.tobytes())


def read_audio_stereo_ffmpeg(path, ffmpeg_bin="ffmpeg", sr=SR):
    cmd = [ffmpeg_bin, "-v", "error", "-i", path, "-f", "s16le", "-ac", "2", "-ar", str(sr), "-"]
    res = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    if res.returncode != 0:
        raise RuntimeError(res.stderr.decode("utf-8", errors="ignore"))
    arr = np.frombuffer(res.stdout, dtype=np.int16).astype(np.float64) / 32768.0
    if len(arr) % 2 != 0:
        arr = arr[:-1]
    stereo = arr.reshape(-1, 2)
    return stereo[:, 0], stereo[:, 1]


def encode_output_format(wav_tmp, out_path, ffmpeg_bin="ffmpeg", target_lufs=None, target_lra=11):
    ext = os.path.splitext(out_path)[1].lower()
    if ext == ".wav" and target_lufs is None:
        shutil.move(wav_tmp, out_path)
        return
    os.makedirs(os.path.dirname(os.path.abspath(out_path)), exist_ok=True)
    args = [ffmpeg_bin, "-y", "-hide_banner", "-loglevel", "error", "-i", wav_tmp]
    if target_lufs is not None:
        if float(target_lra) >= 12.0:
            args += ["-af", "alimiter=limit=0.89"]
        else:
            args += ["-af", f"loudnorm=I={float(target_lufs)}:TP=-1.0:LRA={float(target_lra)}"]
    if ext == ".mp3":
        args += ["-c:a", "libmp3lame", "-b:a", "320k"]
    elif ext in (".m4a", ".aac"):
        args += ["-c:a", "aac", "-b:a", "256k"]
    else:
        args += ["-c:a", "pcm_s16le", "-ar", str(SR)]
    args.append(out_path)
    res = subprocess.run(args, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    if os.path.exists(wav_tmp):
        os.remove(wav_tmp)
    if res.returncode != 0:
        raise RuntimeError(res.stderr.decode("utf-8", errors="ignore"))


def cmd_list_presets(_params):
    return {
        "ok": True,
        "moods": MOOD_PRESETS,
        "keys": list(NOTE_BASE_HZ.keys()),
        "scales": list(SCALES.keys()),
        "sfxCategories": SFX_CATEGORIES,
        "instruments": ["kick", "rim", "hats", "bass", "chords", "plucks", "pad"],
    }


def cmd_beat_grid(params):
    bpm = float(params.get("bpm", 120))
    dur = float(params.get("durationSec", 18.0))
    fps = float(params.get("fps", 60))
    beat_sec = 60.0 / bpm
    bar_sec = beat_sec * 4.0
    beats = []
    t = 0.0
    idx = 0
    while t <= dur + 1e-6:
        beats.append({"index": idx, "timeSec": round(t, 4), "timeMs": round(t * 1000.0, 1), "frame": int(round(t * fps))})
        idx += 1
        t += beat_sec
    bars = []
    tb = 0.0
    bidx = 0
    while tb <= dur + 1e-6:
        bars.append({"bar": bidx + 1, "timeSec": round(tb, 4), "timeMs": round(tb * 1000.0, 1), "frame": int(round(tb * fps))})
        bidx += 1
        tb += bar_sec
    return {"ok": True, "bpm": bpm, "beatMs": round(beat_sec * 1000.0, 2), "barMs": round(bar_sec * 1000.0, 2), "beats": beats, "bars": bars}


def _scale_freq(root_hz, scale_ints, degree, octave_shift=0):
    n = len(scale_ints)
    octs = degree // n + octave_shift
    semi = scale_ints[degree % n] + 12 * octs
    return root_hz * (2.0 ** (semi / 12.0))


def cmd_compose_track(params):
    out_path = params.get("outputPath")
    if not out_path:
        return {"ok": False, "error": "Se requiere 'outputPath'"}
    mood_name = params.get("mood", "corporate_tech")
    mood = MOOD_PRESETS.get(mood_name, MOOD_PRESETS["corporate_tech"])
    bpm = float(params.get("bpm") or mood["bpm"])
    key = params.get("key", "F")
    scale_name = params.get("scale") or mood["scale"]
    scale_ints = SCALES.get(scale_name, SCALES["major"])
    root_hz = NOTE_BASE_HZ.get(key, 349.23)
    dur = float(params.get("durationSec", 18.0))
    instruments = set(params.get("instruments") or ["kick", "rim", "hats", "bass", "chords", "plucks"])
    sidechain = float(params.get("sidechain") if params.get("sidechain") is not None else mood["sidechain"])
    reverb_wet = float(params.get("reverbWet") if params.get("reverbWet") is not None else mood["reverb"])
    sonic_logo = bool(params.get("sonicLogo", True))
    seed = int(params.get("seed", 42))
    ffmpeg_bin = params.get("ffmpegPath", "ffmpeg")
    target_lufs = params.get("targetLufs", -14)

    n = int(dur * SR)
    beat_s = 60.0 / bpm
    bar_s = beat_s * 4.0
    n_bars = max(1, int(math.ceil(dur / bar_s)))

    drums_l = np.zeros(n, dtype=np.float64)
    drums_r = np.zeros(n, dtype=np.float64)
    music_l = np.zeros(n, dtype=np.float64)
    music_r = np.zeros(n, dtype=np.float64)
    kick_times = []

    def mix(bl, br, t0, sig, amp=1.0, pan=0.0):
        i0 = int(t0 * SR)
        if i0 >= n or i0 < 0 or len(sig) == 0:
            return
        i1 = min(n, i0 + len(sig))
        seg = sig[: i1 - i0] * amp
        bl[i0:i1] += seg * math.sqrt(0.5 * (1.0 - pan))
        br[i0:i1] += seg * math.sqrt(0.5 * (1.0 + pan))

    def mk_kick(amp=0.48):
        tk = np.arange(int(0.24 * SR), dtype=np.float64) / SR
        fr = 46.0 + 116.0 * np.exp(-36.0 * tk)
        return np.sin(2 * np.pi * np.cumsum(fr) / SR) * np.exp(-13.0 * tk) * np.minimum(1.0, tk / 0.003) * amp

    def mk_rim(amp=0.22, sd=11):
        tr = np.arange(int(0.10 * SR), dtype=np.float64) / SR
        ns = fft_bp(np.random.default_rng(sd).normal(0, 1, len(tr)), 950, 4400)
        ns /= (np.max(np.abs(ns)) + 1e-6)
        wood = np.sin(2 * np.pi * 320.0 * tr) * np.exp(-68.0 * tr) * 0.38
        return (ns * np.exp(-44.0 * tr) + wood) * amp

    def mk_hat(amp=0.075, open_h=False, sd=23):
        th = np.arange(int((0.15 if open_h else 0.042) * SR), dtype=np.float64) / SR
        h = fft_bp(np.random.default_rng(sd).normal(0, 1, len(th)), 6200, 13500)
        h /= (np.max(np.abs(h)) + 1e-6)
        return h * np.exp(-(22.0 if open_h else 88.0) * th) * amp

    kick = mk_kick(0.46)
    rim = mk_rim(0.23, seed + 11)
    hat_c = mk_hat(0.072, False, seed + 31)
    hat_o = mk_hat(0.085, True, seed + 37)

    # Mood-specific progression & optional pre-drop silence breath (cinema trailers)
    prog_degrees = mood.get("prog") or [0, 2, 3, 4, 5, 3, 4, 0]
    drop_at_sec = params.get("dropAtSec")
    silence_gap_sec = float(params.get("silenceGapSec", 0.0))
    drone_level = float(params.get("droneLevel") if params.get("droneLevel") is not None else mood.get("drone", 0.0))

    if drone_level > 0.005:
        td = np.arange(n, dtype=np.float64) / SR
        f0 = _scale_freq(root_hz, scale_ints, 0, octave_shift=-2)
        f5 = f0 * 1.498
        dl = (
            np.sin(2 * np.pi * f0 * td) * 0.55
            + np.sin(2 * np.pi * (f5 + 0.35) * td) * 0.25
            + np.sin(2 * np.pi * (f0 * 2.0 - 0.25) * td) * 0.14
        )
        dr = (
            np.sin(2 * np.pi * (f0 - 0.22) * td) * 0.55
            + np.sin(2 * np.pi * (f5 - 0.30) * td) * 0.25
            + np.sin(2 * np.pi * (f0 * 2.0 + 0.28) * td) * 0.14
        )
        # Slow breathing LFO so atmosphere evolves organically
        lfo = 0.65 + 0.35 * np.sin(2 * np.pi * 0.11 * td)
        denv = np.minimum(1.0, td / 0.8) * np.minimum(1.0, (dur - td) / 1.1) * lfo
        music_l += fft_lp(dl * denv, 360.0) * drone_level
        music_r += fft_lp(dr * denv, 360.0) * drone_level

    for b in range(n_bars):
        bt0 = b * bar_s
        if bt0 >= dur:
            break
        is_intro = (b == 0 and n_bars >= 4)
        is_outro = (b == n_bars - 1 and n_bars >= 4)
        deg = prog_degrees[b % len(prog_degrees)]

        # Drums
        if not is_outro:
            if "kick" in instruments:
                k_pat = [0.0, 1.5, 2.0] if is_intro else [0.0, 1.5, 2.0, 3.5] if b >= n_bars // 2 else [0.0, 1.5, 2.0]
                for kb in k_pat:
                    kt = bt0 + kb * beat_s
                    if kt < dur - 0.05:
                        mix(drums_l, drums_r, kt, kick, amp=0.72 if is_intro else 1.0)
                        kick_times.append(kt)
            if "rim" in instruments and not is_intro:
                for rb in [1.0, 3.0]:
                    rt = bt0 + rb * beat_s
                    if rt < dur - 0.05:
                        mix(drums_l, drums_r, rt, rim, amp=1.0, pan=-0.06 if rb < 2 else 0.06)
            if "hats" in instruments:
                steps = 8 if not is_intro else 4
                for s in range(steps):
                    ht = bt0 + s * (beat_s * (0.5 if not is_intro else 1.0))
                    if ht < dur - 0.05:
                        mix(drums_l, drums_r, ht, hat_o if (s == 7 and not is_intro) else hat_c, amp=0.65 if is_intro else 1.0, pan=0.20 if s % 2 == 0 else -0.20)

        # Bass
        bar_dur = min(bar_s, dur - bt0)
        if "bass" in instruments and not is_intro and bar_dur > 0.15:
            bf = _scale_freq(root_hz, scale_ints, deg, octave_shift=-2)
            tl = np.arange(int(bar_dur * SR), dtype=np.float64) / SR
            bsig = np.sin(2 * np.pi * bf * tl) + 0.24 * np.sin(2 * np.pi * 2 * bf * tl)
            benv = np.minimum(1.0, tl / 0.025) * np.minimum(1.0, (bar_dur - tl) / 0.08)
            mix(music_l, music_r, bt0, fft_lp(bsig * benv, 250.0), amp=0.30)

        # Poly Chords / Pad
        if ("chords" in instruments or "pad" in instruments) and bar_dur > 0.15:
            notes = [_scale_freq(root_hz, scale_ints, deg + o, -1 if o == 0 else 0) for o in (0, 2, 4, 6)]
            tl = np.arange(int(bar_dur * SR), dtype=np.float64) / SR
            cenv = np.minimum(1.0, tl / 0.09) * np.minimum(1.0, (bar_dur - tl) / 0.28)
            cl = np.zeros_like(tl)
            cr = np.zeros_like(tl)
            for ni, nf in enumerate(notes):
                det = 0.48 if ni % 2 == 0 else -0.48
                cl += np.sin(2 * np.pi * (nf + det) * tl) + 0.20 * np.sin(2 * np.pi * 2 * (nf + det) * tl)
                cr += np.sin(2 * np.pi * (nf - det) * tl) + 0.20 * np.sin(2 * np.pi * 2 * (nf - det) * tl)
            cut = mood["cutoff"] * (0.55 if is_intro else (1.15 if b >= n_bars // 2 else 1.0))
            amp_c = (0.08 if is_intro else 0.15) / len(notes)
            i0 = int(bt0 * SR)
            i1 = min(n, i0 + len(tl))
            music_l[i0:i1] += fft_lp(cl * cenv, cut)[: i1 - i0] * amp_c
            music_r[i0:i1] += fft_lp(cr * cenv, cut)[: i1 - i0] * amp_c

        # Karplus-Strong Organic Plucks
        if "plucks" in instruments and not is_intro:
            arp_steps = [0.0, 0.5, 1.0, 2.0, 2.5, 3.25] if not is_outro else [0.0, 0.25, 0.5, 0.75]
            for ai, ab in enumerate(arp_steps):
                pt = bt0 + ab * beat_s
                if pt >= dur - 0.12:
                    continue
                pf = _scale_freq(root_hz, scale_ints, deg + ai * 2, octave_shift=0)
                psig = karplus_strong_pluck(pf, 0.72, seed=seed + b * 20 + ai)
                mix(music_l, music_r, pt, psig, amp=0.14 if not is_outro else 0.17, pan=-0.22 if ai % 2 == 0 else 0.22)

    # Sonic Logo 4-note signature on final bar start
    if sonic_logo and dur >= 4.0:
        t_sig = max(0.0, (n_bars - 1) * bar_s)
        for si, deg_off in enumerate([0, 2, 4, 6]):
            pt = t_sig + si * 0.12
            if pt < dur - 0.1:
                pf = _scale_freq(root_hz, scale_ints, deg_off, octave_shift=0)
                mix(music_l, music_r, pt, karplus_strong_pluck(pf, 0.85, seed=seed + 900 + si), amp=0.17, pan=-0.2 + 0.13 * si)

    # Sidechain ducking
    if sidechain > 0.01 and kick_times:
        duck = np.ones(n, dtype=np.float64)
        dlen = int(0.18 * SR)
        dcurve = 1.0 - min(0.75, sidechain) * np.exp(-np.arange(dlen, dtype=np.float64) / (0.045 * SR))
        for kt in kick_times:
            i0 = int(kt * SR)
            i1 = min(n, i0 + dlen)
            duck[i0:i1] = np.minimum(duck[i0:i1], dcurve[: i1 - i0])
        music_l *= duck
        music_r *= duck

    music_l, music_r = add_stereo_reverb(music_l, music_r, wet=reverb_wet)

    L = drums_l + music_l
    R = drums_r + music_r

    # Act-based dynamic arc so intro breathes and the climax hits noticeably harder
    if dur >= 8.0:
        t_env = np.arange(n, dtype=np.float64) / SR
        split_t = float(drop_at_sec) if drop_at_sec is not None else dur * 0.42
        arc = np.where(
            t_env < split_t,
            np.linspace(0.38, 0.78, n),
            np.where(t_env < dur * 0.85, 1.0, np.linspace(1.0, 0.52, n)),
        )
        # Smooth the arc transition so there are no clicks
        arc = np.convolve(arc, np.ones(max(1, int(0.06 * SR))) / max(1, int(0.06 * SR)), mode="same")
        L *= arc
        R *= arc

    fade = np.ones(n, dtype=np.float64)
    fl = min(n, int(0.75 * SR))
    fade[-fl:] = np.linspace(1.0, 0.0, fl) ** 1.5
    L = np.tanh(L * mood["drive"]) * fade * 0.90
    R = np.tanh(R * mood["drive"]) * fade * 0.90

    # Optional dramatic silence drop right before dropAtSec (0.25s-0.8s cinema breath)
    if drop_at_sec is not None and silence_gap_sec > 0.02:
        g1 = int(float(drop_at_sec) * SR)
        g0 = max(0, int((float(drop_at_sec) - silence_gap_sec) * SR))
        if g1 > g0 and g0 < n:
            g1 = min(n, g1)
            gap_env = np.ones(n, dtype=np.float64)
            gap_env[g0:g1] = 0.03
            fi = min(int(0.04 * SR), g0)
            if fi > 2:
                gap_env[g0 - fi:g0] = np.linspace(1.0, 0.03, fi)
            fo = min(int(0.025 * SR), n - g1)
            if fo > 2:
                gap_env[g1:g1 + fo] = np.linspace(0.03, 1.0, fo)
            L *= gap_env
            R *= gap_env

    tmp_wav = out_path + ".tmp.wav"
    write_wav_stereo(tmp_wav, L, R)
    target_lra = float(params.get("targetLra") or mood.get("lra", 11))
    encode_output_format(tmp_wav, out_path, ffmpeg_bin=ffmpeg_bin, target_lufs=target_lufs, target_lra=target_lra)
    return {"ok": True, "outputPath": out_path, "bpm": bpm, "key": key, "scale": scale_name, "mood": mood_name, "durationSec": dur, "targetLra": target_lra, "silenceGapSec": silence_gap_sec}


def cmd_generate_sfx_pack(params):
    out_dir = params.get("outputDir")
    if not out_dir:
        return {"ok": False, "error": "Se requiere 'outputDir'"}
    os.makedirs(out_dir, exist_ok=True)
    seed = int(params.get("seed", 101))
    manifest = {}

    def mk_whoosh(dur, f_lo, f_hi, sd):
        tl = np.arange(int(dur * SR), dtype=np.float64) / SR
        w = fft_bp(np.random.default_rng(sd).normal(0, 1, len(tl)), f_lo, f_hi)
        w /= (np.max(np.abs(w)) + 1e-6)
        env = np.sin(np.pi * tl / dur) ** 1.7
        return w * env * 0.55, w * env * 0.52

    def mk_click(f_lo, f_hi, sd):
        tl = np.arange(int(0.03 * SR), dtype=np.float64) / SR
        c = fft_bp(np.random.default_rng(sd).normal(0, 1, len(tl)), f_lo, f_hi)
        c /= (np.max(np.abs(c)) + 1e-6)
        s = c * np.exp(-210.0 * tl) * 0.65
        return s, s

    def mk_sub(f0, f1, dur):
        tl = np.arange(int(dur * SR), dtype=np.float64) / SR
        fr = f1 + (f0 - f1) * np.exp(-16.0 * tl)
        s = np.sin(2 * np.pi * np.cumsum(fr) / SR) * np.minimum(1.0, tl / 0.006) * np.exp(-10.0 * tl) * 0.72
        return s, s

    def mk_braam(dur=1.65, base_hz=55.0):
        tl = np.arange(int(dur * SR), dtype=np.float64) / SR
        det = [-0.6, 0.0, 0.55]
        l_ch = np.zeros_like(tl)
        r_ch = np.zeros_like(tl)
        for idx, d in enumerate(det):
            f = base_hz + d
            saw = (
                np.sin(2 * np.pi * f * tl) * 0.55
                + np.sin(2 * np.pi * 2 * f * tl) * 0.32
                + np.sin(2 * np.pi * 3 * f * tl) * 0.22
                + np.sin(2 * np.pi * 4 * f * tl) * 0.14
            )
            if idx == 0:
                l_ch += saw
            elif idx == 2:
                r_ch += saw
            else:
                l_ch += saw * 0.65
                r_ch += saw * 0.65
        env = np.minimum(1.0, tl / 0.08) * np.exp(-1.55 * tl)
        l_ch = np.tanh(fft_lp(l_ch * env, 480.0) * 1.8) * 0.72
        r_ch = np.tanh(fft_lp(r_ch * env, 480.0) * 1.8) * 0.72
        return l_ch, r_ch

    def mk_heartbeat():
        dur = 0.78
        tl = np.arange(int(dur * SR), dtype=np.float64) / SR
        beat1 = np.sin(2 * np.pi * 54.0 * tl) * np.exp(-18.0 * tl) * np.minimum(1.0, tl / 0.01)
        t2 = np.maximum(0.0, tl - 0.24)
        beat2 = np.where(tl >= 0.24, np.sin(2 * np.pi * 48.0 * t2) * np.exp(-16.0 * t2) * np.minimum(1.0, t2 / 0.01), 0.0)
        s = fft_lp((beat1 * 0.78 + beat2 * 0.58), 160.0)
        return s, s

    def mk_reverse_cymbal(dur=1.15, sd=71):
        tl = np.arange(int(dur * SR), dtype=np.float64) / SR
        ns = fft_bp(np.random.default_rng(sd).normal(0, 1, len(tl)), 2400, 12500)
        ns /= (np.max(np.abs(ns)) + 1e-6)
        env = (tl / dur) ** 3.2 * np.minimum(1.0, (dur - tl) / 0.008)
        return ns * env * 0.48, np.roll(ns, 41) * env * 0.48

    def mk_shatter(sd=83):
        dur = 0.62
        tl = np.arange(int(dur * SR), dtype=np.float64) / SR
        rng = np.random.default_rng(sd)
        burst = fft_bp(rng.normal(0, 1, len(tl)), 1800, 11000) * np.exp(-14.0 * tl)
        burst /= (np.max(np.abs(burst)) + 1e-6)
        sub = np.sin(2 * np.pi * 72.0 * tl) * np.exp(-12.0 * tl)
        s = burst * 0.55 + sub * 0.52
        return s, np.roll(burst, 19) * 0.55 + sub * 0.52

    def mk_glitch(sd=97):
        dur = 0.26
        tl = np.arange(int(dur * SR), dtype=np.float64) / SR
        rng = np.random.default_rng(sd)
        base = rng.normal(0, 1, len(tl))
        gate = ((np.sin(2 * np.pi * 38.0 * tl) > 0.15).astype(np.float64)) * np.exp(-5.0 * tl)
        s = fft_bp(base, 900, 7200) * gate
        s /= (np.max(np.abs(s)) + 1e-6)
        return s * 0.42, np.roll(s, 33) * 0.42

    def mk_tape_stop(dur=0.68):
        tl = np.arange(int(dur * SR), dtype=np.float64) / SR
        freq = 320.0 * ((1.0 - tl / dur) ** 2.1 + 0.04)
        s = np.sin(2 * np.pi * np.cumsum(freq) / SR) * np.minimum(1.0, tl / 0.01) * (1.0 - (tl / dur) ** 4)
        s = fft_lp(s, 1400.0) * 0.55
        return s, s

    def mk_drone_bed(dur=2.5):
        tl = np.arange(int(dur * SR), dtype=np.float64) / SR
        l_ch = (np.sin(2 * np.pi * 65.41 * tl) * 0.45 + np.sin(2 * np.pi * 98.0 * tl) * 0.28 + np.sin(2 * np.pi * 130.81 * tl) * 0.16)
        r_ch = (np.sin(2 * np.pi * 65.15 * tl) * 0.45 + np.sin(2 * np.pi * 98.35 * tl) * 0.28 + np.sin(2 * np.pi * 130.52 * tl) * 0.16)
        env = np.minimum(1.0, tl / 0.55) * np.minimum(1.0, (dur - tl) / 0.65)
        return fft_lp(l_ch * env, 420.0) * 0.52, fft_lp(r_ch * env, 420.0) * 0.52

    specs = {
        "whoosh_light": mk_whoosh(0.38, 360, 1900, seed + 1),
        "whoosh_deep": mk_whoosh(0.55, 110, 880, seed + 2),
        "glass_slide": mk_whoosh(0.42, 680, 2800, seed + 3),
        "click_soft": mk_click(260, 1750, seed + 4),
        "ui_pop": (karplus_strong_pluck(740.0, 0.14, decay=0.988, seed=seed + 5) * 0.65, karplus_strong_pluck(742.0, 0.14, decay=0.988, seed=seed + 6) * 0.65),
        "sub_impact": mk_sub(82.0, 42.0, 0.36),
        "riser_tension": mk_whoosh(1.25, 220, 2400, seed + 7),
        "chime_resolve": (karplus_strong_pluck(523.25, 0.95, decay=0.997, seed=seed + 8) * 0.45 + karplus_strong_pluck(783.99, 0.95, decay=0.997, seed=seed + 9) * 0.35, karplus_strong_pluck(659.25, 0.95, decay=0.997, seed=seed + 10) * 0.45 + karplus_strong_pluck(987.77, 0.95, decay=0.997, seed=seed + 11) * 0.35),
        "braam_horn": mk_braam(1.65, 55.0),
        "heartbeat_pulse": mk_heartbeat(),
        "reverse_cymbal": mk_reverse_cymbal(1.15, seed + 21),
        "shatter_hit": mk_shatter(seed + 23),
        "glitch_stutter": mk_glitch(seed + 29),
        "swoosh_whip": mk_whoosh(0.20, 720, 4200, seed + 31),
        "camera_shutter": mk_click(1400, 7600, seed + 37),
        "tape_stop": mk_tape_stop(0.68),
        "atmosphere_drone": mk_drone_bed(2.5),
        "tick_countdown": mk_click(1800, 4600, seed + 41),
    }
    for name, (sl, sr_ch) in specs.items():
        fp = os.path.join(out_dir, f"{name}.wav")
        write_wav_stereo(fp, sl, sr_ch)
        manifest[name] = fp

    mpath = os.path.join(out_dir, "manifest.json")
    with open(mpath, "w", encoding="utf-8") as f:
        json.dump(manifest, f, indent=2)
    return {"ok": True, "outputDir": out_dir, "manifestPath": mpath, "count": len(manifest), "files": manifest}


def cmd_mix_and_master(params):
    music_path = params.get("musicPath")
    out_path = params.get("outputPath")
    if not music_path or not out_path:
        return {"ok": False, "error": "Se requieren 'musicPath' y 'outputPath'"}
    ffmpeg_bin = params.get("ffmpegPath", "ffmpeg")
    ml, mr = read_audio_stereo_ffmpeg(music_path, ffmpeg_bin=ffmpeg_bin)
    n = len(ml)

    # Optional voiceover with smooth auto-ducking
    voice_path = params.get("voicePath")
    if voice_path and os.path.exists(voice_path):
        vl, vr = read_audio_stereo_ffmpeg(voice_path, ffmpeg_bin=ffmpeg_bin)
        vlen = min(n, len(vl))
        env = np.abs(vl[:vlen]) + np.abs(vr[:vlen])
        env_smooth = fft_lp(env, 8.0)
        duck = np.clip(1.0 - env_smooth * 2.2, 0.35, 1.0)
        ml[:vlen] = ml[:vlen] * duck + vl[:vlen]
        mr[:vlen] = mr[:vlen] * duck + vr[:vlen]

    # SFX events: [{ path, timeMs, gainDb, pan }]
    for ev in (params.get("sfxEvents") or []):
        sp = ev.get("path")
        if not sp or not os.path.exists(sp):
            continue
        sl, sr_ch = read_audio_stereo_ffmpeg(sp, ffmpeg_bin=ffmpeg_bin)
        gain = 10.0 ** (float(ev.get("gainDb", 0.0)) / 20.0)
        pan = float(ev.get("pan", 0.0))
        i0 = max(0, int(float(ev.get("timeMs", 0.0)) * SR / 1000.0))
        if i0 >= n:
            continue
        i1 = min(n, i0 + len(sl))
        ml[i0:i1] += sl[: i1 - i0] * gain * math.sqrt(0.5 * (1.0 - pan))
        mr[i0:i1] += sr_ch[: i1 - i0] * gain * math.sqrt(0.5 * (1.0 + pan))

    tmp_wav = out_path + ".mix.tmp.wav"
    write_wav_stereo(tmp_wav, np.tanh(ml * 1.05) * 0.92, np.tanh(mr * 1.05) * 0.92)
    encode_output_format(tmp_wav, out_path, ffmpeg_bin=ffmpeg_bin, target_lufs=params.get("targetLufs", -14))
    return {"ok": True, "outputPath": out_path, "targetLufs": params.get("targetLufs", -14)}


def cmd_import_stem(params):
    src = params.get("sourcePath")
    lib_dir = params.get("libraryDir")
    if not src or not os.path.exists(src):
        return {"ok": False, "error": f"Archivo no encontrado: {src}"}
    os.makedirs(lib_dir, exist_ok=True)
    name = params.get("name") or os.path.basename(src)
    dst = os.path.join(lib_dir, name)
    shutil.copy2(src, dst)
    idx_path = os.path.join(lib_dir, "library.json")
    lib = []
    if os.path.exists(idx_path):
        try:
            with open(idx_path, "r", encoding="utf-8") as f:
                lib = json.load(f)
        except Exception:
            lib = []
    lib.append({"name": name, "path": dst, "bpm": params.get("bpm"), "category": params.get("category", "stem")})
    with open(idx_path, "w", encoding="utf-8") as f:
        json.dump(lib, f, indent=2)
    return {"ok": True, "path": dst, "libraryIndex": idx_path, "totalStems": len(lib)}


COMMANDS = {
    "list_presets": cmd_list_presets,
    "beat_grid": cmd_beat_grid,
    "compose_track": cmd_compose_track,
    "generate_sfx_pack": cmd_generate_sfx_pack,
    "mix_and_master": cmd_mix_and_master,
    "import_stem": cmd_import_stem,
}


def main():
    if len(sys.argv) < 2:
        print(json.dumps({"ok": False, "error": "Uso: engine.py <cmd_json_path>"}))
        sys.exit(1)
    with open(sys.argv[1], "r", encoding="utf-8-sig") as f:
        payload = json.load(f)
    op = payload.get("op")
    fn = COMMANDS.get(op)
    if not fn:
        print(json.dumps({"ok": False, "error": f"Operación desconocida: {op}"}))
        sys.exit(1)
    try:
        res = fn(payload.get("params") or {})
        print(json.dumps(res, ensure_ascii=False))
    except Exception as e:
        print(json.dumps({"ok": False, "error": str(e)}))
        sys.exit(1)


if __name__ == "__main__":
    main()

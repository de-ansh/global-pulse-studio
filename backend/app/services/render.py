"""Render a rough-cut MP4 from a production package.

The production package (:mod:`app.services.production`) says which lines made the timeline and what each
one cites. This module turns it into a 1920x1080 H.264/AAC video:

- a title card, then one segment per line, then a sources card;
- each line shows its staged image with a slow zoom, or the B-roll cue when no image is staged yet;
- the narration appears as captions at the bottom, split into short pieces timed through the line;
- with narration audio, each line lasts as long as its voice (plus a short pause), so cards follow the voice.

Text is drawn with Pillow using the bundled Noto Sans Devanagari, which covers English and Hindi. Hindi needs
Pillow's Raqm layout, which in turn needs the FriBiDi library on the machine (``apt-get install libfribidi0``);
without it Devanagari comes out broken, so Hindi renders are refused instead. Blocked ``[NEEDS SOURCE]`` lines
never enter the render, matching the timeline and captions.
"""
from __future__ import annotations

import functools
import io
import math
import re
import shutil
import subprocess
import tempfile
import wave
from datetime import date
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from app.services.production import format_runtime
from app.services.scriptwriter import NEEDS_SOURCE

WIDTH = 1920
HEIGHT = 1080
FPS = 30
PAUSE_SECONDS = 0.4  # breath after each narrated line
TITLE_SECONDS = 4.0
END_SECONDS = 6.0
ZOOM = 0.06  # images grow 6% over a line
SAMPLE_RATE = 24000  # Gemini TTS output; silence is written at the same rate

NAVY = (16, 35, 59)
INK = (255, 255, 255)
MUTED = (176, 192, 210)
BAND = (8, 17, 29, 205)
PILL = (8, 17, 29, 170)

MAP_CREDIT = "Basemap: Natural Earth"  # geomap.CREDIT starts with this
FONT_FILE = Path(__file__).resolve().parent.parent / "data" / "fonts" / "NotoSansDevanagari.ttf"

LABELS = {
    "en": {
        "act": "Act {n}", "visual": "Visual needed", "draft": "Draft rough cut", "sources": "Sources",
        "more": "+{n} more in the source sheet", "state": "state media", "facts": "Fact list",
    },
    "hi": {
        "act": "अंक {n}", "visual": "दृश्य चाहिए", "draft": "ड्राफ़्ट रफ़ कट", "sources": "स्रोत",
        "more": "+{n} और, सोर्स शीट में", "state": "सरकारी मीडिया", "facts": "तथ्य सूची",
    },
}

INSTALL_HINT = (
    "Rendering needs ffmpeg and Pillow (for example `apt-get install ffmpeg` or `brew install ffmpeg`, and "
    "`pip install 'pillow>=10.0.0'`). Hindi also needs FriBiDi (`apt-get install libfribidi0`). Restart afterwards."
)


class RenderError(Exception):
    """Base class for render problems the router turns into HTTP responses."""


class RenderUnavailable(RenderError):
    """ffmpeg, Pillow or (for Hindi) FriBiDi is missing from this machine."""

    def __init__(self, missing: List[str]):
        self.missing = missing
        super().__init__(f"Missing render dependency: {', '.join(missing)}")


class NothingToRender(RenderError):
    """Every beat is blocked on a missing source, or the script has no timed beats."""


class RenderFailed(RenderError):
    """ffmpeg was available but the encode failed."""

    def __init__(self, log: str):
        self.log = log
        super().__init__("ffmpeg could not assemble the video.")


def toolchain_status() -> Dict[str, Any]:
    """Report whether the render toolchain is usable, without importing Pillow globally."""
    ffmpeg = shutil.which("ffmpeg")
    try:
        from PIL import features
        pillow, hindi = True, bool(features.check("raqm"))
    except Exception:  # pragma: no cover - depends on the environment
        pillow, hindi = False, False
    missing = [name for name, ok in (("ffmpeg", ffmpeg), ("Pillow", pillow)) if not ok]
    return {"available": not missing, "ffmpeg": ffmpeg, "pillow": pillow, "hindi_text": hindi, "missing": missing}


def renderable_shots(package: Dict[str, Any]) -> List[Dict[str, Any]]:
    """Timeline beats that can actually be drawn: included and longer than zero seconds."""
    return [
        shot for shot in package.get("shots") or []
        if shot.get("included_in_timeline") and (shot.get("duration_seconds") or 0) > 0
    ]


def has_devanagari(text: str) -> bool:
    return any("ऀ" <= ch <= "ॿ" for ch in text or "")


@functools.lru_cache(maxsize=None)
def _font(size: int, bold: bool = False):
    from PIL import ImageFont

    try:
        font = ImageFont.truetype(str(FONT_FILE), size)
        font.set_variation_by_name("Bold" if bold else "Regular")
        return font
    except Exception:  # pragma: no cover - font file removed
        return ImageFont.load_default(size=size)


def _clean_text(text: str) -> str:
    """Collapse whitespace and remove the inline NEEDS SOURCE marker."""
    cleaned = (text or "").replace(NEEDS_SOURCE, " ")
    return re.sub(r"\s+", " ", cleaned).strip()


def _wrap_text(text: str, font, max_width: int) -> List[str]:
    """Greedy word wrap measured with the actual font; never returns an empty list."""
    words = _clean_text(text).split()
    lines: List[str] = []
    current = ""
    for word in words:
        candidate = f"{current} {word}".strip()
        if current and font.getlength(candidate) > max_width:
            lines.append(current)
            current = word
        else:
            current = candidate
    if current:
        lines.append(current)
    return lines or [""]


def _fit(text: str, font, max_width: int) -> str:
    """One line, cut with an ellipsis if it does not fit."""
    if font.getlength(text) <= max_width:
        return text
    while text and font.getlength(text + "…") > max_width:
        text = text[:-1]
    return text.rstrip() + "…"


def shoot_has_broll(shot: Dict[str, Any]) -> bool:
    """True when the beat carries a real B-roll cue."""
    return bool(_clean_text(shot.get("broll") or ""))


shot_has_broll = shoot_has_broll


def _citation_label(citation: Dict[str, Any]) -> str:
    """Compact citation label; unknown IDs and state media stay visible."""
    if not citation.get("found"):
        return f"{citation.get('id')} (unknown)"
    label = citation.get("id") or "?"
    if citation.get("outlet"):
        label = f"{label} · {citation['outlet']}"
    if citation.get("governance_type") == "state_controlled":
        label += " *"
    return label


CAPTION_SIZE = 50
CAPTION_WIDTH = 1640
CAPTION_LINES = 2


def caption_chunks(text: str) -> List[str]:
    """Split narration into captions of at most two lines, starting a new caption at sentence ends where possible."""
    font = _font(CAPTION_SIZE)
    sentences = [s for s in re.split(r"(?<=[.!?।])\s+", _clean_text(text)) if s]
    chunks: List[str] = []
    for sentence in sentences:
        joined = f"{chunks[-1]} {sentence}" if chunks else ""
        if chunks and len(_wrap_text(joined, font, CAPTION_WIDTH)) <= CAPTION_LINES:
            chunks[-1] = joined
            continue
        lines = _wrap_text(sentence, font, CAPTION_WIDTH)
        chunks += [" ".join(lines[i:i + CAPTION_LINES]) for i in range(0, len(lines), CAPTION_LINES)]
    return ["\n".join(_wrap_text(c, font, CAPTION_WIDTH)) for c in chunks] or [""]


def chunk_times(chunks: List[str], duration: float) -> List[Tuple[float, float]]:
    """Share a line's time between its captions by length, as speech roughly does."""
    weights = [max(len(c), 1) for c in chunks]
    total, start, out = sum(weights), 0.0, []
    for w in weights:
        end = start + duration * w / total
        out.append((round(start, 3), round(end, 3)))
        start = end
    return out


def _cover(path: Path):
    """The image scaled and centre-cropped to fill the frame, or None if it cannot be read."""
    from PIL import Image

    try:
        with Image.open(path) as raw:
            img = raw.convert("RGB")
    except Exception:
        return None
    scale = max(WIDTH / img.width, HEIGHT / img.height)
    img = img.resize((math.ceil(img.width * scale), math.ceil(img.height * scale)), Image.Resampling.LANCZOS)
    left, top = (img.width - WIDTH) // 2, (img.height - HEIGHT) // 2
    return img.crop((left, top, left + WIDTH, top + HEIGHT))


def _center(draw, lines: List[str], font, y: int, fill, gap: float = 1.35) -> int:
    for line in lines:
        draw.text(((WIDTH - font.getlength(line)) / 2, y), line, font=font, fill=fill)
        y += int(font.size * gap)
    return y


def _background(shot: Dict[str, Any], labels: Dict[str, str]):
    """The staged image, or a navy card with the B-roll cue so the editor sees what is missing. Returns (image, zoom)."""
    from PIL import Image, ImageDraw

    asset = shot.get("media_asset") or {}
    if asset.get("file_path") and Path(asset["file_path"]).is_file():
        img = _cover(Path(asset["file_path"]))
        if img is not None:
            return img, True
    img = Image.new("RGB", (WIDTH, HEIGHT), NAVY)
    draw = ImageDraw.Draw(img)
    cue = _wrap_text(shot.get("broll") or "", _font(42), 1400)[:3]
    y = 300 if cue != [""] else 400
    y = _center(draw, [labels["visual"]], _font(34, bold=True), y, MUTED, gap=1.8)
    _center(draw, cue, _font(42), y, INK)
    return img, False


def _pill(draw, xy: Tuple[int, int], text: str, *, right: bool = False) -> None:
    font = _font(28)
    width = int(font.getlength(text)) + 36
    x, y = xy
    if right:
        x -= width
    draw.rounded_rectangle((x, y, x + width, y + 52), radius=8, fill=PILL)
    draw.text((x + 18, y + 8), text, font=font, fill=INK)


def _sources_label(shot: Dict[str, Any], labels: Dict[str, str]) -> str:
    names: List[str] = []
    for c in shot.get("citations") or []:
        if not c.get("found"):
            continue
        name = labels["facts"] if c.get("kind") == "claim" else (c.get("outlet") or c.get("id"))
        if c.get("governance_type") == "state_controlled":
            name = f"{name} ({labels['state']})"
        if name not in names:
            names.append(name)
    return ", ".join(names)


def _overlay(shot: Dict[str, Any], caption: str, labels: Dict[str, str], credit: Optional[str] = None, act_label: bool = True):
    """Transparent layer for one caption: act and sources at the top, the caption band at the bottom."""
    from PIL import Image, ImageDraw

    layer = Image.new("RGBA", (WIDTH, HEIGHT), (0, 0, 0, 0))
    draw = ImageDraw.Draw(layer)
    act = labels["act"].format(n=shot.get("act_index") or 1)
    title = (shot.get("act_title") or "").strip()
    if title:
        # Outlines usually name acts "Act I: ..." already.
        act = title if re.match(r"(act|अंक)\b", title, re.IGNORECASE) else f"{act} · {title}"
    if act_label:
        _pill(draw, (60, 50), _fit(act, _font(28), 820))
    sources = _sources_label(shot, labels)
    if sources:
        _pill(draw, (WIDTH - 60, 50), _fit(f"{labels['sources']}: {sources}", _font(28), 820), right=True)
    lines = caption.split("\n") if caption else []
    if lines:
        font = _font(CAPTION_SIZE)
        step = int(CAPTION_SIZE * 1.45)
        top = HEIGHT - 70 - len(lines) * step - 36
        draw.rounded_rectangle((100, top, WIDTH - 100, HEIGHT - 70), radius=10, fill=BAND)
        _center(draw, lines, font, top + 22, INK, gap=1.45)
    if credit:
        draw.text((WIDTH - 100, HEIGHT - 24), _fit(credit, _font(24), 900), font=_font(24), fill=INK, anchor="rs", stroke_width=2, stroke_fill=NAVY)
    return layer


def _title_card(package: Dict[str, Any], labels: Dict[str, str]):
    from PIL import Image, ImageDraw

    img = Image.new("RGB", (WIDTH, HEIGHT), NAVY)
    draw = ImageDraw.Draw(img)
    title = _wrap_text(package.get("title") or "", _font(76, bold=True), 1600)[:3]
    logline = _wrap_text(package.get("logline") or "", _font(40), 1400)[:3] if package.get("logline") else []
    height = len(title) * int(76 * 1.3) + (40 + len(logline) * int(40 * 1.4) if logline else 0)
    y = _center(draw, title, _font(76, bold=True), (HEIGHT - height) // 2, INK, gap=1.3)
    if logline:
        _center(draw, logline, _font(40), y + 40, MUTED, gap=1.4)
    draw.text((100, HEIGHT - 110), f"{labels['draft']} · {date.today().isoformat()}", font=_font(28), fill=MUTED)
    return img


def cited_sources(shots: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """Every found source the rendered lines cite, in order of first use."""
    seen: Dict[str, Dict[str, Any]] = {}
    for shot in shots:
        for c in shot.get("citations") or []:
            if c.get("found") and c.get("id") not in seen:
                seen[c["id"]] = c
    return list(seen.values())


def _end_card(shots: List[Dict[str, Any]], labels: Dict[str, str]):
    from PIL import Image, ImageDraw

    img = Image.new("RGB", (WIDTH, HEIGHT), NAVY)
    draw = ImageDraw.Draw(img)
    draw.text((140, 110), labels["sources"], font=_font(56, bold=True), fill=INK)
    sources, shown = cited_sources(shots), 12
    y, font = 220, _font(32)
    for c in sources[:shown]:
        if c.get("kind") == "claim":
            line = f"{labels['facts']}: {c.get('text') or c['id']}"
        else:
            line = f"{c.get('outlet') or c['id']} — {c.get('title') or ''}".rstrip(" —")
            if c.get("governance_type") == "state_controlled":
                line += f" ({labels['state']})"
        draw.text((140, y), _fit(line, font, 1640), font=font, fill=INK)
        y += 56
    if len(sources) > shown:
        draw.text((140, y + 10), labels["more"].format(n=len(sources) - shown), font=font, fill=MUTED)
    return img


def wav_seconds(data: bytes) -> float:
    with wave.open(io.BytesIO(data)) as wf:
        return wf.getnframes() / float(wf.getframerate())


def _frames(seconds: float) -> int:
    return max(1, math.ceil(seconds * FPS - 1e-6))


def plan_segments(
    package: Dict[str, Any],
    out_dir: Path,
    *,
    beat_audio: Optional[Dict[int, bytes]] = None,
    language: str = "en",
) -> List[Dict[str, Any]]:
    """Draw every image the video needs and return the segments in order, with frame-exact lengths."""
    shots = renderable_shots(package)
    if not shots:
        raise NothingToRender("Nothing to render: every line is blocked on a missing source or the script has no timed lines.")
    labels = LABELS.get(language, LABELS["en"])
    out_dir = Path(out_dir)

    def still(name: str, img) -> Path:
        path = out_dir / name
        img.save(path, format="PNG")
        return path

    segments = [{"kind": "title", "frames": _frames(TITLE_SECONDS), "background": still("title.png", _title_card(package, labels)), "zoom": False, "overlays": [], "captions": []}]
    for shot in shots:
        n = int(shot.get("shot_number") or 0)
        audio = (beat_audio or {}).get(n)
        frames = _frames(wav_seconds(audio) + PAUSE_SECONDS) if audio else _frames(float(shot["duration_seconds"]))
        bg, zoom = _background(shot, labels)
        credit = ((shot.get("media_asset") or {}).get("source_credit") or None) if zoom else None
        # Generated locator maps carry their own title (top left) and credit, so ours would cover them.
        own_chrome = bool(credit and credit.startswith(MAP_CREDIT))
        if own_chrome:
            credit = None
        chunks = caption_chunks(shot.get("narration") or "")
        # Captions follow the voice, not the pause after it.
        times = chunk_times(chunks, wav_seconds(audio) if audio else frames / FPS)
        overlays = []
        for i, (chunk, (start, end)) in enumerate(zip(chunks, times)):
            overlays.append((still(f"shot-{n:03d}-{i}.png", _overlay(shot, chunk, labels, credit, act_label=not own_chrome)), start, None if i == len(chunks) - 1 else end))
        segments.append({
            "kind": "shot", "shot_number": n, "frames": frames, "audio": audio,
            "background": still(f"shot-{n:03d}.png", bg), "zoom": zoom, "overlays": overlays,
            "captions": [(c, s, e) for c, (s, e) in zip(chunks, times) if c],
        })
    segments.append({"kind": "end", "frames": _frames(END_SECONDS), "background": still("end.png", _end_card(shots, labels)), "zoom": False, "overlays": [], "captions": []})
    return segments


def _run(cmd: List[str]) -> None:
    try:
        proc = subprocess.run(cmd, capture_output=True, text=True, timeout=900)
    except (OSError, subprocess.SubprocessError) as exc:
        raise RenderFailed(str(exc)) from exc
    if proc.returncode != 0:
        raise RenderFailed((proc.stderr or proc.stdout or "").strip()[-1200:] or f"ffmpeg exited with status {proc.returncode}.")


def _encode_segment(ffmpeg: str, seg: Dict[str, Any], out: Path) -> None:
    seconds = seg["frames"] / FPS
    cmd = [ffmpeg, "-y", "-hide_banner", "-loglevel", "error", "-loop", "1", "-framerate", str(FPS), "-i", str(seg["background"])]
    for path, _, _ in seg["overlays"]:
        # One frame, read once: overlay repeats an input's last frame, so looping would only re-decode the PNG.
        cmd += ["-i", str(path)]
    graph = (
        f"[0]scale=w='trunc({WIDTH}*(1+{ZOOM}*t/{seconds:.3f})/2)*2':h=-2:eval=frame,crop={WIDTH}:{HEIGHT}[b0]"
        if seg["zoom"] else "[0]null[b0]"
    )
    for i, (_, start, end) in enumerate(seg["overlays"]):
        when = f"gte(t,{start:.3f})" + (f"*lt(t,{end:.3f})" if end is not None else "")
        graph += f";[b{i}][{i + 1}]overlay=enable='{when}'[b{i + 1}]"
    graph += f";[b{len(seg['overlays'])}]format=yuv420p[v]"
    cmd += [
        "-filter_complex", graph, "-map", "[v]", "-frames:v", str(seg["frames"]), "-r", str(FPS),
        "-c:v", "libx264", "-preset", "veryfast", "-crf", "21", "-pix_fmt", "yuv420p", str(out),
    ]
    _run(cmd)


def narration_track(segments: List[Dict[str, Any]]) -> bytes:
    """One mono WAV the length of the video: each line's voice, padded with silence to its segment."""
    buf = io.BytesIO()
    with wave.open(buf, "wb") as out:
        out.setnchannels(1)
        out.setsampwidth(2)
        out.setframerate(SAMPLE_RATE)
        for seg in segments:
            want = seg["frames"] * SAMPLE_RATE // FPS
            pcm = b""
            if seg.get("audio"):
                with wave.open(io.BytesIO(seg["audio"])) as wf:
                    if (wf.getnchannels(), wf.getsampwidth(), wf.getframerate()) != (1, 2, SAMPLE_RATE):
                        raise RenderFailed("Narration audio is not 24 kHz mono 16-bit, so it cannot be joined.")
                    pcm = wf.readframes(want)
            out.writeframes(pcm + b"\x00\x00" * (want - len(pcm) // 2))
    return buf.getvalue()


def _clock(seconds: float) -> str:
    ms = int(round(seconds * 1000))
    return f"{ms // 3600000:02d}:{ms // 60000 % 60:02d}:{ms // 1000 % 60:02d},{ms % 1000:03d}"


def subtitles(segments: List[Dict[str, Any]]) -> str:
    """SRT matching the burned-in captions, for players and editors that want a separate track."""
    out, cursor, n = [], 0.0, 0
    for seg in segments:
        for text, start, end in seg["captions"]:
            n += 1
            out.append(f"{n}\n{_clock(cursor + start)} --> {_clock(cursor + end)}\n{text}\n")
        cursor += seg["frames"] / FPS
    return "\n".join(out)


def render_animatic(
    package: Dict[str, Any],
    *,
    beat_audio: Optional[Dict[int, bytes]] = None,
    language: str = "en",
) -> Dict[str, Any]:
    """Assemble the rough cut. ``beat_audio`` maps shot numbers to narration WAVs; without it the video is silent."""
    status = toolchain_status()
    if not status["available"]:
        raise RenderUnavailable(status["missing"])
    shots = renderable_shots(package)
    if not shots:
        raise NothingToRender("Nothing to render: every line is blocked on a missing source or the script has no timed lines.")
    texts = [package.get("title") or "", package.get("logline") or ""] + [s.get("narration") or "" for s in shots]
    if any(has_devanagari(t) for t in texts) and not status["hindi_text"]:
        raise RenderUnavailable(["FriBiDi (needed to draw Hindi text)"])

    with tempfile.TemporaryDirectory(prefix="gps-render-") as tmp:
        tmp_dir = Path(tmp)
        segments = plan_segments(package, tmp_dir, beat_audio=beat_audio, language=language)
        listing = []
        for i, seg in enumerate(segments):
            path = tmp_dir / f"seg-{i:03d}.mp4"
            _encode_segment(status["ffmpeg"], seg, path)
            listing.append("file '" + str(path).replace("'", "'\\''") + "'")
        (tmp_dir / "segments.txt").write_text("\n".join(listing) + "\n", encoding="utf-8")
        (tmp_dir / "narration.wav").write_bytes(narration_track(segments))
        (tmp_dir / "captions.srt").write_text(subtitles(segments), encoding="utf-8")
        total = sum(seg["frames"] for seg in segments) / FPS

        out = tmp_dir / "rough-cut.mp4"
        _run([
            status["ffmpeg"], "-y", "-hide_banner", "-loglevel", "error",
            "-f", "concat", "-safe", "0", "-i", str(tmp_dir / "segments.txt"),
            "-i", str(tmp_dir / "narration.wav"), "-i", str(tmp_dir / "captions.srt"),
            "-map", "0:v", "-map", "1:a", "-map", "2:s",
            "-c:v", "copy", "-c:a", "aac", "-b:a", "160k", "-c:s", "mov_text",
            "-metadata:s:s:0", f"language={'hin' if language == 'hi' else 'eng'}",
            "-t", f"{total:.3f}", "-movflags", "+faststart", str(out),
        ])
        video = out.read_bytes()

    return {
        "video": video,
        "duration_seconds": round(total, 3),
        "duration_timecode": format_runtime(total),
        "shots": len(shots),
        "narration_mode": "tts" if beat_audio else "silent",
        "width": WIDTH,
        "height": HEIGHT,
        "fps": FPS,
    }

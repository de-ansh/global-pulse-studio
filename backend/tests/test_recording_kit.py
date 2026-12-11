import io
import json
import shutil
import subprocess
import zipfile
from pathlib import Path

import pytest
from PIL import Image

from app.models.project import Script, MediaAsset
from app.services import recording_kit


def _package():
    first = {"shot_number": 1, "included_in_timeline": True, "narration": "A verified example.",
             "kind": "fact", "duration_seconds": 1.01, "citations": [{"id": "S1", "found": True, "url": "https://example.com/report"}]}
    second = {**first, "shot_number": 2, "narration": "This is the second line.", "duration_seconds": 1.441}
    content = {"acts": [{"beats": [{}, {}]}]}
    return {"title": "Test story", "shots": [first, second]}, content


def test_range_restarts_at_zero_and_uses_one_frame_plan():
    package, content = _package()
    plan = recording_kit.make_plan(package, content, 1, 2)
    assert [s["start"] for s in plan["scenes"]] == [0, 31]
    assert plan["pending"] == [1, 2]
    assert plan["credits_start"] == 75
    read, srt, desc = recording_kit._documents(plan, [1])
    assert "00:00:01.033–00:00:02.500 · Shot 2" in read
    assert "00:00:01,033 --> 00:00:02,500" in srt
    assert "https://example.com/report" in desc
    assert "title card used): 1" in read
    second_only = recording_kit.make_plan(package, content, 2, 2)
    assert second_only["scenes"][0]["start"] == 0
    assert second_only["scenes"][0]["shot"]["shot_number"] == 2


@pytest.mark.parametrize("problem", ["blocked", "no_citations", "contradicted", "unresolved_citation"])
def test_unresolved_selected_shots_are_not_silently_exported(problem):
    p, c = _package()
    second = p["shots"][1]
    if problem == "blocked":
        second["included_in_timeline"] = False
    if problem == "no_citations":
        second["citations"] = []
    if problem == "contradicted":
        c["acts"][0]["beats"][1]["support"] = {"verdict": "contradicted"}
    if problem == "unresolved_citation":
        second["citations"] = [{"id": "S9", "found": False}]
    with pytest.raises(recording_kit.KitError, match="shots before exporting: 2"):
        recording_kit.make_plan(p, c, 1, 2)
    assert len(recording_kit.make_plan(p, c, 1, 1)["scenes"]) == 1


def test_three_minute_limit_includes_credits():
    p, c = _package()
    p["shots"][0]["duration_seconds"] = 175
    assert recording_kit.make_plan(p, c, 1, 1)["total"] == 5400
    p["shots"][0]["duration_seconds"] = 175.01
    with pytest.raises(recording_kit.KitError, match="3 minutes"):
        recording_kit.make_plan(p, c, 1, 1)


async def _project(client, db_session, tmp_path):
    response = await client.post("/api/projects", json={"title": "Voiceover workflow"})
    assert response.status_code == 201
    pid = response.json()["id"]
    db_session.add(Script(id="test-short", project_id=pid, model="fixture", sources=[
        {"id": "S1", "kind": "article", "title": "Public example", "outlet": "Example", "url": "https://example.com/report"},
    ], content={"title": "Voiceover workflow", "acts": [{"title": "The story", "beats": [
        {"kind": "fact", "narration": "Read this line now.", "citations": ["S1"], "support": {"verdict": "supported"}},
        {"kind": "analysis", "narration": "Read the second line.", "citations": []},
    ]}]}))
    path = tmp_path / "asset.png"
    Image.new("RGB", (640, 480), "steelblue").save(path)
    db_session.add(MediaAsset(id="asset-1", project_id=pid, shot_number=1, filename="asset.png",
                              content_type="image/png", file_path=str(path), source_credit="Example image credit"))
    await db_session.commit()
    return f"/api/projects/{pid}/production-package/recording-kit"


@pytest.mark.asyncio
async def test_recording_kit_real_route_downloads_portrait_and_matching_cues(client, db_session, tmp_path):
    if not shutil.which("ffmpeg") or not shutil.which("ffprobe"):
        pytest.skip("ffmpeg and ffprobe are required for the render check")
    route = await _project(client, db_session, tmp_path)
    assert (await client.post(route + "?first_shot=2&last_shot=1")).status_code == 422
    result = await client.post(route)
    assert result.status_code == 200, result.text[:200]
    assert result.headers["content-type"] == "application/zip"
    assert result.headers["cache-control"] == "no-store"
    with zipfile.ZipFile(io.BytesIO(result.content)) as archive:
        assert set(archive.namelist()) == {"silent-short.mp4", "recording-script.txt", "caption-guide.srt", "youtube-description.txt"}
        assert "00:00:00.000–00:00:01.600 · Shot 1" in archive.read("recording-script.txt").decode()
        assert "Read the second line." in archive.read("recording-script.txt").decode()
        assert "00:00:01,600 -->" in archive.read("caption-guide.srt").decode()
        assert "Example image credit" in archive.read("youtube-description.txt").decode()
        assert "/asset.png" not in archive.read("youtube-description.txt").decode()
        video = tmp_path / "short.mp4"
        video.write_bytes(archive.read("silent-short.mp4"))
    result = subprocess.run(["ffprobe", "-v", "error", "-show_streams", "-show_format", "-of", "json", str(video)],
                            capture_output=True, text=True, check=True)
    probe = json.loads(result.stdout)
    assert [(s["codec_type"], s.get("width"), s.get("height")) for s in probe["streams"]] == [("video", 1080, 1920)]
    assert int(probe["streams"][0]["nb_frames"]) == 246
    assert float(probe["format"]["duration"]) == pytest.approx(8.2, abs=.034)


@pytest.mark.asyncio
async def test_recording_kit_respects_sign_in(client, db_session, tmp_path):
    route = await _project(client, db_session, tmp_path)
    client.cookies.clear()
    assert (await client.post(route)).status_code == 401

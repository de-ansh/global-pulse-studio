"""Editing script lines: checks reset, and nobody's work is silently overwritten."""
import pytest
import pytest_asyncio
from sqlalchemy import text

from app.models.project import Script
from app.services import scriptwriter, verifier
from app.services.narrative import generate_documentary_outline, generate_narrative_angles


def line(kind="fact", narration="Traffic fell.", citations=("S1",)):
    return {"kind": kind, "narration": narration, "citations": list(citations)}


@pytest_asyncio.fixture
async def script(client, db_session):
    pid = (await client.post("/api/projects", json={"title": "Edit me"})).json()["id"]
    content = {"title": "T", "logline": "L", "open_questions": [], "acts": [{"title": "Act I", "timecode": "0", "beats": [
        line(), line(narration="Costs rose."), line(kind="analysis", narration="Why it matters.", citations=()),
    ]}]}
    for beat in content["acts"][0]["beats"][:2]:
        beat["support"] = {"verdict": "supported", "explanation": "", "quotes": []}
    sources = [{"id": "S1", "kind": "article", "title": "t", "outlet": "o", "text": "Traffic fell. Costs rose."}]
    stats = scriptwriter.verify_script(content, sources, 15)
    db_session.add(Script(id="scr1", project_id=pid, content=content, sources=sources, model="m",
                          stats={**stats, "support": scriptwriter.support_summary(content)}))
    await db_session.commit()
    return pid


async def edit(client, pid, new, expected, act=0, n=0):
    return await client.patch(f"/api/projects/{pid}/script/lines/{act}/{n}", json={**new, "expected": expected})


@pytest.mark.asyncio
async def test_edit_resets_only_that_lines_check_and_readiness(client, script):
    ready = (await client.get(f"/api/projects/{script}/readiness")).json()
    assert ready["script_support_checked"] is True
    assert ready["has_script"] is True and ready["script_lines_open"] == 0

    res = await edit(client, script, line(narration="  Traffic fell sharply.  "), line())
    assert res.status_code == 200
    body = res.json()
    beats = body["content"]["acts"][0]["beats"]
    assert beats[0]["narration"] == "Traffic fell sharply." and "support" not in beats[0]
    assert beats[1]["support"]["verdict"] == "supported"
    assert body["stats"]["support"]["not_checked"] == 1 and body["stats"]["support"]["supported"] == 1
    assert body["stats"]["word_count"] == 8

    ready = (await client.get(f"/api/projects/{script}/readiness")).json()
    assert ready["script_lines_open"] == 1
    assert ready["script_support_checked"] is False  # the old pass must not cover new wording


@pytest.mark.asyncio
async def test_edit_conflicts_and_validation(client, script):
    assert (await edit(client, script, line(narration="Mine."), line())).status_code == 200
    assert (await edit(client, script, line(narration="Theirs."), line())).status_code == 409  # stale view
    assert (await client.get(f"/api/projects/{script}/script")).json()["content"]["acts"][0]["beats"][0]["narration"] == "Mine."
    now = line(narration="Mine.")
    assert (await edit(client, script, line(narration="   "), now)).status_code == 422
    assert (await edit(client, script, line(citations=["S9"]), now)).status_code == 422
    assert (await edit(client, script, line(kind="joke"), now)).status_code == 422
    assert (await edit(client, script, line(), now, n=99)).status_code == 409
    assert (await edit(client, script, line(), now, act=-1)).status_code == 409
    assert (await edit(client, "nope", line(), now)).status_code == 404
    uncited = (await edit(client, script, line(citations=[]), now)).json()
    assert uncited["content"]["acts"][0]["beats"][0]["issues"] == ["Factual beat with no valid citation"]


@pytest.mark.asyncio
async def test_simultaneous_saves_are_rejected_not_lost(client, script, monkeypatch):
    """Someone saves another line between our read and our write."""
    import app.routers.projects as projects
    commit = projects._commit_script

    async def racing_commit(db):
        with db.no_autoflush:
            await db.execute(text("UPDATE scripts SET version = version + 1"))
        await commit(db)

    monkeypatch.setattr(projects, "_commit_script", racing_commit)
    res = await edit(client, script, line(narration="Lost?"), line())
    assert res.status_code == 409


@pytest.mark.asyncio
async def test_edit_during_ai_check_survives(client, script, monkeypatch):
    async def slow_check(system, prompt, schema, **kw):
        assert (await edit(client, script, line(narration="Edited meanwhile."), line())).status_code == 200
        return {"results": [
            {"statement_id": f"L1.{i}", "verdict": "supported", "explanation": "", "quotes": [{"source_id": "S1", "quote": "Traffic fell. Costs rose."}]}
            for i in (1, 2)
        ]}, "m"

    monkeypatch.setattr(verifier.gemini, "generate_json", slow_check)
    body = (await client.post(f"/api/projects/{script}/script/check")).json()
    beats = body["content"]["acts"][0]["beats"]
    assert beats[0]["narration"] == "Edited meanwhile." and "support" not in beats[0]
    assert beats[1]["support"]["verdict"] in ("supported", "unverifiable")
    assert body["stats"]["support"]["not_checked"] == 1


@pytest.mark.parametrize("topic,actors,places", [
    ("Musk ordered slowdown? What we know", ["Russia", "Ukraine"], []),
    ("India and China talk", ["India", "China"], ["Galwan Valley"]),
    ("Budget", [], []),
])
def test_templates_do_not_embed_headline_or_assert_facts(topic, actors, places):
    angles = generate_narrative_angles(topic, actors, places, [])
    assert len({a.id for a in angles}) == len({a.title for a in angles}) == 4
    outline = generate_documentary_outline(topic, None, actors, places, 12)
    for a in angles:
        assert topic not in a.title and "None" not in a.title + a.premise
    hooks = " ".join(h["narration"] for h in outline["hook_variants"])
    assert "30%" not in hooks and "0400" not in hooks


@pytest.mark.parametrize("mins", [1, 12, 15, 35])
def test_act_times_are_continuous_and_fill_the_length(mins):
    acts = generate_documentary_outline("T", None, [], [], mins)["acts"]
    spans = [a["timecode"].split(" - ") for a in acts]
    assert spans[0][0] == "00:00" and spans[-1][1] == f"{mins:02d}:00"
    assert all(a[1] == b[0] for a, b in zip(spans, spans[1:]))
    assert spans == [sorted(s) for s in spans]
    assert acts[0]["target_timestamp"] == acts[0]["timecode"]


@pytest.mark.asyncio
async def test_history_records_who_replaced_what(client, script):
    for i in range(22):
        before = line() if i == 0 else line(narration=f"v{i - 1}")
        assert (await edit(client, script, line(narration=f"v{i}"), before)).status_code == 200
    history = (await client.get(f"/api/projects/{script}/script")).json()["content"]["acts"][0]["beats"][0]["history"]
    assert len(history) == 20 and history[-1]["narration"] == "v20" and "@" in history[-1]["by"]


@pytest.mark.asyncio
async def test_overview_counts_and_freshness(client, script):
    other = (await client.post("/api/projects", json={"title": "Newer"})).json()["id"]
    claim = (await client.post(f"/api/projects/{script}/claims", json={"text": "Traffic fell in May"})).json()
    res = await client.patch(f"/api/projects/{script}/claims/{claim['id']}", json={"status": "disputed"})
    assert "@" in res.json()["status_changed_by"]
    await edit(client, script, line(narration="New."), line())
    rows = (await client.get("/api/projects/overview")).json()
    assert [r["id"] for r in rows] == [script, other]  # editing moves a project to the top
    assert (rows[0]["total_claims"], rows[0]["disputed_claims"], rows[0]["unverified_claims"]) == (1, 1, 0)
    assert rows[0]["has_script"] and rows[0]["script_lines_open"] == 1
    assert not rows[1]["has_script"] and rows[1]["total_claims"] == 0

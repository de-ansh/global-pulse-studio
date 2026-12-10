"""Correction watch: cited reports that changed, gained a correction, or disappeared since the script was written."""
import httpx
import pytest
from httpx import AsyncClient

from app.models.project import Script
from app.services import watch

OLD = ("Officials said twelve people were killed in the strike on Tuesday morning. "
       "The ministry promised a full investigation into the incident within a week. Last bit cut off at the limi")


def test_compare_finds_removed_sentences_and_new_corrections():
    assert watch.compare(OLD, OLD.replace("Last bit cut off at the limi", "and more text added later on the page here."))["status"] == "unchanged"
    edited = watch.compare(OLD, "Officials said nine people were killed in the strike on Tuesday morning. The ministry promised a full investigation into the incident within a week.")
    assert edited["status"] == "changed" and edited["removed"] == ["Officials said twelve people were killed in the strike on Tuesday morning."]
    banner = "मूल अंग्रेजी लेख का निम्न अनुवाद AI द्वारा किया गया है और इसमें त्रुटि हो सकती है।\n"
    assert watch.compare(banner + OLD, OLD)["status"] == "unchanged"  # a banner in another script is not reporting
    corrected = watch.compare(OLD, OLD + "\nCorrection: an earlier version of this story misstated the day of the strike.")
    assert corrected["status"] == "changed" and corrected["correction"].startswith("Correction:")


FILLER = "Background paragraph about the region, its history and the people who live there, long enough to read. " * 3


def _page(body: str) -> str:
    # The page reader ignores pages with under 200 characters of article text, so pad with a neutral paragraph.
    return f"<html><body><article><p>{body}</p><p>{FILLER}</p></article></body></html>"


@pytest.mark.asyncio
async def test_watch_endpoint_stores_status_per_source(client: AsyncClient, db_session, monkeypatch):
    pid = (await client.post("/api/projects", json={"title": "Watch"})).json()["id"]
    sources = [
        {"id": "S1", "kind": "article", "url": "https://a.example/same", "text": OLD, "full_text": True},
        {"id": "S2", "kind": "article", "url": "https://a.example/edited", "text": OLD, "full_text": True},
        {"id": "S3", "kind": "article", "url": "https://a.example/gone", "text": OLD, "full_text": False},
        {"id": "S4", "kind": "article", "url": "https://a.example/summary", "text": "A short teaser that never matches.", "full_text": False},
        {"id": "C1", "kind": "claim", "text": "A fact"},
    ]
    db_session.add(Script(id="scr_w", project_id=pid, model="test", stats={}, sources=sources, content={"acts": []}))
    await db_session.commit()

    def handler(request: httpx.Request) -> httpx.Response:
        path = request.url.path
        if path == "/gone":
            return httpx.Response(404)
        if path == "/edited":
            return httpx.Response(200, html=_page("Officials said nine people were killed. The ministry promised a full investigation into the incident within a week."))
        return httpx.Response(200, html=_page(OLD if path == "/same" else "Completely different page text for this summary-only source here."))

    real = httpx.AsyncClient
    monkeypatch.setattr(watch, "web_client", lambda: real(transport=httpx.MockTransport(handler), follow_redirects=True))
    res = await client.post(f"/api/projects/{pid}/script/watch")
    assert res.status_code == 200
    status = {s["id"]: (s.get("watch") or {}).get("status") for s in res.json()["sources"]}
    assert status == {"S1": "unchanged", "S2": "changed", "S3": "gone", "S4": "unchanged", "C1": None}
    assert watch.changed_count(res.json()["sources"]) == 2

    other = (await client.post("/api/projects", json={"title": "No script"})).json()["id"]
    assert (await client.post(f"/api/projects/{other}/script/watch")).status_code == 404


def test_apply_drops_results_for_sources_whose_link_changed():
    now = [{"id": "S1", "url": "https://new.example"}, {"id": "S2", "url": "https://b.example"}]
    out = watch.apply(now, {"S1": {"status": "gone"}, "S2": {"status": "changed"}}, {"S1": "https://old.example", "S2": "https://b.example"})
    assert "watch" not in out[0] and out[1]["watch"] == {"status": "changed"}

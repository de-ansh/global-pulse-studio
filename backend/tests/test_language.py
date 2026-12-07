"""Projects can be written and voiced in Hindi; sources stay in their own language."""
import pytest
from sqlalchemy import create_engine, inspect, text

import app.models  # noqa: F401
from app.database import Base, upgrade_schema
from app.services import scriptwriter


@pytest.mark.asyncio
async def test_language_is_set_on_create_and_change(client):
    hi = (await client.post("/api/projects", json={"title": "Hormuz", "language": "hi"})).json()
    assert hi["language"] == "hi"
    assert (await client.post("/api/projects", json={"title": "Default"})).json()["language"] == "en"
    assert (await client.post("/api/projects", json={"title": "X", "language": "fr"})).status_code == 422
    changed = (await client.patch(f"/api/projects/{hi['id']}", json={"language": "en"})).json()
    assert changed["language"] == "en"
    assert (await client.get(f"/api/projects/{hi['id']}")).json()["language"] == "en"


def test_hindi_prompt_keeps_numbers_and_cues_checkable():
    sources = [{"id": "S1", "kind": "article", "outlet": "Reuters", "published_at": "2026-11-01", "title": "T", "text": "45 million"}]
    hindi = scriptwriter.build_prompt("Topic", None, 10, sources, [], language="hi")
    assert hindi.startswith("LANGUAGE: Write") and "digits 0-9" in hindi and "[NEEDS SOURCE]" in hindi
    assert "LANGUAGE" not in scriptwriter.build_prompt("Topic", None, 10, sources, [])


def test_old_databases_get_english_projects(tmp_path):
    engine = create_engine(f"sqlite:///{tmp_path / 'old.db'}")
    Base.metadata.create_all(engine)
    with engine.begin() as conn:
        conn.execute(text("ALTER TABLE projects DROP COLUMN language"))
        conn.execute(text("INSERT INTO projects (id, title, working_slug, target_duration_mins, status, created_at, updated_at) "
                          "VALUES ('old', 'Old', 'old', 15, 'concept', '2026-01-01', '2026-01-01')"))
        upgrade_schema(conn)
    assert "language" in {c["name"] for c in inspect(engine).get_columns("projects")}
    with engine.connect() as conn:
        assert conn.execute(text("SELECT language FROM projects")).scalar() == "en"

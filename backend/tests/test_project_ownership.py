"""Projects are shared, but only the creator or an admin can delete one."""
import pytest
from sqlalchemy import create_engine, inspect, text

import app.models  # noqa: F401  (registers every table on Base.metadata)
from app import auth
from app.config import settings
from app.database import Base, upgrade_schema
from app.models.project import Project


@pytest.fixture
def sign_in(client, monkeypatch):
    monkeypatch.setattr(settings, "AUTH_ALLOWED_EMAILS", ["editor@example.com", "mate@example.com", "boss@example.com"])
    monkeypatch.setattr(settings, "ADMIN_EMAILS", ["Boss@Example.com"])

    def switch(email):
        client.cookies.clear()
        client.cookies.set(auth.SESSION_COOKIE, auth.sign({"email": email}, 60))
    return switch


@pytest.mark.asyncio
async def test_teammate_can_edit_but_not_delete(client, sign_in):
    sign_in("editor@example.com")
    created = (await client.post("/api/projects", json={"title": "Hormuz", "owner_email": "mate@example.com"})).json()
    assert created["owner_email"] == "editor@example.com"  # never taken from the request body
    url = f"/api/projects/{created['id']}"

    sign_in("mate@example.com")
    assert [p["id"] for p in (await client.get("/api/projects")).json()] == [created["id"]]
    edited = (await client.patch(url, json={"title": "Edited", "owner_email": "mate@example.com"})).json()
    assert (edited["title"], edited["owner_email"]) == ("Edited", "editor@example.com")
    assert (await client.delete(url)).status_code == 403
    assert (await client.get(url)).status_code == 200

    sign_in("editor@example.com")
    assert (await client.delete(url)).status_code == 204


@pytest.mark.asyncio
async def test_admin_deletes_any_project_including_ownerless(client, db_session, sign_in):
    sign_in("editor@example.com")
    owned = (await client.post("/api/projects", json={"title": "Owned"})).json()["id"]
    db_session.add(Project(id="old", title="Old", working_slug="old"))
    await db_session.commit()
    assert (await client.delete("/api/projects/old")).status_code == 403

    sign_in("boss@example.com")
    assert (await client.get("/api/auth/me")).json()["is_admin"] is True
    for pid in (owned, "old"):
        assert (await client.delete(f"/api/projects/{pid}")).status_code == 204


def test_existing_projects_survive_the_new_column(tmp_path):
    engine = create_engine(f"sqlite:///{tmp_path / 'old.db'}")
    Base.metadata.create_all(engine)
    with engine.begin() as conn:
        conn.execute(text("ALTER TABLE projects DROP COLUMN owner_email"))
        conn.execute(text("INSERT INTO projects (id, title, working_slug, target_duration_mins, status, created_at, updated_at) "
                          "VALUES ('old', 'Old', 'old', 15, 'concept', '2026-01-01', '2026-01-01')"))
        upgrade_schema(conn)
    assert "owner_email" in {c["name"] for c in inspect(engine).get_columns("projects")}
    with engine.connect() as conn:
        assert conn.execute(text("SELECT id, owner_email FROM projects")).all() == [("old", None)]

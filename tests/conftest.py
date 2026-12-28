import os

import pytest
from fastapi.testclient import TestClient

from tally.app import create_app
from tally.db import Base, make_engine

SECRET = "test-secret-at-least-32-chars-long!!"


@pytest.fixture
def client():
    # Set TALLY_TEST_DATABASE_URL to run the whole suite against Postgres.
    url = os.environ.get("TALLY_TEST_DATABASE_URL", "sqlite://")
    if not url.startswith("sqlite"):
        cleaner = make_engine(url)
        Base.metadata.drop_all(cleaner)
        cleaner.dispose()
    app = create_app(url, SECRET)
    yield TestClient(app)
    app.state.engine.dispose()  # otherwise a Postgres run runs out of connections


@pytest.fixture
def make_user(client):
    """Register a user and return auth headers for them."""
    def _make(email="swaraj@tally.dev", password="password123"):
        r = client.post("/auth/register", json={"email": email, "password": password})
        assert r.status_code == 201, r.text
        client.cookies.clear()  # tests choose who they are with an explicit header
        return {"Authorization": f"Bearer {r.json()['token']}"}
    return _make


@pytest.fixture
def auth(make_user):
    return make_user()

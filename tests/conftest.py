import pytest
from fastapi.testclient import TestClient

from tally.app import create_app

SECRET = "test-secret-at-least-32-chars-long!!"


@pytest.fixture
def client():
    return TestClient(create_app("sqlite://", SECRET))


@pytest.fixture
def make_user(client):
    """Register a user and return auth headers for them."""
    def _make(email="swaraj@tally.dev", password="password123"):
        r = client.post("/auth/register", json={"email": email, "password": password})
        assert r.status_code == 201, r.text
        return {"Authorization": f"Bearer {r.json()['token']}"}
    return _make


@pytest.fixture
def auth(make_user):
    return make_user()

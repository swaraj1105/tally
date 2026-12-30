import pytest
from fastapi.testclient import TestClient

from tally.app import create_app


@pytest.fixture
def client():
    with TestClient(create_app("sqlite://", "s" * 40)) as c:
        c.post("/auth/register", json={"email": "a@example.com", "password": "password123"})
        yield c


def test_restore_puts_back_the_same_entry(client):
    [old] = client.post("/entries/items", json={"note": "uber 250 on 3rd", "today": "2026-12-30"}).json()
    client.delete(f"/entries/{old['id']}")
    r = client.post("/entries/restore", json=old)
    assert r.status_code == 201
    assert {**r.json(), "id": 0} == {**old, "id": 0}
    assert len(client.get("/entries").json()) == 1


@pytest.mark.parametrize("change", [{"category": "Nope"}, {"amount": -5}, {"amount": 10**12}, {"merchant": ""}])
def test_restore_rejects_bad_values(client, change):
    body = {"day": "2026-12-30", "raw": "chai 20", "merchant": "Chai", "amount": 20, "category": "Food"} | change
    assert client.post("/entries/restore", json=body).status_code in (404, 422)


def test_restore_needs_a_session():
    with TestClient(create_app("sqlite://", "s" * 40)) as c:
        body = {"day": "2026-12-30", "raw": "chai 20", "merchant": "Chai", "amount": 20, "category": "Food"}
        assert c.post("/entries/restore", json=body).status_code == 401

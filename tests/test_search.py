import pytest


def add(client, auth, note, day):
    r = client.post("/entries/items", json={"note": note, "day": day, "today": "2026-12-30"}, headers=auth)
    assert r.status_code == 201


def search(client, auth, q):
    r = client.get("/entries", params={"q": q}, headers=auth)
    assert r.status_code == 200
    return [(e["merchant"], e["amount"]) for e in r.json()]


@pytest.fixture
def seeded(client, auth):
    add(client, auth, "swiggy 486 dinner", "2025-11-02")
    add(client, auth, "uber 312 office", "2026-03-15")
    add(client, auth, "swiggy 290 lunch", "2026-12-20")
    add(client, auth, "rent 14,000", "2026-12-01")
    return auth


@pytest.mark.parametrize("q, found", [
    ("swiggy", [("Swiggy", 290), ("Swiggy", 486)]),  # every month and year, newest first
    ("SWIG", [("Swiggy", 290), ("Swiggy", 486)]),
    ("office", [("Uber", 312)]),
    ("transport", [("Uber", 312)]),
    ("486", [("Swiggy", 486)]),
    ("₹14,000", [("Rent", 14000)]),
    ("swiggy lunch", [("Swiggy", 290)]),  # every word has to match
    ("nothing here", []),
    ("%", []),
    ("_", []),
    ("²", []),
])
def test_search(client, seeded, q, found):
    assert search(client, seeded, q) == found


def test_search_only_sees_your_own_entries(client, seeded, make_user):
    assert search(client, make_user("other@tally.dev"), "swiggy") == []


def test_search_returns_the_newest_hundred(client, auth):
    for n in range(11):
        add(client, auth, ", ".join(["chai 20"] * 10), f"2026-12-{n + 1:02d}")
    assert len(search(client, auth, "chai")) == 100
    assert len(client.get("/entries", headers=auth).json()) == 110  # the plain list is not cut short


def test_search_needs_a_session(client):
    assert client.get("/entries", params={"q": "chai"}).status_code == 401

from datetime import date

import pytest

from tally.parser import parse_many

TODAY = date(2026, 12, 28)


def read(note, **kw):
    return [(p.merchant, p.amount, p.day.isoformat()) for p in parse_many(note, today=TODAY, **kw)]


@pytest.mark.parametrize("note, expected", [
    ("chai 20, samosa 30", [("Chai", 20, "2026-12-28"), ("Samosa", 30, "2026-12-28")]),
    ("chai 20,samosa 30", [("Chai", 20, "2026-12-28"), ("Samosa", 30, "2026-12-28")]),
    ("chai 20 samosa 30", [("Chai", 20, "2026-12-28"), ("Samosa", 30, "2026-12-28")]),
    ("coffee 50 + cab 200", [("Coffee", 50, "2026-12-28"), ("Cab", 200, "2026-12-28")]),
    ("coffee 50; cab 200", [("Coffee", 50, "2026-12-28"), ("Cab", 200, "2026-12-28")]),
    ("coffee 50\ncab 200", [("Coffee", 50, "2026-12-28"), ("Cab", 200, "2026-12-28")]),
    ("rent 1,200 and uber 250", [("Rent", 1200, "2026-12-28"), ("Uber", 250, "2026-12-28")]),
    # one date names every item that has none of its own
    ("chai 20, samosa 30 yesterday", [("Chai", 20, "2026-12-27"), ("Samosa", 30, "2026-12-27")]),
    ("chai 20, samosa 30, yesterday", [("Chai", 20, "2026-12-27"), ("Samosa", 30, "2026-12-27")]),
    ("chai 20 yesterday, samosa 30 today", [("Chai", 20, "2026-12-27"), ("Samosa", 30, "2026-12-28")]),
])
def test_several_items(note, expected):
    assert read(note) == expected


@pytest.mark.parametrize("note, expected", [
    ("swiggy 486 dinner yesterday", [("Swiggy", 486, "2026-12-27")]),
    ("dinner and drinks 500", [("Dinner", 500, "2026-12-28")]),
    ("chai 20 and samosa", [("Chai", 20, "2026-12-28")]),
    ("rent 1,200", [("Rent", 1200, "2026-12-28")]),
    ("uber 250 on 12 dec", [("Uber", 250, "2026-12-12")]),
])
def test_one_item_stays_one(note, expected):
    assert read(note) == expected


@pytest.mark.parametrize("note", ["", "   ", "hello", "chai and samosa", "yesterday"])
def test_no_amount_gives_nothing(note):
    assert read(note) == []


def test_default_day_applies_when_no_date_is_named():
    assert read("chai 20, samosa 30", default_day=date(2026, 12, 20)) == [
        ("Chai", 20, "2026-12-20"), ("Samosa", 30, "2026-12-20"),
    ]


def test_at_most_ten_items():
    assert len(read(", ".join(f"{c} {i + 10}" for i, c in enumerate("abcdefghijklmno")))) == 10


def test_api_previews_and_saves_all_items(client, auth):
    body = {"note": "chai 20, uber 250 yesterday", "today": "2026-12-28"}
    preview = client.post("/parse/items", json=body, headers=auth).json()
    assert [(p["merchant"], p["amount"], p["day"]) for p in preview] == [
        ("Chai", 20, "2026-12-27"), ("Uber", 250, "2026-12-27"),
    ]
    r = client.post("/entries/items", json=body, headers=auth)
    assert r.status_code == 201
    assert [e["amount"] for e in r.json()] == [20, 250]
    assert len(client.get("/entries", headers=auth).json()) == 2


def test_api_saves_nothing_without_an_amount(client, auth):
    r = client.post("/entries/items", json={"note": "chai and samosa"}, headers=auth)
    assert r.status_code == 422
    assert client.get("/entries", headers=auth).json() == []
    assert client.post("/parse/items", json={"note": "chai"}, headers=auth).json() == []


def test_api_items_need_sign_in(client):
    assert client.post("/entries/items", json={"note": "chai 20"}).status_code == 401
    assert client.post("/parse/items", json={"note": "chai 20"}).status_code == 401


def test_single_endpoints_still_work(client, auth):
    r = client.post("/entries", json={"note": "chai 20, samosa 30"}, headers=auth)
    assert r.status_code == 201 and r.json()["amount"] == 20

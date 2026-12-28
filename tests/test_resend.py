import sqlite3
from datetime import date

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from tally.app import create_app
from tally.db import Entry, make_engine

from conftest import SECRET

NOTE = {"note": "chai 20, samosa 30", "today": "2026-12-28"}


def send(client, auth, cid, **extra):
    return client.post("/entries/items", json={**NOTE, "client_id": cid, **extra}, headers=auth)


def count(client, auth):
    return len(client.get("/entries", headers=auth).json())


def test_sending_the_same_note_twice_saves_it_once(client, auth):
    first = send(client, auth, "note-0001").json()
    again = send(client, auth, "note-0001")
    assert again.status_code == 201
    assert [e["id"] for e in again.json()] == [e["id"] for e in first]
    assert count(client, auth) == 2  # chai and samosa, once


def test_a_resend_ignores_changed_words(client, auth):
    send(client, auth, "note-0002")
    r = send(client, auth, "note-0002", note="something else 999")
    assert [e["amount"] for e in r.json()] == [20, 30]
    assert count(client, auth) == 2


def test_different_notes_are_both_saved(client, auth):
    send(client, auth, "note-0003")
    send(client, auth, "note-0004")
    assert count(client, auth) == 4


def test_without_an_id_nothing_is_merged(client, auth):
    client.post("/entries/items", json=NOTE, headers=auth)
    client.post("/entries/items", json=NOTE, headers=auth)
    assert count(client, auth) == 4


def test_another_user_can_use_the_same_id(client, make_user):
    a, b = make_user("a@tally.dev"), make_user("b@tally.dev")
    send(client, a, "note-0005")
    send(client, b, "note-0005")
    assert count(client, a) == 2 and count(client, b) == 2


@pytest.mark.parametrize("cid", ["short", "has space 123", "100%-sure-id", "under_score1", "x" * 65])
def test_odd_ids_are_refused(client, auth, cid):
    assert send(client, auth, cid).status_code == 422


def test_the_database_itself_refuses_a_second_copy(tmp_path):
    url = f"sqlite:///{tmp_path / 'one.db'}"
    client = TestClient(create_app(url, SECRET))
    token = client.post("/auth/register", json={"email": "u@tally.dev", "password": "password123"}).json()["token"]
    auth = {"Authorization": f"Bearer {token}"}
    send(client, auth, "note-0006")
    with Session(make_engine(url)) as db, pytest.raises(IntegrityError):
        db.add(Entry(user_id=1, day=date(2026, 12, 28), raw="x", merchant="X", amount=1,
                     category="Other", client_id="note-0006:0"))
        db.commit()


def test_an_older_database_is_upgraded_in_place(tmp_path):
    path = tmp_path / "old.db"
    con = sqlite3.connect(path)
    con.executescript("""
        CREATE TABLE users (id INTEGER PRIMARY KEY, email VARCHAR(254) UNIQUE, password_hash VARCHAR(300), created_at DATETIME);
        CREATE TABLE entries (id INTEGER PRIMARY KEY, user_id INTEGER, day DATE, raw VARCHAR(500),
            merchant VARCHAR(100), amount INTEGER, category VARCHAR(20), note VARCHAR(500), created_at DATETIME);
        INSERT INTO users VALUES (1, 'old@tally.dev', 'x', '2026-01-01');
        INSERT INTO entries VALUES (1, 1, '2026-12-01', 'rent 14000', 'Rent', 14000, 'Bills', '', '2026-12-01');
    """)
    con.commit(); con.close()

    url = f"sqlite:///{path}"
    for _ in range(2):  # starting again must be harmless
        client = TestClient(create_app(url, SECRET))
    engine = make_engine(url)
    with Session(engine) as db:
        old = db.get(Entry, 1)
        assert (old.amount, old.client_id) == (14000, None)

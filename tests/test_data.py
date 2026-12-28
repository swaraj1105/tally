import csv
import io

from tally.security import make_token


def add(client, auth, note):
    return client.post("/entries", json={"note": note, "today": "2026-12-27"}, headers=auth)


def rows(client, auth):
    r = client.get("/export.csv", headers=auth)
    return r, list(csv.reader(io.StringIO(r.text)))


# ---------- export ----------
def test_export_has_every_entry_oldest_first(client, auth):
    add(client, auth, "uber 312")
    add(client, auth, "swiggy 486 dinner yesterday")
    r, table = rows(client, auth)
    assert r.headers["content-type"].startswith("text/csv")
    assert 'attachment; filename="tally-' in r.headers["content-disposition"]
    assert table[0] == ["date", "merchant", "amount", "category", "note", "typed"]
    assert table[1][:5] == ["2026-12-26", "Swiggy", "486", "Food", "dinner"]
    assert table[2][:4] == ["2026-12-27", "Uber", "312", "Transport"]


def test_export_is_only_your_own_data(client, make_user):
    alice, bob = make_user("alice@tally.dev"), make_user("bob@tally.dev")
    add(client, alice, "uber 312")
    _, table = rows(client, bob)
    assert len(table) == 1  # header only


def test_export_needs_sign_in(client):
    assert client.get("/export.csv").status_code == 401


def test_export_neutralises_formulas(client, auth):
    add(client, auth, "=SUM(A1) 50")
    add(client, auth, "-cmd 60")
    _, table = rows(client, auth)
    for row in table[1:]:
        assert not row[5].startswith(("=", "@", "+", "-"))      # what was typed
    assert any(row[1] == "'-cmd" for row in table[1:])          # a merchant that starts with "-"
    assert any(row[5] == "'=SUM(A1) 50" for row in table[1:])


def test_export_of_an_empty_account(client, auth):
    _, table = rows(client, auth)
    assert table == [["date", "merchant", "amount", "category", "note", "typed"]]


# ---------- delete account ----------
def test_delete_account_removes_everything(client, make_user):
    alice = make_user("alice@tally.dev")
    bob = make_user("bob@tally.dev")
    e = add(client, alice, "kirana 220").json()
    client.patch(f"/entries/{e['id']}", json={"category": "Food"}, headers=alice)
    add(client, bob, "tea 40")

    r = client.post("/auth/delete", json={"password": "password123"}, headers=alice)
    assert r.status_code == 204
    assert client.get("/me", headers=alice).status_code == 401
    assert client.post("/auth/login", json={"email": "alice@tally.dev", "password": "password123"}).status_code == 401
    # bob is untouched
    assert len(client.get("/entries", headers=bob).json()) == 1
    # the email can be used again, and starts empty
    again = client.post("/auth/register", json={"email": "alice@tally.dev", "password": "password123"})
    assert again.status_code == 201
    headers = {"Authorization": f"Bearer {again.json()['token']}"}
    assert client.get("/entries", headers=headers).json() == []
    assert client.get("/rules", headers=headers).json() == []


def test_delete_account_needs_the_right_password(client, auth):
    add(client, auth, "tea 40")
    r = client.post("/auth/delete", json={"password": "not-it"}, headers=auth)
    assert r.status_code == 403
    assert len(client.get("/entries", headers=auth).json()) == 1


def test_delete_account_guessing_is_limited(client, auth):
    for _ in range(5):
        assert client.post("/auth/delete", json={"password": "guess"}, headers=auth).status_code == 403
    assert client.post("/auth/delete", json={"password": "password123"}, headers=auth).status_code == 429


def test_delete_account_needs_sign_in(client):
    assert client.post("/auth/delete", json={"password": "x"}).status_code == 401

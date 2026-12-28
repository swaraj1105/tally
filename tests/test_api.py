import pytest
from fastapi.testclient import TestClient

from tally.app import create_app
from tally.security import make_token, read_token

TODAY = "2026-12-27"


def add(client, auth, note, **extra):
    return client.post("/entries", json={"note": note, "today": TODAY, **extra}, headers=auth)


# ---------- auth ----------
def test_register_login_me(client):
    r = client.post("/auth/register", json={"email": "A@Tally.dev", "password": "password123"})
    assert r.status_code == 201
    r = client.post("/auth/login", json={"email": "a@tally.dev", "password": "password123"})
    assert r.status_code == 200
    me = client.get("/me", headers={"Authorization": f"Bearer {r.json()['token']}"})
    assert me.json()["email"] == "a@tally.dev"


def test_duplicate_email_is_rejected_case_insensitively(client, make_user):
    make_user("a@tally.dev")
    r = client.post("/auth/register", json={"email": "A@TALLY.dev", "password": "password123"})
    assert r.status_code == 409


def test_short_password_and_bad_email_are_rejected(client):
    assert client.post("/auth/register", json={"email": "a@tally.dev", "password": "short"}).status_code == 422
    assert client.post("/auth/register", json={"email": "nope", "password": "password123"}).status_code == 422


def test_wrong_password_and_unknown_email_look_the_same(client, make_user):
    make_user("a@tally.dev")
    wrong = client.post("/auth/login", json={"email": "a@tally.dev", "password": "not-the-one"})
    unknown = client.post("/auth/login", json={"email": "b@tally.dev", "password": "password123"})
    assert wrong.status_code == unknown.status_code == 401
    assert wrong.json() == unknown.json()


def test_passwords_are_stored_hashed(tmp_path):
    import sqlite3
    db = tmp_path / "t.db"
    c = TestClient(create_app(f"sqlite:///{db}", "test-secret-at-least-32-chars-long!!"))
    c.post("/auth/register", json={"email": "a@tally.dev", "password": "password123"})
    stored = sqlite3.connect(db).execute("select password_hash from users").fetchone()[0]
    assert stored.startswith("scrypt$") and "password123" not in stored


@pytest.mark.parametrize("headers", [{}, {"Authorization": "Bearer nonsense"}, {"Authorization": "Basic abc"}])
def test_protected_routes_need_a_valid_token(client, headers):
    for method, url in [("get", "/me"), ("get", "/entries"), ("get", "/rules"), ("get", "/months/2026-12")]:
        assert getattr(client, method)(url, headers=headers).status_code == 401


def test_token_signed_with_another_secret_is_rejected(client):
    forged = make_token(1, "some-other-secret-value-1234567890-xyz")
    assert client.get("/me", headers={"Authorization": f"Bearer {forged}"}).status_code == 401
    assert read_token(forged, "test-secret-at-least-32-chars-long!!") is None


def test_token_for_deleted_user_is_rejected(client):
    token = make_token(999, "test-secret-at-least-32-chars-long!!")
    assert client.get("/me", headers={"Authorization": f"Bearer {token}"}).status_code == 401


def test_app_refuses_to_start_without_a_secret(monkeypatch):
    monkeypatch.delenv("TALLY_SECRET", raising=False)
    with pytest.raises(RuntimeError):
        create_app("sqlite://")
    with pytest.raises(RuntimeError):
        create_app("sqlite://", "short")


# ---------- entries ----------
def test_add_entry_parses_the_note(client, auth):
    r = add(client, auth, "swiggy 486 dinner yesterday")
    assert r.status_code == 201
    e = r.json()
    assert (e["amount"], e["merchant"], e["category"], e["day"], e["note"]) == (
        486, "Swiggy", "Food", "2026-12-26", "dinner")


def test_selected_day_is_the_default_date(client, auth):
    assert add(client, auth, "tea 40", day="2026-12-24").json()["day"] == "2026-12-24"
    # but a date written in the note wins
    assert add(client, auth, "tea 40 yesterday", day="2026-12-24").json()["day"] == "2026-12-26"


def test_note_without_amount_is_a_clear_422(client, auth):
    r = add(client, auth, "just chai")
    assert r.status_code == 422
    assert "amount" in r.json()["detail"]


def test_empty_note_is_rejected(client, auth):
    assert add(client, auth, "").status_code == 422


def test_list_filters(client, auth):
    add(client, auth, "tea 40")
    add(client, auth, "uber 312")
    add(client, auth, "uber 100 yesterday")
    add(client, auth, "tea 20 3 nov")
    assert len(client.get("/entries", headers=auth).json()) == 4
    assert len(client.get("/entries?month=2026-12", headers=auth).json()) == 3
    assert len(client.get("/entries?month=2026-11", headers=auth).json()) == 1
    assert len(client.get("/entries?day=2026-12-27", headers=auth).json()) == 2
    assert len(client.get("/entries?month=2026-12&category=Transport", headers=auth).json()) == 2


def test_list_is_newest_first(client, auth):
    add(client, auth, "tea 40 yesterday")
    add(client, auth, "uber 312")
    assert [e["merchant"] for e in client.get("/entries", headers=auth).json()] == ["Uber", "Tea"]


def test_bad_month_and_category_filters_are_422(client, auth):
    assert client.get("/entries?month=2026-13", headers=auth).status_code == 422
    assert client.get("/entries?category=Nope", headers=auth).status_code == 422


def test_delete_entry(client, auth):
    eid = add(client, auth, "tea 40").json()["id"]
    assert client.delete(f"/entries/{eid}", headers=auth).status_code == 204
    assert client.get("/entries", headers=auth).json() == []
    assert client.delete(f"/entries/{eid}", headers=auth).status_code == 404


# ---------- learning ----------
def test_correcting_a_category_teaches_the_merchant(client, auth):
    first = add(client, auth, "kirana 220").json()
    assert first["category"] == "Other"
    r = client.patch(f"/entries/{first['id']}", json={"category": "Food"}, headers=auth)
    assert r.json()["category"] == "Food"
    # new notes use the rule
    assert add(client, auth, "kirana 90").json()["category"] == "Food"
    assert client.get("/rules", headers=auth).json() == [{"merchant": "kirana", "category": "Food"}]


def test_correction_recategorises_earlier_entries_of_that_merchant(client, auth):
    a = add(client, auth, "kirana 220").json()
    b = add(client, auth, "kirana 80 yesterday").json()
    add(client, auth, "uber 100")
    client.patch(f"/entries/{a['id']}", json={"category": "Food"}, headers=auth)
    cats = {e["id"]: e["category"] for e in client.get("/entries", headers=auth).json()}
    assert cats[b["id"]] == "Food"
    assert sorted(cats.values()) == ["Food", "Food", "Transport"]


def test_correcting_twice_updates_the_same_rule(client, auth):
    e = add(client, auth, "amazon 500").json()
    client.patch(f"/entries/{e['id']}", json={"category": "Food"}, headers=auth)
    client.patch(f"/entries/{e['id']}", json={"category": "Bills"}, headers=auth)
    assert client.get("/rules", headers=auth).json() == [{"merchant": "amazon", "category": "Bills"}]


def test_invalid_category_is_rejected(client, auth):
    e = add(client, auth, "tea 40").json()
    assert client.patch(f"/entries/{e['id']}", json={"category": "Fun"}, headers=auth).status_code == 422


def test_delete_rule_restores_the_built_in_category(client, auth):
    e = add(client, auth, "amazon 500").json()
    client.patch(f"/entries/{e['id']}", json={"category": "Food"}, headers=auth)
    assert client.delete("/rules/amazon", headers=auth).status_code == 204
    assert add(client, auth, "amazon 10").json()["category"] == "Shopping"
    assert client.delete("/rules/amazon", headers=auth).status_code == 404


# ---------- month summary ----------
def test_month_summary(client, auth):
    for note in ["tea 40", "uber 312", "swiggy 486 dinner", "auto 48", "swiggy 520 yesterday"]:
        add(client, auth, note)
    m = client.get("/months/2026-12?today=2026-12-27", headers=auth).json()
    assert m["total"] == 1406
    assert m["entry_count"] == 5
    assert m["category_totals"] == {
        "Food": 1046, "Groceries": 0, "Transport": 360, "Bills": 0,
        "Shopping": 0, "Health": 0, "Entertainment": 0, "Other": 0,
    }
    assert m["daily_totals"] == {"2026-12-26": 520, "2026-12-27": 886}
    assert m["daily_avg"] == 52  # 1406 / 27 days so far


def test_empty_month_has_zeroes(client, auth):
    m = client.get("/months/2026-11", headers=auth).json()
    assert (m["total"], m["entry_count"], m["daily_avg"], m["daily_totals"]) == (0, 0, 0, {})
    assert set(m["category_totals"]) == {
        "Food", "Groceries", "Transport", "Bills", "Shopping", "Health", "Entertainment", "Other",
    }


def test_past_month_averages_over_the_whole_month(client, auth):
    add(client, auth, "rent 3000 5 nov")
    m = client.get("/months/2026-11?today=2026-12-27", headers=auth).json()
    assert m["daily_avg"] == 100  # 3000 / 30


def test_bad_month_is_422(client, auth):
    assert client.get("/months/2026-1", headers=auth).status_code == 422
    assert client.get("/months/2026-00", headers=auth).status_code == 422


# ---------- users cannot see each other ----------
def test_users_are_isolated(client, make_user):
    alice = make_user("alice@tally.dev")
    bob = make_user("bob@tally.dev")
    e = add(client, alice, "kirana 220").json()
    client.patch(f"/entries/{e['id']}", json={"category": "Food"}, headers=alice)

    assert client.get("/entries", headers=bob).json() == []
    assert client.get("/rules", headers=bob).json() == []
    assert client.get("/months/2026-12", headers=bob).json()["total"] == 0
    # bob cannot touch alice's entry, and gets the same 404 as for a missing one
    assert client.delete(f"/entries/{e['id']}", headers=bob).status_code == 404
    assert client.patch(f"/entries/{e['id']}", json={"category": "Bills"}, headers=bob).status_code == 404
    assert client.delete("/rules/kirana", headers=bob).status_code == 404
    # alice's rule does not change how bob's notes are read
    assert add(client, bob, "kirana 50").json()["category"] == "Other"
    # and alice's data is intact
    assert len(client.get("/entries", headers=alice).json()) == 1
    assert client.get("/rules", headers=alice).json()[0]["category"] == "Food"


# ---------- preview ----------
def test_parse_previews_without_saving(client, auth):
    r = client.post("/parse", json={"note": "uber 312 yesterday", "today": TODAY}, headers=auth)
    assert r.status_code == 200
    assert r.json() == {"amount": 312, "day": "2026-12-26", "merchant": "Uber",
                        "category": "Transport", "note": "", "confidence": "dict"}
    assert client.get("/entries", headers=auth).json() == []


def test_parse_uses_the_users_rules_and_returns_null_without_amount(client, auth):
    e = add(client, auth, "kirana 220").json()
    client.patch(f"/entries/{e['id']}", json={"category": "Food"}, headers=auth)
    r = client.post("/parse", json={"note": "kirana 10", "today": TODAY}, headers=auth)
    assert (r.json()["category"], r.json()["confidence"]) == ("Food", "learned")
    assert client.post("/parse", json={"note": "kirana"}, headers=auth).json() is None


def test_parse_needs_sign_in(client):
    assert client.post("/parse", json={"note": "tea 40"}).status_code == 401


# ---------- insights ----------
def seed(client, auth):
    for note in ["swiggy 486 dinner", "swiggy 520 yesterday", "uber 312", "rent 2640 1st",
                 "biryani 1120 yesterday", "swiggy 410 24th", "tea 40 3 nov", "swiggy 100 4 nov"]:
        assert add(client, auth, note).status_code == 201


def test_insights(client, auth):
    seed(client, auth)
    r = client.get("/months/2026-12/insights?today=2026-12-27", headers=auth).json()
    assert r["total"] == 486 + 520 + 312 + 2640 + 1120 + 410
    # Bills (rent 2640) and Food (2536) are close; Bills is bigger
    assert r["top_category"]["name"] == "Bills"
    assert r["top_category"]["amount"] == 2640
    assert r["top_category"]["percent"] == round(2640 * 100 / r["total"])
    assert r["top_category"]["change_percent"] is None  # no Bills in November
    assert r["top_merchant"] == {"name": "Rent", "count": 1, "amount": 2640}  # by amount spent
    assert r["heaviest_day"] == {"day": "2026-12-01", "amount": 2640}
    # spending on 1, 24, 26, 27 -> 4 of 27 days
    assert (r["days_counted"], r["no_spend_days"]) == (27, 23)


def test_insights_change_against_previous_month(client, auth):
    seed(client, auth)  # November Food is 40 + 100 = 140
    add(client, auth, "kirana 50 5 nov")
    kirana = add(client, auth, "kirana 200").json()
    # teaching kirana as Food also moves the November kirana entry: November Food = 190
    client.patch(f"/entries/{kirana['id']}", json={"category": "Food"}, headers=auth)
    r = client.get("/months/2026-12/insights?today=2026-12-27", headers=auth).json()
    # December Food is 486 + 520 + 1120 + 410 + 200 = 2736, now above Bills (2640)
    assert r["top_category"]["name"] == "Food"
    assert r["top_category"]["amount"] == 2736
    assert r["top_category"]["previous_amount"] == 190
    assert r["top_category"]["change_percent"] == round((2736 - 190) * 100 / 190)


def test_insights_for_an_empty_month(client, auth):
    r = client.get("/months/2026-12/insights?today=2026-12-27", headers=auth).json()
    assert r["top_category"] is None and r["top_merchant"] is None and r["heaviest_day"] is None
    assert (r["days_counted"], r["no_spend_days"], r["total"]) == (27, 27, 0)


def test_insights_for_a_future_month_has_no_days(client, auth):
    r = client.get("/months/2027-02/insights?today=2026-12-27", headers=auth).json()
    assert (r["days_counted"], r["no_spend_days"]) == (0, 0)
    m = client.get("/months/2027-02?today=2026-12-27", headers=auth).json()
    assert (m["days_counted"], m["daily_avg"]) == (0, 0)


def test_insights_are_per_user_and_need_sign_in(client, make_user):
    alice, bob = make_user("alice@tally.dev"), make_user("bob@tally.dev")
    add(client, alice, "swiggy 486")
    assert client.get("/months/2026-12/insights", headers=bob).json()["top_category"] is None
    assert client.get("/months/2026-12/insights").status_code == 401


def test_month_summary_reports_days_counted(client, auth):
    m = client.get("/months/2026-12?today=2026-12-27", headers=auth).json()
    assert m["days_counted"] == 27
    assert client.get("/months/2026-11?today=2026-12-27", headers=auth).json()["days_counted"] == 30

import pytest


def add(client, auth, note, **extra):
    return client.post("/entries", json={"note": note, "today": "2026-12-27", **extra}, headers=auth)


def put(client, auth, entry_id, note):
    return client.put(f"/entries/{entry_id}", json={"note": note, "today": "2026-12-27"}, headers=auth)


def test_edit_changes_the_amount_and_keeps_the_day(client, auth):
    e = add(client, auth, "swiggy 486 dinner yesterday").json()
    r = put(client, auth, e["id"], "swiggy 520 dinner")
    assert r.status_code == 200
    out = r.json()
    assert (out["id"], out["amount"], out["day"], out["merchant"]) == (e["id"], 520, "2026-12-26", "Swiggy")
    assert len(client.get("/entries", headers=auth).json()) == 1  # replaced, not duplicated


def test_edit_can_move_the_day_with_words(client, auth):
    e = add(client, auth, "uber 312").json()
    assert put(client, auth, e["id"], "uber 312 friday").json()["day"] == "2026-12-25"


def test_edit_can_change_the_merchant_and_category(client, auth):
    e = add(client, auth, "uber 312").json()
    out = put(client, auth, e["id"], "bigbasket 312").json()
    assert (out["merchant"], out["category"]) == ("Bigbasket", "Groceries")


def test_edit_uses_your_learned_rules(client, auth):
    kirana = add(client, auth, "kirana 100").json()
    client.patch(f"/entries/{kirana['id']}", json={"category": "Food"}, headers=auth)
    e = add(client, auth, "uber 50").json()
    assert put(client, auth, e["id"], "kirana 50").json()["category"] == "Food"


def test_edit_without_an_amount_is_rejected_and_changes_nothing(client, auth):
    e = add(client, auth, "uber 312").json()
    assert put(client, auth, e["id"], "uber").status_code == 422
    assert client.get("/entries", headers=auth).json()[0]["amount"] == 312


def test_edit_shows_up_in_the_month_totals(client, auth):
    e = add(client, auth, "uber 300").json()
    put(client, auth, e["id"], "uber 450")
    assert client.get("/months/2026-12?today=2026-12-27", headers=auth).json()["total"] == 450


def test_cannot_edit_someone_elses_entry(client, make_user):
    alice, bob = make_user("alice@tally.dev"), make_user("bob@tally.dev")
    e = add(client, alice, "uber 312").json()
    assert put(client, bob, e["id"], "uber 1").status_code == 404
    assert client.get("/entries", headers=alice).json()[0]["amount"] == 312


def test_edit_missing_entry_and_signed_out(client, auth):
    assert put(client, auth, 999, "uber 1").status_code == 404
    assert client.put("/entries/1", json={"note": "uber 1"}).status_code == 401


def test_edit_keeps_a_category_that_was_named_when_first_typed(client, auth):
    client.post("/categories", json={"name": "Pet care"}, headers=auth)
    e = add(client, auth, "kibble 450 pet care").json()
    out = put(client, auth, e["id"], "kibble 500").json()
    assert (out["amount"], out["category"]) == (500, "Pet care")


def test_edit_can_name_a_different_category(client, auth):
    e = add(client, auth, "uber 312").json()
    assert put(client, auth, e["id"], "uber 312 bills").json()["category"] == "Bills"


@pytest.mark.parametrize("note", ["kibble 450 Pet care", "pet care 450", "kibble 450 food bowl Pet care"])
def test_quick_button_notes_keep_their_category(client, auth, note):
    client.post("/categories", json={"name": "Pet care"}, headers=auth)
    assert add(client, auth, note).json()["category"] == "Pet care"

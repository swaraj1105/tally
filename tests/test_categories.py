import pytest


def add(client, auth, note):
    return client.post("/entries", json={"note": note, "today": "2026-12-27"}, headers=auth).json()


def make(client, auth, name):
    return client.post("/categories", json={"name": name}, headers=auth)


def names(client, auth):
    return [c["name"] for c in client.get("/categories", headers=auth).json()]


def test_built_in_categories(client, auth):
    rows = client.get("/categories", headers=auth).json()
    assert [r["name"] for r in rows] == [
        "Food", "Groceries", "Transport", "Bills", "Shopping", "Health", "Entertainment", "Other",
    ]
    assert not any(r["custom"] for r in rows)


def test_make_a_category_and_use_it(client, auth):
    r = make(client, auth, "  Pet   care ")
    assert (r.status_code, r.json()) == (201, {"name": "Pet care", "custom": True})
    assert names(client, auth)[-1] == "Pet care"

    e = add(client, auth, "kirana 300")
    r = client.patch(f"/entries/{e['id']}", json={"category": "pet CARE"}, headers=auth)
    assert r.json()["category"] == "Pet care"  # proper spelling is kept
    assert add(client, auth, "kirana 50")["category"] == "Pet care"  # learned for new notes

    m = client.get("/months/2026-12?today=2026-12-27", headers=auth).json()
    assert m["category_totals"]["Pet care"] == 350
    assert client.get("/entries?category=Pet care", headers=auth).status_code == 200
    ins = client.get("/months/2026-12/insights?today=2026-12-27", headers=auth).json()
    assert ins["top_category"]["name"] == "Pet care"


def test_a_custom_category_can_have_a_budget(client, auth):
    make(client, auth, "Hobby")
    assert client.put("/budgets/Hobby", json={"amount": 500}, headers=auth).status_code == 200
    assert client.get("/budgets", headers=auth).json() == [{"category": "Hobby", "amount": 500}]


@pytest.mark.parametrize("name", ["", "   ", "food", "OTHER", "x" * 21, "a/b", "<b>hi</b>", "bad%name"])
def test_bad_names_are_refused(client, auth, name):
    assert make(client, auth, name).status_code in (409, 422)


def test_same_name_twice_is_a_conflict(client, auth):
    make(client, auth, "Hobby")
    assert make(client, auth, "hobby").status_code == 409


def test_at_most_twelve_of_your_own(client, auth):
    for i in range(12):
        assert make(client, auth, f"Cat {chr(97 + i)}").status_code == 201
    assert make(client, auth, "One more").status_code == 422


def test_categories_belong_to_one_user(client, make_user):
    a, b = make_user("a@tally.dev"), make_user("b@tally.dev")
    make(client, a, "Hobby")
    assert "Hobby" not in names(client, b)
    assert make(client, b, "Hobby").status_code == 201
    e = add(client, b, "kirana 10")
    assert client.put("/budgets/Hobby", json={"amount": 5}, headers=a).status_code == 200
    # a's category is not b's: b cannot be confused by a's rules or budgets
    assert client.get("/budgets", headers=b).json() == []
    assert client.patch(f"/entries/{e['id']}", json={"category": "Hobby"}, headers=b).status_code == 200


def test_unknown_category_is_refused_everywhere(client, auth):
    e = add(client, auth, "kirana 10")
    assert client.patch(f"/entries/{e['id']}", json={"category": "Nope"}, headers=auth).status_code == 422
    assert client.put("/budgets/Nope", json={"amount": 5}, headers=auth).status_code == 422
    assert client.get("/entries?category=Nope", headers=auth).status_code == 422


def test_deleting_moves_entries_to_other_and_clears_rules_and_budget(client, auth):
    make(client, auth, "Hobby")
    e = add(client, auth, "kirana 300")
    client.patch(f"/entries/{e['id']}", json={"category": "Hobby"}, headers=auth)
    client.put("/budgets/Hobby", json={"amount": 500}, headers=auth)

    assert client.delete("/categories/hobby", headers=auth).status_code == 204
    assert "Hobby" not in names(client, auth)
    assert client.get("/entries", headers=auth).json()[0]["category"] == "Other"
    assert client.get("/rules", headers=auth).json() == []
    assert client.get("/budgets", headers=auth).json() == []
    assert add(client, auth, "kirana 5")["category"] == "Other"


def test_built_in_and_missing_categories_cannot_be_deleted(client, auth):
    assert client.delete("/categories/Food", headers=auth).status_code == 404
    assert client.delete("/categories/Nope", headers=auth).status_code == 404


def test_category_routes_need_sign_in(client):
    assert client.get("/categories").status_code == 401
    assert client.post("/categories", json={"name": "Hobby"}).status_code == 401


def test_deleting_the_account_removes_categories(client, auth):
    make(client, auth, "Hobby")
    assert client.post("/auth/delete", json={"password": "password123"}, headers=auth).status_code == 204
    again = client.post("/auth/register", json={"email": "swaraj@tally.dev", "password": "password123"})
    assert "Hobby" not in names(client, {"Authorization": f"Bearer {again.json()['token']}"})

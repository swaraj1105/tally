import pytest


def test_set_list_update_delete(client, auth):
    assert client.get("/budgets", headers=auth).json() == []
    assert client.put("/budgets/Food", json={"amount": 9000}, headers=auth).json() == {"category": "Food", "amount": 9000}
    client.put("/budgets/Bills", json={"amount": 3000}, headers=auth)
    client.put("/budgets/Food", json={"amount": 8000}, headers=auth)  # update, not a second row
    # listed in the app's category order, not insertion order
    assert client.get("/budgets", headers=auth).json() == [
        {"category": "Food", "amount": 8000}, {"category": "Bills", "amount": 3000}]
    assert client.delete("/budgets/Food", headers=auth).status_code == 204
    assert [b["category"] for b in client.get("/budgets", headers=auth).json()] == ["Bills"]
    assert client.delete("/budgets/Food", headers=auth).status_code == 404


@pytest.mark.parametrize("body", [{"amount": 0}, {"amount": -5}, {"amount": 10_000_001}, {"amount": "lots"}, {}])
def test_bad_amounts_are_rejected(client, auth, body):
    assert client.put("/budgets/Food", json=body, headers=auth).status_code == 422


def test_unknown_category_is_rejected(client, auth):
    assert client.put("/budgets/Fun", json={"amount": 100}, headers=auth).status_code == 422
    assert client.delete("/budgets/Fun", headers=auth).status_code == 422


def test_budgets_are_per_user(client, make_user):
    alice, bob = make_user("alice@tally.dev"), make_user("bob@tally.dev")
    client.put("/budgets/Food", json={"amount": 9000}, headers=alice)
    assert client.get("/budgets", headers=bob).json() == []
    assert client.delete("/budgets/Food", headers=bob).status_code == 404
    client.put("/budgets/Food", json={"amount": 100}, headers=bob)
    assert client.get("/budgets", headers=alice).json() == [{"category": "Food", "amount": 9000}]


def test_budgets_need_sign_in(client):
    assert client.get("/budgets").status_code == 401
    assert client.put("/budgets/Food", json={"amount": 100}).status_code == 401


def test_deleting_the_account_removes_budgets(client, make_user):
    h = make_user("alice@tally.dev")
    client.put("/budgets/Food", json={"amount": 9000}, headers=h)
    client.post("/auth/delete", json={"password": "password123"}, headers=h)
    again = client.post("/auth/register", json={"email": "alice@tally.dev", "password": "password123"})
    h2 = {"Authorization": f"Bearer {again.json()['token']}"}
    assert client.get("/budgets", headers=h2).json() == []

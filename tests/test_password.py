from fastapi.testclient import TestClient

from tally.app import create_app

SECRET = "test-secret-at-least-32-chars-long!!"
OLD, NEW = "password123", "a-new-password-456"
EMAIL = "a@tally.dev"


def signed_in():
    c = TestClient(create_app("sqlite://", SECRET))
    c.post("/auth/register", json={"email": EMAIL, "password": OLD})
    return c


def change(c, current=OLD, new=NEW):
    return c.post("/auth/password", json={"current_password": current, "new_password": new})


def test_change_password_then_log_in_with_the_new_one():
    c = signed_in()
    assert change(c).status_code == 200
    assert c.get("/me").status_code == 200  # this session stays signed in
    c.cookies.clear()
    assert c.post("/auth/login", json={"email": EMAIL, "password": OLD}).status_code == 401
    assert c.post("/auth/login", json={"email": EMAIL, "password": NEW}).status_code == 200


def test_other_sessions_are_signed_out():
    c = signed_in()
    other = TestClient(c.app)
    other.post("/auth/login", json={"email": EMAIL, "password": OLD})
    assert other.get("/me").status_code == 200
    change(c)
    assert other.get("/me").status_code == 401
    assert c.get("/me").status_code == 200


def test_old_bearer_token_stops_working_too():
    c = signed_in()
    token = c.post("/auth/login", json={"email": EMAIL, "password": OLD}).json()["token"]
    change(c)
    assert TestClient(c.app).get("/me", headers={"Authorization": f"Bearer {token}"}).status_code == 401


def test_wrong_current_password_is_403_and_changes_nothing():
    c = signed_in()
    r = change(c, current="not-it-at-all")
    assert r.status_code == 403 and "current password" in r.json()["detail"]
    c.cookies.clear()
    assert c.post("/auth/login", json={"email": EMAIL, "password": OLD}).status_code == 200


def test_new_password_must_be_8_characters_and_different():
    c = signed_in()
    assert change(c, new="short").status_code == 422
    assert change(c, new=OLD).status_code == 422
    assert c.post("/auth/password", json={"current_password": OLD}).status_code == 422


def test_needs_sign_in():
    c = TestClient(create_app("sqlite://", SECRET))
    assert change(c).status_code == 401


def test_guessing_the_current_password_is_limited():
    c = signed_in()
    for _ in range(5):
        assert change(c, current="wrong-guess-here").status_code == 403
    assert change(c, current="wrong-guess-here").status_code == 429
    assert change(c).status_code == 429  # even the right one, while locked

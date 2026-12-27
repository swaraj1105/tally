from fastapi.testclient import TestClient

from tally.app import create_app

SECRET = "test-secret-at-least-32-chars-long!!"
CREDS = {"email": "a@tally.dev", "password": "password123"}


def fresh():
    return TestClient(create_app("sqlite://", SECRET))


def test_login_sets_a_locked_down_cookie():
    c = fresh()
    r = c.post("/auth/register", json=CREDS)
    header = r.headers["set-cookie"].lower()
    assert "tally_session=" in header
    assert "httponly" in header and "samesite=lax" in header and "path=/" in header
    assert f"max-age={7 * 86400}" in header
    assert "secure" not in header  # plain http, as in local development


def test_cookie_is_secure_behind_an_https_proxy():
    c = fresh()
    r = c.post("/auth/register", json=CREDS, headers={"x-forwarded-proto": "https"})
    assert "secure" in r.headers["set-cookie"].lower()


def test_cookie_alone_signs_you_in():
    c = fresh()
    c.post("/auth/register", json=CREDS)  # the client keeps the cookie
    assert c.get("/me").json()["email"] == "a@tally.dev"
    assert c.post("/entries", json={"note": "tea 40"}).status_code == 201


def test_login_sets_the_cookie_too():
    c = fresh()
    c.post("/auth/register", json=CREDS)
    c.cookies.clear()
    assert c.get("/me").status_code == 401
    assert c.post("/auth/login", json=CREDS).status_code == 200
    assert c.get("/me").status_code == 200


def test_logout_clears_the_session():
    c = fresh()
    c.post("/auth/register", json=CREDS)
    r = c.post("/auth/logout")
    assert r.status_code == 204
    assert 'tally_session=""' in r.headers["set-cookie"] or "max-age=0" in r.headers["set-cookie"].lower()
    assert c.get("/me").status_code == 401


def test_a_bad_cookie_is_rejected():
    c = fresh()
    c.cookies.set("tally_session", "not-a-token")
    assert c.get("/me").status_code == 401


def test_cookie_from_another_secret_is_rejected():
    other = TestClient(create_app("sqlite://", "a-completely-different-secret-value-1234"))
    other.post("/auth/register", json=CREDS)
    stolen = other.cookies.get("tally_session")
    c = fresh()
    c.cookies.set("tally_session", stolen)
    assert c.get("/me").status_code == 401


def test_bearer_still_works_for_scripts(client, auth):
    assert client.get("/me", headers=auth).status_code == 200

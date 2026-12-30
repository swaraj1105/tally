import re

import pytest
from fastapi.testclient import TestClient

from tally.app import create_app
from tally.security import make_reset_token

SECRET = "test-secret-at-least-32-chars-long!!"
OLD, NEW = "password123", "a-new-password-456"
EMAIL = "a@tally.dev"


@pytest.fixture
def mail():
    return []


@pytest.fixture
def c(mail):
    app = create_app("sqlite://", SECRET, app_url="https://tally.example/",
                     send_mail=lambda to, subject, text: mail.append((to, text)))
    client = TestClient(app)
    client.post("/auth/register", json={"email": EMAIL, "password": OLD})
    client.cookies.clear()
    yield client
    app.state.engine.dispose()


def forgot(c, email=EMAIL):
    return c.post("/auth/forgot", json={"email": email})


def token_from(mail):
    return re.search(r"https://tally\.example/#reset=(\S+)", mail[-1][1]).group(1)


def reset(c, token, password=NEW):
    return c.post("/auth/reset", json={"token": token, "new_password": password})


def login(c, password):
    return c.post("/auth/login", json={"email": EMAIL, "password": password}).status_code


def test_reset_sets_the_new_password_and_signs_in(c, mail):
    assert forgot(c, "A@Tally.dev").status_code == 202
    assert mail[0][0] == EMAIL
    assert reset(c, token_from(mail)).status_code == 200
    assert c.get("/me").status_code == 200
    c.cookies.clear()
    assert login(c, OLD) == 401
    assert login(c, NEW) == 200


def test_a_link_works_only_once(c, mail):
    forgot(c)
    token = token_from(mail)
    assert reset(c, token).status_code == 200
    r = reset(c, token, "yet-another-password")
    assert r.status_code == 400 and "already used" in r.json()["detail"]


def test_reset_signs_out_older_sessions(c, mail):
    other = TestClient(c.app)
    other.post("/auth/login", json={"email": EMAIL, "password": OLD})
    forgot(c)
    reset(c, token_from(mail))
    assert other.get("/me").status_code == 401


def test_reset_lifts_a_login_lock(c, mail):
    for _ in range(5):
        login(c, "wrong-password")
    assert login(c, OLD) == 429
    forgot(c)
    reset(c, token_from(mail))
    assert login(c, NEW) == 200


def test_unknown_email_gets_the_same_answer_and_no_mail(c, mail):
    known, unknown = forgot(c), forgot(c, "nobody@tally.dev")
    assert (unknown.status_code, unknown.json()) == (known.status_code, known.json())
    assert len(mail) == 1


def test_requests_are_limited_per_email(c, mail):
    assert [forgot(c).status_code for _ in range(4)] == [202, 202, 202, 429]
    assert len(mail) == 3


def test_bad_and_expired_links_are_refused(c):
    assert reset(c, "not-a-token").status_code == 400
    with c.app.state.engine.connect() as conn:
        uid, stored = conn.exec_driver_sql("SELECT id, password_hash FROM users").one()
    assert reset(c, make_reset_token(uid, SECRET, stored, minutes=-1)).status_code == 400


def test_a_reset_link_is_not_a_sign_in_and_a_sign_in_is_not_a_reset_link(c, mail):
    forgot(c)
    assert c.get("/me", headers={"Authorization": f"Bearer {token_from(mail)}"}).status_code == 401
    session = c.post("/auth/login", json={"email": EMAIL, "password": OLD}).json()["token"]
    assert reset(c, session).status_code == 400


def test_new_password_must_be_8_characters(c, mail):
    forgot(c)
    assert reset(c, token_from(mail), "short").status_code == 422


def test_without_email_settings_it_says_so(monkeypatch):
    for name in ("BREVO_API_KEY", "MAIL_FROM", "APP_URL"):
        monkeypatch.delenv(name, raising=False)
    r = forgot(TestClient(create_app("sqlite://", SECRET)))
    assert r.status_code == 503 and "not set up" in r.json()["detail"]

from fastapi.testclient import TestClient

from tally.app import create_app
from tally.ratelimit import RateLimiter

SECRET = "test-secret-at-least-32-chars-long!!"
GOOD = {"email": "a@tally.dev", "password": "password123"}
BAD = {"email": "a@tally.dev", "password": "wrong-password"}


def test_health(client):
    assert client.get("/health").json() == {"ok": True}


def test_login_locks_after_repeated_failures(client):
    client.post("/auth/register", json=GOOD)
    for _ in range(5):
        assert client.post("/auth/login", json=BAD).status_code == 401
    # even the right password is refused while locked
    assert client.post("/auth/login", json=GOOD).status_code == 429
    assert "Too many" in client.post("/auth/login", json=GOOD).json()["detail"]


def test_lockout_is_per_email(client):
    client.post("/auth/register", json=GOOD)
    client.post("/auth/register", json={"email": "b@tally.dev", "password": "password123"})
    for _ in range(5):
        client.post("/auth/login", json=BAD)
    assert client.post("/auth/login", json={"email": "b@tally.dev", "password": "password123"}).status_code == 200


def test_a_good_login_clears_earlier_failures(client):
    client.post("/auth/register", json=GOOD)
    for _ in range(4):
        client.post("/auth/login", json=BAD)
    assert client.post("/auth/login", json=GOOD).status_code == 200
    for _ in range(4):
        assert client.post("/auth/login", json=BAD).status_code == 401  # counter started over


def test_unknown_emails_are_limited_too(client):
    ghost = {"email": "ghost@tally.dev", "password": "password123"}
    for _ in range(5):
        assert client.post("/auth/login", json=ghost).status_code == 401
    assert client.post("/auth/login", json=ghost).status_code == 429


def test_signups_are_limited_per_address():
    c = TestClient(create_app("sqlite://", SECRET, signups_per_hour=3))
    codes = [c.post("/auth/register", json={"email": f"u{i}@tally.dev", "password": "password123"}).status_code
             for i in range(5)]
    assert codes == [201, 201, 201, 429, 429]


def test_limiter_forgets_after_the_window():
    now = [0.0]
    lim = RateLimiter(2, 60, clock=lambda: now[0])
    lim.hit("k"); lim.hit("k")
    assert lim.blocked("k")
    now[0] = 61
    assert not lim.blocked("k")


def test_postgres_style_urls_are_accepted():
    from tally.db import make_engine
    assert make_engine("postgres://u:p@localhost/db").url.drivername == "postgresql+psycopg"
    assert make_engine("postgresql://u:p@localhost/db").url.drivername == "postgresql+psycopg"

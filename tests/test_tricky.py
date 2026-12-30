from datetime import date

import pytest

from tally import parse_note
from tally.parser import parse_many

NOW = date(2026, 12, 30)
JAN = date(2027, 1, 2)


def read(note, today=NOW):
    return [(p.amount, p.day.isoformat()) for p in parse_many(note, today=today)]


@pytest.mark.parametrize("note, today, day", [
    ("chai 20 28 dec", JAN, "2026-12-28"),
    ("chai 20 dec 28", JAN, "2026-12-28"),
    ("chai 20 28/12", JAN, "2026-12-28"),
    ("chai 20 on the 28th", JAN, "2026-12-28"),
    ("chai 20 2 jan", JAN, "2027-01-02"),
    ("chai 20 on the 31st", date(2027, 3, 5), "2027-01-31"),  # February has no 31st
    ("chai 20 sun", NOW, "2026-12-27"),
    ("chai 20 on sun", NOW, "2026-12-27"),
    ("sun pharmacy 250", NOW, "2026-12-30"),
    ("sat nav 900", NOW, "2026-12-30"),
    ("wed gift 500", NOW, "2026-12-30"),
    ("monday chai 20", NOW, "2026-12-28"),
])
def test_dates(note, today, day):
    assert [d for _, d in read(note, today)] == [day]


@pytest.mark.parametrize("note, amounts", [
    ("2 coffee 100", [100]),
    ("petrol 2 litres 210", [210]),
    ("rice 10 kg 600", [600]),
    ("iphone 15 case 500", [500]),
    ("500 uber 2 people", [500]),
    ("rs 40 for 100 pages", [40]),
    ("rice 10 kg 600 chai 20", [600, 20]),
    ("chai 20 samosa 30", [20, 30]),
    ("gold 500 g", [500]),
    ("bus 40", [40]),
])
def test_amounts(note, amounts):
    assert [a for a, _ in read(note)] == amounts


def test_a_count_is_not_taken_as_the_name():
    assert [p.merchant for p in parse_many("2 samosa 30", today=NOW)] == ["Samosa"]


@pytest.mark.parametrize("note", [
    "chai 99999999999", "chai " + "9" * 40, "chai 20000k", "chai 20, car 10000001",
])
def test_amounts_over_the_limit_save_nothing(client, auth, note):
    # The single-entry path reads only the first item of a list, so a list goes to the other one only.
    paths = ["/entries/items"] if "," in note else ["/entries", "/entries/items"]
    for path in paths:
        r = client.post(path, json={"note": note}, headers=auth)
        assert r.status_code == 422 and "at most" in r.json()["detail"]
    assert client.get("/entries", headers=auth).json() == []
    assert client.post("/parse/items", json={"note": note}, headers=auth).status_code == 200


def test_the_limit_itself_is_allowed_and_an_edit_cannot_pass_it(client, auth):
    r = client.post("/entries", json={"note": "house 1,00,00,000"}, headers=auth)
    assert r.status_code == 201 and r.json()["amount"] == 10_000_000
    url = f"/entries/{r.json()['id']}"
    assert client.put(url, json={"note": "house 10000001"}, headers=auth).status_code == 422
    assert client.get("/entries", headers=auth).json()[0]["amount"] == 10_000_000


@pytest.mark.parametrize("note", ["train 1st class 200", "2nd floor rent 5000", "1st-year books 900", "1st aid kit 150"])
def test_ordinal_that_describes_a_thing_is_not_a_date(note):
    assert parse_note(note, today=date(2026, 12, 30)).day == date(2026, 12, 30)


@pytest.mark.parametrize("note", ["rent 5000 on 1st", "train 1st class 200 on 1st", "uber 250 1st"])
def test_ordinal_date_still_works(note):
    assert parse_note(note, today=date(2026, 12, 30)).day == date(2026, 12, 1)

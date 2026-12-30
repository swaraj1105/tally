from datetime import date

import pytest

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

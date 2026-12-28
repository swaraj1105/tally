from datetime import date

import pytest

from tally import parse_note
from tally.parser import parse_many

TODAY = date(2026, 12, 28)
CATS = ["Food", "Groceries", "Other", "Pet care", "Hobby", "Eating out"]


def read(note, **kw):
    p = parse_note(note, today=TODAY, categories=CATS, **kw)
    return None if p is None else (p.merchant, p.amount, p.category, p.confidence, p.note)


@pytest.mark.parametrize("note, expected", [
    ("kibble 600 pet care", ("Kibble", 600, "Pet care", "named", "")),
    ("pet care kibble 600", ("Kibble", 600, "Pet care", "named", "")),
    ("kibble 600 PET CARE", ("Kibble", 600, "Pet care", "named", "")),
    ("pet care 600", ("Pet care", 600, "Pet care", "named", "")),
    ("hobby 250", ("Hobby", 250, "Hobby", "named", "")),
    ("paint 250 for hobby", ("Paint", 250, "Hobby", "named", "")),
    ("vet visit 900 pet care", ("Vet", 900, "Pet care", "named", "visit")),
    ("eating out 450", ("Eating out", 450, "Eating out", "named", "")),
])
def test_a_category_named_in_the_note_is_used(note, expected):
    assert read(note) == expected


def test_it_beats_the_dictionary_and_learned_rules():
    assert read("swiggy 400 hobby")[2] == "Hobby"
    assert read("kirana 400 hobby", learned={"kirana": "Food"})[2] == "Hobby"


def test_built_in_names_work_too():
    assert read("kirana 300 groceries") == ("Kirana", 300, "Groceries", "named", "")
    assert read("kirana 300 other")[2] == "Other"


def test_longest_name_wins():
    assert read("snacks 80 eating out")[2] == "Eating out"


def test_part_of_a_word_does_not_count():
    assert read("hobbyist 100")[3] != "named"
    assert read("petcare 100")[3] != "named"


def test_without_a_category_list_nothing_changes():
    p = parse_note("kibble 600 pet care", today=TODAY)
    assert p and p.confidence == "fallback"


def test_each_item_in_a_note_can_name_its_own():
    got = [(p.merchant, p.category) for p in parse_many("kibble 600 pet care, paint 250 hobby", today=TODAY, categories=CATS)]
    assert got == [("Kibble", "Pet care"), ("Paint", "Hobby")]


def test_api_uses_your_categories(client, auth):
    client.post("/categories", json={"name": "Pet care"}, headers=auth)
    body = {"note": "kibble 600 pet care", "today": "2026-12-28"}
    pre = client.post("/parse/items", json=body, headers=auth).json()
    assert (pre[0]["category"], pre[0]["confidence"]) == ("Pet care", "named")
    saved = client.post("/entries/items", json=body, headers=auth).json()
    assert saved[0]["category"] == "Pet care"
    # editing the note keeps working with the name
    e = client.put(f"/entries/{saved[0]['id']}", json={"note": "kibble 650 pet care", "today": "2026-12-28"}, headers=auth).json()
    assert (e["amount"], e["category"]) == (650, "Pet care")


def test_another_users_category_is_not_recognised(client, make_user):
    a, b = make_user("a@tally.dev"), make_user("b@tally.dev")
    client.post("/categories", json={"name": "Hobby"}, headers=a)
    got = client.post("/entries", json={"note": "paint 250 hobby"}, headers=b).json()
    assert got["category"] == "Other"

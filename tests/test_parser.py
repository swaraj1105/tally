from datetime import date

import pytest

from tally import parse_note

TODAY = date(2026, 12, 27)  # a Sunday
D = lambda day, month=12: date(2026, month, day)

# (note, amount, day, merchant, category)
CASES = [
    # --- the sample data used in the design ---
    ("tea 40", 40, D(27), "Tea", "Food"),
    ("uber 312", 312, D(27), "Uber", "Transport"),
    ("swiggy 486 dinner", 486, D(27), "Swiggy", "Food"),
    ("auto 48", 48, D(27), "Auto", "Transport"),
    ("bigbasket 1120", 1120, D(27), "Bigbasket", "Groceries"),
    ("pharmacy 302", 302, D(27), "Pharmacy", "Health"),
    ("bookmyshow 640", 640, D(27), "Bookmyshow", "Entertainment"),
    ("airtel 799", 799, D(27), "Airtel", "Bills"),
    ("bescom 1841", 1841, D(27), "Bescom", "Bills"),
    ("chai 20", 20, D(27), "Chai", "Food"),
    # --- food ---
    ("zomato 580", 580, D(27), "Zomato", "Food"),
    ("zepto 480", 480, D(27), "Zepto", "Groceries"),
    ("dmart 1240", 1240, D(27), "Dmart", "Groceries"),
    ("blinkit 230", 230, D(27), "Blinkit", "Groceries"),
    ("coffee 120", 120, D(27), "Coffee", "Food"),
    ("lunch 150", 150, D(27), "Lunch", "Food"),
    ("breakfast 90", 90, D(27), "Breakfast", "Food"),
    ("dominos 699", 699, D(27), "Dominos", "Food"),
    ("biryani 320", 320, D(27), "Biryani", "Food"),
    ("starbucks 410", 410, D(27), "Starbucks", "Food"),
    ("milk 60", 60, D(27), "Milk", "Groceries"),
    ("groceries 1850", 1850, D(27), "Groceries", "Groceries"),
    ("juice 70", 70, D(27), "Juice", "Food"),
    ("dosa 80", 80, D(27), "Dosa", "Food"),
    # --- transport ---
    ("ola 210", 210, D(27), "Ola", "Transport"),
    ("rapido 65", 65, D(27), "Rapido", "Transport"),
    ("metro 40", 40, D(27), "Metro", "Transport"),
    ("petrol 500", 500, D(27), "Petrol", "Transport"),
    ("fuel 1200", 1200, D(27), "Fuel", "Transport"),
    ("cab 380", 380, D(27), "Cab", "Transport"),
    ("bus 25", 25, D(27), "Bus", "Transport"),
    ("irctc 1450", 1450, D(27), "Irctc", "Transport"),
    ("parking 30", 30, D(27), "Parking", "Transport"),
    ("toll 95", 95, D(27), "Toll", "Transport"),
    ("redbus 900", 900, D(27), "Redbus", "Transport"),
    # --- bills ---
    ("rent 14000", 14000, D(27), "Rent", "Bills"),
    ("jio 299", 299, D(27), "Jio", "Bills"),
    ("wifi 799", 799, D(27), "Wifi", "Bills"),
    ("electricity 1200", 1200, D(27), "Electricity", "Bills"),
    ("netflix 649", 649, D(27), "Netflix", "Entertainment"),
    ("spotify 119", 119, D(27), "Spotify", "Entertainment"),
    ("emi 4500", 4500, D(27), "Emi", "Bills"),
    ("recharge 239", 239, D(27), "Recharge", "Bills"),
    ("insurance 8000", 8000, D(27), "Insurance", "Bills"),
    # --- other ---
    ("amazon 1198", 1198, D(27), "Amazon", "Shopping"),
    ("flipkart 799", 799, D(27), "Flipkart", "Shopping"),
    ("myntra 1599", 1599, D(27), "Myntra", "Shopping"),
    ("decathlon 2499", 2499, D(27), "Decathlon", "Shopping"),
    ("haircut 250", 250, D(27), "Haircut", "Other"),
    ("gym 1500", 1500, D(27), "Gym", "Health"),
    ("movie 350", 350, D(27), "Movie", "Entertainment"),
    # --- unknown merchants fall back to Other ---
    ("xyzcorp 100", 100, D(27), "Xyzcorp", "Other"),
    ("randomshop 75", 75, D(27), "Randomshop", "Other"),
    ("kirana 220", 220, D(27), "Kirana", "Other"),
    # --- amount before the merchant ---
    ("40 tea", 40, D(27), "Tea", "Food"),
    ("312 uber", 312, D(27), "Uber", "Transport"),
    ("486 swiggy dinner", 486, D(27), "Swiggy", "Food"),
    ("1500 rent", 1500, D(27), "Rent", "Bills"),
    # --- amount formats ---
    ("tea ₹40", 40, D(27), "Tea", "Food"),
    ("tea ₹ 40", 40, D(27), "Tea", "Food"),
    ("tea rs 40", 40, D(27), "Tea", "Food"),
    ("tea rs. 40", 40, D(27), "Tea", "Food"),
    ("tea Rs40", 40, D(27), "Tea", "Food"),
    ("tea inr 40", 40, D(27), "Tea", "Food"),
    ("tea 40rs", 40, D(27), "Tea", "Food"),
    ("tea 40/-", 40, D(27), "Tea", "Food"),
    ("tea 40 rupees", 40, D(27), "Tea", "Food"),
    ("rent 14,000", 14000, D(27), "Rent", "Bills"),
    ("amazon 1,198", 1198, D(27), "Amazon", "Shopping"),
    ("rent 1,20,000", 120000, D(27), "Rent", "Bills"),
    ("uber 312.50", 313, D(27), "Uber", "Transport"),
    ("tea 39.4", 39, D(27), "Tea", "Food"),
    ("rent 14k", 14000, D(27), "Rent", "Bills"),
    ("rent 14K", 14000, D(27), "Rent", "Bills"),
    ("amazon 1.5k", 1500, D(27), "Amazon", "Shopping"),
    ("laptop 65k", 65000, D(27), "Laptop", "Other"),
    ("trip ₹2.5k", 2500, D(27), "Trip", "Other"),
    # --- casing and spacing ---
    ("SWIGGY 486", 486, D(27), "Swiggy", "Food"),
    ("  tea   40  ", 40, D(27), "Tea", "Food"),
    ("Uber 312", 312, D(27), "Uber", "Transport"),
    ("tEa 40", 40, D(27), "Tea", "Food"),
    # --- natural phrasing ---
    ("spent 250 on lunch", 250, D(27), "Lunch", "Food"),
    ("paid 799 for wifi", 799, D(27), "Wifi", "Bills"),
    ("bought milk 60", 60, D(27), "Milk", "Groceries"),
    ("lunch at dmart 250", 250, D(27), "Dmart", "Groceries"),
    ("250 for lunch", 250, D(27), "Lunch", "Food"),
    ("paid rs 100 to auto", 100, D(27), "Auto", "Transport"),
    ("got coffee for 120", 120, D(27), "Coffee", "Food"),
    # --- merchant with a different keyword ---
    ("dinner swiggy 486", 486, D(27), "Swiggy", "Food"),
    ("movie amazon 199", 199, D(27), "Amazon", "Shopping"),
    ("birthday dinner zomato 900", 900, D(27), "Zomato", "Food"),
    # --- relative dates ---
    ("tea 40 today", 40, D(27), "Tea", "Food"),
    ("today tea 40", 40, D(27), "Tea", "Food"),
    ("uber 312 yesterday", 312, D(26), "Uber", "Transport"),
    ("yesterday uber 312", 312, D(26), "Uber", "Transport"),
    ("swiggy 520 dinner yesterday", 520, D(26), "Swiggy", "Food"),
    ("Yesterday swiggy 520", 520, D(26), "Swiggy", "Food"),
    # --- weekdays (most recent past one) ---
    ("uber 100 friday", 100, D(25), "Uber", "Transport"),
    ("uber 100 on friday", 100, D(25), "Uber", "Transport"),
    ("uber 100 last friday", 100, D(25), "Uber", "Transport"),
    ("uber 100 saturday", 100, D(26), "Uber", "Transport"),
    ("uber 100 sat", 100, D(26), "Uber", "Transport"),
    ("uber 100 monday", 100, D(21), "Uber", "Transport"),
    ("uber 100 sunday", 100, D(20), "Uber", "Transport"),
    ("uber 100 wed", 100, D(23), "Uber", "Transport"),
    # --- explicit dates ---
    ("rent 14000 on the 1st", 14000, D(1), "Rent", "Bills"),
    ("airtel 799 1st", 799, D(1), "Airtel", "Bills"),
    ("uber 300 on the 15th", 300, D(15), "Uber", "Transport"),
    ("uber 300 22nd", 300, D(22), "Uber", "Transport"),
    ("uber 300 3rd", 300, D(3), "Uber", "Transport"),
    ("uber 300 12 dec", 300, D(12), "Uber", "Transport"),
    ("uber 300 12 december", 300, D(12), "Uber", "Transport"),
    ("uber 300 dec 12", 300, D(12), "Uber", "Transport"),
    ("uber 300 december 5", 300, D(5), "Uber", "Transport"),
    ("uber 300 5th dec", 300, D(5), "Uber", "Transport"),
    ("uber 300 on 5 dec", 300, D(5), "Uber", "Transport"),
    ("tea 40 12/12", 40, D(12), "Tea", "Food"),
    ("tea 40 3 nov", 40, D(3, 11), "Tea", "Food"),
    ("tea 40 nov 30", 40, D(30, 11), "Tea", "Food"),
    # --- the date number must not be read as the amount ---
    ("swiggy 12 dec 486", 486, D(12), "Swiggy", "Food"),
    ("12 dec swiggy 486", 486, D(12), "Swiggy", "Food"),
    ("5th dec uber 300", 300, D(5), "Uber", "Transport"),
]


@pytest.mark.parametrize("note,amount,day,merchant,category", CASES, ids=[c[0] for c in CASES])
def test_parses(note, amount, day, merchant, category):
    p = parse_note(note, today=TODAY)
    assert p is not None
    assert (p.amount, p.day, p.merchant, p.category) == (amount, day, merchant, category)


def test_has_at_least_100_cases():
    assert len(CASES) >= 100


@pytest.mark.parametrize("note", ["", "   ", "tea", "uber", "hello world", "tea 0", "tea ₹0"])
def test_no_amount_returns_none(note):
    assert parse_note(note, today=TODAY) is None


def test_note_keeps_leftover_words():
    p = parse_note("swiggy 486 dinner", today=TODAY)
    assert p.note == "dinner"
    assert parse_note("tea 40", today=TODAY).note == ""


def test_confidence_levels():
    assert parse_note("tea 40", today=TODAY).confidence == "dict"
    assert parse_note("xyz 40", today=TODAY).confidence == "fallback"
    assert parse_note("xyz 40", today=TODAY, learned={"xyz": "Food"}).confidence == "learned"


def test_learned_rule_beats_builtin_dictionary():
    p = parse_note("amazon 500", today=TODAY, learned={"amazon": "Food"})
    assert (p.category, p.confidence) == ("Food", "learned")


def test_learned_rule_for_unknown_merchant():
    p = parse_note("kirana 220", today=TODAY, learned={"kirana": "Food"})
    assert p.category == "Food"


def test_learned_rule_keys_are_case_insensitive():
    p = parse_note("Kirana 220", today=TODAY, learned={"KIRANA": "Food"})
    assert p.category == "Food"


def test_learned_rule_on_a_note_word_picks_that_merchant():
    p = parse_note("shop 100 pharma", today=TODAY, learned={"pharma": "Other"})
    assert p.merchant == "Pharma"


def test_raw_text_is_kept():
    assert parse_note("  tea 40 ", today=TODAY).raw == "tea 40"


def test_invalid_calendar_date_is_ignored():
    # 31 Nov does not exist; fall back to today, and 31 is not the amount
    p = parse_note("tea 40 31 nov", today=TODAY)
    assert p.amount == 40


def test_defaults_to_real_today():
    assert parse_note("tea 40").day == date.today()


@pytest.mark.parametrize("note", ["samosa 30", "vada pav 25", "momos 80", "poha 40", "paratha 90", "maggi 50", "lassi 60"])
def test_common_snacks_are_food(note):
    assert parse_note(note).category == "Food"

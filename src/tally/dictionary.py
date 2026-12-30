"""Built-in dictionary (India-first).

BRANDS are merchants and services: they win when picking the merchant name.
KEYWORDS are generic words ("lunch", "bus"): they only set the category, and
become the merchant when no brand is present.
"""

CATEGORIES = ("Food", "Groceries", "Transport", "Bills", "Shopping", "Health", "Entertainment", "Other")


def _group(**by_category: str) -> dict[str, str]:
    return {w: cat for cat, words in by_category.items() for w in words.split()}


BRANDS: dict[str, str] = _group(
    Food="swiggy zomato dominos kfc mcdonalds starbucks",
    Groceries="bigbasket zepto blinkit instamart dmart",
    Transport="uber ola rapido irctc redbus namma",
    Bills="airtel jio vi vodafone bescom msedcl",
    Shopping="amazon flipkart myntra decathlon",
    Health="apollo pharmeasy",
    Entertainment="netflix spotify hotstar bookmyshow",
)

KEYWORDS: dict[str, str] = _group(
    Food="chai tea coffee dinner lunch breakfast snacks snack bakery "
    "biryani juice restaurant cafe canteen mess dosa idli pizza burger "
    "samosa samosas vada vadapav pav momos poha paratha parathas thali maggi noodles "
    "sandwich sandwiches chaat panipuri golgappa kachori pakora jalebi lassi uttapam "
    "misal dhokla shawarma",
    Groceries="groceries grocery vegetables veggies fruits milk",
    Transport="auto metro fuel petrol diesel cab taxi bus train parking toll bike flight",
    Bills="rent wifi broadband electricity bill water gas lpg recharge postpaid insurance emi subscription",
    Shopping="clothes shoes shirt electronics gift",
    Health="pharmacy medicine doctor hospital dentist clinic gym",
    Entertainment="movie movies game games concert",
    Other="haircut salon",
)

BUILTIN: dict[str, str] = {**KEYWORDS, **BRANDS}

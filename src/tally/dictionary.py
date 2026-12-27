"""Built-in dictionary (India-first).

BRANDS are merchants and services: they win when picking the merchant name.
KEYWORDS are generic words ("lunch", "bus"): they only set the category, and
become the merchant when no brand is present.
"""

CATEGORIES = ("Food", "Transport", "Bills", "Other")


def _group(**by_category: str) -> dict[str, str]:
    return {w: cat for cat, words in by_category.items() for w in words.split()}


BRANDS: dict[str, str] = _group(
    Food="swiggy zomato bigbasket zepto blinkit instamart dmart dominos kfc mcdonalds starbucks",
    Transport="uber ola rapido irctc redbus namma",
    Bills="airtel jio vi vodafone bescom msedcl netflix spotify hotstar",
    Other="amazon flipkart myntra bookmyshow decathlon",
)

KEYWORDS: dict[str, str] = _group(
    Food="chai tea coffee dinner lunch breakfast snacks snack bakery groceries grocery "
    "vegetables veggies fruits milk biryani juice restaurant cafe canteen mess dosa idli pizza burger",
    Transport="auto metro fuel petrol diesel cab taxi bus train parking toll bike flight",
    Bills="rent wifi broadband electricity bill water gas lpg recharge postpaid insurance emi subscription",
    Other="pharmacy medicine doctor movie gym haircut salon gift",
)

BUILTIN: dict[str, str] = {**KEYWORDS, **BRANDS}

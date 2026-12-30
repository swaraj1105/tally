"""Turn a quick note like "swiggy 486 dinner yesterday" into an expense."""

from __future__ import annotations

import calendar
import re
from dataclasses import dataclass
from collections.abc import Sequence
from datetime import date, timedelta

from decimal import ROUND_HALF_UP, Decimal

from .dictionary import BRANDS, BUILTIN

STOPWORDS = frozenset(
    "a an the on at for of in to from with by and my spent paid pay bought buy got "
    "rs inr rupees rupee rs. only today yesterday".split()
)
WEEKDAYS = {
    name.lower(): i
    for i, name in enumerate(calendar.day_name)
} | {name.lower(): i for i, name in enumerate(calendar.day_abbr)}
MONTHS = {
    name.lower(): i
    for i, name in enumerate(calendar.month_name)
    if name
} | {name.lower(): i for i, name in enumerate(calendar.month_abbr) if name}
MONTHS["sept"] = 9

_MONTH_RE = "|".join(sorted(MONTHS, key=len, reverse=True))
_WEEKDAY_RE = "|".join(sorted(WEEKDAYS, key=len, reverse=True))

_RE_YESTERDAY = re.compile(r"\byesterday\b", re.I)
_RE_TODAY = re.compile(r"\btoday\b", re.I)
_RE_WEEKDAY = re.compile(rf"\b(?:last\s+|on\s+)?({_WEEKDAY_RE})\b", re.I)
_RE_DAY_MONTH = re.compile(rf"\b(\d{{1,2}})(?:st|nd|rd|th)?\s*(?:of\s+)?({_MONTH_RE})\b", re.I)
_RE_MONTH_DAY = re.compile(rf"\b({_MONTH_RE})\s*(\d{{1,2}})(?:st|nd|rd|th)?\b", re.I)
# "1st class", "2nd floor": the number describes the thing, so it is not a date.
_RE_ORDINAL = re.compile(
    r"\b(?:on\s+the\s+)?(\d{1,2})(?:st|nd|rd|th)\b"
    r"(?![\s-]*(?:class|floor|year|sem|semester|gen|generation|edition|aid)\b)",
    re.I,
)
_RE_SLASH = re.compile(r"\b(\d{1,2})/(\d{1,2})\b")

_NUM = r"\d{1,3}(?:,\d{2,3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?"
_RE_K = re.compile(rf"(?:₹|rs\.?|inr)?\s*({_NUM})\s*k\b", re.I)
_RE_AMOUNT = re.compile(rf"(?:₹|rs\.?|inr)?\s*({_NUM})(?:\s*(?:/-|rs\b|rupees?\b))?", re.I)


@dataclass(frozen=True)
class Parsed:
    raw: str
    amount: int
    day: date
    merchant: str
    category: str
    note: str
    confidence: str  # "named" (the note said it) | "learned" | "dict" | "fallback"


def _clamp_day(year: int, month: int, day: int) -> date | None:
    try:
        return date(year, month, day)
    except ValueError:
        return None


def _past_date(today: date, month: int, day: int) -> date | None:
    """A day and month with no year means the latest one that has already happened."""
    d = _clamp_day(today.year, month, day)
    return d if d and d <= today else _clamp_day(today.year - 1, month, day)


def _past_day_of_month(today: date, day: int) -> date | None:
    """"the 28th" means this month's, or the last month that had a 28th if that is still ahead."""
    year, month = today.year, today.month
    for _ in range(3):
        d = _clamp_day(year, month, day)
        if d and d <= today:
            return d
        year, month = (year, month - 1) if month > 1 else (year - 1, 12)
    return None


# Short weekday names that are also ordinary words ("sun pharmacy", "wed gift").
_AMBIGUOUS_DAYS = {"sun", "sat", "wed"}


def _find_weekday(text: str) -> re.Match[str] | None:
    """A weekday in the text. An ambiguous one counts only after "on"/"last" or as the last word."""
    for m in _RE_WEEKDAY.finditer(text):
        plain = m.group(0).lower() == m.group(1).lower()
        if m.group(1).lower() in _AMBIGUOUS_DAYS and plain and text[m.end():].strip(" .,!"):
            continue
        return m
    return None


def _extract_date(text: str, today: date) -> tuple[date | None, str]:
    """Find a date phrase, return (date or None, text with the phrase removed)."""
    if m := _RE_YESTERDAY.search(text):
        return today - timedelta(days=1), text[: m.start()] + " " + text[m.end():]
    if m := _RE_TODAY.search(text):
        return today, text[: m.start()] + " " + text[m.end():]
    if m := _RE_DAY_MONTH.search(text):
        d = _past_date(today, MONTHS[m.group(2).lower()], int(m.group(1)))
        if d:
            return d, text[: m.start()] + " " + text[m.end():]
    if m := _RE_MONTH_DAY.search(text):
        d = _past_date(today, MONTHS[m.group(1).lower()], int(m.group(2)))
        if d:
            return d, text[: m.start()] + " " + text[m.end():]
    if m := _RE_ORDINAL.search(text):
        d = _past_day_of_month(today, int(m.group(1)))
        if d:
            return d, text[: m.start()] + " " + text[m.end():]
    if m := _RE_SLASH.search(text):
        d = _past_date(today, int(m.group(2)), int(m.group(1)))
        if d:
            return d, text[: m.start()] + " " + text[m.end():]
    if m := _find_weekday(text):
        back = (today.weekday() - WEEKDAYS[m.group(1).lower()]) % 7 or 7
        return today - timedelta(days=back), text[: m.start()] + " " + text[m.end():]
    return None, text


MAX_AMOUNT = 10_000_000  # one crore, the most a single entry can be


def _rupees(value: Decimal) -> int:
    # Anything over the limit is reported as just over it; rounding an enormous number would crash.
    if value > MAX_AMOUNT:
        return MAX_AMOUNT + 1
    return int(value.quantize(Decimal(1), rounding=ROUND_HALF_UP))


_RE_MARKED = re.compile(rf"(?:₹|\brs\.?|\binr)\s*(?:{_NUM})|(?:{_NUM})\s*(?:/-|rs\b|rupees?\b)", re.I)
# Numbers that describe the thing and are not the price: "2 litres", "10 kg", "iphone 15".
_RE_QUANTITY = re.compile(
    rf"(?<![\d.,])(?:{_NUM})(?=\s*(?:l|ltr|litres?|liters?|ml|g|gm|gms|grams?|kgs?|km|kms|pcs?|pieces?|"
    r"plates?|people|persons?|days?|months?|gb|tb|x)\b)",
    re.I,
)
_RE_MODEL = re.compile(r"(\b(?:iphone|ipad|pixel|galaxy|redmi|oneplus|iqoo|ps|windows)\s*)(\d{1,2})(?![\d.,]|\s*k\b)", re.I)
# Stand-ins for digits, so that hidden numbers are not read as amounts and can be put back.
_HIDE = str.maketrans("0123456789", "".join(chr(0xE000 + i) for i in range(10)))
_SHOW = {0xE000 + i: str(i) for i in range(10)}


def _hide_quantities(text: str) -> str:
    text = _RE_QUANTITY.sub(lambda m: m.group(0).translate(_HIDE), text)
    return _RE_MODEL.sub(lambda m: m.group(1) + m.group(2).translate(_HIDE), text)


def _amount_match(text: str) -> re.Match[str] | None:
    """The number that is the price: one marked as money, or else the largest that is not a quantity."""
    if marked := _RE_MARKED.search(text):
        return _RE_AMOUNT.search(text, marked.start())
    # Hiding keeps the length, so a match on the hidden text points at the same place in the real one.
    found = list(_RE_AMOUNT.finditer(_hide_quantities(text).translate({k: "#" for k in _SHOW}))) \
        or list(_RE_AMOUNT.finditer(text))
    if not found:
        return None
    # In a list ("chai 20, samosa 30") only the first item's numbers compete.
    if stop := _RE_SPLIT.search(text, found[0].end()):
        found = [m for m in found if m.start() < stop.start()]
    best = max(found, key=lambda m: Decimal(m.group(1).replace(",", "")))
    return _RE_AMOUNT.match(text, best.start())


def _extract_amount(text: str) -> tuple[int | None, str]:
    if m := _RE_K.search(text):
        value = _rupees(Decimal(m.group(1).replace(",", "")) * 1000)
        return value, text[: m.start()] + " " + text[m.end():]
    if m := _amount_match(text):
        value = _rupees(Decimal(m.group(1).replace(",", "")))
        return value, text[: m.start()] + " " + text[m.end():]
    return None, text


def _lookup(word: str, learned: dict[str, str]) -> tuple[str, str] | None:
    key = word.lower()
    if key in learned:
        return learned[key], "learned"
    if key in BUILTIN:
        return BUILTIN[key], "dict"
    return None


def _words(text: str) -> list[str]:
    return [t for t in re.sub(r"[^\w\s&'-]", " ", text).lower().split() if t not in STOPWORDS]


def _find_named(tokens: list[str], categories: Sequence[str]) -> tuple[str, int, int] | None:
    """A category's own name written in the note: (name, first token, token count). Longest name wins."""
    lowered = [t.lower() for t in tokens]
    best: tuple[str, int, int] | None = None
    for name in categories:
        words = _words(name)
        n = len(words)
        if not n or (best and n <= best[2]):
            continue
        for i in range(len(lowered) - n + 1):
            if lowered[i : i + n] == words:
                best = (name, i, n)
                break
    return best


def parse_note(
    raw: str,
    *,
    today: date | None = None,
    default_day: date | None = None,
    learned: dict[str, str] | None = None,
    categories: Sequence[str] | None = None,
) -> Parsed | None:
    """Parse a note. Returns None when no positive amount is found.

    `today` resolves words like "yesterday"; `default_day` is used when the note
    names no date (for example the day selected in the app). It defaults to today.
    """
    today = today or date.today()
    learned = {k.lower(): v for k, v in (learned or {}).items()}
    text = (raw or "").strip()
    if not text:
        return None

    found, rest = _extract_date(text, today)
    day = found or default_day or today
    amount, rest = _extract_amount(rest)
    if not amount or amount <= 0:
        return None

    tokens = [
        t for t in re.sub(r"[^\w\s&'-]", " ", rest).split()
        if t.lower() not in STOPWORDS
    ]

    # A category named in the note ("kibble 600 pet care") wins over any guess.
    named = _find_named(tokens, categories or ())
    if named:
        tokens = tokens[: named[1]] + tokens[named[1] + named[2] :]

    # Merchant: a brand or learned word first, then any keyword, then the first word.
    def is_brand(t: str) -> bool:
        return t.lower() in learned or t.lower() in BRANDS

    merchant_idx = next(
        (i for i, t in enumerate(tokens) if is_brand(t)),
        next(
            (i for i, t in enumerate(tokens) if _lookup(t, learned)),
            next((i for i, t in enumerate(tokens) if not t.isdigit()), 0),  # "2 samosa": not the 2
        ),
    )
    merchant_raw = tokens[merchant_idx] if tokens else (named[0] if named else "Expense")
    merchant = merchant_raw[:1].upper() + merchant_raw[1:].lower()
    note = " ".join(t for i, t in enumerate(tokens) if i != merchant_idx)

    if named:
        category, confidence = named[0], "named"
    else:
        hit = _lookup(merchant, learned)
        if hit is None:
            hit = next((h for t in tokens if (h := _lookup(t, learned))), None)
        category, confidence = hit if hit else ("Other", "fallback")

    return Parsed(text, amount, day, merchant, category, note, confidence)


MAX_ITEMS = 10
_RE_SPLIT = re.compile(r"[;\n+]|(?<!\d),|,(?!\d)|\s&\s|\s+and\s+", re.I)
_RE_CHUNK = re.compile(
    rf"\s*[^\d₹]+?\s*(?:₹|rs\.?\s*|inr\s*)?(?:{_NUM})\s*(?:k\b|/-)?", re.I
)


def _split_bare(text: str) -> list[str]:
    """Split "chai 20 samosa 30" into items, only when every piece is a clean "words amount"."""
    hidden = _hide_quantities(text)
    chunks = _RE_CHUNK.findall(hidden)
    if len(chunks) < 2 or "".join(chunks) != hidden:
        return [text]
    chunks = [c.translate(_SHOW) for c in chunks]
    for c in chunks:
        amount, _ = _extract_amount(c)
        if amount is None or amount < 10:
            return [text]
    return [c.strip() for c in chunks]


def parse_many(
    raw: str,
    *,
    today: date | None = None,
    default_day: date | None = None,
    learned: dict[str, str] | None = None,
    categories: Sequence[str] | None = None,
) -> list[Parsed]:
    """Parse a note that may hold several expenses ("chai 20, samosa 30 yesterday").

    A piece with no amount is joined to its neighbour, so "dinner and drinks 500" stays one
    expense. One date named anywhere applies to every item that has no date of its own.
    """
    today = today or date.today()
    text = (raw or "").strip()
    if not text:
        return []

    def one(seg: str, day: date | None = None) -> Parsed | None:
        return parse_note(
            seg, today=today, default_day=day or default_day, learned=learned, categories=categories
        )

    pieces = [p.strip() for p in _RE_SPLIT.split(text) if p and p.strip()]
    segments: list[str] = []
    pending = ""
    for piece in pieces:
        candidate = f"{pending} {piece}".strip()
        if one(candidate):
            segments.append(candidate)
            pending = ""
        else:
            pending = candidate
    if pending:
        if not segments:
            return []
        segments[-1] = f"{segments[-1]} {pending}"
    if len(segments) == 1:
        segments = _split_bare(segments[0])
    segments = segments[:MAX_ITEMS]

    dates = {d for s in segments if (d := _extract_date(s, today)[0])}
    shared = dates.pop() if len(dates) == 1 else None
    items = []
    for seg in segments:
        has_date = _extract_date(seg, today)[0] is not None
        item = one(seg, None if has_date else shared)
        if item:
            items.append(item)
    return items

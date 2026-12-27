# Tally

Type a quick note, get an expense. `swiggy 486 dinner yesterday` becomes ₹486, Food, Swiggy, yesterday.

## Status

Step 1 of 5: the note parser (`src/tally/parser.py`). No API or UI yet.

## Run the tests

```bash
pip install -e ".[dev]"
pytest
```

## Use it

```python
from datetime import date
from tally import parse_note

parse_note("uber 312 yesterday", today=date(2026, 12, 27))
# Parsed(amount=312, day=2026-12-26, merchant='Uber', category='Transport', ...)
```

Pass `learned={"kirana": "Food"}` to apply a user's own merchant rules; they win over the built-in dictionary.

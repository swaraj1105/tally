# Tally

Type a quick note, get an expense. `swiggy 486 dinner yesterday` becomes ₹486, Food, Swiggy, yesterday.

## Status

Steps 1 to 4 done, step 5 (install and deploy) in progress: note parser, multi-user API, and the web app with sign in, Add, Month and Insights screens (`web/`). Next: installable app, polish and deploy.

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

## Run the API

```bash
export TALLY_SECRET=$(python -c "import secrets; print(secrets.token_hex(32))")
uvicorn --factory tally.app:create_app --reload
```

`TALLY_SECRET` signs login tokens and must be at least 32 characters; the app will not start without it. `DATABASE_URL` defaults to a local SQLite file (`sqlite:///./tally.db`) and accepts a Postgres URL later. Interactive docs are at `/docs`.

| Route | What it does |
| --- | --- |
| `POST /auth/register`, `POST /auth/login` | Returns a token. Send it as `Authorization: Bearer <token>`. |
| `GET /me` | The signed-in user. |
| `POST /auth/password` | Body `current_password`, `new_password`. Signs out every other device. |
| `POST /entries` | Body `{"note": "swiggy 486 dinner"}`, optional `day` and `today`. Parses and saves. |
| `GET /entries` | Filters: `month=2026-12`, `day=`, `category=`. |
| `PATCH /entries/{id}` | Body `{"category": "Food"}`. Re-labels every entry from that merchant and remembers the rule. |
| `DELETE /entries/{id}` | Removes an entry. |
| `GET /rules`, `DELETE /rules/{merchant}` | The merchants this user has taught Tally. |
| `POST /parse` | Same body as `POST /entries`. Shows how a note would be read, saves nothing. |
| `PUT /entries/{id}` | Edit an entry by sending a new note. It keeps its day unless the note names one. |
| `GET /export.csv` | Every entry as a spreadsheet file. |
| `GET /budgets`, `PUT /budgets/{category}`, `DELETE /budgets/{category}` | Monthly limits per category. |
| `POST /auth/delete` | Body `password`. Deletes the account and all its data. |
| `GET /months/2026-12/insights` | Biggest category (and change on last month), top merchant, heaviest day, no-spend days. |
| `GET /months/2026-12` | Total, daily average, category totals and per-day totals. |

Every route except sign up and sign in only sees the signed-in user's own data.

## Run the web app

Start the API as above (port 8000), then in another terminal:

```bash
cd web
npm install
npm run dev
```

Open http://localhost:3000. The browser calls `/api/*` and Next forwards it to the API, so there is nothing to configure locally. If the API runs elsewhere, set `TALLY_API_URL`. `npm run build` makes a production build.

Add screen: a week strip colored by how much you spent each day, a note box that shows how Tally reads what you type, one-tap repeats of your recent notes, and a category pill on every entry that teaches Tally a merchant.

Month screen: a calendar heatmap (tap a day), category bars that filter the list, and every entry grouped by day. Insights screen: four plain sentences about the month and a strip of quiet to heavy days.

Deploying: see [DEPLOY.md](DEPLOY.md). To run the API tests on Postgres, set `TALLY_TEST_DATABASE_URL` to an empty database.

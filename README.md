# Tally

Type what you spend, in your own words. Tally reads the amount, the day, the merchant and the category, and gives every day one color on a calendar. Darker means you spent more.

`swiggy 486 dinner yesterday` becomes ₹486, Food, Swiggy, yesterday. No bank connection, no forms.

<p>
  <img src="docs/screens/sign-in.png" alt="Sign in screen" width="23%">
  <img src="docs/screens/add.png" alt="Add screen: a week strip, a note box and today's entries" width="23%">
  <img src="docs/screens/month.png" alt="Month screen: a calendar heatmap and category bars with a budget" width="23%">
  <img src="docs/screens/insights.png" alt="Insights screen: plain sentences about the month" width="23%">
</p>

<p><img src="docs/screens/desktop.png" alt="Desktop layout: navigation rail, week strip, note box, today's entries and a month calendar" width="94%"></p>

## What it does

- **Quick notes.** One text box. It shows how it read your note before you save it.
- **Several expenses in one note.** `chai 20, samosa 30 yesterday` saves two entries, and one Undo removes both.
- **Works offline.** With no connection the app still opens. Notes you type wait on the phone and save by themselves when you are back online, each exactly once.
- **Learns from corrections.** Tap a category pill to say "this merchant is always Food". It re-labels your earlier entries and uses the rule from then on.
- **Categories you can extend.** Eight built in (Food, Groceries, Transport, Bills, Shopping, Health, Entertainment, Other), plus up to 12 of your own. Make one from the category sheet on any entry or from the account sheet. Once it exists, write its name in a note to use it: `kibble 600 pet care`.
- **Heatmap calendar.** Each day is one of five colors, scaled to your own spending.
- **Insights in sentences.** Biggest category, change on last month, top merchant, heaviest day, no-spend days.
- **Search everything.** Find old entries from the Month screen by merchant, note, category or exact amount. It looks across every month.
- **Swipe on phones.** Swipe the week strip to change week, and swipe the Month or Insights screen to change month.
- **Budgets.** A monthly limit per category, highlighted once you pass 80% of it.
- **Many users.** Every account only sees its own data.
- **Your data stays yours.** Export everything as CSV, change or reset your password, or delete the account and all its data.
- **Two layouts.** A phone layout, and from 1024px wide a desktop one with a side rail and keyboard shortcuts (`1` `2` `3` to switch screens, `/` to type, `Ctrl`/`⌘` + `Z` to undo).
- **Installable.** Add it to a phone's home screen and it opens like an app.

## How it is built

| Part | Choice |
| --- | --- |
| API | Python, FastAPI, SQLAlchemy |
| Database | SQLite for local use, Postgres in production |
| Web | Next.js, React, TypeScript, Tailwind |
| Sign in | Password hashed with scrypt, session in an HttpOnly cookie |
| Tests | pytest: 377 tests |
| CI | GitHub Actions: tests on Python 3.10, 3.12 and Postgres 16, plus a web build |
| Hosting | Neon (database), Render (API), Vercel (web) |

Decisions worth knowing about:

- **One parser, on the server.** The note box asks the API how a note would be read (`POST /parse/items`), so the preview and the saved entry can never disagree.
- **The browser only talks to its own origin.** Next.js forwards `/api/*` to the Python API. That removes CORS and lets the session cookie be HttpOnly and SameSite.
- **Learned rules belong to a user.** One person calling a shop "Food" does not change how anyone else's notes are read.
- **A note is saved once.** Each typed note carries an ID, so a retry after a lost reply returns the saved entries instead of adding them again.
- **Logins are rate limited.** Five wrong passwords lock an email for 15 minutes. Changing a password signs out every other device.

The note parser (`src/tally/parser.py`) handles amounts like `₹40`, `rs 40`, `40/-`, `1,20,000` and `1.5k`, and dates like `yesterday`, `friday`, `12 dec` and `5th`. About 110 example notes are checked in `tests/test_parser.py`.

## Run it locally

You need Python 3.10 or newer and Node 20.9 or newer.

```bash
# API, in one terminal
pip install -e ".[dev]"
export TALLY_SECRET=$(python -c "import secrets; print(secrets.token_hex(32))")
uvicorn --factory tally.app:create_app --reload

# Web, in another terminal
cd web
npm install
npm run dev
```

Open http://localhost:3000 and create an account. On Windows Command Prompt, set the secret with
`for /f %i in ('python -c "import secrets; print(secrets.token_hex(32))"') do set TALLY_SECRET=%i`.

`TALLY_SECRET` signs login cookies and must be at least 32 characters. `DATABASE_URL` defaults to a local SQLite file and accepts a Postgres URL. If the API is not on port 8000, set `TALLY_API_URL` for the web app.

```bash
pytest                       # API tests
TALLY_TEST_DATABASE_URL=postgresql://user:pass@localhost/tally_test pytest   # same tests on Postgres
cd web && npm run build      # type-checks and builds the web app
```

To put it online for free, follow [DEPLOY.md](DEPLOY.md).

## API

Interactive docs are at `/docs` on a running API.

| Route | What it does |
| --- | --- |
| `POST /auth/register`, `POST /auth/login`, `POST /auth/logout` | Start and end a session. |
| `POST /auth/forgot`, `POST /auth/reset` | Email a reset link, set a new password with it. |
| `POST /auth/password`, `POST /auth/delete` | Change password, delete the account. |
| `GET /me` | The signed-in user. |
| `POST /parse`, `POST /parse/items` | Show how a note would be read, saving nothing. The second returns one item per expense. |
| `POST /entries`, `POST /entries/items`, `GET /entries`, `PUT /entries/{id}`, `DELETE /entries/{id}` | Add, list (filter by `month`, `day`, `category`, or search with `q`, which returns at most 100), edit and remove entries. |
| `PATCH /entries/{id}` | Set a category and teach Tally that merchant. |
| `GET /categories`, `POST /categories`, `DELETE /categories/{name}` | The built-in and your own categories. Removing one moves its entries to Other. |
| `GET /rules`, `DELETE /rules/{merchant}` | See and forget what Tally learned. |
| `GET /budgets`, `PUT /budgets/{category}`, `DELETE /budgets/{category}` | Monthly limits. |
| `GET /months/{yyyy-mm}`, `GET /months/{yyyy-mm}/insights` | Totals, per-day totals and the facts behind the insights. |
| `GET /export.csv` | Every entry as a spreadsheet file. |

## Known limits

- Login attempts are counted in memory, which is enough for one server instance.
- There is no email check at sign-up yet.
- Amounts are whole rupees.
- Offline, only adding notes works. Screens you already opened keep showing what they last loaded, and after a reload the lists are empty because they need the server.
- The parser is rule based, so a merchant it does not know falls under Other until you teach it or name a category in the note.
- There are no recurring entries yet, so rent and subscriptions are typed each month.
- The tests cover the API. The web app is type-checked and built in CI but has no automated tests.

## License

[MIT](LICENSE)

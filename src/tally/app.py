"""The Tally HTTP API."""

import calendar
import csv
import io
import os
import re
from datetime import date, timedelta
from typing import Annotated, Iterator, Literal

from fastapi import BackgroundTasks, Depends, FastAPI, HTTPException, Path, Query, Request, Response, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import delete, func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, sessionmaker

from .db import Budget, CustomCategory, Entry, Rule, User, init_db, make_engine
from .dictionary import CATEGORIES
from .mail import Mailer, web_mailer
from .parser import MAX_AMOUNT, parse_many, parse_note
from .ratelimit import RateLimiter
from .security import (
    DUMMY_HASH, hash_password, make_reset_token, make_token, read_reset_token, read_token,
    session_version, verify_password,
)

COOKIE = "tally_session"
SESSION_DAYS = 7
SEARCH_LIMIT = 100  # newest matches returned by one search
RESET_MINUTES = 30

MAX_CUSTOM_CATEGORIES = 12
_RE_CATEGORY_NAME = re.compile(r"^\w[\w &'-]{0,19}$")


# ---------- request and response shapes ----------
class Credentials(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=200)


class PasswordChange(BaseModel):
    current_password: str = Field(min_length=1, max_length=200)
    new_password: str = Field(min_length=8, max_length=200)


class PasswordOnly(BaseModel):
    password: str = Field(min_length=1, max_length=200)


class ForgotIn(BaseModel):
    email: EmailStr


class ResetIn(BaseModel):
    token: str = Field(min_length=1, max_length=1000)
    new_password: str = Field(min_length=8, max_length=200)


class MessageOut(BaseModel):
    message: str


class TokenOut(BaseModel):
    token: str


class MeOut(BaseModel):
    id: int
    email: str


class NoteIn(BaseModel):
    note: str = Field(min_length=1, max_length=500)
    day: date | None = None    # the day selected in the app; used when the note names no date
    today: date | None = None  # the client's today, so "yesterday" is right in every timezone
    client_id: str | None = Field(default=None, min_length=8, max_length=64, pattern=r"^[A-Za-z0-9-]+$")  # one per typed note; makes a resend safe


class RestoreIn(BaseModel):
    """A deleted entry, sent back as it was so that Undo does not read the note a second time."""
    day: date
    raw: str = Field(max_length=500)
    merchant: str = Field(min_length=1, max_length=100)
    amount: int = Field(ge=0, le=MAX_AMOUNT)
    category: str = Field(min_length=1, max_length=20)
    note: str = Field(default="", max_length=500)


class ParseOut(BaseModel):
    amount: int
    day: date
    merchant: str
    category: str
    note: str
    confidence: str


class EntryOut(BaseModel):
    id: int
    day: date
    raw: str
    merchant: str
    amount: int
    category: str
    note: str
    model_config = {"from_attributes": True}


class CategoryName(BaseModel):
    name: str = Field(min_length=1, max_length=40)


class CategoryOut(BaseModel):
    name: str
    custom: bool


class CategoryIn(BaseModel):
    category: str = Field(min_length=1, max_length=20)


class RuleOut(BaseModel):
    merchant: str
    category: str
    model_config = {"from_attributes": True}


class BudgetIn(BaseModel):
    amount: int = Field(ge=1, le=MAX_AMOUNT)


class BudgetOut(BaseModel):
    category: str
    amount: int
    model_config = {"from_attributes": True}


class MonthOut(BaseModel):
    month: str
    total: int
    daily_avg: int
    days_counted: int
    entry_count: int
    category_totals: dict[str, int]
    daily_totals: dict[date, int]


class TopCategory(BaseModel):
    name: str
    amount: int
    percent: int
    previous_amount: int
    change_percent: int | None  # vs the month before; null when that month had none


class TopMerchant(BaseModel):
    name: str
    count: int
    amount: int


class HeaviestDay(BaseModel):
    day: date
    amount: int


class InsightsOut(BaseModel):
    month: str
    total: int
    top_category: TopCategory | None
    top_merchant: TopMerchant | None
    heaviest_day: HeaviestDay | None
    no_spend_days: int
    days_counted: int


# ---------- app ----------
def create_app(
    database_url: str | None = None,
    secret: str | None = None,
    *,
    login_failures: int = 5,
    login_window: float = 15 * 60,
    signups_per_hour: int = 30,
    send_mail: Mailer | None = None,
    app_url: str | None = None,
) -> FastAPI:
    database_url = database_url or os.environ.get("DATABASE_URL", "sqlite:///./tally.db")
    secret = secret or os.environ.get("TALLY_SECRET")
    if not secret or len(secret) < 32:
        raise RuntimeError("Set TALLY_SECRET to a random string of at least 32 characters.")

    app_url = (app_url or os.environ.get("APP_URL", "")).rstrip("/")
    if send_mail is None and app_url and os.environ.get("MAIL_SECRET"):
        send_mail = web_mailer(app_url, os.environ["MAIL_SECRET"])

    engine = make_engine(database_url)
    init_db(engine)
    SessionLocal = sessionmaker(engine, expire_on_commit=False)
    bearer = HTTPBearer(auto_error=False)
    app = FastAPI(title="Tally")
    app.state.engine = engine  # so tests can close its connections
    failed_logins = RateLimiter(login_failures, login_window)
    signups = RateLimiter(signups_per_hour, 3600)
    reset_requests = RateLimiter(3, 3600)  # per email, so nobody's inbox gets flooded
    reset_total = RateLimiter(100, 24 * 3600)  # keeps well within what Gmail lets one account send

    def start_session(response: Response, request: Request, user: User) -> TokenOut:
        token = make_token(
            user.id, secret, days=SESSION_DAYS, version=session_version(user.password_hash, secret)
        )
        secure = request.url.scheme == "https" or request.headers.get("x-forwarded-proto") == "https"
        # HttpOnly keeps the token out of page scripts; Lax keeps other sites from sending it.
        response.set_cookie(
            COOKIE, token, max_age=SESSION_DAYS * 86400, httponly=True, samesite="lax",
            secure=secure, path="/",
        )
        return TokenOut(token=token)

    def too_many() -> HTTPException:
        return HTTPException(
            status.HTTP_429_TOO_MANY_REQUESTS, "Too many attempts. Wait a few minutes and try again."
        )

    @app.api_route("/health", methods=["GET", "HEAD"])
    def health():
        return {"ok": True}

    def get_db() -> Iterator[Session]:
        with SessionLocal() as session:
            yield session

    DB = Annotated[Session, Depends(get_db)]

    def current_user(
        request: Request, db: DB,
        creds: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)],
    ) -> User:
        # Browsers send the session cookie; scripts and tests may send a Bearer token instead.
        token = creds.credentials if creds else request.cookies.get(COOKIE)
        claims = read_token(token, secret) if token else None
        user = db.get(User, claims[0]) if claims else None
        if user is None or claims[1] != session_version(user.password_hash, secret):
            raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Sign in to continue.")
        return user

    Me = Annotated[User, Depends(current_user)]

    def rules_for(db: Session, user: User) -> dict[str, str]:
        rows = db.scalars(select(Rule).where(Rule.user_id == user.id))
        return {r.merchant: r.category for r in rows}

    def categories_for(db: Session, user: User) -> list[str]:
        """Built-in categories, then the user's own in the order they were made."""
        custom = db.scalars(
            select(CustomCategory.name).where(CustomCategory.user_id == user.id).order_by(CustomCategory.id)
        ).all()
        return [*CATEGORIES, *custom]

    def known_category(db: Session, user: User, name: str) -> str:
        """The category's proper spelling, or a 422 when this user has no such category."""
        for c in categories_for(db, user):
            if c.lower() == name.strip().lower():
                return c
        raise HTTPException(422, "There is no category with that name.")

    def note_context(db: Session, user: User) -> dict:
        """What the parser needs to know about this user: merchants they taught and their categories."""
        return {"learned": rules_for(db, user), "categories": categories_for(db, user)}

    def check_amounts(*items) -> None:
        if any(p.amount > MAX_AMOUNT for p in items):
            raise HTTPException(422, "One entry can be at most ₹1,00,00,000.")

    def own_entry(db: Session, user: User, entry_id: int) -> Entry:
        entry = db.get(Entry, entry_id)
        if entry is None or entry.user_id != user.id:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Entry not found.")
        return entry

    # ----- auth -----
    @app.post("/auth/register", response_model=TokenOut, status_code=201)
    def register(body: Credentials, db: DB, request: Request, response: Response):
        host = request.client.host if request.client else "unknown"
        if signups.blocked(host):
            raise too_many()
        signups.hit(host)
        email = body.email.lower()
        if db.scalar(select(User).where(User.email == email)):
            raise HTTPException(status.HTTP_409_CONFLICT, "That email already has an account.")
        user = User(email=email, password_hash=hash_password(body.password))
        db.add(user)
        db.commit()
        return start_session(response, request, user)

    @app.post("/auth/forgot", response_model=MessageOut, status_code=202)
    def forgot_password(body: ForgotIn, db: DB, background: BackgroundTasks):
        # APP_URL comes from the server's settings, never the request, so a link cannot be pointed elsewhere.
        if send_mail is None or not app_url:
            raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, "Password reset is not set up yet.")
        email = body.email.lower()
        if reset_requests.blocked(email) or reset_total.blocked("all"):
            raise too_many()
        reset_requests.hit(email)
        user = db.scalar(select(User).where(User.email == email))
        if user:
            reset_total.hit("all")
            token = make_reset_token(user.id, secret, user.password_hash, RESET_MINUTES)
            # After the reply, so its timing does not show whether the account exists.
            background.add_task(
                send_mail, user.email, "Reset your Tally password",
                f"Open this link to choose a new password:\n\n{app_url}/#reset={token}\n\n"
                f"It works once and expires in {RESET_MINUTES} minutes. "
                "If you did not ask for it, ignore this email.\n",
            )
        # The same answer either way, so this cannot be used to find who has an account.
        return MessageOut(message="If that email has an account, a reset link is on its way. Check spam too.")

    @app.post("/auth/reset", response_model=TokenOut)
    def reset_password(body: ResetIn, db: DB, request: Request, response: Response):
        claims = read_reset_token(body.token, secret)
        user = db.get(User, claims[0]) if claims else None
        if user is None or claims[1] != session_version(user.password_hash, secret):
            raise HTTPException(
                status.HTTP_400_BAD_REQUEST, "This link has expired or was already used. Ask for a new one."
            )
        user.password_hash = hash_password(body.new_password)  # also ends every older session
        db.commit()
        failed_logins.reset(user.email)
        return start_session(response, request, user)

    @app.post("/auth/login", response_model=TokenOut)
    def login(body: Credentials, db: DB, request: Request, response: Response):
        email = body.email.lower()
        if failed_logins.blocked(email):
            raise too_many()
        user = db.scalar(select(User).where(User.email == email))
        ok = verify_password(body.password, user.password_hash if user else DUMMY_HASH)
        if not user or not ok:
            failed_logins.hit(email)
            raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Email or password is wrong.")
        failed_logins.reset(email)
        return start_session(response, request, user)

    @app.post("/auth/password", response_model=TokenOut)
    def change_password(
        body: PasswordChange, db: DB, user: Me, request: Request, response: Response
    ):
        """Needs the current password. Every other session is signed out; this one stays in."""
        if failed_logins.blocked(user.email):
            raise too_many()
        if not verify_password(body.current_password, user.password_hash):
            failed_logins.hit(user.email)
            raise HTTPException(status.HTTP_403_FORBIDDEN, "Your current password is wrong.")
        if body.new_password == body.current_password:
            raise HTTPException(422, "Choose a different password.")
        failed_logins.reset(user.email)
        user.password_hash = hash_password(body.new_password)
        db.commit()
        return start_session(response, request, user)

    @app.post("/auth/delete", status_code=204)
    def delete_account(body: PasswordOnly, db: DB, user: Me, response: Response):
        """Permanently removes the account and everything in it. Needs the password."""
        if failed_logins.blocked(user.email):
            raise too_many()
        if not verify_password(body.password, user.password_hash):
            failed_logins.hit(user.email)
            raise HTTPException(status.HTTP_403_FORBIDDEN, "That password is wrong.")
        db.execute(delete(Entry).where(Entry.user_id == user.id))
        db.execute(delete(Rule).where(Rule.user_id == user.id))
        db.execute(delete(Budget).where(Budget.user_id == user.id))
        db.execute(delete(CustomCategory).where(CustomCategory.user_id == user.id))
        db.delete(user)
        db.commit()
        response.delete_cookie(COOKIE, path="/")
        response.status_code = 204

    @app.post("/auth/logout", status_code=204)
    def logout(response: Response):
        response.delete_cookie(COOKIE, path="/")
        response.status_code = 204

    @app.get("/me", response_model=MeOut)
    def me(user: Me):
        return MeOut(id=user.id, email=user.email)

    # ----- entries -----
    @app.post("/entries", response_model=EntryOut, status_code=201)
    def add_entry(body: NoteIn, db: DB, user: Me):
        parsed = parse_note(
            body.note, today=body.today, default_day=body.day, **note_context(db, user)
        )
        if parsed is None:
            raise HTTPException(
                422, 'Add an amount, for example "chai 20".'
            )
        check_amounts(parsed)
        entry = Entry(
            user_id=user.id, day=parsed.day, raw=parsed.raw, merchant=parsed.merchant,
            amount=parsed.amount, category=parsed.category, note=parsed.note,
        )
        db.add(entry)
        db.commit()
        return entry

    @app.post("/parse", response_model=ParseOut | None)
    def preview(body: NoteIn, db: DB, user: Me):
        """Show how a note would be read, without saving it. Null when there is no amount yet."""
        parsed = parse_note(
            body.note, today=body.today, default_day=body.day, **note_context(db, user)
        )
        return None if parsed is None else ParseOut(**{k: getattr(parsed, k) for k in ParseOut.model_fields})

    @app.post("/parse/items", response_model=list[ParseOut])
    def preview_items(body: NoteIn, db: DB, user: Me):
        """Like /parse, but a note such as "chai 20, samosa 30" gives one item per expense."""
        items = parse_many(
            body.note, today=body.today, default_day=body.day, **note_context(db, user)
        )
        return [ParseOut(**{k: getattr(p, k) for k in ParseOut.model_fields}) for p in items]

    @app.post("/entries/items", response_model=list[EntryOut], status_code=201)
    def add_entries(body: NoteIn, db: DB, user: Me):
        """Save every expense in the note, or none of them.

        With a client_id, sending the same note again returns what was saved the first time.
        """
        def saved_before() -> list[Entry]:
            if not body.client_id:
                return []
            return list(db.scalars(
                select(Entry)
                .where(Entry.user_id == user.id, Entry.client_id.like(f"{body.client_id}:%"))
                .order_by(Entry.id)
            ))

        if existing := saved_before():
            return existing
        items = parse_many(
            body.note, today=body.today, default_day=body.day, **note_context(db, user)
        )
        if not items:
            raise HTTPException(422, 'Add an amount, for example "chai 20".')
        check_amounts(*items)
        rows = [
            Entry(
                user_id=user.id, day=p.day, raw=p.raw, merchant=p.merchant,
                amount=p.amount, category=p.category, note=p.note,
                client_id=f"{body.client_id}:{i}" if body.client_id else None,
            )
            for i, p in enumerate(items)
        ]
        db.add_all(rows)
        try:
            db.commit()
        except IntegrityError:  # the same note arrived twice at once; the other request won
            db.rollback()
            if existing := saved_before():
                return existing
            raise
        return rows

    @app.post("/entries/restore", response_model=EntryOut, status_code=201)
    def restore_entry(body: RestoreIn, db: DB, user: Me):
        """Put back an entry that was just deleted."""
        fields = body.model_dump() | {"category": known_category(db, user, body.category)}
        entry = Entry(user_id=user.id, **fields)
        db.add(entry)
        db.commit()
        return entry

    @app.get("/entries", response_model=list[EntryOut])
    def list_entries(
        db: DB,
        user: Me,
        month: Annotated[str | None, Query(pattern=r"^\d{4}-(0[1-9]|1[0-2])$")] = None,
        day: date | None = None,
        category: str | None = None,
        search: Annotated[str | None, Query(alias="q", max_length=100)] = None,
    ):
        q = select(Entry).where(Entry.user_id == user.id)
        if month:
            start, end = _month_bounds(month)
            q = q.where(Entry.day >= start, Entry.day <= end)
        if day:
            q = q.where(Entry.day == day)
        if category:
            q = q.where(Entry.category == known_category(db, user, category))
        q = q.order_by(Entry.day.desc(), Entry.id.desc())
        if search is not None:
            for word in search.split():
                q = q.where(_matches(word))
            q = q.limit(SEARCH_LIMIT)
        return db.scalars(q).all()

    @app.delete("/entries/{entry_id}", status_code=204)
    def delete_entry(entry_id: int, db: DB, user: Me):
        db.delete(own_entry(db, user, entry_id))
        db.commit()
        return Response(status_code=204)

    @app.put("/entries/{entry_id}", response_model=EntryOut)
    def edit_entry(entry_id: int, body: NoteIn, db: DB, user: Me):
        """Replace an entry by re-reading a new note.

        The entry keeps its day unless the note names one, and keeps its category unless
        the note names one or changes the merchant.
        """
        entry = own_entry(db, user, entry_id)
        parsed = parse_note(
            body.note, today=body.today, default_day=entry.day, **note_context(db, user)
        )
        if parsed is None:
            raise HTTPException(422, 'Add an amount, for example "chai 20".')
        check_amounts(parsed)
        # The edit box does not repeat the category, so a fresh guess must not replace it.
        if parsed.confidence == "named" or parsed.merchant.lower() != entry.merchant.lower():
            entry.category = parsed.category
        entry.day, entry.raw, entry.merchant = parsed.day, parsed.raw, parsed.merchant
        entry.amount, entry.note = parsed.amount, parsed.note
        db.commit()
        return entry

    @app.get("/export.csv")
    def export_csv(db: DB, user: Me):
        """Every entry, oldest first, as a spreadsheet file."""
        out = io.StringIO()
        writer = csv.writer(out)
        writer.writerow(["date", "merchant", "amount", "category", "note", "typed"])
        rows = db.scalars(select(Entry).where(Entry.user_id == user.id).order_by(Entry.day, Entry.id))
        for e in rows:
            writer.writerow([e.day.isoformat(), _safe_cell(e.merchant), e.amount, e.category,
                             _safe_cell(e.note), _safe_cell(e.raw)])
        name = f"tally-{date.today().isoformat()}.csv"
        return Response(
            out.getvalue(), media_type="text/csv; charset=utf-8",
            headers={"Content-Disposition": f'attachment; filename="{name}"'},
        )

    @app.patch("/entries/{entry_id}", response_model=EntryOut)
    def set_category(entry_id: int, body: CategoryIn, db: DB, user: Me):
        """Teach Tally: this merchant is this category, now and for new notes."""
        entry = own_entry(db, user, entry_id)
        category = known_category(db, user, body.category)
        key = entry.merchant.lower()
        rule = db.scalar(select(Rule).where(Rule.user_id == user.id, Rule.merchant == key))
        if rule:
            rule.category = category
        else:
            db.add(Rule(user_id=user.id, merchant=key, category=category))
        same = db.scalars(
            select(Entry).where(Entry.user_id == user.id, func.lower(Entry.merchant) == key)
        )
        for e in same:
            e.category = category
        db.commit()
        db.refresh(entry)
        return entry

    # ----- categories -----
    @app.get("/categories", response_model=list[CategoryOut])
    def list_categories(db: DB, user: Me):
        return [CategoryOut(name=c, custom=c not in CATEGORIES) for c in categories_for(db, user)]

    @app.post("/categories", response_model=CategoryOut, status_code=201)
    def add_category(body: CategoryName, db: DB, user: Me):
        name = " ".join(body.name.split())
        if not _RE_CATEGORY_NAME.match(name):
            raise HTTPException(422, "Use 1 to 20 letters, numbers or spaces for the name.")
        existing = categories_for(db, user)
        if any(c.lower() == name.lower() for c in existing):
            raise HTTPException(status.HTTP_409_CONFLICT, "You already have a category with that name.")
        if len(existing) - len(CATEGORIES) >= MAX_CUSTOM_CATEGORIES:
            raise HTTPException(422, f"You can make up to {MAX_CUSTOM_CATEGORIES} categories of your own.")
        db.add(CustomCategory(user_id=user.id, name=name))
        db.commit()
        return CategoryOut(name=name, custom=True)

    @app.delete("/categories/{name}", status_code=204)
    def delete_category(name: str, db: DB, user: Me):
        """Remove one of your own categories. Its entries move to Other; its budget and rules are removed."""
        row = db.scalar(select(CustomCategory).where(
            CustomCategory.user_id == user.id, func.lower(CustomCategory.name) == name.strip().lower()
        ))
        if row is None:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "There is no category of yours with that name.")
        for e in db.scalars(select(Entry).where(Entry.user_id == user.id, Entry.category == row.name)):
            e.category = "Other"
        db.execute(delete(Rule).where(Rule.user_id == user.id, Rule.category == row.name))
        db.execute(delete(Budget).where(Budget.user_id == user.id, Budget.category == row.name))
        db.delete(row)
        db.commit()
        return Response(status_code=204)

    # ----- rules -----
    @app.get("/rules", response_model=list[RuleOut])
    def list_rules(db: DB, user: Me):
        return db.scalars(select(Rule).where(Rule.user_id == user.id).order_by(Rule.merchant)).all()

    @app.delete("/rules/{merchant}", status_code=204)
    def delete_rule(merchant: str, db: DB, user: Me):
        rule = db.scalar(
            select(Rule).where(Rule.user_id == user.id, Rule.merchant == merchant.lower())
        )
        if rule is None:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Rule not found.")
        db.delete(rule)
        db.commit()
        return Response(status_code=204)

    # ----- budgets -----
    @app.get("/budgets", response_model=list[BudgetOut])
    def list_budgets(db: DB, user: Me):
        rows = db.scalars(select(Budget).where(Budget.user_id == user.id)).all()
        order = categories_for(db, user)
        return sorted(rows, key=lambda b: order.index(b.category) if b.category in order else len(order))

    @app.put("/budgets/{category}", response_model=BudgetOut)
    def set_budget(category: str, body: BudgetIn, db: DB, user: Me):
        category = known_category(db, user, category)
        row = db.scalar(select(Budget).where(Budget.user_id == user.id, Budget.category == category))
        if row:
            row.amount = body.amount
        else:
            row = Budget(user_id=user.id, category=category, amount=body.amount)
            db.add(row)
        db.commit()
        return row

    @app.delete("/budgets/{category}", status_code=204)
    def delete_budget(category: str, db: DB, user: Me):
        category = known_category(db, user, category)
        row = db.scalar(select(Budget).where(Budget.user_id == user.id, Budget.category == category))
        if row is None:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "No budget set for that category.")
        db.delete(row)
        db.commit()
        return Response(status_code=204)

    # ----- month summary -----
    @app.get("/months/{month}", response_model=MonthOut)
    def month_summary(
        month: Annotated[str, Path(pattern=r"^\d{4}-(0[1-9]|1[0-2])$")],
        db: DB,
        user: Me,
        today: date | None = None,
    ):
        start, end = _month_bounds(month)
        rows = db.scalars(
            select(Entry).where(Entry.user_id == user.id, Entry.day >= start, Entry.day <= end)
        ).all()
        cats = {c: 0 for c in categories_for(db, user)}
        daily: dict[date, int] = {}
        for e in rows:
            cats[e.category] = cats.get(e.category, 0) + e.amount
            daily[e.day] = daily.get(e.day, 0) + e.amount
        total = sum(cats.values())
        days = _days_counted(start, end, today)
        return MonthOut(
            month=month, total=total, daily_avg=(total + days // 2) // days if days else 0,
            days_counted=days, entry_count=len(rows),
            category_totals=cats, daily_totals=dict(sorted(daily.items())),
        )

    # ----- insights -----
    @app.get("/months/{month}/insights", response_model=InsightsOut)
    def month_insights(
        month: Annotated[str, Path(pattern=r"^\d{4}-(0[1-9]|1[0-2])$")],
        db: DB,
        user: Me,
        today: date | None = None,
    ):
        start, end = _month_bounds(month)
        rows = db.scalars(
            select(Entry).where(Entry.user_id == user.id, Entry.day >= start, Entry.day <= end)
        ).all()
        days = _days_counted(start, end, today)
        total = sum(e.amount for e in rows)
        if not rows:
            return InsightsOut(month=month, total=0, top_category=None, top_merchant=None,
                               heaviest_day=None, no_spend_days=days, days_counted=days)

        cats: dict[str, int] = {}
        daily: dict[date, int] = {}
        merchants: dict[str, list[int]] = {}
        for e in rows:
            cats[e.category] = cats.get(e.category, 0) + e.amount
            daily[e.day] = daily.get(e.day, 0) + e.amount
            m = merchants.setdefault(e.merchant.lower(), [e.merchant, 0, 0])
            m[1] += 1
            m[2] += e.amount

        top_name = max(cats, key=lambda c: cats[c])
        prev_end = start - timedelta(days=1)
        prev_start = prev_end.replace(day=1)
        previous = db.scalar(
            select(func.coalesce(func.sum(Entry.amount), 0)).where(
                Entry.user_id == user.id, Entry.category == top_name,
                Entry.day >= prev_start, Entry.day <= prev_end,
            )
        ) or 0
        top_amount = cats[top_name]
        change = round((top_amount - previous) * 100 / previous) if previous else None
        name, count, amount = max(merchants.values(), key=lambda m: (m[2], m[1]))
        day, day_amount = max(daily.items(), key=lambda kv: (kv[1], kv[0]))
        spent_days = sum(1 for d in daily if _counted(d, today))
        return InsightsOut(
            month=month, total=total,
            top_category=TopCategory(
                name=top_name, amount=top_amount, percent=round(top_amount * 100 / total),
                previous_amount=previous, change_percent=change,
            ),
            top_merchant=TopMerchant(name=name, count=count, amount=amount),
            heaviest_day=HeaviestDay(day=day, amount=day_amount),
            no_spend_days=max(days - spent_days, 0), days_counted=days,
        )

    return app


def _matches(word: str):
    """An entry matches a searched word by its name, note, typed text, category or exact amount."""
    # autoescape: a typed % or _ is looked for as it is, not treated as a wildcard.
    found = [c.icontains(word, autoescape=True) for c in (Entry.merchant, Entry.note, Entry.raw, Entry.category)]
    number = word.lstrip("₹").replace(",", "")
    if re.fullmatch(r"[0-9]{1,8}", number):
        found.append(Entry.amount == int(number))
    return or_(*found)


def _safe_cell(value: str) -> str:
    """Stop a spreadsheet from running a typed note like "=1+1" as a formula."""
    return "'" + value if value[:1] in ("=", "+", "-", "@", "\t", "\r") else value


def _days_counted(start: date, end: date, today: date | None) -> int:
    """Days of the month that count: so far in the running month, all of a past month, none of a future one."""
    if today is None or today > end:
        return end.day
    return 0 if today < start else today.day


def _counted(day: date, today: date | None) -> bool:
    return today is None or day <= today


def _month_bounds(month: str) -> tuple[date, date]:
    year, mon = int(month[:4]), int(month[5:])
    return date(year, mon, 1), date(year, mon, calendar.monthrange(year, mon)[1])


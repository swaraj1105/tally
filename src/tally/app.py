"""The Tally HTTP API."""

import calendar
import os
from datetime import date
from typing import Annotated, Iterator, Literal

from fastapi import Depends, FastAPI, HTTPException, Path, Query, Response, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, EmailStr, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session, sessionmaker

from .db import Base, Entry, Rule, User, make_engine
from .dictionary import CATEGORIES
from .parser import parse_note
from .security import DUMMY_HASH, hash_password, make_token, read_token, verify_password

Category = Literal["Food", "Transport", "Bills", "Other"]


# ---------- request and response shapes ----------
class Credentials(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=200)


class TokenOut(BaseModel):
    token: str


class MeOut(BaseModel):
    id: int
    email: str


class NoteIn(BaseModel):
    note: str = Field(min_length=1, max_length=500)
    day: date | None = None    # the day selected in the app; used when the note names no date
    today: date | None = None  # the client's today, so "yesterday" is right in every timezone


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


class CategoryIn(BaseModel):
    category: Category


class RuleOut(BaseModel):
    merchant: str
    category: str
    model_config = {"from_attributes": True}


class MonthOut(BaseModel):
    month: str
    total: int
    daily_avg: int
    entry_count: int
    category_totals: dict[str, int]
    daily_totals: dict[date, int]


# ---------- app ----------
def create_app(database_url: str | None = None, secret: str | None = None) -> FastAPI:
    database_url = database_url or os.environ.get("DATABASE_URL", "sqlite:///./tally.db")
    secret = secret or os.environ.get("TALLY_SECRET")
    if not secret or len(secret) < 32:
        raise RuntimeError("Set TALLY_SECRET to a random string of at least 32 characters.")

    engine = make_engine(database_url)
    Base.metadata.create_all(engine)
    SessionLocal = sessionmaker(engine, expire_on_commit=False)
    bearer = HTTPBearer(auto_error=False)
    app = FastAPI(title="Tally")

    def get_db() -> Iterator[Session]:
        with SessionLocal() as session:
            yield session

    DB = Annotated[Session, Depends(get_db)]

    def current_user(
        db: DB, creds: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)]
    ) -> User:
        user_id = read_token(creds.credentials, secret) if creds else None
        user = db.get(User, user_id) if user_id else None
        if user is None:
            raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Sign in to continue.")
        return user

    Me = Annotated[User, Depends(current_user)]

    def rules_for(db: Session, user: User) -> dict[str, str]:
        rows = db.scalars(select(Rule).where(Rule.user_id == user.id))
        return {r.merchant: r.category for r in rows}

    def own_entry(db: Session, user: User, entry_id: int) -> Entry:
        entry = db.get(Entry, entry_id)
        if entry is None or entry.user_id != user.id:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Entry not found.")
        return entry

    # ----- auth -----
    @app.post("/auth/register", response_model=TokenOut, status_code=201)
    def register(body: Credentials, db: DB):
        email = body.email.lower()
        if db.scalar(select(User).where(User.email == email)):
            raise HTTPException(status.HTTP_409_CONFLICT, "That email already has an account.")
        user = User(email=email, password_hash=hash_password(body.password))
        db.add(user)
        db.commit()
        return TokenOut(token=make_token(user.id, secret))

    @app.post("/auth/login", response_model=TokenOut)
    def login(body: Credentials, db: DB):
        user = db.scalar(select(User).where(User.email == body.email.lower()))
        ok = verify_password(body.password, user.password_hash if user else DUMMY_HASH)
        if not user or not ok:
            raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Email or password is wrong.")
        return TokenOut(token=make_token(user.id, secret))

    @app.get("/me", response_model=MeOut)
    def me(user: Me):
        return MeOut(id=user.id, email=user.email)

    # ----- entries -----
    @app.post("/entries", response_model=EntryOut, status_code=201)
    def add_entry(body: NoteIn, db: DB, user: Me):
        parsed = parse_note(
            body.note, today=body.today, default_day=body.day, learned=rules_for(db, user)
        )
        if parsed is None:
            raise HTTPException(
                422, 'Add an amount, for example "chai 20".'
            )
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
            body.note, today=body.today, default_day=body.day, learned=rules_for(db, user)
        )
        return None if parsed is None else ParseOut(**{k: getattr(parsed, k) for k in ParseOut.model_fields})

    @app.get("/entries", response_model=list[EntryOut])
    def list_entries(
        db: DB,
        user: Me,
        month: Annotated[str | None, Query(pattern=r"^\d{4}-(0[1-9]|1[0-2])$")] = None,
        day: date | None = None,
        category: Category | None = None,
    ):
        q = select(Entry).where(Entry.user_id == user.id)
        if month:
            start, end = _month_bounds(month)
            q = q.where(Entry.day >= start, Entry.day <= end)
        if day:
            q = q.where(Entry.day == day)
        if category:
            q = q.where(Entry.category == category)
        return db.scalars(q.order_by(Entry.day.desc(), Entry.id.desc())).all()

    @app.delete("/entries/{entry_id}", status_code=204)
    def delete_entry(entry_id: int, db: DB, user: Me):
        db.delete(own_entry(db, user, entry_id))
        db.commit()
        return Response(status_code=204)

    @app.patch("/entries/{entry_id}", response_model=EntryOut)
    def set_category(entry_id: int, body: CategoryIn, db: DB, user: Me):
        """Teach Tally: this merchant is this category, now and for new notes."""
        entry = own_entry(db, user, entry_id)
        key = entry.merchant.lower()
        rule = db.scalar(select(Rule).where(Rule.user_id == user.id, Rule.merchant == key))
        if rule:
            rule.category = body.category
        else:
            db.add(Rule(user_id=user.id, merchant=key, category=body.category))
        same = db.scalars(
            select(Entry).where(Entry.user_id == user.id, func.lower(Entry.merchant) == key)
        )
        for e in same:
            e.category = body.category
        db.commit()
        db.refresh(entry)
        return entry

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
        cats = {c: 0 for c in CATEGORIES}
        daily: dict[date, int] = {}
        for e in rows:
            cats[e.category] = cats.get(e.category, 0) + e.amount
            daily[e.day] = daily.get(e.day, 0) + e.amount
        total = sum(cats.values())
        # In the running month, average over the days so far; otherwise the whole month.
        days = today.day if today and start <= today <= end else end.day
        return MonthOut(
            month=month, total=total, daily_avg=(total + days // 2) // days, entry_count=len(rows),
            category_totals=cats, daily_totals=dict(sorted(daily.items())),
        )

    return app


def _month_bounds(month: str) -> tuple[date, date]:
    year, mon = int(month[:4]), int(month[5:])
    return date(year, mon, 1), date(year, mon, calendar.monthrange(year, mon)[1])


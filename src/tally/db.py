from __future__ import annotations

from datetime import date, datetime, timezone

from sqlalchemy import Date, DateTime, ForeignKey, Integer, String, UniqueConstraint, create_engine, inspect, text
from sqlalchemy.engine import Engine
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship
from sqlalchemy.pool import StaticPool


def _now() -> datetime:
    return datetime.now(timezone.utc)


class Base(DeclarativeBase):
    pass


class User(Base):
    __tablename__ = "users"
    id: Mapped[int] = mapped_column(primary_key=True)
    email: Mapped[str] = mapped_column(String(254), unique=True, index=True)
    password_hash: Mapped[str] = mapped_column(String(300))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)


class Entry(Base):
    __tablename__ = "entries"
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    day: Mapped[date] = mapped_column(Date, index=True)
    raw: Mapped[str] = mapped_column(String(500))
    merchant: Mapped[str] = mapped_column(String(100))
    amount: Mapped[int] = mapped_column(Integer)
    category: Mapped[str] = mapped_column(String(20))
    note: Mapped[str] = mapped_column(String(500), default="")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)
    # Set by the app for each typed note ("<id>:<n>" per item), so a resend is recognised and not saved twice.
    client_id: Mapped[str | None] = mapped_column(String(80), default=None)


class Rule(Base):
    """A merchant the user has taught Tally: merchant (lowercase) -> category."""

    __tablename__ = "rules"
    __table_args__ = (UniqueConstraint("user_id", "merchant"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    merchant: Mapped[str] = mapped_column(String(100))
    category: Mapped[str] = mapped_column(String(20))


class CustomCategory(Base):
    """A category the user made, on top of the built-in ones."""

    __tablename__ = "custom_categories"
    __table_args__ = (UniqueConstraint("user_id", "name"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    name: Mapped[str] = mapped_column(String(20))


class Budget(Base):
    """A monthly limit, in rupees, for one category."""

    __tablename__ = "budgets"
    __table_args__ = (UniqueConstraint("user_id", "category"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    category: Mapped[str] = mapped_column(String(20))
    amount: Mapped[int] = mapped_column(Integer)


def make_engine(url: str) -> Engine:
    # Hosts hand out "postgres://" or "postgresql://"; SQLAlchemy needs to be told which driver.
    for prefix in ("postgres://", "postgresql://"):
        if url.startswith(prefix):
            url = "postgresql+psycopg://" + url[len(prefix):]
    if url.startswith("sqlite"):
        kwargs: dict = {"connect_args": {"check_same_thread": False}}
        if ":memory:" in url or url == "sqlite://":
            kwargs["poolclass"] = StaticPool
        return create_engine(url, **kwargs)
    return create_engine(url, pool_pre_ping=True)


def init_db(engine: Engine) -> None:
    """Create missing tables, and bring a database made by an older version up to date."""
    Base.metadata.create_all(engine)
    with engine.begin() as conn:
        if "client_id" not in {c["name"] for c in inspect(conn).get_columns("entries")}:
            conn.execute(text("ALTER TABLE entries ADD COLUMN client_id VARCHAR(80)"))
        # Rows without a client_id never clash: NULLs count as different in a unique index.
        conn.execute(text(
            "CREATE UNIQUE INDEX IF NOT EXISTS uq_entries_user_client ON entries (user_id, client_id)"
        ))

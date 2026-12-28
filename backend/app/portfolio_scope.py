from collections.abc import Iterator
from contextlib import contextmanager
from typing import TYPE_CHECKING

from sqlalchemy import ForeignKey, event, func, select
from sqlalchemy.engine import Connection
from sqlalchemy.orm import Mapped, ORMExecuteState, Session, mapped_column, with_loader_criteria

from app.domain.permissions import Role

if TYPE_CHECKING:
    from app.models import User


class PortfolioRecord:
    # Null keeps the original staff portfolio shared across its existing roles.
    portfolio_owner_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), index=True)


def owner_for(user: "User") -> int | None:
    if user.role == Role.PERSONAL:
        if user.id is None:
            raise ValueError("A personal portfolio needs a saved account.")
        return user.id
    return None


def current_owner(db: Session) -> int | None:
    return db.info.get("portfolio_owner_id")


def _set_local(connection: Connection, owner: int | None) -> None:
    # Transaction-local settings cannot leak through a pooled connection.
    value = "" if owner is None else str(owner)
    connection.execute(select(func.set_config("portview.portfolio_owner_id", value, True)))


@event.listens_for(Session, "after_begin")
def _apply_owner(db: Session, transaction, connection: Connection) -> None:
    owner = current_owner(db)
    if owner is not None and not transaction.nested:
        _set_local(connection, owner)


def select_portfolio(db: Session, owner: int | None) -> None:
    if current_owner(db) == owner:
        return
    db.info["portfolio_owner_id"] = owner
    if db.in_transaction():
        _set_local(db.connection(), owner)


@contextmanager
def portfolio_for(db: Session, user: "User") -> Iterator[None]:
    previous = current_owner(db)
    select_portfolio(db, owner_for(user))
    try:
        yield
    finally:
        select_portfolio(db, previous)


@event.listens_for(Session, "do_orm_execute")
def _filter_portfolio(state: ORMExecuteState) -> None:
    # Apply the same boundary for database roles that bypass row security.
    if not state.is_orm_statement or state.is_insert:
        return
    owner = current_owner(state.session)
    if owner is None:
        condition = lambda row: row.portfolio_owner_id.is_(None)
    else:
        condition = lambda row: row.portfolio_owner_id == owner
    state.statement = state.statement.options(
        with_loader_criteria(
            PortfolioRecord, condition, include_aliases=True, propagate_to_loaders=False
        )
    )


@event.listens_for(Session, "before_flush")
def _protect_writes(db: Session, flush_context, instances) -> None:
    owner = current_owner(db)
    for row in db.new:
        if isinstance(row, PortfolioRecord):
            row.portfolio_owner_id = owner
    for row in db.dirty.union(db.deleted):
        if isinstance(row, PortfolioRecord) and row.portfolio_owner_id != owner:
            raise ValueError("Cannot change a different portfolio.")

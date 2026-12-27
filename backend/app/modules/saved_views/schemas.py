from datetime import date
from typing import Annotated, Literal, Self
from uuid import UUID

from pydantic import (
    BaseModel,
    BeforeValidator,
    ConfigDict,
    Field,
    StrictBool,
    field_validator,
    model_validator,
)

from app.domain.trades import TradeSide, TradeSort


def calendar_date(value: object) -> date:
    if isinstance(value, str) and len(value) == 10:
        return date.fromisoformat(value)
    if isinstance(value, date):
        return value
    raise ValueError("Use a calendar date.")


ViewDate = Annotated[date, BeforeValidator(calendar_date)]
Direction = Literal["ascending", "descending"]
HoldingSort = Literal[
    "ticker",
    "sector",
    "quantity",
    "average_cost",
    "last_price",
    "day_change",
    "cost_basis",
    "market_value",
    "unrealised_pnl",
    "weight",
    "realised_pnl",
]


class HoldingsView(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    page: Literal["holdings"]
    search: str = Field(default="", max_length=200)
    sector: str = Field(default="", max_length=100)
    asset_class: str = Field(default="", max_length=50)
    show_closed: StrictBool = False
    as_of: ViewDate | None = None
    sort: HoldingSort | None = None
    direction: Direction = "ascending"
    hidden_columns: list[HoldingSort] = Field(default_factory=list, max_length=10)

    @model_validator(mode="after")
    def visible_columns(self) -> Self:
        hidden = set(self.hidden_columns)
        if len(hidden) != len(self.hidden_columns):
            raise ValueError("Choose each column only once.")
        if "ticker" in hidden or self.sort in hidden:
            raise ValueError("Keep the security and sort columns visible.")
        return self

    @field_validator("search", "sector", "asset_class")
    @classmethod
    def single_line(cls, value: str) -> str:
        if not value.isprintable():
            raise ValueError("Use a single line of text.")
        return value


class TradesView(BaseModel):
    model_config = ConfigDict(extra="forbid")
    page: Literal["trades"]
    ticker: str = Field(default="", pattern=r"^[A-Z0-9]{0,12}$")
    side: TradeSide | None = None
    date_from: ViewDate | None = None
    date_to: ViewDate | None = None
    sort: TradeSort = TradeSort.TRADE_DATE
    direction: Direction = "descending"

    @model_validator(mode="after")
    def date_order(self) -> Self:
        if self.date_from and self.date_to and self.date_from > self.date_to:
            raise ValueError("The start date must not be after the end date.")
        return self


class ViewInput(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    name: str = Field(min_length=1, max_length=60)
    settings: HoldingsView | TradesView = Field(discriminator="page")

    @field_validator("name")
    @classmethod
    def tidy_name(cls, name: str) -> str:
        if not name.isprintable():
            raise ValueError("Use a single line of text.")
        return " ".join(name.split())


class ViewUpdate(ViewInput):
    revision: int = Field(ge=1, strict=True)


class SavedViewRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: UUID
    name: str
    settings: HoldingsView | TradesView = Field(discriminator="page")
    revision: int


class SavedViewList(BaseModel):
    can_manage: bool
    limit: int
    items: list[SavedViewRead]

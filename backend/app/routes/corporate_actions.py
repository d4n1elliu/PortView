from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import User
from app.routes.dependencies import PageParams, page_params, require_permission
from app.schemas.common import Page
from app.schemas.corporate_actions import (
    ConfirmSplit,
    ReverseSplit,
    SplitInput,
    SplitPreview,
    SplitRead,
)
from app.services import corporate_actions
from app.services.permissions import Permission

router = APIRouter(prefix="/corporate-actions", tags=["corporate actions"])
operations = require_permission(Permission.IMPORT_TRADES)


@router.get("", response_model=Page[SplitRead])
def splits(
    ticker: str | None = Query(None, max_length=12),
    page: PageParams = Depends(page_params),
    db: Session = Depends(get_db),
):
    return corporate_actions.list_splits(db, ticker, page.limit, page.offset)


@router.post("/preview", response_model=SplitPreview, dependencies=[Depends(operations)])
def preview(data: SplitInput, db: Session = Depends(get_db)):
    result, _ = corporate_actions.review_split(db, data)
    return result


@router.post("", response_model=SplitRead, status_code=201)
def record(data: ConfirmSplit, db: Session = Depends(get_db), user: User = Depends(operations)):
    return corporate_actions.record_split(db, data, user)


@router.post("/{split_id}/reverse", status_code=204)
def reverse(
    split_id: int,
    data: ReverseSplit,
    db: Session = Depends(get_db),
    user: User = Depends(operations),
):
    corporate_actions.reverse_split(db, split_id, data.reason, user)

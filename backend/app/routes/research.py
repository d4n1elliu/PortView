"""Endpoints for research documents. They answer 404 while the AI features are off."""

from __future__ import annotations

from datetime import date
from typing import TYPE_CHECKING

from fastapi import APIRouter, Depends, Form, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.ai import library, research
from app.ai.providers import get_embeddings
from app.database import get_db
from app.domain.permissions import Permission
from app.models import Security, User
from app.models.research import TITLE_LENGTH
from app.routes.dependencies import (
    PageParams,
    UploadedFile,
    get_current_user,
    page_params,
    read_research_upload,
    require_ai_enabled,
    require_permission,
)
from app.routes.errors import IMPORT_ERROR_RESPONSES
from app.schemas.research import (
    LibraryPage,
    LibraryQuery,
    ResearchDocumentDetailRead,
    ResearchDocumentRead,
)
from app.services import securities
from app.services.market_time import market_today

if TYPE_CHECKING:
    from langchain_core.embeddings import Embeddings

router = APIRouter(
    prefix="/research", tags=["research"], dependencies=[Depends(require_ai_enabled)]
)


@router.get("/library", response_model=LibraryPage)
def search_library(
    query: LibraryQuery = Depends(),
    page: PageParams = Depends(page_params),
    db: Session = Depends(get_db),
):
    """Search metadata and passages. Format counts reflect the other filters before pagination."""
    if query.date_from and query.date_to and query.date_from > query.date_to:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT, "The start date must not be after the end date."
        )
    return library.search(db, query, page.limit, page.offset)


@router.get("/documents", response_model=list[ResearchDocumentRead])
def list_documents(
    ticker: str | None = Query(None, max_length=12, description="Only notes about this ticker."),
    db: Session = Depends(get_db),
):
    """List the research documents, newest first."""
    security = _known_security(db, ticker) if ticker else None
    documents = research.list_documents(db, security)
    return [ResearchDocumentRead.from_document(found) for found in documents]


@router.get("/documents/{document_id}", response_model=ResearchDocumentDetailRead)
def read_document(document_id: int, db: Session = Depends(get_db)):
    """Return one research document with the chunks its text was split into."""
    document = research.find_document(db, document_id)
    if document is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No research document has this id.")
    return ResearchDocumentDetailRead.from_document(document)


@router.post(
    "/documents",
    response_model=ResearchDocumentRead,
    status_code=status.HTTP_201_CREATED,
    responses=IMPORT_ERROR_RESPONSES,
    dependencies=[Depends(require_permission(Permission.UPLOAD_RESEARCH))],
)
def upload_document(
    title: str = Form(min_length=1, max_length=TITLE_LENGTH),
    ticker: str = Form(),
    document_date: date = Form(),
    upload: UploadedFile = Depends(read_research_upload),
    user: User = Depends(get_current_user),
    embeddings: Embeddings = Depends(get_embeddings),
    db: Session = Depends(get_db),
):
    """Upload a PDF, Markdown or text file about one security. Its text is split and embedded.

    Needs the permission to upload research. A file that was uploaded before is refused.
    """
    security = _known_security(db, ticker)
    if document_date > market_today():
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            "The date of the document cannot be in the future.",
        )
    details = research.ResearchUpload(upload.file_name, upload.content, title, document_date)
    document = research.add_document(db, embeddings, details, security, user)
    return ResearchDocumentRead.from_document(document)


def _known_security(db: Session, ticker: str) -> Security:
    security = securities.find_by_ticker(db, ticker)
    if security is None:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT, f"No security has the ticker '{ticker}'."
        )
    return security

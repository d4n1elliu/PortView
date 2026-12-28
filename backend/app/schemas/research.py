import datetime
from typing import Literal

from pydantic import BaseModel, Field

from app.models import ResearchDocument
from app.schemas.common import Page


class LibraryQuery(BaseModel):
    q: str = Field(default="", max_length=200, pattern=r"^[^\x00]*$")
    ticker: str | None = Field(default=None, max_length=12, pattern="^[a-zA-Z0-9]+$")
    date_from: datetime.date | None = None
    date_to: datetime.date | None = None
    format: Literal["pdf", "md", "txt"] | None = None
    sort: Literal[
        "document_date", "title", "ticker", "created_at", "uploaded_by", "chunk_count"
    ] = "document_date"
    order: Literal["asc", "desc"] = "desc"


class ResearchChunkRead(BaseModel):
    id: int
    position: int
    text: str


class ResearchDocumentRead(BaseModel):
    id: int
    title: str
    file_name: str
    ticker: str
    document_date: datetime.date
    chunk_count: int
    uploaded_by: str
    created_at: datetime.datetime

    @classmethod
    def from_document(cls, document: ResearchDocument) -> "ResearchDocumentRead":
        return cls(**_summary(document))


class LibraryDocument(ResearchDocumentRead):
    match_position: int | None
    excerpt: str | None


class FormatCounts(BaseModel):
    all: int
    pdf: int
    md: int
    txt: int


class LibraryPage(Page[LibraryDocument]):
    formats: FormatCounts
    tickers: list[str]


class ResearchDocumentDetailRead(ResearchDocumentRead):
    chunks: list[ResearchChunkRead]

    @classmethod
    def from_document(cls, document: ResearchDocument) -> "ResearchDocumentDetailRead":
        chunks = [
            ResearchChunkRead(id=chunk.id, position=chunk.position, text=chunk.text)
            for chunk in document.chunks
        ]
        return cls(**_summary(document), chunks=chunks)


def _summary(document: ResearchDocument) -> dict:
    return {
        "id": document.id,
        "title": document.title,
        "file_name": document.file_name,
        "ticker": document.security.ticker,
        "document_date": document.document_date,
        "chunk_count": len(document.chunks),
        "uploaded_by": document.uploaded_by.name,
        "created_at": document.created_at,
    }

"""Uploading research and reading it back, with PostgreSQL behind it and fake embeddings."""

from datetime import date

import pytest
from sqlalchemy import select

from ai_fakes import FakeEmbeddings
from app.ai.providers import get_embeddings
from app.main import app
from app.models import ResearchChunk, ResearchDocument, Role
from app.models.research import EMBEDDING_DIMENSIONS
from factories import make_pdf, make_security, make_user, sign_in

NOTE = b"# BHP\n\nIron ore shipments rose and unit costs stayed flat."
DETAILS = {"title": "BHP outlook", "ticker": "bhp", "document_date": "2026-10-12"}


@pytest.fixture
def signed_in(db, save, client_with_session, monkeypatch):
    monkeypatch.setattr("app.routes.dependencies.AI_ENABLED", True)
    app.dependency_overrides[get_embeddings] = FakeEmbeddings
    save(make_security("BHP"))

    def client_as(role: Role):
        save(make_user(role))
        client = client_with_session(db)
        sign_in(client, role)
        return client

    return client_as


def upload(client, file_name="bhp.md", content=NOTE, **changed):
    files = {"file": (file_name, content, "application/octet-stream")}
    return client.post("/research/documents", data={**DETAILS, **changed}, files=files)


def test_an_uploaded_note_is_split_embedded_and_listed(signed_in, db):
    client = signed_in(Role.ANALYST)

    response = upload(client)

    assert response.status_code == 201
    document = response.json()
    assert document["title"] == "BHP outlook"
    assert document["ticker"] == "BHP"
    assert document["document_date"] == "2026-10-12"
    assert document["chunk_count"] == 1
    assert document["uploaded_by"] == "Test analyst"
    assert client.get("/research/documents").json() == [document]
    chunk = db.scalars(select(ResearchChunk)).one()
    assert len(chunk.embedding) == EMBEDDING_DIMENSIONS


def test_a_document_is_read_with_its_chunks_in_order(signed_in):
    client = signed_in(Role.ANALYST)
    long_note = " ".join(f"Sentence {number} is about iron ore." for number in range(120))
    document_id = upload(client, content=long_note.encode()).json()["id"]

    document = client.get(f"/research/documents/{document_id}").json()

    positions = [chunk["position"] for chunk in document["chunks"]]
    assert positions == list(range(1, document["chunk_count"] + 1))
    assert len(positions) > 1
    assert document["chunks"][0]["text"].startswith("Sentence 0 is about iron ore.")


def test_a_pdf_is_read(signed_in):
    client = signed_in(Role.OPERATIONS)

    document_id = upload(client, "bhp.pdf", make_pdf("Copper output grew.")).json()["id"]

    chunks = client.get(f"/research/documents/{document_id}").json()["chunks"]
    assert [chunk["text"] for chunk in chunks] == ["Copper output grew."]


def test_the_same_file_cannot_be_uploaded_twice(signed_in):
    client = signed_in(Role.ANALYST)
    upload(client)

    response = upload(client, title="The same note again")

    assert response.status_code == 409
    assert response.json() == {
        "detail": "This file was already uploaded as 'BHP outlook'. Nothing was saved."
    }
    assert len(client.get("/research/documents").json()) == 1


def test_a_portfolio_manager_can_read_research_but_not_upload_it(signed_in):
    client = signed_in(Role.PORTFOLIO_MANAGER)

    assert upload(client).status_code == 403
    assert client.get("/research/documents").json() == []


@pytest.mark.parametrize(
    ("changed", "status", "detail"),
    [
        ({"ticker": "XYZ"}, 422, "No security has the ticker 'XYZ'."),
        (
            {"document_date": "2999-01-01"},
            422,
            "The date of the document cannot be in the future.",
        ),
        ({"file_name": "bhp.docx"}, 400, "The file must be a .pdf or .md or .txt file."),
        ({"content": b"  "}, 400, "The file has no text that can be read."),
    ],
    ids=["unknown ticker", "future date", "wrong file type", "no text"],
)
def test_an_upload_that_cannot_be_used_saves_nothing(signed_in, changed, status, detail):
    client = signed_in(Role.ANALYST)

    response = upload(client, **changed)

    assert response.status_code == status
    assert response.json() == {"detail": detail}
    assert client.get("/research/documents").json() == []


def test_a_document_that_does_not_exist_is_not_found(signed_in):
    response = signed_in(Role.ANALYST).get("/research/documents/999")

    assert response.status_code == 404
    assert response.json() == {"detail": "No research document has this id."}


def library(client, **filters):
    response = client.get("/research/library", params=filters)
    assert response.status_code == 200, response.text
    return response.json()


def test_search_links_to_the_strongest_matching_passage_only_once(signed_in):
    client = signed_in(Role.ANALYST)
    content = (
        "Markets were steady. " * 41
        + "\n\n## Copper shipments\n\n"
        + "Copper shipments accelerated. " * 25
    )
    document = upload(client, content=content.encode()).json()
    upload(client, "other.txt", b"Copper production fell.")

    page = library(client, q="  SHIPMENT copper ")

    assert page["total"] == 1
    item = page["items"][0]
    chunks = client.get(f"/research/documents/{document['id']}").json()["chunks"]
    assert "Copper shipments" in chunks[0]["text"]
    assert item["match_position"] == 2
    assert "accelerated" in item["excerpt"]
    assert "Copper shipments" in item["excerpt"]
    assert "<b>" not in item["excerpt"]
    assert {key: item[key] for key in document} == document
    assert "chunks" not in item


def test_library_searches_literal_metadata_and_counts_formats_before_paging(signed_in, save):
    client = signed_in(Role.OPERATIONS)
    save(make_security("CBA"))
    note = upload(client, "pricing_12.MD", title="Costs +5%").json()
    upload(client, "fees.PDF", make_pdf("Flat costs."), title="Charges")
    upload(client, "memo.txt", b"Rate cuts.", ticker="CBA", title="Rates")
    upload(client, "old.txt", b"Past performance.", document_date="2025-01-01")

    for q in ("%", "_12", "COSTS +5"):
        page = library(client, q=q)
        assert page["items"] == [{**note, "match_position": None, "excerpt": None}]
    assert library(client, q="test OpErAtions")["total"] == 4
    assert library(client, q="cba")["total"] == 1
    day = DETAILS["document_date"]
    filters = {"ticker": "bhp", "date_from": day, "date_to": day, "limit": 1}
    page = library(client, **filters, sort="title", order="asc")
    assert page["tickers"] == ["BHP", "CBA"]
    assert page["formats"] == {"all": 2, "md": 1, "pdf": 1, "txt": 0}
    assert page["total"] == 2
    assert [item["title"] for item in page["items"]] == ["Charges"]
    second = library(client, **filters, sort="title", order="asc", offset=1)
    assert [item["id"] for item in second["items"]] == [note["id"]]
    markdown = library(client, **filters, format="md")
    assert markdown["total"] == 1
    assert markdown["formats"] == page["formats"]
    assert markdown["items"] == second["items"]
    assert library(client, **filters, format="txt")["items"] == []
    assert library(client, ticker="XYZ")["total"] == 0


def test_library_keeps_the_format_of_a_long_filename(signed_in):
    client = signed_in(Role.ANALYST)
    upload(client, "report" * 50 + ".txt")
    assert library(client, format="txt")["total"] == 1


def test_library_includes_older_documents_and_stably_orders_ties(signed_in, save):
    client = signed_in(Role.PORTFOLIO_MANAGER)
    assert library(client)["tickers"] == []
    security = save(make_security("CBA"))
    save(
        *(
            ResearchDocument(
                title=f"Note {i}",
                file_name="research.txt",
                file_hash=f"{i:064x}",
                document_date=date(2025, 1, 1),
                security=security,
                uploaded_by_id=1,
            )
            for i in range(501)
        )
    )
    page = library(client, limit=2, offset=499)
    assert page["total"] == 501
    assert [item["title"] for item in page["items"]] == ["Note 1", "Note 0"]
    assert library(client, q="Note 0")["total"] == 1
    assert library(client, offset=501)["items"] == []
    assert (
        library(client, sort="chunk_count", order="asc", limit=1)["items"][0]["title"] == "Note 0"
    )


@pytest.mark.parametrize(
    "params",
    [
        {"date_from": "2025-12-01", "date_to": "2025-11-30"},
        {"format": "exe"},
        {"limit": 0},
        {"offset": -2},
        {"sort": "unknown"},
        {"order": "other"},
        {"q": "abc\x00"},
        {"q": "X" * 201},
    ],
)
def test_library_rejects_invalid_filters(signed_in, params):
    client = signed_in(Role.PORTFOLIO_MANAGER)
    assert client.get("/research/library", params=params).status_code == 422

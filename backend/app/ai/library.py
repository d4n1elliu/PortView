from sqlalchemy import Select, and_, func, null, or_, select
from sqlalchemy.dialects.postgresql import distinct_on
from sqlalchemy.orm import Session

from app.models import ResearchChunk, ResearchDocument, Security, User
from app.models.research import TEXT_SEARCH_LANGUAGE
from app.schemas.research import FormatCounts, LibraryDocument, LibraryPage, LibraryQuery


def _matches(query: LibraryQuery) -> Select:
    statement = (
        select(
            ResearchDocument.id,
            ResearchDocument.title,
            ResearchDocument.file_name,
            ResearchDocument.document_date,
            ResearchDocument.created_at,
            Security.ticker,
            User.name.label("uploaded_by"),
        )
        .join(ResearchDocument.security)
        .join(ResearchDocument.uploaded_by)
    )
    if query.ticker:
        statement = statement.where(Security.ticker == query.ticker.strip().upper())
    if query.date_from:
        statement = statement.where(ResearchDocument.document_date >= query.date_from)
    if query.date_to:
        statement = statement.where(ResearchDocument.document_date <= query.date_to)

    term = query.q.strip()
    if not term:
        return statement.add_columns(null().label("match_position"))

    # Overlapping passages can repeat a heading. Prefer the strongest match, then the earliest.
    words = func.plainto_tsquery(TEXT_SEARCH_LANGUAGE, term)
    rank = func.ts_rank_cd(ResearchChunk.search_vector, words)
    passages = (
        select(ResearchChunk.document_id, ResearchChunk.position.label("match_position"))
        .where(ResearchChunk.search_vector.op("@@")(words))
        .ext(distinct_on(ResearchChunk.document_id))
        .order_by(ResearchChunk.document_id, rank.desc(), ResearchChunk.position)
        .subquery()
    )
    return (
        statement.outerjoin(passages, passages.c.document_id == ResearchDocument.id)
        .add_columns(passages.c.match_position)
        .where(
            or_(
                ResearchDocument.title.icontains(term, autoescape=True),
                ResearchDocument.file_name.icontains(term, autoescape=True),
                Security.ticker.icontains(term, autoescape=True),
                User.name.icontains(term, autoescape=True),
                passages.c.match_position.is_not(None),
            )
        )
    )


def search(db: Session, query: LibraryQuery, limit: int, offset: int) -> LibraryPage:
    matching = _matches(query)
    formats = {
        kind: func.lower(ResearchDocument.file_name).endswith("." + kind)
        for kind in ("pdf", "md", "txt")
    }
    counts = (
        db.execute(
            matching.with_only_columns(
                func.count().label("all"),
                *(
                    func.count().filter(condition).label(kind)
                    for kind, condition in formats.items()
                ),
            )
        )
        .mappings()
        .one()
    )
    if query.format:
        matching = matching.where(formats[query.format])

    size = (
        select(func.count())
        .where(ResearchChunk.document_id == ResearchDocument.id)
        .correlate(ResearchDocument)
        .scalar_subquery()
    )
    matching = matching.add_columns(size.label("chunk_count"))
    column = matching.selected_columns[query.sort]
    if query.sort in ("title", "uploaded_by"):
        column = func.lower(column)
    order = (column, ResearchDocument.id)
    if query.order == "desc":
        order = (column.desc(), ResearchDocument.id.desc())
    page = matching.order_by(*order).limit(limit).offset(offset)
    if query.q.strip():
        excerpt = func.ts_headline(
            TEXT_SEARCH_LANGUAGE,
            ResearchChunk.text,
            func.plainto_tsquery(TEXT_SEARCH_LANGUAGE, query.q.strip()),
            'StartSel="", StopSel="", MinWords=8, MaxWords=24, MaxFragments=1',
        )
        page = page.outerjoin(
            ResearchChunk,
            and_(
                ResearchChunk.document_id == ResearchDocument.id,
                ResearchChunk.position == matching.selected_columns.match_position,
            ),
        ).add_columns(excerpt.label("excerpt"))
    else:
        page = page.add_columns(null().label("excerpt"))

    tickers = select(Security.ticker).join_from(ResearchDocument, ResearchDocument.security)
    return LibraryPage(
        items=[LibraryDocument.model_validate(row) for row in db.execute(page).mappings()],
        total=counts[query.format or "all"],
        offset=offset,
        limit=limit,
        formats=FormatCounts.model_validate(counts),
        tickers=list(db.scalars(tickers.distinct().order_by(Security.ticker))),
    )

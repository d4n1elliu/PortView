from collections.abc import Iterator
from itertools import chain

from fastapi import Response
from fastapi.responses import StreamingResponse

from app.domain.permissions import Permission
from app.routes.dependencies import require_permission

export_ledgers = require_permission(Permission.EXPORT_LEDGERS)
EXPORT_RESPONSES = {
    200: {"content": {"text/csv": {"schema": {"type": "string"}}}},
    204: {"description": "No active entries match the filters."},
}


def download_csv(filename: str, chunks: Iterator[str]) -> Response:
    first = next(chunks, None)
    if first is None:
        return Response(status_code=204, headers={"Cache-Control": "no-store"})
    return StreamingResponse(
        chain((first,), chunks),
        media_type="text/csv",
        headers={
            "Content-Disposition": f'attachment; filename="{filename}"',
            "Cache-Control": "no-store",
        },
    )

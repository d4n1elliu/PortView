from fastapi import FastAPI, Request, status
from fastapi.exception_handlers import request_validation_exception_handler
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from app.domain.imports import ImportDuplicateError, ImportFileError, ImportRowsError
from app.modules.saved_views.service import ViewConflict
from app.schemas.common import ImportRejected, ImportRowError
from app.services.ledger_errors import InvalidEntry, LedgerError, MatchingTrade, MissingEntry

IMPORT_ERROR_RESPONSES = {
    400: {"description": "The file is not a readable CSV for this import."},
    409: {"description": "The file or selection conflicts with the current ledger."},
    413: {"description": "The file is too large."},
    422: {"model": ImportRejected, "description": "One or more rows are invalid."},
}


def _file_error(request: Request, error: ImportFileError) -> JSONResponse:
    return JSONResponse(status_code=status.HTTP_400_BAD_REQUEST, content={"detail": str(error)})


def _conflict_error(request: Request, error: ImportDuplicateError | ViewConflict) -> JSONResponse:
    return JSONResponse(status_code=status.HTTP_409_CONFLICT, content={"detail": str(error)})


def _rows_error(request: Request, error: ImportRowsError) -> JSONResponse:
    count = len(error.errors)
    body = ImportRejected(
        detail=(
            "The import was rejected and nothing was saved. "
            f"Fix {count} {'error' if count == 1 else 'errors'} and upload the file again."
        ),
        errors=[
            ImportRowError(row=e.row, column=e.column, message=e.message) for e in error.errors
        ],
    )
    return JSONResponse(
        status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, content=body.model_dump()
    )


async def _invalid_request(request: Request, error: RequestValidationError):
    # FastAPI validation errors can echo passwords and reset tokens.
    if request.url.path.startswith("/auth/"):
        return JSONResponse(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            content={"detail": "Check the values you entered and try again."},
        )
    return await request_validation_exception_handler(request, error)


def _ledger_error(request: Request, error: LedgerError) -> JSONResponse:
    code = 409
    if isinstance(error, MissingEntry):
        code = 404
    elif isinstance(error, InvalidEntry):
        code = 422
    content = {"detail": str(error)}
    if isinstance(error, MatchingTrade):
        content["code"] = "matching_trade"
    return JSONResponse(status_code=code, content=content)


def register_error_handlers(app: FastAPI) -> None:
    app.add_exception_handler(LedgerError, _ledger_error)
    app.add_exception_handler(RequestValidationError, _invalid_request)
    app.add_exception_handler(ImportFileError, _file_error)
    app.add_exception_handler(ImportDuplicateError, _conflict_error)
    app.add_exception_handler(ViewConflict, _conflict_error)
    app.add_exception_handler(ImportRowsError, _rows_error)

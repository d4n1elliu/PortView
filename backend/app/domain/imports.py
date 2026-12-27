from dataclasses import dataclass


@dataclass(frozen=True)
class RowError:
    """One problem found in a row. The header is row 1."""

    row: int
    column: str
    message: str


class ImportFileError(Exception):
    """The file as a whole cannot be imported."""


class ImportDuplicateError(Exception):
    """The same file was imported before."""


class ImportRowsError(Exception):
    """The file was readable but one or more rows broke a rule."""

    def __init__(self, errors: list[RowError]) -> None:
        super().__init__(f"{len(errors)} row errors")
        self.errors = errors

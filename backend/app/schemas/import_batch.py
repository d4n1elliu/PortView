from datetime import datetime

from pydantic import BaseModel, ConfigDict

from app.models import ImportBatch


class ImportPreviewRow(BaseModel):
    model_config = ConfigDict(json_schema_serialization_defaults_required=True)
    row_number: int
    saved_id: int | None = None
    repeats_row: int | None = None

    @property
    def selected(self) -> bool:
        return self.saved_id is None and self.repeats_row is None


class ImportBatchRead(BaseModel):
    revision: int
    rolled_back_at: datetime | None
    id: int
    file_name: str
    row_count: int
    imported_by: str
    created_at: datetime

    @classmethod
    def from_batch(cls, batch: ImportBatch) -> "ImportBatchRead":
        return cls(
            revision=batch.revision,
            rolled_back_at=batch.rolled_back_at,
            id=batch.id,
            file_name=batch.file_name,
            row_count=batch.row_count,
            imported_by=batch.imported_by.name,
            created_at=batch.created_at,
        )

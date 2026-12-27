from datetime import date

from scripts.seed_research import NOTES_DIR, read_note


def test_every_sample_note_names_its_title_ticker_and_date():
    notes = [read_note(path) for path in sorted(NOTES_DIR.glob("*.md"))]

    assert [ticker for _, ticker in notes] == ["BHP", "CBA", "CSL", "VAS", "WOW"]
    assert all(upload.title and upload.document_date <= date.today() for upload, _ in notes)

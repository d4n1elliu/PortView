import pytest

from app.main import app
from app.modules.income.schemas import IncomeMonth


@pytest.mark.parametrize(
    ("method", "path", "media_type"),
    [
        ("post", "/ai/chat", "text/event-stream"),
        ("get", "/trades/export", "text/csv"),
        ("get", "/cash/export", "text/csv"),
        ("get", "/income/export", "text/csv"),
        ("get", "/portfolio/statement/positions.csv", "text/csv"),
    ],
)
def test_text_responses_declare_only_their_actual_media_type(method, path, media_type):
    response = app.openapi()["paths"][path][method]["responses"]["200"]
    assert response["content"] == {media_type: {"schema": {"type": "string"}}}


def test_password_recovery_documents_the_accepted_message():
    schema = app.openapi()
    response = schema["paths"]["/auth/forgot-password"]["post"]["responses"]["202"]
    ref = response["content"]["application/json"]["schema"]["$ref"]
    message = schema["components"]["schemas"][ref.split("/")[-1]]
    assert message["required"] == ["detail"]
    assert message["properties"]["detail"]["type"] == "string"


def test_monthly_income_includes_zero_amounts_as_decimal_strings():
    month = IncomeMonth(month=1).model_dump(mode="json")
    schema = app.openapi()["components"]["schemas"]["IncomeMonth"]
    assert set(schema["required"]) == set(month)
    for key in ("dividends", "distributions", "total", "previous_total"):
        assert month[key] == "0.00"
        assert schema["properties"][key]["type"] == "string"


@pytest.mark.parametrize(
    "name",
    [
        "CashBalance",
        "CashEntry",
        "TransferRead",
        "TransferDetails",
        "TransferPreviewRow",
        "ImportedTransfer",
        "PaymentPreviewRow",
        "PaymentRead",
        "WatchlistItem",
    ],
)
def test_responses_include_default_fields(name):
    schema = app.openapi()["components"]["schemas"][name]
    assert set(schema["required"]) == set(schema["properties"])


def test_transfer_reference_is_optional_on_input():
    schema = app.openapi()["components"]["schemas"]["TransferInput"]
    assert "reference" not in schema["required"]
    assert schema["properties"]["reference"]["default"] == ""

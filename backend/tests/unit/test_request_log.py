from app.request_log import describe_request


def test_a_request_is_described_by_its_method_path_status_and_time():
    assert describe_request("GET", "/trades", 200, 0.0123) == "GET /trades 200 12ms"

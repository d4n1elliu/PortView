from app.services.users import check_credentials
from factories import USER_PASSWORD, make_user


def test_right_password_gives_the_user():
    user = make_user()

    assert check_credentials(user, USER_PASSWORD) is user


def test_wrong_password_gives_nothing():
    assert check_credentials(make_user(), "wrong password") is None


def test_unknown_email_gives_nothing():
    assert check_credentials(None, USER_PASSWORD) is None


def test_inactive_user_gives_nothing_even_with_the_right_password():
    assert check_credentials(make_user(is_active=False), USER_PASSWORD) is None

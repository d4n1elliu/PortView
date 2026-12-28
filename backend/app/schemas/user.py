import re
from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.domain.permissions import Permission, Role, permissions_of
from app.models import User


class LoginRequest(BaseModel):
    # The limits stop a very long value from being hashed.
    email: str = Field(max_length=254)
    password: str = Field(max_length=1024)


class SessionDetails(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    client_label: str
    created_at: datetime
    expires_at: datetime


class OtherSession(SessionDetails):
    reference: UUID


class SessionOverview(BaseModel):
    current: SessionDetails
    others: list[OtherSession]
    can_manage: bool


class PasswordChange(BaseModel):
    current_password: str = Field(max_length=1024)
    new_password: str = Field(max_length=1024)


class RegistrationRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    email: str = Field(min_length=3, max_length=254)

    @field_validator("email")
    @classmethod
    def validate_email(cls, raw: str) -> str:
        email = raw.strip(" ").lower()
        local, _, domain = email.partition("@")
        atom = r"[a-z0-9!#$%&'*+/=?^_`{|}~-]+"
        label = r"[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?"
        if (
            not raw.isascii()
            or len(local) > 64
            or not re.fullmatch(rf"{atom}(?:\.{atom})*", local)
            or not re.fullmatch(rf"{label}(?:\.{label})+", domain)
        ):
            raise ValueError("Enter a valid email address.")
        return email


class CompleteRegistration(BaseModel):
    model_config = ConfigDict(extra="forbid")
    token: str = Field(min_length=1, max_length=128)
    name: str = Field(min_length=1, max_length=100)
    password: str = Field(max_length=1024)

    @field_validator("name")
    @classmethod
    def validate_name(cls, name: str) -> str:
        if not name.strip() or not name.isprintable():
            raise ValueError("Enter a display name.")
        return name.strip()


class ForgotPassword(BaseModel):
    email: str = Field(min_length=1, max_length=254)


class PasswordResetAccepted(BaseModel):
    detail: str


class ResetPassword(BaseModel):
    token: str = Field(min_length=1, max_length=128)
    new_password: str = Field(max_length=1024)


class UserRead(BaseModel):
    """The signed-in user. The password hash is never returned."""

    email: str
    name: str
    role: Role
    permissions: list[Permission]
    ai_enabled: bool

    @classmethod
    def from_user(cls, user: User, ai_enabled: bool) -> "UserRead":
        return cls(
            email=user.email,
            name=user.name,
            role=user.role,
            permissions=sorted(permissions_of(user.role)),
            ai_enabled=ai_enabled and user.role != Role.PERSONAL,
        )

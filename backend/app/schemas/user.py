from datetime import datetime
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field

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
            ai_enabled=ai_enabled,
        )

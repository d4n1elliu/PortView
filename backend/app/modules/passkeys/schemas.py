from datetime import datetime
from typing import Annotated, Any, Literal, Self
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator

from app.models import AuthMethod
from app.schemas.user import UserRead

Action = Literal["add", "remove", "regenerate", "disable"]
Encoded = Annotated[str, StringConstraints(pattern=r"^[A-Za-z0-9_-]+$", max_length=65536)]
CredentialId = Annotated[Encoded, Field(max_length=1364)]


class PasskeyDetails(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    reference: UUID
    label: str
    created_at: datetime
    last_used_at: datetime | None


class PasskeyOverview(BaseModel):
    can_manage: bool
    passkeys: list[PasskeyDetails]
    recovery_codes_remaining: int


class BeginChange(BaseModel):
    current_password: str = Field(min_length=1, max_length=1024)
    action: Action
    reference: UUID | None = None

    @model_validator(mode="after")
    def target_for_removal(self) -> Self:
        if (self.action == "remove") != (self.reference is not None):
            raise ValueError("Only removal requires a passkey reference.")
        return self


class VerificationChallenge(BaseModel):
    challenge_id: UUID
    authentication_options: dict[str, Any]


class RegistrationChallenge(BaseModel):
    challenge_id: UUID
    registration_options: dict[str, Any]


class Credential(BaseModel):
    id: CredentialId
    rawId: CredentialId
    type: Literal["public-key"]


class Attestation(BaseModel):
    clientDataJSON: Encoded
    attestationObject: Encoded


class Registration(Credential):
    response: Attestation


class RegisterPasskey(BaseModel):
    challenge_id: UUID
    label: Annotated[
        str,
        StringConstraints(
            strip_whitespace=True, min_length=1, max_length=60, pattern=r"^[^\p{C}]+$"
        ),
    ]
    credential: Registration


class Assertion(BaseModel):
    clientDataJSON: Encoded
    authenticatorData: Encoded
    signature: Encoded
    userHandle: Encoded | None = None


class Authentication(Credential):
    response: Assertion


class VerifyFactor(BaseModel):
    challenge_id: UUID
    credential: Authentication | None = None
    recovery_code: str | None = Field(default=None, min_length=1, max_length=64)

    @model_validator(mode="after")
    def one_method(self) -> Self:
        if (self.credential is None) == (self.recovery_code is None):
            raise ValueError("Provide either a passkey or a recovery code.")
        return self

    @property
    def method(self) -> AuthMethod:
        return AuthMethod.PASSKEY if self.credential is not None else AuthMethod.RECOVERY_CODE


class VerifiedLogin(BaseModel):
    user: UserRead
    replacement_code: str | None


class PasskeyChange(BaseModel):
    recovery_codes: list[str]

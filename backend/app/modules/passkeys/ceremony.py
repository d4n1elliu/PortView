from dataclasses import dataclass
from ipaddress import ip_address
from urllib.parse import urlsplit

from webauthn import (
    generate_authentication_options,
    generate_registration_options,
    verify_authentication_response,
    verify_registration_response,
)
from webauthn.helpers import (
    options_to_json_dict,
    parse_authentication_credential_json,
    parse_client_data_json,
    parse_registration_credential_json,
)
from webauthn.helpers.exceptions import WebAuthnException
from webauthn.helpers.structs import (
    AuthenticatorSelectionCriteria,
    PublicKeyCredentialDescriptor,
    ResidentKeyRequirement,
    UserVerificationRequirement,
)

from app import config
from app.models import Passkey, User
from app.modules.passkeys.schemas import Authentication, Registration

INVALID_RESPONSE = (
    WebAuthnException,
    ValueError,
    TypeError,
    LookupError,
    AttributeError,
    OverflowError,
    RecursionError,
)


@dataclass(frozen=True)
class Site:
    origin: str
    rp_id: str


def configured_site() -> Site | None:
    if not config.CORS_ORIGINS:
        return None
    origin = config.CORS_ORIGINS[0]
    try:
        url = urlsplit(origin)
        host = url.hostname
        if not host or url.username is not None or url.path or url.query or url.fragment:
            return None
        if url.scheme != "https" and not (url.scheme == "http" and host == "localhost"):
            return None
        if origin != f"{url.scheme}://{host}" + (f":{url.port}" if url.port else ""):
            return None
    except ValueError:
        return None
    try:
        ip_address(host)
    except ValueError:
        return Site(origin, host)
    return None


def options(
    site: Site, user: User, keys: list[Passkey], challenge: bytes, *, register: bool
) -> dict:
    descriptors = [PublicKeyCredentialDescriptor(id=key.credential_id) for key in keys]
    if register:
        return options_to_json_dict(
            generate_registration_options(
                rp_id=site.rp_id,
                rp_name="PortView",
                user_id=user.passkey_handle.bytes,
                user_name=user.email,
                user_display_name=user.name,
                challenge=challenge,
                exclude_credentials=descriptors,
                authenticator_selection=AuthenticatorSelectionCriteria(
                    resident_key=ResidentKeyRequirement.PREFERRED,
                    user_verification=UserVerificationRequirement.REQUIRED,
                ),
            )
        )
    return options_to_json_dict(
        generate_authentication_options(
            rp_id=site.rp_id,
            challenge=challenge,
            allow_credentials=descriptors,
            user_verification=UserVerificationRequirement.REQUIRED,
        )
    )


def register(site: Site, challenge: bytes, data: Registration) -> tuple[bytes, bytes, int] | None:
    try:
        credential = parse_registration_credential_json(data.model_dump())
        if parse_client_data_json(credential.response.client_data_json).cross_origin:
            return None
        result = verify_registration_response(
            credential=credential,
            expected_challenge=challenge,
            expected_rp_id=site.rp_id,
            expected_origin=site.origin,
            require_user_verification=True,
        )
        if result.credential_id != credential.raw_id or len(result.credential_id) > 1023:
            return None
        return result.credential_id, result.credential_public_key, result.sign_count
    except INVALID_RESPONSE:
        return None


def authenticate(
    site: Site, challenge: bytes, user: User, keys: list[Passkey], data: Authentication
) -> Passkey | None:
    try:
        credential = parse_authentication_credential_json(data.model_dump())
        if parse_client_data_json(credential.response.client_data_json).cross_origin:
            return None
        if credential.response.user_handle not in (None, user.passkey_handle.bytes):
            return None
        key = next((key for key in keys if key.credential_id == credential.raw_id), None)
        if key is None:
            return None
        result = verify_authentication_response(
            credential=credential,
            expected_challenge=challenge,
            expected_rp_id=site.rp_id,
            expected_origin=site.origin,
            credential_public_key=key.public_key,
            credential_current_sign_count=key.sign_count,
            require_user_verification=True,
        )
        key.sign_count = result.new_sign_count
        return key
    except INVALID_RESPONSE:
        return None

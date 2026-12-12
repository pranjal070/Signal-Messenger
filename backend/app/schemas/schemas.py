"""Pydantic request schemas (validation). Responses are built by services.chat serializers."""
import re

from pydantic import BaseModel, Field, field_validator


from ..utils.identifiers import normalize_email
from ..utils.passwords import validate_strength


class EmailIn(BaseModel):
    email: str = Field(max_length=254)

    @field_validator("email")
    @classmethod
    def _email(cls, v: str) -> str:
        return normalize_email(v)


class VerifyOTPIn(EmailIn):
    otp: str = Field(pattern=r"^\d{6}$")


class ResendIn(EmailIn):
    purpose: str = Field(pattern="^(register|reset)$")


class LoginIn(EmailIn):
    password: str = Field(min_length=1, max_length=128)


class RegisterIn(BaseModel):
    signup_token: str
    display_name: str = Field(min_length=1, max_length=64)
    password: str = Field(max_length=128)
    username: str | None = Field(default=None, max_length=32)
    avatar_url: str | None = Field(default=None, max_length=255)
    avatar_color: str | None = Field(default=None, max_length=16)

    @field_validator("display_name")
    @classmethod
    def _strip(cls, v: str) -> str:
        v = v.strip()
        if not v:
            raise ValueError("Display name is required")
        return v

    @field_validator("password")
    @classmethod
    def _pw(cls, v: str) -> str:
        return validate_strength(v)

    @field_validator("username")
    @classmethod
    def _username(cls, v):
        if v is None or v == "":
            return None
        v = v.strip().lower()
        if not re.fullmatch(r"[a-z0-9_]{3,32}", v):
            raise ValueError("Username must be 3-32 chars: letters, numbers, underscore")
        return v


class ResetPasswordIn(BaseModel):
    reset_token: str
    new_password: str = Field(max_length=128)

    @field_validator("new_password")
    @classmethod
    def _pw(cls, v: str) -> str:
        return validate_strength(v)


class ProfileUpdate(BaseModel):
    display_name: str | None = Field(default=None, min_length=1, max_length=64)
    about: str | None = Field(default=None, max_length=140)
    avatar_url: str | None = Field(default=None, max_length=255)
    avatar_color: str | None = Field(default=None, max_length=16)
    remove_avatar: bool = False


class ContactIn(BaseModel):
    user_id: int | None = None
    identifier: str | None = Field(default=None, max_length=40)
    nickname: str | None = Field(default=None, max_length=64)


class DirectConversationIn(BaseModel):
    user_id: int


class GroupCreateIn(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    description: str | None = Field(default=None, max_length=255)
    avatar_url: str | None = Field(default=None, max_length=255)
    avatar_color: str | None = Field(default=None, max_length=16)
    member_ids: list[int] = Field(min_length=1, max_length=255)

    @field_validator("name")
    @classmethod
    def _name(cls, v: str) -> str:
        v = v.strip()
        if not v:
            raise ValueError("Group name is required")
        return v


class GroupUpdateIn(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=80)
    description: str | None = Field(default=None, max_length=255)
    avatar_url: str | None = Field(default=None, max_length=255)
    avatar_color: str | None = Field(default=None, max_length=16)


class AddMembersIn(BaseModel):
    user_ids: list[int] = Field(min_length=1, max_length=255)


class RoleIn(BaseModel):
    role: str = Field(pattern="^(admin|member)$")


class MessageIn(BaseModel):
    body: str = Field(default="", max_length=4000)
    reply_to_id: int | None = None
    attachment_id: int | None = None
    client_id: str | None = Field(default=None, max_length=64)


class ReactionIn(BaseModel):
    emoji: str = Field(min_length=1, max_length=16)


class DisappearIn(BaseModel):
    seconds: int

    @field_validator("seconds")
    @classmethod
    def _allowed(cls, v: int) -> int:
        if v not in (0, 30, 300, 3600, 86400, 604800):
            raise ValueError("Choose Off, 30 seconds, 5 minutes, 1 hour, 1 day or 1 week")
        return v

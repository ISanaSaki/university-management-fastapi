"""Login, refresh, logout, and current-user endpoints."""

import os
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, Field, field_validator
from sqlmodel import Session, select

from app.auth.security import (
    ACCESS_COOKIE, CSRF_COOKIE, REFRESH_COOKIE, clear_login_failures,
    enforce_login_limit, get_current_user, hash_password, issue_session,
    record_login_failure, rotate_refresh, session_from_refresh, verify_password,
    require_admin, ACCESS_MAX_SECONDS, REFRESH_MAX_SECONDS,
)
from app.db import get_session
from app.models import AuthSession, User

router = APIRouter(prefix="/auth", tags=["auth"])


class LoginInput(BaseModel):
    username: str = Field(min_length=1, max_length=80)
    password: str = Field(min_length=1, max_length=200)


class UserInput(BaseModel):
    username: str = Field(min_length=1, max_length=80)
    password: str = Field(min_length=12, max_length=200)
    role: str
    student_id: str | None = None
    professor_id: str | None = None

    @field_validator("role")
    @classmethod
    def validate_role(cls, value):
        if value not in {"student", "professor"}:
            raise ValueError("در این بخش فقط می‌توان حساب دانشجو یا استاد ساخت")
        return value


def _set_auth_cookies(response: Response, access: str, refresh: str, csrf: str) -> None:
    secure = os.getenv("COOKIE_SECURE", "false").lower() == "true"
    response.set_cookie(ACCESS_COOKIE, access, httponly=True, secure=secure, samesite="strict", max_age=ACCESS_MAX_SECONDS, path="/")
    response.set_cookie(REFRESH_COOKIE, refresh, httponly=True, secure=secure, samesite="strict", max_age=REFRESH_MAX_SECONDS, path="/")
    response.set_cookie(CSRF_COOKIE, csrf, httponly=False, secure=secure, samesite="strict", max_age=REFRESH_MAX_SECONDS, path="/")


def _user_json(user: User) -> dict:
    return {"id": user.id, "username": user.username, "role": user.role,
            "student_id": user.student_id, "professor_id": user.professor_id}


@router.post("/login")
def login(payload: LoginInput, request: Request, response: Response, session: Session = Depends(get_session)):
    key = f"{request.client.host if request.client else 'unknown'}:{payload.username.casefold()}"
    enforce_login_limit(session, key)
    user = session.exec(select(User).where(User.username == payload.username)).first()
    if user is None or not user.is_active or not verify_password(payload.password, user.password_hash):
        record_login_failure(session, key)
        raise HTTPException(status_code=401, detail="نام کاربری یا گذرواژه درست نیست")
    clear_login_failures(session, key)
    access, refresh, csrf, _auth_session = issue_session(session, user)
    _set_auth_cookies(response, access, refresh, csrf)
    return {"user": _user_json(user)}


@router.post("/refresh")
def refresh(request: Request, response: Response, session: Session = Depends(get_session)):
    _claims, user, auth_session = session_from_refresh(request, session)
    access, refresh_token, csrf = rotate_refresh(session, user, auth_session)
    _set_auth_cookies(response, access, refresh_token, csrf)
    return {"user": _user_json(user)}


@router.post("/logout")
def logout(request: Request, response: Response, user: User = Depends(get_current_user), session: Session = Depends(get_session)):
    from app.auth.security import _decode
    token = request.cookies.get(ACCESS_COOKIE, "")
    claims = _decode(token, "access")
    auth_session = session.get(AuthSession, claims["sid"])
    if auth_session is not None:
        auth_session.revoked_at = datetime.now(timezone.utc)
        session.add(auth_session)
        session.commit()
    response.delete_cookie(ACCESS_COOKIE, path="/")
    response.delete_cookie(REFRESH_COOKIE, path="/")
    response.delete_cookie(CSRF_COOKIE, path="/")
    return {"ok": True}


@router.get("/me")
def me(user: User = Depends(get_current_user)):
    return _user_json(user)


@router.post("/users", status_code=201)
def create_user(payload: UserInput, _admin=Depends(require_admin), session: Session = Depends(get_session)):
    from app.models import Professor, Student
    if session.exec(select(User).where(User.username == payload.username)).first() is not None:
        raise HTTPException(status_code=409, detail="این نام کاربری از قبل ثبت شده است")
    if payload.role == "student":
        if not payload.student_id or payload.professor_id:
            raise HTTPException(status_code=422, detail="حساب دانشجو باید به یک شناسهٔ دانشجویی پیوند بخورد")
        if session.get(Student, payload.student_id) is None:
            raise HTTPException(status_code=404, detail="دانشجو پیدا نشد")
    elif payload.role == "professor":
        if not payload.professor_id or payload.student_id:
            raise HTTPException(status_code=422, detail="حساب استاد باید به یک شناسهٔ استادی پیوند بخورد")
        if session.get(Professor, payload.professor_id) is None:
            raise HTTPException(status_code=404, detail="استاد پیدا نشد")
    if payload.student_id and session.exec(select(User).where(User.student_id == payload.student_id)).first() is not None:
        raise HTTPException(status_code=409, detail="این دانشجو حساب کاربری دارد")
    if payload.professor_id and session.exec(select(User).where(User.professor_id == payload.professor_id)).first() is not None:
        raise HTTPException(status_code=409, detail="این استاد حساب کاربری دارد")
    user = User(username=payload.username, password_hash=hash_password(payload.password), role=payload.role,
                student_id=payload.student_id, professor_id=payload.professor_id)
    session.add(user)
    session.commit()
    session.refresh(user)
    return _user_json(user)

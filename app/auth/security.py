"""Password hashing, signed tokens, and request authentication."""

import hashlib
import hmac
import os
import secrets
from datetime import datetime, timedelta, timezone
from uuid import uuid4

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError
from fastapi import Depends, HTTPException, Request, status
from sqlalchemy import delete, func
from sqlmodel import Session, select

from app.db import get_session
from app.models import AuthSession, LoginAttempt, User

JWT_SECRET = os.getenv("JWT_SECRET", "")
JWT_ALGORITHM = "HS256"
ACCESS_MINUTES = int(os.getenv("ACCESS_TOKEN_MINUTES", "15"))
REFRESH_DAYS = int(os.getenv("REFRESH_TOKEN_DAYS", "7"))
ACCESS_MAX_SECONDS = ACCESS_MINUTES * 60
REFRESH_MAX_SECONDS = REFRESH_DAYS * 86400
ACCESS_COOKIE = "passline_access"
REFRESH_COOKIE = "passline_refresh"
CSRF_COOKIE = "passline_csrf"
CSRF_HEADER = "X-CSRF-Token"
password_hasher = PasswordHasher()
RATE_LIMIT_COUNT = int(os.getenv("LOGIN_RATE_LIMIT_COUNT", "5"))
RATE_LIMIT_SECONDS = int(os.getenv("LOGIN_RATE_LIMIT_SECONDS", "900"))


def configured_secret() -> str:
    secret = JWT_SECRET or os.getenv("JWT_SECRET", "")
    if not secret:
        raise RuntimeError("JWT_SECRET must be set before starting PassLine")
    if len(secret.encode("utf-8")) < 32:
        raise RuntimeError("JWT_SECRET must contain at least 32 bytes")
    return secret


def hash_password(password: str) -> str:
    return password_hasher.hash(password)


def verify_password(password: str, password_hash: str) -> bool:
    try:
        return password_hasher.verify(password_hash, password)
    except VerifyMismatchError:
        return False


def _digest(value: str) -> str:
    return hashlib.sha256(value.encode("utf-8")).hexdigest()


def _token(user: User, session_id: str, token_type: str, jti: str, expires: datetime) -> str:
    return jwt.encode(
        {"sub": str(user.id), "role": user.role, "sid": session_id, "typ": token_type,
         "jti": jti, "iat": datetime.now(timezone.utc), "exp": expires},
        configured_secret(), algorithm=JWT_ALGORITHM,
    )


def issue_session(session: Session, user: User) -> tuple[str, str, str, AuthSession]:
    session_id = str(uuid4())
    csrf_token = secrets.token_urlsafe(32)
    refresh_jti = secrets.token_urlsafe(32)
    now = datetime.now(timezone.utc)
    auth_session = AuthSession(
        id=session_id, user_id=user.id, refresh_jti_hash=_digest(refresh_jti),
        csrf_hash=_digest(csrf_token), expires_at=now + timedelta(days=REFRESH_DAYS),
    )
    session.add(auth_session)
    session.commit()
    access = _token(user, session_id, "access", secrets.token_urlsafe(24), now + timedelta(minutes=ACCESS_MINUTES))
    refresh = _token(user, session_id, "refresh", refresh_jti, now + timedelta(days=REFRESH_DAYS))
    return access, refresh, csrf_token, auth_session


def _decode(token: str, expected_type: str) -> dict:
    try:
        claims = jwt.decode(token, configured_secret(), algorithms=[JWT_ALGORITHM])
    except jwt.PyJWTError as error:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="نشست معتبر نیست") from error
    if claims.get("typ") != expected_type:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="نوع نشست معتبر نیست")
    return claims


def check_csrf(request: Request, auth_session: AuthSession) -> None:
    cookie_token = request.cookies.get(CSRF_COOKIE, "")
    header_token = request.headers.get(CSRF_HEADER, "")
    valid = cookie_token and header_token and hmac.compare_digest(cookie_token, header_token)
    valid = valid and hmac.compare_digest(_digest(cookie_token), auth_session.csrf_hash)
    if not valid:
        raise HTTPException(status_code=403, detail="درخواست امن نیست؛ صفحه را تازه‌سازی کنید")


def get_current_user(
    request: Request,
    session: Session = Depends(get_session),
) -> User:
    token = request.cookies.get(ACCESS_COOKIE)
    if not token:
        raise HTTPException(status_code=401, detail="برای ادامه وارد حساب کاربری شوید")
    claims = _decode(token, "access")
    auth_session = session.get(AuthSession, claims.get("sid"))
    user = session.get(User, int(claims.get("sub", "0")))
    if auth_session is None or auth_session.revoked_at or user is None or not user.is_active:
        raise HTTPException(status_code=401, detail="نشست فعال نیست؛ دوباره وارد شوید")
    if auth_session.expires_at.replace(tzinfo=timezone.utc) <= datetime.now(timezone.utc):
        raise HTTPException(status_code=401, detail="نشست منقضی شده است؛ دوباره وارد شوید")
    if request.method not in {"GET", "HEAD", "OPTIONS"}:
        check_csrf(request, auth_session)
    return user


def require_admin(user: User = Depends(get_current_user)) -> User:
    if user.role != "admin":
        raise HTTPException(status_code=403, detail="این بخش فقط برای مدیر سامانه است")
    return user


def student_access(stid: str, user: User) -> None:
    if user.role != "admin" and not (user.role == "student" and user.student_id == stid):
        raise HTTPException(status_code=403, detail="به اطلاعات این دانشجو دسترسی ندارید")


def professor_access(lid: str, user: User) -> None:
    if user.role != "admin" and not (user.role == "professor" and user.professor_id == lid):
        raise HTTPException(status_code=403, detail="به اطلاعات این استاد دسترسی ندارید")


def enforce_login_limit(session: Session, key: str) -> None:
    cutoff = datetime.now(timezone.utc) - timedelta(seconds=RATE_LIMIT_SECONDS)
    session.exec(delete(LoginAttempt).where(LoginAttempt.attempted_at < cutoff))
    session.commit()
    attempts = session.exec(
        select(func.count()).select_from(LoginAttempt).where(
            LoginAttempt.attempt_key == key, LoginAttempt.attempted_at >= cutoff,
        )
    ).one()
    if attempts >= RATE_LIMIT_COUNT:
        raise HTTPException(status_code=429, detail="تلاش‌های ورود بیش از حد مجاز است؛ کمی بعد دوباره امتحان کنید")


def record_login_failure(session: Session, key: str) -> None:
    session.add(LoginAttempt(attempt_key=key))
    session.commit()


def clear_login_failures(session: Session, key: str) -> None:
    session.exec(delete(LoginAttempt).where(LoginAttempt.attempt_key == key))
    session.commit()


def session_from_refresh(request: Request, session: Session) -> tuple[dict, User, AuthSession]:
    token = request.cookies.get(REFRESH_COOKIE)
    if not token:
        raise HTTPException(status_code=401, detail="نشست ورود منقضی شده است")
    claims = _decode(token, "refresh")
    auth_session = session.get(AuthSession, claims.get("sid"))
    user = session.get(User, int(claims.get("sub", "0")))
    if auth_session is None or auth_session.revoked_at or user is None or not user.is_active:
        raise HTTPException(status_code=401, detail="نشست ورود فعال نیست")
    check_csrf(request, auth_session)
    if not hmac.compare_digest(auth_session.refresh_jti_hash, _digest(claims.get("jti", ""))):
        raise HTTPException(status_code=401, detail="نشست ورود قبلاً تعویض شده است")
    if auth_session.expires_at.replace(tzinfo=timezone.utc) <= datetime.now(timezone.utc):
        raise HTTPException(status_code=401, detail="نشست ورود منقضی شده است")
    return claims, user, auth_session


def rotate_refresh(session: Session, user: User, auth_session: AuthSession) -> tuple[str, str, str]:
    csrf_token = secrets.token_urlsafe(32)
    refresh_jti = secrets.token_urlsafe(32)
    now = datetime.now(timezone.utc)
    auth_session.refresh_jti_hash = _digest(refresh_jti)
    auth_session.csrf_hash = _digest(csrf_token)
    auth_session.expires_at = now + timedelta(days=REFRESH_DAYS)
    session.add(auth_session)
    session.commit()
    access = _token(user, auth_session.id, "access", secrets.token_urlsafe(24), now + timedelta(minutes=ACCESS_MINUTES))
    refresh = _token(user, auth_session.id, "refresh", refresh_jti, now + timedelta(days=REFRESH_DAYS))
    return access, refresh, csrf_token

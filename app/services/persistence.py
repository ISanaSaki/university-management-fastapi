"""Shared persistence helpers."""

from fastapi import HTTPException
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, SQLModel


def save_new(session: Session, record: SQLModel) -> SQLModel:
    session.add(record)
    try:
        session.commit()
    except IntegrityError as error:
        session.rollback()
        raise HTTPException(status_code=409, detail="این شناسه یا ارتباط از قبل ثبت شده است") from error
    session.refresh(record)
    return record


def save_changes(session: Session) -> None:
    try:
        session.commit()
    except IntegrityError as error:
        session.rollback()
        raise HTTPException(status_code=409, detail="این تغییر با داده‌های ثبت‌شده سازگار نیست") from error

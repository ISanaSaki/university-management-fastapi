"""Command line tools for the initial administrator."""

import argparse
import getpass

from sqlmodel import Session, select

from app.auth.security import hash_password
from app.db import engine
from app.models import User


def create_admin(username: str, password: str) -> None:
    with Session(engine) as session:
        if session.exec(select(User).where(User.role == "admin")).first() is not None:
            raise SystemExit("حساب مدیر از قبل ساخته شده است")
        if session.exec(select(User).where(User.username == username)).first() is not None:
            raise SystemExit("این نام کاربری از قبل وجود دارد")
        session.add(User(username=username, password_hash=hash_password(password), role="admin"))
        session.commit()


def main() -> None:
    parser = argparse.ArgumentParser(description="ساخت نخستین مدیر پاس‌لاین")
    parser.add_argument("command", choices=["create-admin"])
    parser.add_argument("--username", required=True)
    args = parser.parse_args()
    password = getpass.getpass("گذرواژهٔ مدیر: ")
    confirm = getpass.getpass("تکرار گذرواژه: ")
    if len(password) < 12 or password != confirm:
        raise SystemExit("گذرواژه‌ها یکسان نیستند یا گذرواژه کمتر از ۱۲ نویسه است")
    create_admin(args.username, password)
    print("حساب مدیر ساخته شد")


if __name__ == "__main__":
    main()

"""Project database configuration."""

import os
from collections.abc import Generator

from sqlalchemy import event
from sqlalchemy.engine import URL
from sqlmodel import Session, create_engine


def make_database_url(path: str | None = None) -> URL:
    database_path = path or os.getenv("DATABASE_PATH", "database.db")
    return URL.create("sqlite", database=database_path)


engine = create_engine(
    make_database_url(),
    connect_args={"check_same_thread": False},
)


@event.listens_for(engine, "connect")
def enable_sqlite_foreign_keys(dbapi_connection, _connection_record) -> None:
    cursor = dbapi_connection.cursor()
    cursor.execute("PRAGMA foreign_keys=ON")
    cursor.close()


def get_session() -> Generator[Session, None, None]:
    with Session(engine) as session:
        yield session

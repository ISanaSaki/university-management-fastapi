"""Start PassLine on a disposable database for browser end-to-end tests."""

import os
import tempfile
from pathlib import Path


def main() -> None:
    root = Path(__file__).resolve().parents[1]
    with tempfile.TemporaryDirectory(prefix="passline-playwright-") as temporary:
        os.environ["DATABASE_PATH"] = str(Path(temporary) / "phase5-e2e.db")
        os.environ["JWT_SECRET"] = "passline-playwright-secret-with-more-than-32-bytes"
        os.environ["COOKIE_SECURE"] = "false"

        from alembic import command
        from alembic.config import Config

        command.upgrade(Config(str(root / "alembic.ini")), "head")

        from app.auth.cli import create_admin

        create_admin("e2e-admin", "phase5-test-password-123")

        import uvicorn

        uvicorn.run("app.main:app", host="127.0.0.1", port=18084, log_level="warning")


if __name__ == "__main__":
    main()

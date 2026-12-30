# PassLine Project Guide

## Stack

- Backend: FastAPI, SQLModel, and SQLite
- Frontend: vanilla HTML, CSS, and JavaScript with Persian RTL layout
- Deployment: Docker Compose and Nginx

## Run

For local development, create and activate a Python virtual environment, install dependencies, and start the API:

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
pip install -r requirements-dev.txt
alembic upgrade head
python -m app.auth.cli create-admin --username admin
uvicorn main:app --reload --host 127.0.0.1 --port 8080
```

For Docker Compose, build, migrate the mounted database, then start the services:

```powershell
docker compose build
docker compose run --rm backend alembic upgrade head
docker compose up
```

To populate a development database with fake Persian records, run `python scripts/seed.py` after migrating. All national identifiers in the seed are zeroed test values.

Set `JWT_SECRET` to a private random value of at least 32 bytes before starting the API. Copy `.env.example` to `.env` for Docker Compose and create the initial admin after migrating.

## Test

Run the backend and frontend tests with:

```powershell
python -m pytest -p no:cacheprovider
node --test frontend/app.test.js
```

## Project Rules

- All user-facing text must be Persian and RTL. Code, comments, and commit messages must be English.
- Never delete or rewrite `database.db` without a backup and explicit approval.
- Do not add a framework or build step without asking first.
- After each task, run the app and the tests, then report what was verified and what could not be verified.

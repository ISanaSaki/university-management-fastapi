# پاس‌لاین | PassLine

A Persian, right-to-left web interface for managing students, professors, and courses, backed by a FastAPI API and SQLite database.

## Dashboard Preview

<p align="center">
  <img src="./docs/screenshots/dashboard.png" alt="PassLine dashboard" width="100%">
</p>

## Features

- Dashboard summary of students, professors, and courses
- Student learning path with passed, active, available, and locked course stations plus prerequisite links
- Student timetable builder with live checks for capacity, prerequisites, schedule conflicts, and the term unit limit
- Create, view, update, and delete student, professor, and course records
- Input validation for common Iranian data formats
- Interactive FastAPI endpoints backed by SQLite
- Responsive web interface with Persian language support
- Local development and Docker Compose deployment with Nginx

## Technology Stack

- Python 3.11+
- FastAPI and SQLModel
- SQLite
- HTML, CSS, and JavaScript
- Docker Compose and Nginx for containerized deployment

## Run Locally

From the project root, create a virtual environment and install the dependencies:

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
pip install -r requirements-dev.txt
alembic upgrade head
python -m app.auth.cli create-admin --username admin
$env:JWT_SECRET = "replace-with-a-random-secret-at-least-32-bytes-long"
uvicorn main:app --reload --host 127.0.0.1 --port 8080
```

Open these URLs:

- Application: <http://localhost:8080/>
- Interactive API documentation: <http://localhost:8080/docs>
- ReDoc API documentation: <http://localhost:8080/redoc>

The application uses `DATABASE_PATH` for SQLite and defaults to `database.db`. Set `JWT_SECRET` to a random value of at least 32 bytes before starting the API. Run `alembic upgrade head`, create the first administrator, then start the server.

## Run with Docker

With Docker Desktop and Docker Compose running, execute this from the project root:

```bash
cp .env.example .env
# Replace JWT_SECRET with a random value of at least 32 bytes.
docker compose build
docker compose run --rm backend alembic upgrade head
docker compose run --rm backend python -m app.auth.cli create-admin --username admin
docker compose up
```

Nginx serves the web interface on port 80 and forwards `/api/` requests to FastAPI. To follow the service logs:

```bash
docker compose logs -f
```

## API Routes

| Resource | Base path | Operations |
| --- | --- | --- |
| Students | `/students/` | List, retrieve by ID, create, update, and delete |
| Professors | `/professors/` | List, retrieve by ID, create, update, and delete |
| Courses | `/courses/` | List, retrieve by ID, create, update, and delete |

List routes support pagination through the `offset` and `limit` query parameters and return `X-Total-Count`. Optional server-side search, filtering, and sorting are available on the original list routes. New routes cover terms, offerings, enrollments, grades, GPA, prerequisites, course maps, registration options, and dashboard summaries. Course-map items include prerequisite course IDs for rendering the learning path. Registration options include current units, the active term's offerings, remaining seats, and Persian reasons when a student cannot enroll.

## Accounts and roles

Authentication uses short-lived JWT access and refresh cookies with CSRF checks. Create the first administrator through the CLI after migration. An administrator can create linked student and professor accounts through `POST /auth/users`. Copy `.env.example` to `.env` and set a private `JWT_SECRET` before Docker startup.

The frontend starts at `/login.html`, restores the requested hash route after login, refreshes an expired access cookie once, and sends the CSRF cookie value in `X-CSRF-Token` for write requests. Navigation is filtered by the signed-in role while the backend remains responsible for access checks.

For browser end-to-end tests, run `npm run test:e2e:server` from `frontend` in one terminal. This starts PassLine on a disposable database at port 18084 with a temporary admin account. In another terminal run `npm run test:e2e` from `frontend`. The tests cover admin CRUD for the three original record types, role-based navigation, enrollment, and grade persistence.

| Screen | Endpoints used |
| --- | --- |
| Sign in | `POST /auth/login` |
| Shared session and role | `GET /auth/me`, `POST /auth/refresh`, `POST /auth/logout` |
| Admin overview | `GET /dashboard/summary` |
| Admin students | `GET /students/`, `GET /students/{stid}`, `POST /students/`, `PUT /students/{stid}`, `DELETE /students/{stid}` |
| Admin professors | `GET /professors/`, `GET /professors/{lid}`, `POST /professors/`, `PUT /professors/{lid}`, `DELETE /professors/{lid}` |
| Admin courses | `GET /courses/`, `GET /courses/{cid}`, `POST /courses/`, `PUT /courses/{cid}`, `DELETE /courses/{cid}` |
| Student overview | `GET /auth/me` |
| Student learning path | `GET /auth/me`, `GET /students/{stid}/course-map` |
| Student timetable and registration builder | `GET /auth/me`, `GET /students/{stid}/enrollments/`, `GET /students/{stid}/registration-options`, `POST /enrollments/` |

## Project Structure

```text
.
├── app/               # FastAPI auth, models, schemas, services, and routers
├── frontend/          # Vanilla ES modules, RTL interface, and self-hosted font
├── migrations/        # Alembic schema changes
├── scripts/           # Development data tools
├── tests/             # Backend and frontend tests
├── main.py            # ASGI entry point
├── Dockerfile         # API service image
├── Dockerfile.nginx   # Frontend and Nginx image
├── docker-compose.yml # Service definitions
├── nginx.conf         # Reverse proxy configuration
└── requirements.txt   # Python dependencies
```

# University Management System

A Persian, right-to-left web interface for managing students, professors, and courses, backed by a FastAPI API and SQLite database.

## Dashboard Preview

<p align="center">
  <img src="./docs/screenshots/dashboard.png" alt="University Management System dashboard" width="100%">
</p>

## Features

- Dashboard summary of students, professors, and courses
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
uvicorn main:app --reload --host 127.0.0.1 --port 8080
```

Open these URLs:

- Application: <http://localhost:8080/>
- Interactive API documentation: <http://localhost:8080/docs>
- ReDoc API documentation: <http://localhost:8080/redoc>

The application uses `database.db` as its SQLite database.

## Run with Docker

With Docker Desktop and Docker Compose running, execute this from the project root:

```bash
docker compose up --build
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

List routes support pagination through the `offset` and `limit` query parameters.

## Project Structure

```text
.
├── frontend/          # Web interface
├── docs/screenshots/  # README screenshots
├── main.py            # FastAPI application and data models
├── database.db        # SQLite database
├── Dockerfile         # API service image
├── Dockerfile.nginx   # Web interface and Nginx image
├── docker-compose.yml # Service definitions
├── nginx.conf         # Reverse proxy configuration
└── requirements.txt   # Python dependencies
```

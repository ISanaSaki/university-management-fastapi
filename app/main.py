"""PassLine FastAPI application."""

from contextlib import asynccontextmanager
import mimetypes
from pathlib import Path

from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles

from app.auth.security import configured_secret
from app.auth.router import router as auth_router
from app.routers import academic, courses, professors, students

mimetypes.add_type("font/woff2", ".woff2")


@asynccontextmanager
async def lifespan(_app: FastAPI):
    configured_secret()
    yield


app = FastAPI(title="PassLine", lifespan=lifespan)
app.include_router(auth_router)
app.include_router(students.router)
app.include_router(professors.router)
app.include_router(courses.router)
app.include_router(academic.router)


@app.middleware("http")
async def local_api_prefix(request, call_next):
    path = request.scope["path"]
    if path == "/api" or path.startswith("/api/"):
        request.scope["path"] = path[4:] or "/"
    return await call_next(request)


frontend_directory = Path(__file__).resolve().parent.parent / "frontend"
app.mount("/", StaticFiles(directory=frontend_directory, html=True), name="frontend")

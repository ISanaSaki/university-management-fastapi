"""Course endpoints with prerequisite management."""

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from sqlalchemy import func, or_
from sqlmodel import Session, select

from app.auth.security import require_admin
from app.db import get_session
from app.models import Course, CoursePrerequisite
from app.schemas import CoursePayload, PrerequisiteInput
from app.services.academic import add_prerequisite
from app.services.persistence import save_changes, save_new

router = APIRouter(prefix="/courses", tags=["courses"], dependencies=[Depends(require_admin)])
SORT_FIELDS = {"cid", "Cname", "department", "credit"}


@router.post("/", response_model=CoursePayload)
def create_course(payload: CoursePayload, session: Session = Depends(get_session)):
    return save_new(session, Course(**payload.model_dump()))


@router.get("/", response_model=list[CoursePayload])
def read_courses(
    response: Response,
    offset: int = Query(default=0, ge=0),
    limit: int = Query(default=100, ge=1, le=100),
    search: str | None = None,
    department: str | None = None,
    sort_by: str = "cid",
    sort_order: str = "asc",
    session: Session = Depends(get_session),
):
    if sort_by not in SORT_FIELDS or sort_order not in {"asc", "desc"}:
        raise HTTPException(status_code=422, detail="مرتب‌سازی انتخاب‌شده معتبر نیست")
    conditions = []
    if department:
        conditions.append(Course.department == department)
    if search:
        like = f"%{search}%"
        conditions.append(or_(Course.cid.like(like), Course.Cname.like(like), Course.department.like(like)))
    total = session.exec(select(func.count()).select_from(Course).where(*conditions)).one()
    response.headers["X-Total-Count"] = str(total)
    sort_column = getattr(Course, sort_by)
    statement = select(Course).where(*conditions).order_by(sort_column.desc() if sort_order == "desc" else sort_column.asc()).offset(offset).limit(limit)
    return session.exec(statement).all()


@router.get("/{cid}", response_model=CoursePayload)
def read_course(cid: str, session: Session = Depends(get_session)):
    course = session.get(Course, cid)
    if course is None:
        raise HTTPException(status_code=404, detail="درس پیدا نشد")
    return course


@router.put("/{cid}", response_model=CoursePayload)
def update_course(cid: str, payload: CoursePayload, session: Session = Depends(get_session)):
    if payload.cid != cid:
        raise HTTPException(status_code=422, detail="شناسهٔ بدنه باید با شناسهٔ مسیر یکسان باشد")
    course = session.get(Course, cid)
    if course is None:
        raise HTTPException(status_code=404, detail="درس پیدا نشد")
    for key, value in payload.model_dump(exclude={"cid"}).items():
        setattr(course, key, value)
    save_changes(session)
    session.refresh(course)
    return course


@router.delete("/{cid}")
def delete_course(cid: str, session: Session = Depends(get_session)):
    course = session.get(Course, cid)
    if course is None:
        raise HTTPException(status_code=404, detail="درس پیدا نشد")
    session.delete(course)
    save_changes(session)
    return {"ok": True}


@router.get("/{cid}/prerequisites/", response_model=list[str])
def read_prerequisites(cid: str, session: Session = Depends(get_session)):
    if session.get(Course, cid) is None:
        raise HTTPException(status_code=404, detail="درس پیدا نشد")
    return session.exec(select(CoursePrerequisite.prerequisite_id).where(CoursePrerequisite.course_id == cid)).all()


@router.post("/{cid}/prerequisites/", status_code=201)
def create_prerequisite(cid: str, payload: PrerequisiteInput, session: Session = Depends(get_session)):
    return add_prerequisite(session, cid, payload.prerequisite_id)


@router.delete("/{cid}/prerequisites/{prerequisite_id}")
def delete_prerequisite(cid: str, prerequisite_id: str, session: Session = Depends(get_session)):
    row = session.get(CoursePrerequisite, (cid, prerequisite_id))
    if row is None:
        raise HTTPException(status_code=404, detail="پیش‌نیاز پیدا نشد")
    session.delete(row)
    save_changes(session)
    return {"ok": True}

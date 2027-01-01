"""Student endpoints with legacy CSV compatibility fields."""

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from sqlalchemy import func, or_
from sqlmodel import Session, select

from app.db import get_session
from app.auth.security import get_current_user, require_admin, student_access
from app.models import Student
from app.schemas import StudentPayload
from app.services.legacy_relations import legacy_csv, sync_legacy_field
from app.services.persistence import save_changes, save_new

router = APIRouter(prefix="/students", tags=["students"])
SORT_FIELDS = {"stid", "fname", "lname", "department", "major"}


def serialize_student(session: Session, student: Student, mask: bool = False) -> dict:
    data = student.model_dump()
    data["scourse_ids"] = legacy_csv(session, "student", student.stid, "scourse_ids")
    data["lids"] = legacy_csv(session, "student", student.stid, "lids")
    if mask:
        data["id"] = "********" + data["id"][-2:]
        data["cphone"] = data["cphone"][:3] + "******" + data["cphone"][-2:]
        data["address"] = "نشانی پنهان‌شده"
        data["hphone"] = "تلفن ثابت پنهان‌شده"
    return data


@router.post("/", response_model=StudentPayload)
def create_student(payload: StudentPayload, _admin=Depends(require_admin), session: Session = Depends(get_session)):
    data = payload.model_dump(exclude={"scourse_ids", "lids"})
    student = Student(**data)
    session.add(student)
    sync_legacy_field(session, "student", student.stid, "scourse_ids", payload.scourse_ids)
    sync_legacy_field(session, "student", student.stid, "lids", payload.lids)
    save_new(session, student)
    return serialize_student(session, student)


@router.get("/", response_model=None)
def read_students(
    response: Response,
    offset: int = Query(default=0, ge=0),
    limit: int = Query(default=100, ge=1, le=100),
    search: str | None = None,
    department: str | None = None,
    major: str | None = None,
    sort_by: str = "stid",
    sort_order: str = "asc",
    _admin=Depends(require_admin),
    session: Session = Depends(get_session),
):
    if sort_by not in SORT_FIELDS or sort_order not in {"asc", "desc"}:
        raise HTTPException(status_code=422, detail="مرتب‌سازی انتخاب‌شده معتبر نیست")
    conditions = []
    if department:
        conditions.append(Student.department == department)
    if major:
        conditions.append(Student.major == major)
    if search:
        like = f"%{search}%"
        conditions.append(or_(Student.stid.like(like), Student.fname.like(like), Student.lname.like(like), Student.major.like(like)))
    total = session.exec(select(func.count()).select_from(Student).where(*conditions)).one()
    response.headers["X-Total-Count"] = str(total)
    sort_column = getattr(Student, sort_by)
    statement = select(Student).where(*conditions).order_by(sort_column.desc() if sort_order == "desc" else sort_column.asc()).offset(offset).limit(limit)
    return [serialize_student(session, row, mask=True) for row in session.exec(statement).all()]


@router.get("/{stid}", response_model=StudentPayload)
def read_student(stid: str, user=Depends(get_current_user), session: Session = Depends(get_session)):
    student_access(stid, user)
    student = session.get(Student, stid)
    if student is None:
        raise HTTPException(status_code=404, detail="دانشجو پیدا نشد")
    return serialize_student(session, student)


@router.put("/{stid}", response_model=StudentPayload)
def update_student(stid: str, payload: StudentPayload, _admin=Depends(require_admin), session: Session = Depends(get_session)):
    if payload.stid != stid:
        raise HTTPException(status_code=422, detail="شناسهٔ بدنه باید با شناسهٔ مسیر یکسان باشد")
    student = session.get(Student, stid)
    if student is None:
        raise HTTPException(status_code=404, detail="دانشجو پیدا نشد")
    data = payload.model_dump(exclude={"stid", "scourse_ids", "lids"})
    for key, value in data.items():
        setattr(student, key, value)
    sync_legacy_field(session, "student", stid, "scourse_ids", payload.scourse_ids)
    sync_legacy_field(session, "student", stid, "lids", payload.lids)
    save_changes(session)
    session.refresh(student)
    return serialize_student(session, student)


@router.delete("/{stid}")
def delete_student(stid: str, _admin=Depends(require_admin), session: Session = Depends(get_session)):
    student = session.get(Student, stid)
    if student is None:
        raise HTTPException(status_code=404, detail="دانشجو پیدا نشد")
    session.delete(student)
    save_changes(session)
    return {"ok": True}

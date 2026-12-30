"""Professor endpoints with legacy CSV compatibility fields."""

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from sqlalchemy import func, or_
from sqlmodel import Session, select

from app.auth.security import get_current_user, require_admin, professor_access
from app.db import get_session
from app.models import Professor
from app.schemas import ProfessorPayload
from app.services.legacy_relations import legacy_csv, sync_legacy_field
from app.services.persistence import save_changes, save_new

router = APIRouter(prefix="/professors", tags=["professors"])
SORT_FIELDS = {"lid", "fname", "lname", "department", "major"}


def serialize_professor(session: Session, professor: Professor, mask: bool = False) -> dict:
    data = professor.model_dump()
    data["lcourse_ids"] = legacy_csv(session, "professor", professor.lid, "lcourse_ids")
    if mask:
        data["id"] = "********" + data["id"][-2:]
        data["cphone"] = data["cphone"][:3] + "******" + data["cphone"][-2:]
        data["address"] = "نشانی پنهان‌شده"
        data["hphone"] = "تلفن ثابت پنهان‌شده"
    return data


@router.post("/", response_model=ProfessorPayload)
def create_professor(payload: ProfessorPayload, _admin=Depends(require_admin), session: Session = Depends(get_session)):
    data = payload.model_dump(exclude={"lcourse_ids"})
    professor = Professor(**data)
    session.add(professor)
    sync_legacy_field(session, "professor", professor.lid, "lcourse_ids", payload.lcourse_ids)
    save_new(session, professor)
    return serialize_professor(session, professor)


@router.get("/", response_model=None)
def read_professors(
    response: Response,
    offset: int = Query(default=0, ge=0),
    limit: int = Query(default=100, ge=1, le=100),
    search: str | None = None,
    department: str | None = None,
    major: str | None = None,
    sort_by: str = "lid",
    sort_order: str = "asc",
    _admin=Depends(require_admin),
    session: Session = Depends(get_session),
):
    if sort_by not in SORT_FIELDS or sort_order not in {"asc", "desc"}:
        raise HTTPException(status_code=422, detail="مرتب‌سازی انتخاب‌شده معتبر نیست")
    conditions = []
    if department:
        conditions.append(Professor.department == department)
    if major:
        conditions.append(Professor.major == major)
    if search:
        like = f"%{search}%"
        conditions.append(or_(Professor.lid.like(like), Professor.fname.like(like), Professor.lname.like(like), Professor.major.like(like)))
    total = session.exec(select(func.count()).select_from(Professor).where(*conditions)).one()
    response.headers["X-Total-Count"] = str(total)
    sort_column = getattr(Professor, sort_by)
    statement = select(Professor).where(*conditions).order_by(sort_column.desc() if sort_order == "desc" else sort_column.asc()).offset(offset).limit(limit)
    return [serialize_professor(session, row, mask=True) for row in session.exec(statement).all()]


@router.get("/{lid}", response_model=ProfessorPayload)
def read_professor(lid: str, user=Depends(get_current_user), session: Session = Depends(get_session)):
    professor_access(lid, user)
    professor = session.get(Professor, lid)
    if professor is None:
        raise HTTPException(status_code=404, detail="استاد پیدا نشد")
    return serialize_professor(session, professor)


@router.put("/{lid}", response_model=ProfessorPayload)
def update_professor(lid: str, payload: ProfessorPayload, _admin=Depends(require_admin), session: Session = Depends(get_session)):
    if payload.lid != lid:
        raise HTTPException(status_code=422, detail="شناسهٔ بدنه باید با شناسهٔ مسیر یکسان باشد")
    professor = session.get(Professor, lid)
    if professor is None:
        raise HTTPException(status_code=404, detail="استاد پیدا نشد")
    data = payload.model_dump(exclude={"lid", "lcourse_ids"})
    for key, value in data.items():
        setattr(professor, key, value)
    sync_legacy_field(session, "professor", lid, "lcourse_ids", payload.lcourse_ids)
    save_changes(session)
    session.refresh(professor)
    return serialize_professor(session, professor)


@router.delete("/{lid}")
def delete_professor(lid: str, _admin=Depends(require_admin), session: Session = Depends(get_session)):
    professor = session.get(Professor, lid)
    if professor is None:
        raise HTTPException(status_code=404, detail="استاد پیدا نشد")
    session.delete(professor)
    save_changes(session)
    return {"ok": True}

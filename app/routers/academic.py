"""Routes and read models for academic terms and registration."""

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func
from sqlmodel import Session, select

from app.auth.security import get_current_user, require_admin, student_access
from app.db import get_session
from app.models import (
    Course,
    CourseOffering,
    CoursePrerequisite,
    Enrollment,
    OfferingTimeSlot,
    Professor,
    Student,
    Term,
)
from app.schemas import (
    CourseMapItem,
    DashboardSummary,
    EnrollmentInput,
    EnrollmentOutput,
    GPAOutput,
    GradeInput,
    OfferingInput,
    OfferingOutput,
    RegistrationOptions,
    TermInput,
)
from app.services.academic import (
    MAX_UNITS_PER_TERM, active_term_units, create_offering, create_term,
    enroll_student, registration_feedback,
)
from app.services.persistence import save_changes

router = APIRouter(tags=["academic"])


def offering_output(session: Session, offering: CourseOffering) -> dict:
    slots = session.exec(
        select(OfferingTimeSlot).where(OfferingTimeSlot.offering_id == offering.id).order_by(
            OfferingTimeSlot.weekday, OfferingTimeSlot.start_minute
        )
    ).all()
    return {
        **offering.model_dump(),
        "time_slots": [slot.model_dump(exclude={"id", "offering_id"}) for slot in slots],
    }


@router.post("/terms/", response_model=Term)
def post_term(payload: TermInput, _admin=Depends(require_admin), session: Session = Depends(get_session)):
    return create_term(session, payload)


@router.get("/terms/", response_model=list[Term])
def list_terms(_admin=Depends(require_admin), session: Session = Depends(get_session)):
    return session.exec(select(Term).order_by(Term.academic_year, Term.semester, Term.id)).all()


@router.get("/terms/{term_id}", response_model=Term)
def get_term(term_id: int, _admin=Depends(require_admin), session: Session = Depends(get_session)):
    term = session.get(Term, term_id)
    if term is None:
        raise HTTPException(status_code=404, detail="ترم پیدا نشد")
    return term


@router.put("/terms/{term_id}", response_model=Term)
def update_term(term_id: int, payload: TermInput, _admin=Depends(require_admin), session: Session = Depends(get_session)):
    term = session.get(Term, term_id)
    if term is None:
        raise HTTPException(status_code=404, detail="ترم پیدا نشد")
    for key, value in payload.model_dump().items():
        setattr(term, key, value)
    save_changes(session)
    session.refresh(term)
    return term


@router.delete("/terms/{term_id}")
def delete_term(term_id: int, _admin=Depends(require_admin), session: Session = Depends(get_session)):
    term = session.get(Term, term_id)
    if term is None:
        raise HTTPException(status_code=404, detail="ترم پیدا نشد")
    session.delete(term)
    save_changes(session)
    return {"ok": True}


@router.post("/offerings/", response_model=OfferingOutput)
def post_offering(payload: OfferingInput, _admin=Depends(require_admin), session: Session = Depends(get_session)):
    offering = create_offering(session, payload)
    return offering_output(session, offering)


@router.get("/offerings/", response_model=list[OfferingOutput])
def list_offerings(
    term_id: int | None = None,
    course_id: str | None = None,
    professor_id: str | None = None,
    offset: int = Query(default=0, ge=0),
    limit: int = Query(default=100, ge=1, le=100),
    user=Depends(get_current_user), session: Session = Depends(get_session),
):
    if user.role == "professor":
        professor_id = user.professor_id
    elif user.role not in {"admin", "student"}:
        raise HTTPException(status_code=403, detail="به فهرست ارائه‌های درس دسترسی ندارید")
    statement = select(CourseOffering)
    if term_id is not None:
        statement = statement.where(CourseOffering.term_id == term_id)
    if course_id:
        statement = statement.where(CourseOffering.course_id == course_id)
    if professor_id:
        statement = statement.where(CourseOffering.professor_id == professor_id)
    rows = session.exec(statement.order_by(CourseOffering.id).offset(offset).limit(limit)).all()
    return [offering_output(session, offering) for offering in rows]


@router.get("/offerings/{offering_id}", response_model=OfferingOutput)
def get_offering(offering_id: int, user=Depends(get_current_user), session: Session = Depends(get_session)):
    offering = session.get(CourseOffering, offering_id)
    if offering is None:
        raise HTTPException(status_code=404, detail="ارائهٔ درس پیدا نشد")
    if user.role != "admin" and not (user.role == "professor" and user.professor_id == offering.professor_id):
        raise HTTPException(status_code=403, detail="به این ارائهٔ درس دسترسی ندارید")
    return offering_output(session, offering)


@router.put("/offerings/{offering_id}", response_model=OfferingOutput)
def update_offering(offering_id: int, payload: OfferingInput, _admin=Depends(require_admin), session: Session = Depends(get_session)):
    offering = session.get(CourseOffering, offering_id)
    if offering is None:
        raise HTTPException(status_code=404, detail="ارائهٔ درس پیدا نشد")
    for model, record_id, message in ((Course, payload.course_id, "درس"), (Professor, payload.professor_id, "استاد"), (Term, payload.term_id, "ترم")):
        if session.get(model, record_id) is None:
            raise HTTPException(status_code=404, detail=f"{message} پیدا نشد")
    offering.course_id = payload.course_id
    offering.professor_id = payload.professor_id
    offering.term_id = payload.term_id
    offering.capacity = payload.capacity
    session.exec(delete_slots(offering_id))
    for slot in payload.time_slots:
        session.add(OfferingTimeSlot(offering_id=offering_id, **slot.model_dump()))
    save_changes(session)
    session.refresh(offering)
    return offering_output(session, offering)


def delete_slots(offering_id: int):
    from sqlalchemy import delete
    return delete(OfferingTimeSlot).where(OfferingTimeSlot.offering_id == offering_id)


@router.delete("/offerings/{offering_id}")
def delete_offering(offering_id: int, _admin=Depends(require_admin), session: Session = Depends(get_session)):
    offering = session.get(CourseOffering, offering_id)
    if offering is None:
        raise HTTPException(status_code=404, detail="ارائهٔ درس پیدا نشد")
    session.delete(offering)
    save_changes(session)
    return {"ok": True}


@router.post("/enrollments/", response_model=EnrollmentOutput)
def post_enrollment(payload: EnrollmentInput, user=Depends(get_current_user), session: Session = Depends(get_session)):
    if user.role == "student" and user.student_id != payload.student_id:
        raise HTTPException(status_code=403, detail="فقط می‌توانید برای خودتان انتخاب واحد کنید")
    if user.role not in {"admin", "student"}:
        raise HTTPException(status_code=403, detail="اجازهٔ انتخاب واحد ندارید")
    return enroll_student(session, payload)


@router.get("/enrollments/", response_model=list[EnrollmentOutput])
def list_enrollments(
    student_id: str | None = None,
    offering_id: int | None = None,
    user=Depends(get_current_user), session: Session = Depends(get_session),
):
    statement = select(Enrollment)
    if student_id:
        statement = statement.where(Enrollment.student_id == student_id)
    if offering_id is not None:
        statement = statement.where(Enrollment.offering_id == offering_id)
    if user.role == "student":
        statement = statement.where(Enrollment.student_id == user.student_id)
    elif user.role == "professor":
        own_offerings = select(CourseOffering.id).where(CourseOffering.professor_id == user.professor_id)
        statement = statement.where(Enrollment.offering_id.in_(own_offerings))
    return session.exec(statement.order_by(Enrollment.id)).all()


@router.get("/students/{stid}/enrollments/", response_model=list[EnrollmentOutput])
def student_enrollments(stid: str, user=Depends(get_current_user), session: Session = Depends(get_session)):
    student_access(stid, user)
    if session.get(Student, stid) is None:
        raise HTTPException(status_code=404, detail="دانشجو پیدا نشد")
    return session.exec(select(Enrollment).where(Enrollment.student_id == stid).order_by(Enrollment.id)).all()


@router.get("/students/{stid}/registration-options", response_model=RegistrationOptions)
def student_registration_options(stid: str, user=Depends(get_current_user), session: Session = Depends(get_session)):
    student_access(stid, user)
    if session.get(Student, stid) is None:
        raise HTTPException(status_code=404, detail="دانشجو پیدا نشد")
    term = session.exec(select(Term).where(Term.is_active.is_(True)).order_by(Term.id.desc())).first()
    if term is None:
        return {"current_units": 0, "max_units": MAX_UNITS_PER_TERM, "offerings": []}

    rows = session.exec(
        select(CourseOffering, Course)
        .join(Course, CourseOffering.course_id == Course.cid)
        .where(CourseOffering.term_id == term.id)
        .order_by(Course.Cname, CourseOffering.id)
    ).all()
    options = []
    for offering, course in rows:
        feedback = registration_feedback(session, stid, offering)
        output = offering_output(session, offering)
        options.append({
            "offering_id": offering.id,
            "course_id": course.cid,
            "course_name": course.Cname,
            "credit": course.credit,
            "capacity": offering.capacity,
            "enrolled_count": feedback["enrolled_count"],
            "time_slots": output["time_slots"],
            "already_enrolled": feedback["already_enrolled"],
            "eligible": not feedback["reasons"],
            "reasons": feedback["reasons"],
        })
    return {
        "term_id": term.id,
        "term_name": term.name,
        "academic_year": term.academic_year,
        "current_units": active_term_units(session, stid, term.id),
        "max_units": MAX_UNITS_PER_TERM,
        "offerings": options,
    }


@router.put("/enrollments/{enrollment_id}/grade", response_model=EnrollmentOutput)
def put_grade(enrollment_id: int, payload: GradeInput, user=Depends(get_current_user), session: Session = Depends(get_session)):
    enrollment = session.get(Enrollment, enrollment_id)
    if enrollment is None:
        raise HTTPException(status_code=404, detail="ثبت‌نام پیدا نشد")
    offering = session.get(CourseOffering, enrollment.offering_id)
    if user.role != "admin" and not (user.role == "professor" and user.professor_id == offering.professor_id):
        raise HTTPException(status_code=403, detail="فقط استاد این درس می‌تواند نمره را ثبت کند")
    enrollment.grade = payload.grade
    enrollment.status = "enrolled" if payload.grade is None else "completed"
    save_changes(session)
    session.refresh(enrollment)
    return enrollment


@router.delete("/enrollments/{enrollment_id}")
def drop_enrollment(enrollment_id: int, user=Depends(get_current_user), session: Session = Depends(get_session)):
    enrollment = session.get(Enrollment, enrollment_id)
    if enrollment is None:
        raise HTTPException(status_code=404, detail="ثبت‌نام پیدا نشد")
    if user.role != "admin" and not (user.role == "student" and user.student_id == enrollment.student_id):
        raise HTTPException(status_code=403, detail="فقط می‌توانید ثبت‌نام خودتان را حذف کنید")
    enrollment.status = "dropped"
    save_changes(session)
    return {"ok": True}


@router.get("/students/{stid}/gpa", response_model=GPAOutput)
def student_gpa(stid: str, term_id: int | None = None, user=Depends(get_current_user), session: Session = Depends(get_session)):
    student_access(stid, user)
    if session.get(Student, stid) is None:
        raise HTTPException(status_code=404, detail="دانشجو پیدا نشد")
    records = session.exec(
        select(Enrollment.grade, Course.credit, CourseOffering.term_id, Course.cid)
        .join(CourseOffering, Enrollment.offering_id == CourseOffering.id)
        .join(Course, CourseOffering.course_id == Course.cid)
        .where(Enrollment.student_id == stid, Enrollment.grade.is_not(None))
    ).all()
    overall = [(grade, credit, cid) for grade, credit, _term, cid in records]
    selected_term = term_id
    if selected_term is None:
        active = session.exec(select(Term).where(Term.is_active.is_(True))).first()
        selected_term = active.id if active else None
    term_records = [(grade, credit, cid) for grade, credit, row_term, cid in records if selected_term is not None and row_term == selected_term]

    def weighted(rows):
        units = sum(credit for _grade, credit, _cid in rows)
        return round(sum(grade * credit for grade, credit, _cid in rows) / units, 2) if units else None

    passed = {cid: credit for grade, credit, cid in overall if grade >= 10}
    return {
        "term_id": selected_term,
        "term_gpa": weighted(term_records),
        "total_gpa": weighted(overall),
        "passed_units": sum(passed.values()),
    }


@router.get("/students/{stid}/course-map", response_model=list[CourseMapItem])
def student_course_map(stid: str, user=Depends(get_current_user), session: Session = Depends(get_session)):
    student_access(stid, user)
    if session.get(Student, stid) is None:
        raise HTTPException(status_code=404, detail="دانشجو پیدا نشد")
    grade_rows = session.exec(
        select(CourseOffering.course_id, Enrollment.grade, Enrollment.status)
        .join(Enrollment, Enrollment.offering_id == CourseOffering.id)
        .where(Enrollment.student_id == stid)
    ).all()
    grades = {}
    in_progress = set()
    for cid, grade, status in grade_rows:
        if grade is not None and grade >= 10:
            grades[cid] = grade
        elif status == "enrolled":
            in_progress.add(cid)
    results = []
    for course in session.exec(select(Course).order_by(Course.cid)).all():
        prerequisites = session.exec(
            select(CoursePrerequisite.prerequisite_id).where(CoursePrerequisite.course_id == course.cid)
        ).all()
        missing = [item for item in prerequisites if item not in grades]
        if course.cid in grades:
            status, reason = "passed", None
        elif course.cid in in_progress:
            status, reason = "in_progress", None
        elif missing:
            names = session.exec(select(Course.Cname).where(Course.cid.in_(missing))).all()
            status, reason = "locked", f"گذراندن پیش‌نیازها لازم است: {', '.join(names)}"
        else:
            status, reason = "available", None
        results.append({
            "cid": course.cid,
            "Cname": course.Cname,
            "credit": course.credit,
            "status": status,
            "reason": reason,
            "prerequisite_ids": prerequisites,
        })
    return results


@router.get("/dashboard/summary", response_model=DashboardSummary)
def dashboard_summary(_admin=Depends(require_admin), session: Session = Depends(get_session)):
    students = session.exec(select(func.count()).select_from(Student)).one()
    professors = session.exec(select(func.count()).select_from(Professor)).one()
    courses = session.exec(select(func.count()).select_from(Course)).one()
    terms = session.exec(select(func.count()).select_from(Term)).one()
    offerings = session.exec(select(func.count()).select_from(CourseOffering)).one()
    full_offerings = session.exec(
        select(func.count()).select_from(CourseOffering)
        .where(CourseOffering.capacity <= select(func.count()).select_from(Enrollment).where(
            Enrollment.offering_id == CourseOffering.id, Enrollment.status == "enrolled"
        ).scalar_subquery())
    ).one()
    missing_grades = session.exec(
        select(func.count()).select_from(Enrollment).where(Enrollment.status == "enrolled", Enrollment.grade.is_(None))
    ).one()
    return {
        "students": students,
        "professors": professors,
        "courses": courses,
        "terms": terms,
        "offerings": offerings,
        "full_offerings": full_offerings,
        "offerings_missing_grades": missing_grades,
    }

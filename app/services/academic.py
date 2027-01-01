"""Academic registration rules."""

import os

from fastapi import HTTPException
from sqlalchemy import func
from sqlmodel import Session, select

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
from app.schemas import EnrollmentInput, OfferingInput, TermInput
from app.services.persistence import save_changes, save_new

MAX_UNITS_PER_TERM = int(os.getenv("MAX_UNITS_PER_TERM", "20"))


def create_term(session: Session, payload: TermInput):
    return save_new(session, Term.model_validate(payload.model_dump()))


def create_offering(session: Session, payload: OfferingInput):
    if session.get(Course, payload.course_id) is None:
        raise HTTPException(status_code=404, detail="درس پیدا نشد")
    if session.get(Student, payload.professor_id) is not None:
        raise HTTPException(status_code=422, detail="کد استاد معتبر نیست")
    from app.models import Professor, Term
    if session.get(Professor, payload.professor_id) is None:
        raise HTTPException(status_code=404, detail="استاد پیدا نشد")
    if session.get(Term, payload.term_id) is None:
        raise HTTPException(status_code=404, detail="ترم پیدا نشد")
    offering = CourseOffering(
        course_id=payload.course_id,
        professor_id=payload.professor_id,
        term_id=payload.term_id,
        capacity=payload.capacity,
    )
    save_new(session, offering)
    for slot in payload.time_slots:
        session.add(OfferingTimeSlot(offering_id=offering.id, **slot.model_dump()))
    save_changes(session)
    session.refresh(offering)
    return offering


def add_prerequisite(session: Session, course_id: str, prerequisite_id: str):
    if course_id == prerequisite_id:
        raise HTTPException(status_code=422, detail="درس نمی‌تواند پیش‌نیاز خودش باشد")
    if session.get(Course, course_id) is None or session.get(Course, prerequisite_id) is None:
        raise HTTPException(status_code=404, detail="درس پیدا نشد")
    return save_new(session, CoursePrerequisite(course_id=course_id, prerequisite_id=prerequisite_id))


def _active_enrollments(session: Session, student_id: str, term_id: int) -> list[tuple[Enrollment, CourseOffering, Course]]:
    statement = (
        select(Enrollment, CourseOffering, Course)
        .join(CourseOffering, Enrollment.offering_id == CourseOffering.id)
        .join(Course, CourseOffering.course_id == Course.cid)
        .where(
            Enrollment.student_id == student_id,
            CourseOffering.term_id == term_id,
            Enrollment.status == "enrolled",
        )
    )
    return list(session.exec(statement).all())


def active_term_units(session: Session, student_id: str, term_id: int) -> int:
    return sum(course.credit for _enrollment, _offering, course in _active_enrollments(session, student_id, term_id))


def _overlap(first: OfferingTimeSlot, second: OfferingTimeSlot) -> bool:
    return (
        first.weekday == second.weekday
        and first.start_minute < second.end_minute
        and second.start_minute < first.end_minute
    )


def registration_feedback(session: Session, student_id: str, offering: CourseOffering) -> dict:
    course = session.get(Course, offering.course_id)
    if course is None:
        raise HTTPException(status_code=404, detail="درس پیدا نشد")
    existing = session.exec(
        select(Enrollment)
        .join(CourseOffering, Enrollment.offering_id == CourseOffering.id)
        .where(
            Enrollment.student_id == student_id,
            CourseOffering.course_id == course.cid,
            CourseOffering.term_id == offering.term_id,
        )
    ).first()
    occupied = session.exec(
        select(func.count()).select_from(Enrollment).where(
            Enrollment.offering_id == offering.id,
            Enrollment.status == "enrolled",
        )
    ).one()
    prerequisites = set(
        session.exec(
            select(CoursePrerequisite.prerequisite_id).where(CoursePrerequisite.course_id == course.cid)
        ).all()
    )
    passed = set(
        session.exec(
            select(CourseOffering.course_id)
            .join(Enrollment, Enrollment.offering_id == CourseOffering.id)
            .where(Enrollment.student_id == student_id, Enrollment.grade >= 10)
        ).all()
    )
    missing = sorted(prerequisites - passed)
    current = _active_enrollments(session, student_id, offering.term_id)
    units = sum(row[2].credit for row in current)
    new_slots = session.exec(select(OfferingTimeSlot).where(OfferingTimeSlot.offering_id == offering.id)).all()
    conflict = False
    for _enrollment, current_offering, _current_course in current:
        current_slots = session.exec(
            select(OfferingTimeSlot).where(OfferingTimeSlot.offering_id == current_offering.id)
        ).all()
        if any(_overlap(left, right) for left in new_slots for right in current_slots):
            conflict = True
            break

    reasons = []
    if existing is not None:
        reasons.append("دانشجو قبلاً برای این درس در این ترم ثبت‌نام کرده است")
    if occupied >= offering.capacity:
        reasons.append("ظرفیت ارائهٔ درس تکمیل شده است")
    if missing:
        missing_names = session.exec(select(Course.Cname).where(Course.cid.in_(missing))).all()
        reasons.append(f"پیش‌نیازهای درس گذرانده نشده‌اند: {', '.join(missing_names)}")
    if units + course.credit > MAX_UNITS_PER_TERM:
        reasons.append(f"سقف {MAX_UNITS_PER_TERM} واحد در ترم رعایت نمی‌شود")
    if conflict:
        reasons.append("زمان این درس با برنامهٔ دانشجو تداخل دارد")

    return {
        "already_enrolled": existing is not None,
        "enrolled_count": occupied,
        "current_units": units,
        "reasons": reasons,
    }


def enroll_student(session: Session, payload: EnrollmentInput) -> Enrollment:
    student = session.get(Student, payload.student_id)
    offering = session.get(CourseOffering, payload.offering_id)
    if student is None:
        raise HTTPException(status_code=404, detail="دانشجو پیدا نشد")
    if offering is None:
        raise HTTPException(status_code=404, detail="ارائهٔ درس پیدا نشد")

    feedback = registration_feedback(session, student.stid, offering)
    if feedback["reasons"]:
        raise HTTPException(status_code=409, detail=feedback["reasons"][0])

    return save_new(session, Enrollment(student_id=student.stid, offering_id=offering.id))

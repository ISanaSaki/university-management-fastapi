"""Relational SQLModel definitions."""

from datetime import date, datetime, timezone
from typing import Optional

from sqlalchemy import UniqueConstraint
from sqlmodel import Field, SQLModel


class PersonFields(SQLModel):
    fname: str = Field(max_length=10)
    lname: str = Field(max_length=10)
    id: str = Field(max_length=10, min_length=10)
    born_city: str
    birth: str
    address: str = Field(max_length=100)
    postal_code: str = Field(max_length=10, min_length=10)
    hphone: str
    cphone: str
    department: str
    major: str


class Student(PersonFields, table=True):
    stid: str = Field(primary_key=True, max_length=11)
    father: str
    ids_number: str = Field(max_length=6, min_length=6)
    ids_letter: str = Field(max_length=3)
    ids_code: str = Field(max_length=2, min_length=2)
    married: str


class Professor(PersonFields, table=True):
    lid: str = Field(primary_key=True, max_length=6, min_length=6)


class Course(SQLModel, table=True):
    cid: str = Field(primary_key=True, max_length=5, min_length=5)
    Cname: str = Field(max_length=25)
    department: str
    credit: int = Field(ge=1, le=4)


class Term(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    code: str = Field(index=True, unique=True, max_length=30)
    name: str = Field(max_length=80)
    academic_year: str = Field(max_length=20)
    semester: str = Field(max_length=20)
    start_date: Optional[date] = None
    end_date: Optional[date] = None
    is_active: bool = False


class CourseOffering(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    course_id: str = Field(foreign_key="course.cid", ondelete="CASCADE", index=True)
    professor_id: str = Field(foreign_key="professor.lid", ondelete="CASCADE", index=True)
    term_id: int = Field(foreign_key="term.id", ondelete="CASCADE", index=True)
    capacity: int = Field(gt=0)

    __table_args__ = (UniqueConstraint("course_id", "professor_id", "term_id", name="uq_offering_course_professor_term"),)


class OfferingTimeSlot(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    offering_id: int = Field(foreign_key="courseoffering.id", ondelete="CASCADE", index=True)
    weekday: int = Field(ge=0, le=6)
    start_minute: int = Field(ge=0, le=1439)
    end_minute: int = Field(gt=0, le=1440)


class Enrollment(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    student_id: str = Field(foreign_key="student.stid", ondelete="CASCADE", index=True)
    offering_id: int = Field(foreign_key="courseoffering.id", ondelete="CASCADE", index=True)
    status: str = Field(default="enrolled", max_length=20)
    grade: Optional[int] = Field(default=None, ge=0, le=20)

    __table_args__ = (UniqueConstraint("student_id", "offering_id", name="uq_enrollment_student_offering"),)


class CoursePrerequisite(SQLModel, table=True):
    course_id: str = Field(foreign_key="course.cid", ondelete="CASCADE", primary_key=True)
    prerequisite_id: str = Field(foreign_key="course.cid", ondelete="CASCADE", primary_key=True)


class LegacyStudentCourse(SQLModel, table=True):
    student_id: str = Field(foreign_key="student.stid", ondelete="CASCADE", primary_key=True)
    course_id: str = Field(foreign_key="course.cid", ondelete="CASCADE", primary_key=True)
    position: int = Field(default=0)


class LegacyStudentProfessor(SQLModel, table=True):
    student_id: str = Field(foreign_key="student.stid", ondelete="CASCADE", primary_key=True)
    professor_id: str = Field(foreign_key="professor.lid", ondelete="CASCADE", primary_key=True)
    position: int = Field(default=0)


class LegacyProfessorCourse(SQLModel, table=True):
    professor_id: str = Field(foreign_key="professor.lid", ondelete="CASCADE", primary_key=True)
    course_id: str = Field(foreign_key="course.cid", ondelete="CASCADE", primary_key=True)
    position: int = Field(default=0)


class LegacyRelationIssue(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    owner_type: str = Field(index=True, max_length=20)
    owner_id: str = Field(index=True, max_length=20)
    field_name: str = Field(max_length=30)
    raw_token: str = Field(max_length=100)
    position: int = Field(default=0)
    reason: str = Field(default="unknown_identifier", max_length=40)

    __table_args__ = (UniqueConstraint("owner_type", "owner_id", "field_name", "position", name="uq_legacy_issue_position"),)


class User(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    username: str = Field(index=True, unique=True, max_length=80)
    password_hash: str = Field(max_length=255)
    role: str = Field(max_length=20, index=True)
    student_id: Optional[str] = Field(default=None, foreign_key="student.stid", unique=True)
    professor_id: Optional[str] = Field(default=None, foreign_key="professor.lid", unique=True)
    is_active: bool = True
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))


class AuthSession(SQLModel, table=True):
    id: str = Field(primary_key=True, max_length=36)
    user_id: int = Field(foreign_key="user.id", index=True, ondelete="CASCADE")
    refresh_jti_hash: str = Field(max_length=64)
    csrf_hash: str = Field(max_length=64)
    expires_at: datetime
    revoked_at: Optional[datetime] = None
    created_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))


class LoginAttempt(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    attempt_key: str = Field(index=True, max_length=160)
    attempted_at: datetime = Field(default_factory=lambda: datetime.now(timezone.utc), index=True)

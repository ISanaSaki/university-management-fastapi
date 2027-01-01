"""Schemas for terms, offerings, enrollments, and prerequisites."""

from datetime import date
from typing import Optional

from pydantic import BaseModel, ConfigDict, Field, model_validator


class TermInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    code: str = Field(min_length=1, max_length=30)
    name: str = Field(min_length=1, max_length=80)
    academic_year: str = Field(min_length=1, max_length=20)
    semester: str = Field(min_length=1, max_length=20)
    start_date: Optional[date] = None
    end_date: Optional[date] = None
    is_active: bool = False

    @model_validator(mode="after")
    def validate_dates(self):
        if self.start_date and self.end_date and self.end_date < self.start_date:
            raise ValueError("تاریخ پایان ترم باید پس از تاریخ شروع باشد")
        return self


class TimeSlotInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    weekday: int = Field(ge=0, le=6)
    start_minute: int = Field(ge=0, le=1439)
    end_minute: int = Field(gt=0, le=1440)

    @model_validator(mode="after")
    def validate_interval(self):
        if self.end_minute <= self.start_minute:
            raise ValueError("زمان پایان باید پس از زمان شروع باشد")
        return self


class OfferingInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    course_id: str
    professor_id: str
    term_id: int
    capacity: int = Field(gt=0)
    time_slots: list[TimeSlotInput] = Field(default_factory=list)


class OfferingOutput(OfferingInput):
    id: int


class EnrollmentInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    student_id: str
    offering_id: int


class EnrollmentOutput(BaseModel):
    id: int
    student_id: str
    offering_id: int
    status: str
    grade: Optional[int] = None


class RegistrationOffering(BaseModel):
    offering_id: int
    course_id: str
    course_name: str
    credit: int
    capacity: int
    enrolled_count: int
    time_slots: list[TimeSlotInput]
    already_enrolled: bool
    eligible: bool
    reasons: list[str]


class RegistrationOptions(BaseModel):
    term_id: Optional[int] = None
    term_name: Optional[str] = None
    academic_year: Optional[str] = None
    current_units: int
    max_units: int
    offerings: list[RegistrationOffering]


class GradeInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    grade: Optional[int] = Field(default=None, ge=0, le=20)


class PrerequisiteInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    prerequisite_id: str


class CourseMapItem(BaseModel):
    cid: str
    Cname: str
    credit: int
    status: str
    reason: Optional[str] = None
    prerequisite_ids: list[str] = Field(default_factory=list)


class GPAOutput(BaseModel):
    term_id: Optional[int] = None
    term_gpa: Optional[float] = None
    total_gpa: Optional[float] = None
    passed_units: int


class DashboardSummary(BaseModel):
    students: int
    professors: int
    courses: int
    terms: int
    offerings: int
    full_offerings: int
    offerings_missing_grades: int

from app.schemas.academic import (
    CourseMapItem, DashboardSummary, EnrollmentInput, EnrollmentOutput, GPAOutput,
    GradeInput, OfferingInput, OfferingOutput, PrerequisiteInput, RegistrationOffering,
    RegistrationOptions, TermInput, TimeSlotInput,
)
from app.schemas.legacy import CoursePayload, ProfessorPayload, StudentPayload

__all__ = [
    "CourseMapItem", "CoursePayload", "DashboardSummary", "EnrollmentInput",
    "EnrollmentOutput", "GPAOutput", "GradeInput", "OfferingInput",
    "OfferingOutput", "PrerequisiteInput", "ProfessorPayload", "StudentPayload",
    "TermInput", "TimeSlotInput", "RegistrationOffering", "RegistrationOptions",
]

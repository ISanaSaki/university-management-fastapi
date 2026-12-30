"""Map legacy CSV request fields to normalized association and issue rows."""

from sqlmodel import Session, select

from app.models import Course, LegacyProfessorCourse, LegacyRelationIssue, LegacyStudentCourse, LegacyStudentProfessor, Professor

FIELD_MAP = {
    ("student", "scourse_ids"): (LegacyStudentCourse, "student_id", "course_id", Course),
    ("student", "lids"): (LegacyStudentProfessor, "student_id", "professor_id", Professor),
    ("professor", "lcourse_ids"): (LegacyProfessorCourse, "professor_id", "course_id", Course),
}


def tokens_from_csv(value: str | None) -> list[str]:
    if not value:
        return []
    return list(dict.fromkeys(token.strip() for token in value.split(",") if token.strip()))


def sync_legacy_field(session: Session, owner_type: str, owner_id: str, field_name: str, value: str | None) -> None:
    model, owner_column, target_column, target_model = FIELD_MAP[(owner_type, field_name)]
    with session.no_autoflush:
        existing = session.exec(select(model).where(getattr(model, owner_column) == owner_id)).all()
        for row in existing:
            session.delete(row)
        issues = session.exec(select(LegacyRelationIssue).where(
            LegacyRelationIssue.owner_type == owner_type,
            LegacyRelationIssue.owner_id == owner_id,
            LegacyRelationIssue.field_name == field_name,
        )).all()
        for issue in issues:
            session.delete(issue)
        for position, token in enumerate(tokens_from_csv(value)):
            if session.get(target_model, token) is None:
                session.add(LegacyRelationIssue(
                    owner_type=owner_type, owner_id=owner_id, field_name=field_name,
                    raw_token=token, position=position,
                ))
            else:
                session.add(model(**{owner_column: owner_id, target_column: token, "position": position}))


def legacy_csv(session: Session, owner_type: str, owner_id: str, field_name: str) -> str | None:
    model, owner_column, target_column, _target_model = FIELD_MAP[(owner_type, field_name)]
    rows = session.exec(select(model).where(getattr(model, owner_column) == owner_id).order_by(model.position)).all()
    issues = session.exec(select(LegacyRelationIssue).where(
        LegacyRelationIssue.owner_type == owner_type,
        LegacyRelationIssue.owner_id == owner_id,
        LegacyRelationIssue.field_name == field_name,
    ).order_by(LegacyRelationIssue.position)).all()
    ordered = [(row.position, getattr(row, target_column)) for row in rows]
    ordered.extend((issue.position, issue.raw_token) for issue in issues)
    return ",".join(token for _, token in sorted(ordered)) or None

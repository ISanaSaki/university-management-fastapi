"""Create relational schema and preserve legacy CSV links."""

from alembic import op
from sqlalchemy import inspect, text
from sqlmodel import SQLModel

from app import models as _models

revision = "0001_relational_academic_model"
down_revision = None
branch_labels = None
depends_on = None


def _table_names(connection):
    return set(inspect(connection).get_table_names())


def _copy_field(connection, owner_table, owner_column, field_name, owner_type, target_table, target_column, link_table, link_owner_column, link_target_column):
    names = _table_names(connection)
    if owner_table not in names or target_table not in names:
        return
    columns = {column["name"] for column in inspect(connection).get_columns(owner_table)}
    if field_name not in columns:
        return
    rows = connection.execute(text(f'SELECT "{owner_column}", "{field_name}" FROM "{owner_table}" WHERE "{field_name}" IS NOT NULL AND trim("{field_name}") != \'\'')).all()
    for owner_id, raw_value in rows:
        tokens = list(dict.fromkeys(token.strip() for token in str(raw_value).split(",") if token.strip()))
        for position, token in enumerate(tokens):
            target_exists = connection.execute(
                text(f'SELECT 1 FROM "{target_table}" WHERE "{target_column}" = :token'),
                {"token": token},
            ).first()
            if target_exists:
                connection.execute(
                    text(f'INSERT OR IGNORE INTO "{link_table}" ("{link_owner_column}", "{link_target_column}", "position") VALUES (:owner, :target, :position)'),
                    {"owner": owner_id, "target": token, "position": position},
                )
            else:
                connection.execute(
                    text('INSERT INTO "legacyrelationissue" (owner_type, owner_id, field_name, raw_token, position, reason) VALUES (:owner_type, :owner, :field, :token, :position, :reason)'),
                    {"owner_type": owner_type, "owner": str(owner_id), "field": field_name, "token": token, "position": position, "reason": "unknown_identifier"},
                )


def upgrade():
    connection = op.get_bind()
    phase2_tables = [
        SQLModel.metadata.tables[name]
        for name in (
            "student", "professor", "course", "term", "courseoffering",
            "offeringtimeslot", "enrollment", "courseprerequisite",
            "legacystudentcourse", "legacystudentprofessor",
            "legacyprofessorcourse", "legacyrelationissue",
        )
    ]
    SQLModel.metadata.create_all(connection, tables=phase2_tables)
    _copy_field(connection, "student", "stid", "scourse_ids", "student", "course", "cid", "legacystudentcourse", "student_id", "course_id")
    _copy_field(connection, "student", "stid", "lids", "student", "professor", "lid", "legacystudentprofessor", "student_id", "professor_id")
    _copy_field(connection, "professor", "lid", "lcourse_ids", "professor", "course", "cid", "legacyprofessorcourse", "professor_id", "course_id")


def downgrade():
    connection = op.get_bind()
    names = _table_names(connection)
    for name in (
        "legacyrelationissue", "legacyprofessorcourse", "legacystudentprofessor",
        "legacystudentcourse", "courseprerequisite", "enrollment",
        "offeringtimeslot", "courseoffering", "term",
    ):
        if name in names:
            op.drop_table(name)

"""Add user accounts and revocable authentication sessions."""

from alembic import op
import sqlalchemy as sa

revision = "0002_auth_roles"
down_revision = "0001_relational_academic_model"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "user",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("username", sa.String(length=80), nullable=False),
        sa.Column("password_hash", sa.String(length=255), nullable=False),
        sa.Column("role", sa.String(length=20), nullable=False),
        sa.Column("student_id", sa.String(), nullable=True),
        sa.Column("professor_id", sa.String(), nullable=True),
        sa.Column("is_active", sa.Boolean(), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(["student_id"], ["student.stid"]),
        sa.ForeignKeyConstraint(["professor_id"], ["professor.lid"]),
        sa.UniqueConstraint("username"),
        sa.UniqueConstraint("student_id"),
        sa.UniqueConstraint("professor_id"),
    )
    op.create_index("ix_user_username", "user", ["username"], unique=False)
    op.create_index("ix_user_role", "user", ["role"], unique=False)
    op.create_table(
        "authsession",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column("user_id", sa.Integer(), nullable=False),
        sa.Column("refresh_jti_hash", sa.String(length=64), nullable=False),
        sa.Column("csrf_hash", sa.String(length=64), nullable=False),
        sa.Column("expires_at", sa.DateTime(), nullable=False),
        sa.Column("revoked_at", sa.DateTime(), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(["user_id"], ["user.id"], ondelete="CASCADE"),
    )
    op.create_index("ix_authsession_user_id", "authsession", ["user_id"], unique=False)
    op.create_table(
        "loginattempt",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("attempt_key", sa.String(length=160), nullable=False),
        sa.Column("attempted_at", sa.DateTime(), nullable=False),
    )
    op.create_index("ix_loginattempt_attempt_key", "loginattempt", ["attempt_key"], unique=False)
    op.create_index("ix_loginattempt_attempted_at", "loginattempt", ["attempted_at"], unique=False)


def downgrade():
    op.drop_index("ix_loginattempt_attempted_at", table_name="loginattempt")
    op.drop_index("ix_loginattempt_attempt_key", table_name="loginattempt")
    op.drop_table("loginattempt")
    op.drop_index("ix_authsession_user_id", table_name="authsession")
    op.drop_table("authsession")
    op.drop_index("ix_user_role", table_name="user")
    op.drop_index("ix_user_username", table_name="user")
    op.drop_table("user")

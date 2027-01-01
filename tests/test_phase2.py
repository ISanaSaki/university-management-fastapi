import sqlite3
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy.pool import StaticPool
from sqlmodel import Session, SQLModel, create_engine

import main
from app.db import get_session
from app.auth.security import hash_password
from app.models import LegacyRelationIssue, LegacyStudentCourse, User


@pytest.fixture
def client():
    import os
    os.environ["JWT_SECRET"] = "test-secret-0123456789-abcdefgh-0123456789"
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    SQLModel.metadata.create_all(engine)
    with Session(engine) as session:
        session.add(User(username="admin", password_hash=hash_password("correct-horse-battery"), role="admin"))
        session.commit()

    def get_test_session():
        with Session(engine) as session:
            yield session

    main.app.dependency_overrides[get_session] = get_test_session
    with TestClient(main.app) as test_client:
        login = test_client.post("/auth/login", json={"username": "admin", "password": "correct-horse-battery"})
        assert login.status_code == 200
        test_client.headers.update({"X-CSRF-Token": test_client.cookies.get("passline_csrf")})
        yield test_client
    main.app.dependency_overrides.clear()
    engine.dispose()


def student_payload(stid="40511415001", **extra):
    return {
        "stid": stid, "fname": "سارا", "lname": "رضایی", "id": "0000000000",
        "born_city": "تهران", "birth": "1380/01/01", "address": "آزمایشی",
        "postal_code": "0000000000", "hphone": "0210000000", "cphone": "09000000000",
        "department": "علوم پایه", "major": "ریاضی", "father": "علی",
        "ids_number": "000001", "ids_letter": "الف", "ids_code": "00", "married": "مجرد",
        "scourse_ids": None, "lids": None, **extra,
    }


def professor_payload(lid="123456", **extra):
    return {
        "lid": lid, "fname": "علی", "lname": "نمونه", "id": "0000000000",
        "born_city": "تهران", "birth": "1360/01/01", "address": "آزمایشی",
        "postal_code": "0000000000", "hphone": "0210000000", "cphone": "09000000000",
        "department": "علوم پایه", "major": "ریاضی", "lcourse_ids": None, **extra,
    }


def course_payload(cid, name="درس نمونه", credit=3):
    return {"cid": cid, "Cname": name, "department": "علوم پایه", "credit": credit}


def setup_academic(client, capacity=10):
    student = client.post("/students/", json=student_payload())
    professor = client.post("/professors/", json=professor_payload())
    first = client.post("/courses/", json=course_payload("12001", "ریاضی"))
    second = client.post("/courses/", json=course_payload("12002", "آمار"))
    assert student.status_code == professor.status_code == first.status_code == second.status_code == 200
    term = client.post("/terms/", json={
        "code": "1405-fall", "name": "ترم نمونه", "academic_year": "1405",
        "semester": "پاییز", "is_active": True,
    })
    assert term.status_code == 200
    term_id = term.json()["id"]
    first_offering = client.post("/offerings/", json={
        "course_id": "12001", "professor_id": "123456", "term_id": term_id,
        "capacity": capacity, "time_slots": [{"weekday": 0, "start_minute": 540, "end_minute": 600}],
    })
    second_offering = client.post("/offerings/", json={
        "course_id": "12002", "professor_id": "123456", "term_id": term_id,
        "capacity": capacity, "time_slots": [{"weekday": 0, "start_minute": 600, "end_minute": 660}],
    })
    assert first_offering.status_code == second_offering.status_code == 200
    return term_id, first_offering.json()["id"], second_offering.json()["id"]


def test_legacy_csv_fields_are_relational_and_unmatched_tokens_are_preserved(client):
    client.post("/courses/", json=course_payload("12001"))
    response = client.post("/students/", json=student_payload(scourse_ids="12001,99999", lids="123456,123457"))
    assert response.status_code == 200
    assert response.json()["scourse_ids"] == "12001,99999"
    assert response.json()["lids"] == "123456,123457"
    assert client.get("/students/40511415001").json()["scourse_ids"] == "12001,99999"


def test_prerequisite_grade_gpa_course_map_and_dashboard(client):
    term_id, first_offering, second_offering = setup_academic(client)
    prereq = client.post("/courses/12002/prerequisites/", json={"prerequisite_id": "12001"})
    assert prereq.status_code == 201
    blocked = client.post("/enrollments/", json={"student_id": "40511415001", "offering_id": second_offering})
    assert blocked.status_code == 409
    enrolled = client.post("/enrollments/", json={"student_id": "40511415001", "offering_id": first_offering})
    assert enrolled.status_code == 200
    graded = client.put(f"/enrollments/{enrolled.json()['id']}/grade", json={"grade": 16})
    assert graded.status_code == 200
    next_enrollment = client.post("/enrollments/", json={"student_id": "40511415001", "offering_id": second_offering})
    assert next_enrollment.status_code == 200
    client.put(f"/enrollments/{next_enrollment.json()['id']}/grade", json={"grade": 18})
    gpa = client.get(f"/students/40511415001/gpa?term_id={term_id}").json()
    assert gpa["term_gpa"] == 17
    assert gpa["total_gpa"] == 17
    assert gpa["passed_units"] == 6
    statuses = {row["cid"]: row["status"] for row in client.get("/students/40511415001/course-map").json()}
    assert statuses["12001"] == statuses["12002"] == "passed"
    course_map = {row["cid"]: row for row in client.get("/students/40511415001/course-map").json()}
    assert course_map["12001"]["prerequisite_ids"] == []
    assert course_map["12002"]["prerequisite_ids"] == ["12001"]
    assert client.get("/dashboard/summary").status_code == 200


def test_offer_capacity_and_time_conflict_are_enforced(client):
    term_id, first_offering, second_offering = setup_academic(client, capacity=1)
    client.put(f"/offerings/{second_offering}", json={
        "course_id": "12002", "professor_id": "123456", "term_id": term_id,
        "capacity": 1, "time_slots": [{"weekday": 0, "start_minute": 570, "end_minute": 630}],
    })
    client.post("/enrollments/", json={"student_id": "40511415001", "offering_id": first_offering})
    conflict = client.post("/enrollments/", json={"student_id": "40511415001", "offering_id": second_offering})
    assert conflict.status_code == 409
    client.post("/students/", json=student_payload(stid="40511415002", id="0000000001"))
    full = client.post("/enrollments/", json={"student_id": "40511415002", "offering_id": first_offering})
    assert full.status_code == 409


def test_registration_options_report_capacity_prerequisite_conflict_and_unit_limit(client, monkeypatch):
    import app.services.academic as academic_service
    import app.routers.academic as academic_router

    monkeypatch.setattr(academic_service, "MAX_UNITS_PER_TERM", 5)
    monkeypatch.setattr(academic_router, "MAX_UNITS_PER_TERM", 5)
    term_id, first_offering, second_offering = setup_academic(client, capacity=1)
    assert client.post("/courses/12002/prerequisites/", json={"prerequisite_id": "12001"}).status_code == 201
    client.put(f"/offerings/{second_offering}", json={
        "course_id": "12002", "professor_id": "123456", "term_id": term_id,
        "capacity": 1, "time_slots": [{"weekday": 0, "start_minute": 570, "end_minute": 630}],
    })

    before = client.get("/students/40511415001/registration-options").json()
    assert before["term_id"] == term_id
    assert before["current_units"] == 0
    assert before["max_units"] == 5
    options = {row["offering_id"]: row for row in before["offerings"]}
    assert options[second_offering]["eligible"] is False
    assert any("پیش‌نیاز" in reason for reason in options[second_offering]["reasons"])

    enrolled = client.post("/enrollments/", json={"student_id": "40511415001", "offering_id": first_offering})
    assert enrolled.status_code == 200
    during = client.get("/students/40511415001/registration-options").json()
    assert during["current_units"] == 3
    options = {row["offering_id"]: row for row in during["offerings"]}
    assert options[first_offering]["already_enrolled"] is True
    assert options[first_offering]["enrolled_count"] == 1
    assert any("ظرفیت" in reason for reason in options[first_offering]["reasons"])
    assert any("سقف" in reason for reason in options[second_offering]["reasons"])
    assert any("تداخل" in reason for reason in options[second_offering]["reasons"])

    assert client.put(f"/enrollments/{enrolled.json()['id']}/grade", json={"grade": 16}).status_code == 200
    after = client.get("/students/40511415001/registration-options").json()
    options = {row["offering_id"]: row for row in after["offerings"]}
    assert after["current_units"] == 0
    assert options[second_offering]["eligible"] is True


def test_alembic_migrates_existing_legacy_csv_without_losing_tokens(monkeypatch):
    path = Path.cwd() / ".phase2_migration_test.db"
    if path.exists():
        path.unlink()
    connection = sqlite3.connect(path)
    connection.executescript("""
        CREATE TABLE course (cid VARCHAR(5) PRIMARY KEY, Cname VARCHAR(25), department VARCHAR, credit INTEGER);
        CREATE TABLE professor (lid VARCHAR(6) PRIMARY KEY, fname VARCHAR, lname VARCHAR, id VARCHAR, born_city VARCHAR, birth VARCHAR, address VARCHAR, postal_code VARCHAR, hphone VARCHAR, cphone VARCHAR, department VARCHAR, major VARCHAR, lcourse_ids VARCHAR);
        CREATE TABLE student (stid VARCHAR PRIMARY KEY, fname VARCHAR, lname VARCHAR, id VARCHAR, born_city VARCHAR, birth VARCHAR, address VARCHAR, postal_code VARCHAR, hphone VARCHAR, cphone VARCHAR, department VARCHAR, major VARCHAR, father VARCHAR, ids_number VARCHAR, ids_letter VARCHAR, ids_code VARCHAR, married VARCHAR, scourse_ids VARCHAR, lids VARCHAR);
        INSERT INTO course VALUES ('12001', 'ریاضی', 'علوم پایه', 3);
        INSERT INTO professor VALUES ('123456', 'علی', 'نمونه', '0000000000', 'تهران', '1360/01/01', 'آزمایشی', '0000000000', '0210000000', '09000000000', 'علوم پایه', 'ریاضی', '12001,99999');
        INSERT INTO student VALUES ('40511415001', 'سارا', 'نمونه', '0000000000', 'تهران', '1380/01/01', 'آزمایشی', '0000000000', '0210000000', '09000000000', 'علوم پایه', 'ریاضی', 'علی', '000001', 'الف', '00', 'مجرد', '12001,99999', '123456,123457');
    """)
    connection.commit()
    connection.close()
    monkeypatch.setenv("DATABASE_PATH", str(path))
    config = Config("alembic.ini")
    command.upgrade(config, "head")
    connection = sqlite3.connect(path)
    valid_links = connection.execute("SELECT COUNT(*) FROM legacystudentcourse").fetchone()[0]
    issues = connection.execute("SELECT COUNT(*) FROM legacyrelationissue").fetchone()[0]
    old_value = connection.execute("SELECT scourse_ids FROM student").fetchone()[0]
    connection.close()
    assert valid_links == 1
    assert issues == 3
    assert old_value == "12001,99999"
    path.unlink(missing_ok=True)

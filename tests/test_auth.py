from fastapi.testclient import TestClient
from sqlalchemy.pool import StaticPool
from sqlmodel import Session, SQLModel, create_engine

import main
from app.auth.security import hash_password
from app.db import get_session
from app.models import User


def student_payload(stid):
    return {
        "stid": stid, "fname": "سارا", "lname": "رضایی", "id": "0088123456",
        "born_city": "تهران", "birth": "1378/05/12", "address": "تهران",
        "postal_code": "1234567890", "hphone": "02112345678", "cphone": "09123456789",
        "department": "علوم پایه", "major": "ریاضی", "father": "علی",
        "ids_number": "123456", "ids_letter": "الف", "ids_code": "12", "married": "مجرد",
        "scourse_ids": None, "lids": None,
    }


def professor_payload(lid):
    return {
        "lid": lid, "fname": "علی", "lname": "نمونه", "id": "0088123456",
        "born_city": "تهران", "birth": "1360/05/12", "address": "تهران",
        "postal_code": "1234567890", "hphone": "02112345678", "cphone": "09123456789",
        "department": "علوم پایه", "major": "ریاضی", "lcourse_ids": None,
    }


def course_payload(cid):
    return {"cid": cid, "Cname": "ریاضی", "department": "علوم پایه", "credit": 3}


def login_as(client, username, password="correct-horse-battery"):
    response = client.post("/auth/login", json={"username": username, "password": password})
    assert response.status_code == 200
    client.headers.update({"X-CSRF-Token": client.cookies.get("passline_csrf")})
    return response


def setup_admin_client(monkeypatch):
    monkeypatch.setenv("JWT_SECRET", "test-secret-0123456789-abcdefgh-0123456789")
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    SQLModel.metadata.create_all(engine)
    with Session(engine) as session:
        session.add(User(username="admin", password_hash=hash_password("correct-horse-battery"), role="admin"))
        session.commit()

    def get_test_session():
        with Session(engine) as session:
            yield session

    main.app.dependency_overrides[get_session] = get_test_session
    client = TestClient(main.app)
    login_as(client, "admin")
    return client, engine


def close_client(client, engine):
    client.close()
    main.app.dependency_overrides.clear()
    engine.dispose()


def test_auth_cookies_csrf_refresh_and_logout(monkeypatch):
    client, engine = setup_admin_client(monkeypatch)
    try:
        assert client.cookies.get("passline_access")
        assert client.cookies.get("passline_refresh")
        assert "HttpOnly" in client.post("/auth/login", json={"username": "admin", "password": "correct-horse-battery"}).headers.get("set-cookie", "")
        denied = client.post("/terms/", json={"code": "x", "name": "ترم", "academic_year": "1405", "semester": "پاییز", "is_active": False}, headers={"X-CSRF-Token": "wrong"})
        assert denied.status_code == 403
        refreshed = client.post("/auth/refresh", headers={"X-CSRF-Token": client.cookies.get("passline_csrf")})
        assert refreshed.status_code == 200
        assert refreshed.json()["user"]["role"] == "admin"
        assert client.get("/auth/me").json()["username"] == "admin"
        logout = client.post("/auth/logout", headers={"X-CSRF-Token": client.cookies.get("passline_csrf")})
        assert logout.status_code == 200
        assert client.get("/auth/me").status_code == 401
    finally:
        close_client(client, engine)


def test_unauthenticated_routes_and_login_rate_limit(monkeypatch):
    client, engine = setup_admin_client(monkeypatch)
    try:
        client.cookies.clear()
        assert client.get("/students/").status_code == 401
        for _ in range(5):
            assert client.post("/auth/login", json={"username": "throttle-user", "password": "wrong-password"}).status_code == 401
        blocked = client.post("/auth/login", json={"username": "throttle-user", "password": "wrong-password"})
        assert blocked.status_code == 429
    finally:
        close_client(client, engine)


def test_admin_masks_list_identifiers_and_provisions_student(monkeypatch):
    client, engine = setup_admin_client(monkeypatch)
    try:
        student_id = "40511415001"
        assert client.post("/students/", json=student_payload(student_id)).status_code == 200
        listed = client.get("/students/")
        assert listed.status_code == 200
        assert listed.json()[0]["id"] == "********56"
        assert listed.json()[0]["cphone"] == "091******89"
        assert listed.json()[0]["address"] == "نشانی پنهان‌شده"
        created = client.post("/auth/users", json={
            "username": "sara", "password": "strong-password-123", "role": "student", "student_id": student_id,
        })
        assert created.status_code == 201
        assert created.json()["role"] == "student"
        assert client.post("/auth/users", json={
            "username": "another", "password": "strong-password-123", "role": "student", "student_id": student_id,
        }).status_code == 409
        login_as(client, "sara", "strong-password-123")
        assert client.get(f"/students/{student_id}").status_code == 200
        assert client.get("/students/40511415002").status_code == 403
        assert client.post("/courses/", json=course_payload("12001")).status_code == 403
        assert client.get("/dashboard/summary").status_code == 403
    finally:
        close_client(client, engine)


def test_professor_can_grade_only_own_offerings(monkeypatch):
    client, engine = setup_admin_client(monkeypatch)
    try:
        student_id = "40511415001"
        client.post("/students/", json=student_payload(student_id))
        client.post("/professors/", json=professor_payload("123456"))
        client.post("/professors/", json=professor_payload("123457"))
        client.post("/courses/", json=course_payload("12001"))
        client.post("/courses/", json=course_payload("12002"))
        term = client.post("/terms/", json={"code": "1405-fall", "name": "پاییز", "academic_year": "1405", "semester": "پاییز", "is_active": True}).json()
        own = client.post("/offerings/", json={"course_id": "12001", "professor_id": "123456", "term_id": term["id"], "capacity": 10}).json()
        other = client.post("/offerings/", json={"course_id": "12002", "professor_id": "123457", "term_id": term["id"], "capacity": 10}).json()
        first_enrollment = client.post("/enrollments/", json={"student_id": student_id, "offering_id": own["id"]}).json()
        second_enrollment = client.post("/enrollments/", json={"student_id": student_id, "offering_id": other["id"]}).json()
        for username, lid in (("ali", "123456"), ("other-prof", "123457")):
            assert client.post("/auth/users", json={"username": username, "password": "strong-password-123", "role": "professor", "professor_id": lid}).status_code == 201
        login_as(client, "ali", "strong-password-123")
        assert client.get(f"/offerings/{own['id']}").status_code == 200
        assert client.get(f"/offerings/{other['id']}").status_code == 403
        assert client.put(f"/enrollments/{first_enrollment['id']}/grade", json={"grade": 18}).status_code == 200
        assert client.put(f"/enrollments/{second_enrollment['id']}/grade", json={"grade": 18}).status_code == 403
        assert client.get("/enrollments/").json()[0]["offering_id"] == own["id"]
    finally:
        close_client(client, engine)

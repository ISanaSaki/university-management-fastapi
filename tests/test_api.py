from datetime import date

import pytest
from fastapi.testclient import TestClient
from sqlmodel import Session, SQLModel, create_engine
from sqlalchemy.pool import StaticPool

import main
from app.db import get_session
from app.auth.security import hash_password
from app.models import User


@pytest.fixture

def client(monkeypatch):
    monkeypatch.setenv("JWT_SECRET", "test-secret-0123456789-abcdefgh-0123456789")
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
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


def student_payload(**overrides):
    payload = {
        "stid": "40311415001",
        "fname": "سارا",
        "lname": "رضایی",
        "id": "0088123456",
        "born_city": "تهران",
        "birth": "1378/05/12",
        "address": "تهران",
        "postal_code": "1234567890",
        "hphone": "02112345678",
        "cphone": "09123456789",
        "department": "علوم پایه",
        "major": "ریاضی",
        "father": "علی",
        "ids_number": "123456",
        "ids_letter": "الف",
        "ids_code": "12",
        "married": "مجرد",
        "scourse_ids": None,
        "lids": None,
    }
    return payload | overrides


def professor_payload(**overrides):
    payload = student_payload()
    payload.pop("stid")
    for key in ("father", "ids_number", "ids_letter", "ids_code", "married", "scourse_ids", "lids"):
        payload.pop(key)
    payload.update({"lid": "123456", "lcourse_ids": None})
    return payload | overrides


def course_payload(**overrides):
    return {"cid": "12001", "Cname": "ریاضی", "department": "علوم پایه", "credit": 3} | overrides


RESOURCES = [
    ("students", "stid", student_payload),
    ("professors", "lid", professor_payload),
    ("courses", "cid", course_payload),
]


@pytest.mark.parametrize("endpoint,key,payload_factory", RESOURCES)
def test_original_endpoint_contract(client, endpoint, key, payload_factory):
    payload = payload_factory()
    record_id = payload[key]

    created = client.post(f"/{endpoint}/", json=payload)
    assert created.status_code == 200
    assert created.json()[key] == record_id

    listed = client.get(f"/{endpoint}/?offset=0&limit=1")
    assert listed.status_code == 200
    assert isinstance(listed.json(), list)
    assert len(listed.json()) == 1
    assert listed.json()[0][key] == record_id

    detail = client.get(f"/{endpoint}/{record_id}")
    assert detail.status_code == 200
    assert detail.json()[key] == record_id

    updated_payload = payload_factory(**({"Cname": "آمار"} if endpoint == "courses" else {"fname": "مینا"}))
    updated = client.put(f"/{endpoint}/{record_id}", json=updated_payload)
    assert updated.status_code == 200
    assert updated.json()[key] == record_id

    deleted = client.delete(f"/{endpoint}/{record_id}")
    assert deleted.status_code == 200
    assert deleted.json() == {"ok": True}

    missing = client.get(f"/{endpoint}/{record_id}")
    assert missing.status_code == 404
    assert "detail" in missing.json()


@pytest.mark.parametrize("endpoint,key,payload_factory", RESOURCES)
def test_duplicate_primary_key_returns_conflict(client, endpoint, key, payload_factory):
    payload = payload_factory()
    assert client.post(f"/{endpoint}/", json=payload).status_code == 200
    response = client.post(f"/{endpoint}/", json=payload)
    assert response.status_code == 409
    assert isinstance(response.json().get("detail"), str)


@pytest.mark.parametrize("endpoint,key,payload_factory,new_id", [
    ("students", "stid", student_payload, "40311415002"),
    ("professors", "lid", professor_payload, "123457"),
    ("courses", "cid", course_payload, "12002"),
])
def test_update_rejects_primary_key_mismatch(client, endpoint, key, payload_factory, new_id):
    payload = payload_factory()
    response = client.put(f"/{endpoint}/{payload[key]}", json=payload_factory(**{key: new_id}))
    assert response.status_code == 422
    assert "detail" in response.json()


def test_persian_validators_accept_zwnj(client):
    student = client.post("/students/", json=student_payload(fname="محمد\u200cرضا"))
    course = client.post("/courses/", json=course_payload(Cname="زیست\u200cشناسی"))
    assert student.status_code == 200
    assert course.status_code == 200


def test_student_number_accepts_current_jalali_entry_year(client):
    today = date.today()
    jalali_year = today.year - (622 if (today.month, today.day) < (3, 21) else 621)
    entry_year = jalali_year % 1000
    response = client.post("/students/", json=student_payload(stid=f"{entry_year:03d}11415099"))
    assert response.status_code == 200


def test_major_must_belong_to_selected_department(client):
    response = client.post("/students/", json=student_payload(department="اقتصاد", major="مهندسی کامپیوتر"))
    assert response.status_code == 422


def test_student_accepts_persian_alef_serial_letter(client):
    response = client.post("/students/", json=student_payload(ids_letter="الف"))
    assert response.status_code == 200


def test_lists_return_total_count_header(client):
    for index in range(2):
        client.post("/courses/", json=course_payload(cid=f"1200{index}"))
    response = client.get("/courses/?offset=1&limit=1")
    assert response.status_code == 200
    assert isinstance(response.json(), list)
    assert len(response.json()) == 1
    assert response.headers["x-total-count"] == "2"


def test_api_prefix_is_available_for_local_frontend(client):
    response = client.get("/api/courses/?limit=1")
    assert response.status_code == 200
    assert isinstance(response.json(), list)

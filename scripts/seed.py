"""Seed a small set of fake Persian PassLine records."""

from sqlmodel import Session, SQLModel, create_engine, select

from app.db import make_database_url
from app.models import Course, CourseOffering, Enrollment, Professor, Student, Term


def main() -> None:
    engine = create_engine(make_database_url(), connect_args={"check_same_thread": False})
    SQLModel.metadata.create_all(engine)
    with Session(engine) as session:
        if session.exec(select(Term)).first():
            print("Seed data already exists.")
            return
        term = Term(code="1405-fall", name="ترم پاییز نمونه", academic_year="۱۴۰۵", semester="پاییز", is_active=True)
        professor = Professor(lid="999001", fname="استاد", lname="نمونه", id="0000000000", born_city="تهران", birth="1360/01/01", address="نشانی آزمایشی", postal_code="0000000000", hphone="0210000000", cphone="09000000000", department="علوم پایه", major="ریاضی")
        student = Student(stid="40511415001", fname="دانشجوی", lname="نمونه", id="0000000000", born_city="تهران", birth="1380/01/01", address="نشانی آزمایشی", postal_code="0000000000", hphone="0210000000", cphone="09000000000", department="علوم پایه", major="ریاضی", father="نام", ids_number="000000", ids_letter="الف", ids_code="00", married="مجرد")
        course = Course(cid="90001", Cname="درس نمونه", department="علوم پایه", credit=3)
        session.add_all([term, professor, student, course])
        session.commit()
        session.refresh(term)
        offering = CourseOffering(course_id=course.cid, professor_id=professor.lid, term_id=term.id, capacity=20)
        session.add(offering)
        session.commit()
        session.add(Enrollment(student_id=student.stid, offering_id=offering.id))
        session.commit()
    engine.dispose()
    print("Fake seed data created. National identifiers are zeroed test values.")


if __name__ == "__main__":
    main()

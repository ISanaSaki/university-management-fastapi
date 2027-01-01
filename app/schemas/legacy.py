"""Request and response models for existing record routes."""

import re
from datetime import date
from typing import Optional

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.core.dates import jalali_year_for

DEPARTMENTS = ("فنی مهندسی", "علوم پایه", "اقتصاد")
MAJORS = {
    "فنی مهندسی": (
        "مهندسی کامپیوتر", "مهندسی برق", "مهندسی مکانیک", "مهندسی عمران",
        "مهندسی صنایع", "مهندسی شیمی", "مهندسی مواد", "مهندسی هوافضا",
        "مهندسی نفت", "مهندسی معماری",
    ),
    "علوم پایه": (
        "ریاضی", "فیزیک", "شیمی", "زیست‌شناسی", "زمین‌شناسی",
        "آمار", "علوم کامپیوتر", "بیوشیمی", "میکروبیولوژی", "ژنتیک",
    ),
    "اقتصاد": (
        "اقتصاد", "مدیریت بازرگانی", "حسابداری", "مدیریت مالی",
        "مدیریت صنعتی", "اقتصاد کشاورزی", "اقتصاد بین‌الملل",
        "بانکداری", "بیمه", "مدیریت دولتی",
    ),
}
CITIES = (
    "تهران", "مشهد", "اصفهان", "کرج", "شیراز", "تبریز", "قم", "اهواز",
    "کرمانشاه", "ارومیه", "رشت", "زاهدان", "همدان", "کرمان", "یزد",
    "اردبیل", "بندرعباس", "اراک", "اسلامشهر", "زنجان", "سنندج", "قزوین",
    "خرم‌آباد", "گرگان", "ساری", "بجنورد", "بوشهر", "بیرجند", "ایلام",
    "شهرکرد", "یاسوج",
)
PERSIAN_LETTERS = "الفبپتثجچحخدذرزژسشصضطظعغفقکگلمنوهی"


class PersonPayload(BaseModel):
    model_config = ConfigDict(extra="forbid")

    fname: str = Field(max_length=10)
    lname: str = Field(max_length=10)
    id: str = Field(min_length=10, max_length=10)
    born_city: str
    birth: str
    address: str = Field(max_length=100)
    postal_code: str = Field(min_length=10, max_length=10)
    hphone: str
    cphone: str
    department: str
    major: str

    @field_validator("fname", "lname")
    @classmethod
    def validate_persian_name(cls, value: str) -> str:
        if len(value) > 10 or not re.fullmatch(r"[\u0600-\u06FF\u200c\s]+", value):
            raise ValueError("نام باید با حروف فارسی نوشته شود و حداکثر ۱۰ نویسه باشد")
        return value

    @field_validator("id", "postal_code")
    @classmethod
    def validate_ten_digits(cls, value: str) -> str:
        if not value.isdigit() or len(value) != 10:
            raise ValueError("مقدار باید عدد ۱۰ رقمی باشد")
        return value

    @field_validator("born_city")
    @classmethod
    def validate_city(cls, value: str) -> str:
        if value not in CITIES:
            raise ValueError("شهر باید یکی از شهرهای فهرست‌شده باشد")
        return value

    @field_validator("birth")
    @classmethod
    def validate_birth(cls, value: str) -> str:
        try:
            year, month, day = map(int, value.split("/"))
        except (ValueError, AttributeError) as error:
            raise ValueError("تاریخ تولد را به‌صورت شمسی YYYY/MM/DD وارد کنید") from error
        if not (1300 <= year <= 1400 and 1 <= month <= 12 and 1 <= day <= 31):
            raise ValueError("تاریخ تولد معتبر نیست")
        return value

    @field_validator("hphone")
    @classmethod
    def validate_home_phone(cls, value: str) -> str:
        if not re.fullmatch(r"0\d{9,10}", value):
            raise ValueError("شماره تلفن ثابت معتبر نیست")
        return value

    @field_validator("cphone")
    @classmethod
    def validate_mobile_phone(cls, value: str) -> str:
        if not re.fullmatch(r"09\d{9}", value):
            raise ValueError("شماره تلفن همراه معتبر نیست")
        return value

    @field_validator("department")
    @classmethod
    def validate_department(cls, value: str) -> str:
        if value not in DEPARTMENTS:
            raise ValueError("دانشکده انتخاب‌شده معتبر نیست")
        return value

    @model_validator(mode="after")
    def validate_major_department(self):
        if self.major not in MAJORS.get(self.department, ()):
            raise ValueError("رشتهٔ تحصیلی باید با دانشکدهٔ انتخاب‌شده مرتبط باشد")
        return self


class StudentPayload(PersonPayload):
    stid: str = Field(min_length=11, max_length=11)
    father: str = Field(max_length=10)
    ids_number: str = Field(min_length=6, max_length=6)
    ids_letter: str = Field(max_length=3)
    ids_code: str = Field(min_length=2, max_length=2)
    married: str
    scourse_ids: Optional[str] = None
    lids: Optional[str] = None

    @field_validator("stid")
    @classmethod
    def validate_student_number(cls, value: str) -> str:
        if len(value) != 11 or not value.isdigit():
            raise ValueError("شماره دانشجویی باید ۱۱ رقم باشد")
        entry_year = int(value[:3])
        latest_entry_year = jalali_year_for(date.today()) % 1000
        if not 385 <= entry_year <= latest_entry_year:
            raise ValueError(f"سال ورود باید بین 385 تا {latest_entry_year} باشد")
        if value[3:9] != "114150":
            raise ValueError("بخش میانی شماره دانشجویی معتبر نیست")
        return value

    @field_validator("father")
    @classmethod
    def validate_father_name(cls, value: str) -> str:
        if len(value) > 10 or not re.fullmatch(r"[\u0600-\u06FF\u200c\s]+", value):
            raise ValueError("نام پدر باید با حروف فارسی و حداکثر ۱۰ نویسه باشد")
        return value

    @field_validator("ids_number")
    @classmethod
    def validate_serial_number(cls, value: str) -> str:
        if not value.isdigit() or len(value) != 6:
            raise ValueError("سریال شناسنامه باید ۶ رقم باشد")
        return value

    @field_validator("ids_letter")
    @classmethod
    def validate_serial_letter(cls, value: str) -> str:
        if value not in PERSIAN_LETTERS:
            raise ValueError("حرف سریال شناسنامه معتبر نیست")
        return value

    @field_validator("ids_code")
    @classmethod
    def validate_serial_code(cls, value: str) -> str:
        if not value.isdigit() or len(value) != 2:
            raise ValueError("کد سریال شناسنامه باید ۲ رقم باشد")
        return value

    @field_validator("married")
    @classmethod
    def validate_marital_status(cls, value: str) -> str:
        if value not in ("مجرد", "متاهل"):
            raise ValueError("وضعیت تأهل معتبر نیست")
        return value


class ProfessorPayload(PersonPayload):
    lid: str = Field(min_length=6, max_length=6)
    lcourse_ids: Optional[str] = None

    @field_validator("lid")
    @classmethod
    def validate_lecturer_id(cls, value: str) -> str:
        if not value.isdigit() or len(value) != 6:
            raise ValueError("کد استاد باید ۶ رقم باشد")
        return value


class CoursePayload(BaseModel):
    model_config = ConfigDict(extra="forbid")

    cid: str = Field(min_length=5, max_length=5)
    Cname: str = Field(max_length=25)
    department: str
    credit: int = Field(ge=1, le=4)

    @field_validator("cid")
    @classmethod
    def validate_course_id(cls, value: str) -> str:
        if not value.isdigit() or len(value) != 5:
            raise ValueError("کد درس باید ۵ رقم باشد")
        return value

    @field_validator("Cname")
    @classmethod
    def validate_course_name(cls, value: str) -> str:
        if len(value) > 25 or not re.fullmatch(r"[\u0600-\u06FF\u200c\s]+", value):
            raise ValueError("نام درس باید با حروف فارسی و حداکثر ۲۵ نویسه باشد")
        return value

    @field_validator("department")
    @classmethod
    def validate_course_department(cls, value: str) -> str:
        if value not in DEPARTMENTS:
            raise ValueError("دانشکده انتخاب‌شده معتبر نیست")
        return value

import { expect, test } from '@playwright/test';

const adminUsername = 'e2e-admin';
const adminPassword = 'phase5-test-password-123';

async function signIn(page, username, password, next = '#dashboard') {
  await page.goto(`/login.html?next=${encodeURIComponent(next)}`);
  await page.getByLabel('نام کاربری').fill(username);
  await page.getByLabel('گذرواژه').fill(password);
  await page.getByRole('button', { name: 'ورود' }).click();
  await expect(page).toHaveURL(new RegExp(`${next.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`));
}

async function signOut(page) {
  await page.getByRole('button', { name: 'حساب کاربری' }).click();
  await page.locator('#detailDialog').getByRole('button', { name: 'خروج از حساب' }).click();
  await expect(page).toHaveURL(/\/login\.html/);
}

async function api(page, method, path, body) {
  const cookies = await page.context().cookies();
  const csrf = cookies.find(cookie => cookie.name === 'passline_csrf')?.value;
  return page.request.fetch(`/api${path}`, {
    method,
    data: body,
    headers: csrf ? { 'X-CSRF-Token': csrf } : {},
  });
}

async function createCourse(page, cid, name) {
  await page.goto('/#courses');
  await page.getByRole('button', { name: /افزودن درس/ }).click();
  await page.locator('#field-cid').fill(cid);
  await page.locator('#field-Cname').fill(name);
  await page.locator('#field-department').selectOption('علوم پایه');
  await page.locator('#field-credit').selectOption('3');
  await page.locator('#saveButton').click();
  await expect(page.locator('#recordDialog')).not.toBeVisible();
  await expect(page.locator('#coursesView')).toContainText(name);
}

async function createProfessor(page, lid, name) {
  await page.goto('/#professors');
  await page.getByRole('button', { name: /افزودن استاد/ }).click();
  await page.locator('#field-lid').fill(lid);
  await page.locator('#field-fname').fill(name);
  await page.locator('#field-lname').fill('آزمایشی');
  await page.locator('#field-id').fill('0000000000');
  await page.locator('#field-born_city').selectOption('تهران');
  await page.locator('#field-birth').fill('۱۳۷۸/۰۵/۱۲');
  await page.locator('#field-address').fill('نشانی آزمایشی');
  await page.locator('#field-postal_code').fill('0000000000');
  await page.locator('#field-hphone').fill('02112345678');
  await page.locator('#field-cphone').fill('09120000000');
  await page.locator('#field-department').selectOption('علوم پایه');
  await page.locator('#field-major').selectOption('ریاضی');
  await page.locator('#saveButton').click();
  await expect(page.locator('#recordDialog')).not.toBeVisible();
  await expect(page.locator('#professorsView')).toContainText(name);
}

async function createStudent(page, stid, name) {
  await page.goto('/#students');
  await page.getByRole('button', { name: /افزودن دانشجو/ }).click();
  await page.locator('#field-stid').fill(stid);
  await page.locator('#field-id').fill('0000000000');
  await page.locator('#field-fname').fill(name);
  await page.locator('#field-lname').fill('آزمایشی');
  await page.locator('#field-father').fill('پدر');
  await page.locator('#field-born_city').selectOption('تهران');
  await page.locator('#field-birth').fill('۱۳۷۸/۰۵/۱۲');
  await page.locator('#field-ids_number').fill('000000');
  await page.locator('#field-ids_letter').selectOption('الف');
  await page.locator('#field-ids_code').fill('00');
  await page.locator('#field-married').selectOption('مجرد');
  await page.locator('#wizardNext').click();
  await page.locator('#field-hphone').fill('02112345678');
  await page.locator('#field-cphone').fill('09120000000');
  await page.locator('#field-postal_code').fill('0000000000');
  await page.locator('#field-address').fill('نشانی آزمایشی');
  await page.locator('#wizardNext').click();
  await page.locator('#field-department').selectOption('علوم پایه');
  await page.locator('#field-major').selectOption('ریاضی');
  await page.locator('#saveButton').click();
  await expect(page.locator('#recordDialog')).not.toBeVisible();
  await expect(page.locator('#studentsView')).toContainText(name);
}

async function editVisibleRecord(page, type, oldName, newValue, expectedName = newValue) {
  await page.goto(`/#${type}s`);
  const view = page.locator(`#${type}sView`);
  const card = view.locator('.record-card').filter({ hasText: oldName }).first();
  await card.getByRole('button', { name: 'ویرایش' }).click();
  await page.locator(type === 'course' ? '#field-Cname' : '#field-lname').fill(newValue);
  if (type === 'student') {
    await page.locator('#wizardNext').click();
    await page.locator('#wizardNext').click();
  }
  await page.locator('#saveButton').click();
  await expect(page.locator('#recordDialog')).not.toBeVisible();
  await expect(view).toContainText(expectedName);
}

async function deleteVisibleRecord(page, type, name) {
  await page.goto(`/#${type}s`);
  const view = page.locator(`#${type}sView`);
  const card = view.locator('.record-card').filter({ hasText: name }).first();
  await card.getByRole('button', { name: 'حذف' }).click();
  await expect(page.locator('#confirmMessage')).toContainText(name);
  await page.locator('#confirmDelete').click();
  await expect(view.locator('.record-card').filter({ hasText: name })).toHaveCount(0);
}

test('admin can create, edit, and delete each record type through the interface', async ({ page }) => {
  const suffix = String(Date.now()).slice(-4);
  const courseId = `7${suffix}`;
  const professorId = `8${suffix.padStart(5, '0')}`.slice(-6);
  const studentId = `405114150${suffix.padStart(2, '0')}`.slice(0, 11);
  const originalCourseName = 'درس آزمایشی';
  const updatedCourseName = 'درس ویرایش‌شده';
  const professorName = 'سارا';
  const studentName = 'مریم';

  await signIn(page, adminUsername, adminPassword, '#courses');
  await createCourse(page, courseId, originalCourseName);
  await createProfessor(page, professorId, professorName);
  await createStudent(page, studentId, studentName);

  await editVisibleRecord(page, 'course', originalCourseName, updatedCourseName);
  await editVisibleRecord(page, 'professor', `${professorName} آزمایشی`, 'به‌روز', 'سارا به‌روز');
  await editVisibleRecord(page, 'student', `${studentName} آزمایشی`, 'به‌روز', 'مریم به‌روز');

  await deleteVisibleRecord(page, 'student', 'مریم به‌روز');
  await deleteVisibleRecord(page, 'professor', 'سارا به‌روز');
  await deleteVisibleRecord(page, 'course', updatedCourseName);
});

test('student and professor navigation follows role, and enrollment and grading persist', async ({ page }) => {
  const suffix = String(Date.now()).slice(-4);
  const courseId = `7${suffix}`;
  const dependentCourseId = `6${suffix}`;
  const professorId = `8${suffix.padStart(5, '0')}`.slice(-6);
  const studentId = `405114150${suffix.padStart(2, '0')}`.slice(0, 11);
  const updatedCourseName = 'درس ویرایش‌شده';
  const professorName = 'سارا';
  const studentName = 'مریم';

  await signIn(page, adminUsername, adminPassword, '#courses');
  await createCourse(page, courseId, updatedCourseName);
  await createCourse(page, dependentCourseId, 'آمار پیشرفته');
  await createProfessor(page, professorId, professorName);
  await createStudent(page, studentId, studentName);

  const prerequisiteResponse = await api(page, 'POST', `/courses/${dependentCourseId}/prerequisites/`, { prerequisite_id: courseId });
  expect(prerequisiteResponse.status()).toBe(201);

  const termResponse = await api(page, 'POST', '/terms/', {
    code: `e2e-${suffix}`, name: 'ترم آزمایشی', academic_year: '۱۴۰۵', semester: 'نیمسال اول', is_active: true,
  });
  expect(termResponse.ok()).toBeTruthy();
  const term = await termResponse.json();
  const offeringResponse = await api(page, 'POST', '/offerings/', {
    course_id: courseId, professor_id: professorId, term_id: term.id, capacity: 20,
    time_slots: [{ weekday: 0, start_minute: 540, end_minute: 600 }],
  });
  expect(offeringResponse.ok()).toBeTruthy();
  const offering = await offeringResponse.json();
  const dependentOfferingResponse = await api(page, 'POST', '/offerings/', {
    course_id: dependentCourseId, professor_id: professorId, term_id: term.id, capacity: 20,
    time_slots: [{ weekday: 0, start_minute: 570, end_minute: 630 }],
  });
  expect(dependentOfferingResponse.ok()).toBeTruthy();

  const studentUser = await api(page, 'POST', '/auth/users', {
    username: `student-${suffix}`, password: 'student-test-password-123', role: 'student', student_id: studentId,
  });
  expect(studentUser.status()).toBe(201);
  const professorUser = await api(page, 'POST', '/auth/users', {
    username: `professor-${suffix}`, password: 'professor-test-password-123', role: 'professor', professor_id: professorId,
  });
  expect(professorUser.status()).toBe(201);

  await signOut(page);
  await signIn(page, `student-${suffix}`, 'student-test-password-123');
  await expect(page.locator('.sidebar').getByRole('link', { name: /مسیر من/ })).toBeVisible();
  await expect(page.locator('.sidebar').getByRole('link', { name: /دانشجوها/ })).toBeHidden();
  await page.goto('/#path');
  const lockedStation = page.locator(`[data-course-id="${dependentCourseId}"]`);
  await expect(lockedStation).toContainText('قفل‌شده با پیش‌نیاز');
  await lockedStation.getByRole('button', { name: /جزئیات قفل‌شده با پیش‌نیاز درس آمار پیشرفته/ }).click();
  await expect(page.locator('#detailText')).toContainText(updatedCourseName);
  await page.locator('#detailDialog').getByRole('button', { name: 'بستن' }).click();
  await expect(page.locator(`[data-course-id="${dependentCourseId}"] .prerequisite-list`).getByRole('button', { name: updatedCourseName })).toBeVisible();

  await page.goto('/#schedule');
  const firstOfferingCard = page.locator(`.offering-card[data-offering-id="${offering.id}"]`);
  await expect(firstOfferingCard).toContainText('آمادهٔ انتخاب');
  await firstOfferingCard.getByRole('button', { name: 'افزودن به برنامه' }).click();
  await expect(page.locator('#scheduleView')).toContainText(updatedCourseName);
  const blockedOfferingCard = page.locator('.offering-card').filter({ hasText: 'آمار پیشرفته' });
  await expect(blockedOfferingCard).toContainText('پیش‌نیاز');
  await expect(blockedOfferingCard).toContainText('تداخل');

  await signOut(page);
  await signIn(page, adminUsername, adminPassword);
  const enrollmentsResponse = await api(page, 'GET', `/students/${studentId}/enrollments/`);
  const enrollments = await enrollmentsResponse.json();
  const enrollment = enrollments.find(row => row.offering_id === offering.id);
  expect(enrollment).toBeTruthy();
  const gradeResponse = await api(page, 'PUT', `/enrollments/${enrollment.id}/grade`, { grade: 16 });
  expect(gradeResponse.ok()).toBeTruthy();
  expect((await gradeResponse.json()).status).toBe('completed');

  await signOut(page);
  await signIn(page, `student-${suffix}`, 'student-test-password-123');
  await page.goto('/#schedule');
  const unlockedOfferingCard = page.locator('.offering-card').filter({ hasText: 'آمار پیشرفته' });
  await expect(unlockedOfferingCard).toContainText('آمادهٔ انتخاب');
  await unlockedOfferingCard.getByRole('button', { name: 'افزودن به برنامه' }).click();
  await expect(page.locator('#scheduleView')).toContainText('آمار پیشرفته');
  await page.goto('/#path');
  await expect(page.locator(`#pathView [data-course-id="${dependentCourseId}"]`)).toContainText('در حال گذراندن');
  await expect(page.locator(`#pathView [data-course-id="${dependentCourseId}"] .prerequisite-list button`)).toHaveCount(1);

  await signOut(page);
  await signIn(page, `professor-${suffix}`, 'professor-test-password-123');
  await expect(page.locator('.sidebar').getByRole('link', { name: /درس‌ها/ })).toBeHidden();

  await signOut(page);
  await signIn(page, adminUsername, adminPassword, '#students');
});

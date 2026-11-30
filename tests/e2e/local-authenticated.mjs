import assert from "node:assert/strict";
import test from "node:test";
import { createClient } from "@supabase/supabase-js";
import { chromium } from "playwright";

const baseUrl = (process.env.CONDUIPRO_LOCAL_URL || "http://127.0.0.1:3000").replace(/\/$/, "");
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const secretKey = process.env.SUPABASE_SECRET_KEY;

function localDateTime(date) {
  const shifted = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return shifted.toISOString().slice(0, 16);
}
function dateOnly(date) {
  return date.toISOString().slice(0, 10);
}

test("authenticated Admin → School → Student workflows use the isolated Supabase database", async (t) => {
  assert.ok(supabaseUrl && publishableKey && secretKey, "Local Supabase credentials must be set.");
  assert.ok(process.env.ADMIN_TEST_EMAIL && process.env.ADMIN_TEST_PASSWORD, "The local test admin must be seeded.");

  const service = createClient(supabaseUrl, secretKey, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
  });

  const browser = await chromium.launch({ headless: true });
  const adminContext = await browser.newContext({ viewport: { width: 1440, height: 1000 }, timezoneId: "America/Toronto" });
  const schoolContext = await browser.newContext({ viewport: { width: 1440, height: 1000 }, timezoneId: "America/Toronto" });
  const studentContext = await browser.newContext({ viewport: { width: 1440, height: 1000 }, timezoneId: "America/Toronto" });
  const anonymousContext = await browser.newContext({ viewport: { width: 1440, height: 1000 }, timezoneId: "America/Toronto" });
  const adminPage = await adminContext.newPage();
  const schoolPage = await schoolContext.newPage();
  const studentPage = await studentContext.newPage();
  const anonymousPage = await anonymousContext.newPage();

  for (const page of [adminPage, schoolPage, studentPage, anonymousPage]) {
    page.setDefaultTimeout(20_000);
  }
  t.after(async () => {
    await Promise.allSettled([
      adminContext.close(), schoolContext.close(), studentContext.close(), anonymousContext.close(),
      browser.close(),
    ]);
  });

  // 1. Admin authenticates and provisions a real school through the UI/API.
  await adminPage.goto(baseUrl + "/login");
  await adminPage.locator("#email").fill(process.env.ADMIN_TEST_EMAIL);
  await adminPage.locator("#password").fill(process.env.ADMIN_TEST_PASSWORD);
  await adminPage.getByRole("button", { name: "Se connecter" }).click();
  await adminPage.waitForURL((url) => url.pathname === "/admin");
  await adminPage.getByRole("heading", { name: "Gestion des écoles" }).waitFor();

  const schoolName = "ConduiPRO E2E Montréal";
  const schoolEmail = "owner.e2e@example.test";
  await adminPage.getByLabel("Nom de l'école").fill(schoolName);
  await adminPage.getByLabel("Prénom du propriétaire").fill("Élodie");
  await adminPage.getByLabel("Nom du propriétaire", { exact: true }).fill("Test");
  await adminPage.getByLabel("Courriel de connexion").fill(schoolEmail);
  await adminPage.getByLabel("Téléphone (facultatif)").fill("5145550101");
  const schoolCreationResponsePromise = adminPage.waitForResponse((response) =>
    response.url().includes("/api/platform/schools") && response.request().method() === "POST"
  );
  await adminPage.getByRole("button", { name: /Créer l[’\']école et son accès/ }).click();
  const schoolCreationResponse = await schoolCreationResponsePromise;
  const schoolCreationPayload = await schoolCreationResponse.json();
  assert.equal(schoolCreationResponse.status(), 201, schoolCreationPayload.message ?? "School creation failed.");
  await adminPage.getByRole("status").filter({ hasText: "École créée" }).waitFor();

  const schoolCredentials = await adminPage.locator(".created-credentials dd").allInnerTexts();
  assert.equal(schoolCredentials.length, 3, "The school owner credentials should be shown exactly once.");
  const schoolCode = schoolCredentials[0].trim();
  assert.match(schoolCode, /^CP-[A-Z0-9]+$/);
  assert.equal(schoolCredentials[1].trim(), schoolEmail);
  const temporarySchoolPassword = schoolCredentials[2].trim();
  assert.ok(temporarySchoolPassword.length >= 10);
  const { data: school, error: schoolLookupError } = await service.from("schools")
    .select("id,school_code,status")
    .eq("name", schoolName)
    .single();
  assert.ifError(schoolLookupError);
  assert.equal(school.school_code, schoolCode);
  assert.equal(school.status, "active");

  // 2. The owner signs in with the temporary password and must replace it.
  await schoolPage.goto(baseUrl + "/login");
  await schoolPage.locator("#email").fill(schoolEmail);
  await schoolPage.locator("#password").fill(temporarySchoolPassword);
  await schoolPage.getByRole("button", { name: "Se connecter" }).click();
  await schoolPage.waitForURL((url) => url.pathname === "/auth/set-password");
  const ownerPassword = "Owner-E2E-" + Math.random().toString(36).slice(2, 12) + "A!";
  await schoolPage.locator("#password").fill(ownerPassword);
  await schoolPage.locator("#confirm-password").fill(ownerPassword);
  const passwordChangeResponsePromise = schoolPage.waitForResponse((response) =>
    response.url().includes("/api/auth/finish-password-change") && response.request().method() === "POST"
  );
  await schoolPage.getByRole("button", { name: "Enregistrer le mot de passe" }).click();
  const passwordChangeResponse = await passwordChangeResponsePromise;
  const passwordChangePayload = await passwordChangeResponse.json();
  assert.equal(passwordChangeResponse.status(), 200, passwordChangePayload.message ?? "Password change failed.");
  try {
    await schoolPage.waitForURL((url) => url.pathname === "/school", { waitUntil: "domcontentloaded", timeout: 10_000 });
  } catch {
    const alerts = await schoolPage.locator('[role="alert"]').allInnerTexts();
    const pageText = (await schoolPage.locator("body").innerText()).slice(0, 500);
    throw new Error(`Password change returned 200 but redirect failed. URL=${schoolPage.url()} Alerts=${alerts.join(" | ")} Page=${pageText}`);
  }
  await schoolPage.getByRole("heading", { name: /Bonjour, Élodie/ }).waitFor();

  // A school owner must not enter the platform-admin portal.
  await schoolPage.goto(baseUrl + "/admin");
  await schoolPage.waitForURL((url) => url.pathname === "/school");

  // 3. The owner creates an actual student account and record.
  await schoolPage.goto(baseUrl + "/school/students");
  await schoolPage.getByRole("heading", { name: "Élèves" }).waitFor();
  const contractNumber = "E2E-2026-001";
  await schoolPage.getByLabel("Numéro de contrat").fill(contractNumber);
  await schoolPage.getByLabel("Prénom", { exact: true }).fill("Alex");
  await schoolPage.getByLabel("Nom", { exact: true }).fill("Validation");
  await schoolPage.getByLabel("Courriel (facultatif)").fill("alex.validation@example.test");
  await schoolPage.getByLabel("Téléphone (facultatif)").fill("5145550123");
  await schoolPage.getByRole("button", { name: /Créer l'élève et ses identifiants/ }).click();

  const studentCredentials = await schoolPage.locator(".created-credentials dd").allInnerTexts();
  assert.equal(studentCredentials.length, 3);
  assert.equal(studentCredentials[0].trim(), schoolCode);
  assert.equal(studentCredentials[1].trim(), contractNumber);
  const temporaryStudentPassword = studentCredentials[2].trim();
  assert.ok(temporaryStudentPassword.length >= 10);

  const { data: student, error: studentLookupError } = await service.from("students")
    .select("id,school_id,user_id,first_name,last_name,current_phase_id")
    .eq("school_id", school.id)
    .eq("contract_number", contractNumber)
    .single();
  assert.ifError(studentLookupError);
  assert.ok(student.user_id);
  assert.equal(student.first_name, "Alex");

  const { count: moduleProgressCount, error: moduleProgressError } = await service.from("student_module_progress")
    .select("id", { count: "exact", head: true })
    .eq("student_id", student.id);
  assert.ifError(moduleProgressError);
  assert.equal(moduleProgressCount, 12, "Creating a student should initialize the curriculum module progress.");

  const { count: practicalProgressCount, error: practicalProgressError } = await service.from("student_practical_progress")
    .select("id", { count: "exact", head: true })
    .eq("student_id", student.id);
  assert.ifError(practicalProgressError);
  assert.equal(practicalProgressCount, 15, "Creating a student should initialize the practical lesson progress.");

  // 4. Owner updates the student record and creates a contract, invoice and payment.
  await schoolPage.goto(baseUrl + "/school/students/" + student.id);
  await schoolPage.getByRole("heading", { name: "Alex Validation" }).waitFor();
  await schoolPage.getByLabel("Prénom", { exact: true }).fill("Alexandre");
  await schoolPage.getByRole("button", { name: "Enregistrer les coordonnées" }).click();
  await schoolPage.waitForURL((url) => url.searchParams.get("notice") === "details-saved");
  await schoolPage.getByRole("status").filter({ hasText: "coordonnées" }).waitFor();

  const today = new Date();
  const due = new Date(today.getTime() + 30 * 86_400_000);
  await schoolPage.getByLabel("Montant total du contrat (CAD)").fill("1200");
  await schoolPage.getByLabel("Date du contrat").fill(dateOnly(today));
  await schoolPage.getByLabel("Date d’échéance de la facture").fill(dateOnly(due));
  await schoolPage.getByRole("button", { name: "Enregistrer le contrat et la facture" }).click();
  await schoolPage.waitForURL((url) => url.searchParams.get("notice") === "contract-saved");
  await schoolPage.getByRole("status").filter({ hasText: "contrat et sa facture" }).waitFor();

  const { data: invoice, error: invoiceError } = await service.from("invoices")
    .select("id,total_amount,status")
    .eq("school_id", school.id)
    .eq("student_id", student.id)
    .single();
  assert.ifError(invoiceError);
  assert.equal(Number(invoice.total_amount), 1200);
  assert.equal(invoice.status, "issued");

  await schoolPage.getByLabel("Montant reçu").fill("200");
  await schoolPage.getByLabel("Mode de paiement").selectOption("debit");
  await schoolPage.getByLabel("Date du paiement").fill(dateOnly(today));
  await schoolPage.getByRole("button", { name: "Enregistrer le paiement" }).click();
  await schoolPage.waitForURL((url) => url.searchParams.get("notice") === "payment-saved");
  await schoolPage.getByRole("status").filter({ hasText: "paiement a été enregistré" }).waitFor();

  const { data: payments, error: paymentError } = await service.from("payments")
    .select("amount,payment_method")
    .eq("school_id", school.id)
    .eq("student_id", student.id);
  assert.ifError(paymentError);
  assert.equal(payments.length, 1);
  assert.equal(Number(payments[0].amount), 200);
  assert.equal(payments[0].payment_method, "debit");

  const { data: updatedInvoice, error: updatedInvoiceError } = await service.from("invoices")
    .select("status")
    .eq("id", invoice.id)
    .single();
  assert.ifError(updatedInvoiceError);
  assert.equal(updatedInvoice.status, "partially_paid");

  // 5. Owner creates a future theory session; student requests it.
  await schoolPage.goto(baseUrl + "/school/courses");
  const moduleSelect = schoolPage.getByLabel("Module du programme");
  const firstModuleId = await moduleSelect.locator("option").nth(1).getAttribute("value");
  assert.ok(firstModuleId, "A seeded curriculum module should be selectable.");
  await moduleSelect.selectOption(firstModuleId);
  await schoolPage.getByLabel("Titre de la séance (facultatif)").fill("Séance E2E - Module 1");

  const sessionTimes = await schoolPage.evaluate(() => {
    const start = new Date(Date.now() + 48 * 60 * 60 * 1000);
    start.setMinutes(0, 0, 0);
    const end = new Date(start.getTime() + 60 * 60 * 1000);
    const local = (value) => new Date(value.getTime() - value.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
    return { start: local(start), end: local(end) };
  });
  await schoolPage.getByLabel("Début").fill(sessionTimes.start);
  await schoolPage.getByLabel("Fin").fill(sessionTimes.end);
  await schoolPage.getByLabel("Capacité maximale").fill("5");
  await schoolPage.getByLabel("Lieu (facultatif)").fill("Salle de test");
  await schoolPage.getByRole("button", { name: "Créer la séance" }).click();
  await schoolPage.waitForURL((url) => url.searchParams.get("notice") === "created");

  const { data: theoryCourse, error: theoryCourseError } = await service.from("theory_courses")
    .select("id,module_id,title")
    .eq("school_id", school.id)
    .eq("title", "Séance E2E - Module 1")
    .single();
  assert.ifError(theoryCourseError);

  // 6. Student signs in via school code + contract number and changes the temporary password.
  await studentPage.goto(baseUrl + "/login");
  await studentPage.getByRole("button", { name: "Espace Élève" }).click();
  await studentPage.locator("#school-code").fill(schoolCode);
  await studentPage.locator("#contract-number").fill(contractNumber);
  await studentPage.locator("#password").fill(temporaryStudentPassword);
  await studentPage.getByRole("button", { name: "Se connecter" }).click();
  await studentPage.waitForURL((url) => url.pathname === "/auth/set-password");
  const studentPassword = "Student-E2E-" + Math.random().toString(36).slice(2, 12) + "B!";
  await studentPage.locator("#password").fill(studentPassword);
  await studentPage.locator("#confirm-password").fill(studentPassword);
  await studentPage.getByRole("button", { name: "Enregistrer le mot de passe" }).click();
  await studentPage.waitForURL((url) => url.pathname === "/student");
  await studentPage.getByRole("heading", { name: "Bonjour Alexandre" }).waitFor();

  // The theory session created by the school must be offered to the student's phase.
  const theorySession = studentPage.locator(".student-session").filter({ hasText: "Séance E2E - Module 1" });
  await theorySession.getByRole("button", { name: "Demander" }).click();
  await studentPage.waitForURL((url) => url.searchParams.get("notice") === "request-sent");

  // The student submits an independent practical lesson request as well.
  await studentPage.getByLabel("Vos disponibilités").fill("Mardi et jeudi après 16 h; samedi matin.");
  await studentPage.getByRole("button", { name: "Envoyer ma demande" }).click();
  await studentPage.waitForURL((url) => url.searchParams.get("notice") === "request-sent");

  // 7. Owner processes both requests; the theory approval must reserve an actual seat.
  await schoolPage.goto(baseUrl + "/school/requests");
  await schoolPage.getByRole("heading", { name: "Demandes des élèves" }).waitFor();
  const practicalRequestCard = schoolPage.locator(".request-card").filter({ hasText: "Leçon pratique" });
  await practicalRequestCard.locator('textarea[name="school_response"]').fill("Nous confirmerons votre créneau pratique.");
  await practicalRequestCard.locator('select[name="status"]').selectOption("approved");
  await practicalRequestCard.getByRole("button", { name: "Enregistrer" }).click();
  await schoolPage.waitForURL((url) => url.searchParams.get("notice") === "updated");

  const theoryRequestCard = schoolPage.locator(".request-card").filter({ hasText: "Cours théorique" });
  await theoryRequestCard.locator('textarea[name="school_response"]').fill("Votre place est confirmée.");
  await theoryRequestCard.locator('select[name="status"]').selectOption("approved");
  await theoryRequestCard.getByRole("button", { name: "Enregistrer" }).click();
  await schoolPage.waitForURL((url) => url.searchParams.get("notice") === "updated");

  const { data: requests, error: requestError } = await service.from("course_requests")
    .select("id,request_type,status,preferred_course_id")
    .eq("school_id", school.id)
    .eq("student_id", student.id);
  assert.ifError(requestError);
  assert.equal(requests.length, 2);
  assert.ok(requests.every((request) => request.status === "approved"));

  const { count: enrollmentCount, error: enrollmentError } = await service.from("theory_course_enrollments")
    .select("id", { count: "exact", head: true })
    .eq("school_id", school.id)
    .eq("student_id", student.id)
    .eq("course_id", theoryCourse.id)
    .eq("status", "enrolled");
  assert.ifError(enrollmentError);
  assert.equal(enrollmentCount, 1, "Approving a theory request should reserve a seat.");

  await studentPage.reload();
  await studentPage.getByText("Approuvée", { exact: true }).first().waitFor();
  await studentPage.getByText("Votre place est confirmée.", { exact: true }).waitFor();

  // 8. RLS isolation: authenticated owner sees their own student and no other tenant's student.
  const ownerApi = createClient(supabaseUrl, publishableKey, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
  });
  const { error: ownerLoginError } = await ownerApi.auth.signInWithPassword({
    email: schoolEmail,
    password: ownerPassword,
  });
  assert.ifError(ownerLoginError);

  const { data: ownStudentRows, error: ownRowsError } = await ownerApi.from("students")
    .select("id,contract_number")
    .eq("school_id", school.id);
  assert.ifError(ownRowsError);
  assert.ok(ownStudentRows.some((row) => row.id === student.id));
  assert.ok(ownStudentRows.every((row) => row.contract_number !== "OTHER-0001"));

  const { data: foreignRows, error: foreignRowsError } = await ownerApi.from("students")
    .select("id")
    .eq("contract_number", "OTHER-0001");
  assert.ifError(foreignRowsError);
  assert.equal(foreignRows.length, 0, "A school owner must not read another tenant's student.");

  const { data: ownerAdminRows, error: ownerAdminQueryError } = await ownerApi.from("platform_admins")
    .select("user_id")
    .limit(1);
  assert.ifError(ownerAdminQueryError);
  assert.deepEqual(ownerAdminRows, [], "A school owner must not read platform-admin records.");

  // A student account must not use the school-side student provisioning API.
  const studentApiResponse = await studentPage.evaluate(async () => {
    const response = await fetch("/api/school/students", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ contractNumber: "BLOCKED-001", firstName: "Intruder", lastName: "Student" }),
    });
    return response.status;
  });
  assert.equal(studentApiResponse, 403);

  await anonymousPage.goto(baseUrl + "/login");
  const anonymousResponse = await anonymousPage.evaluate(async () => {
    const response = await fetch("/api/school/students", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    });
    return response.status;
  });
  assert.equal(anonymousResponse, 401);

  // 9. Admin suspends the school: both portals must be blocked; reactivation restores access.
  await adminPage.goto(baseUrl + "/admin");
  const schoolRow = adminPage.getByRole("row", { name: new RegExp(schoolName) });
  await schoolRow.getByRole("button", { name: "Suspendre" }).click();
  await schoolRow.getByRole("button", { name: "Réactiver" }).waitFor();

  await schoolPage.goto(baseUrl + "/school");
  await schoolPage.waitForURL((url) => url.pathname === "/login");
  await studentPage.goto(baseUrl + "/student");
  await studentPage.waitForURL((url) => url.pathname === "/login");

  const { data: suspendedSchool, error: suspendedSchoolError } = await service.from("schools")
    .select("status").eq("id", school.id).single();
  assert.ifError(suspendedSchoolError);
  assert.equal(suspendedSchool.status, "suspended");

  await adminPage.goto(baseUrl + "/admin");
  const suspendedRow = adminPage.getByRole("row", { name: new RegExp(schoolName) });
  await suspendedRow.getByRole("button", { name: "Réactiver" }).click();
  await suspendedRow.getByRole("button", { name: "Suspendre" }).waitFor();

  const { data: activeSchool, error: activeSchoolError } = await service.from("schools")
    .select("status").eq("id", school.id).single();
  assert.ifError(activeSchoolError);
  assert.equal(activeSchool.status, "active");

  await schoolPage.goto(baseUrl + "/school");
  await schoolPage.getByRole("heading", { name: /Bonjour, Élodie/ }).waitFor();
  await studentPage.goto(baseUrl + "/student");
  await studentPage.getByRole("heading", { name: "Bonjour Alexandre" }).waitFor();

  console.log("PASS: admin provisioning, first-login password changes, student onboarding, student CRUD, contract/payment RPCs, theory scheduling, student requests, owner review, enrollment, tenant RLS, API role guards and school suspension/reactivation.");
});

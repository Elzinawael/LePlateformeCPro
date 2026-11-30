import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import test from "node:test";
import { chromium } from "playwright";

const baseUrl = (process.env.CONDUIPRO_PREVIEW_URL || "https://worldly-steelblue-seal-93.hostingersite.com").replace(/\/$/, "");
const artifactDir = "e2e-artifacts";

test("ConduiPRO preview browser smoke scenarios", async (t) => {
  await mkdir(artifactDir, { recursive: true });
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  t.after(async () => {
    await context.close();
    await browser.close();
  });
  const page = await context.newPage();
  page.setDefaultTimeout(15_000);

  await t.test("homepage redirects to the login screen", async () => {
    const response = await page.goto(baseUrl, { waitUntil: "domcontentloaded" });
    assert.ok(response && response.status() < 400, "Homepage HTTP status: " + response?.status());
    await page.waitForURL(/\/login(?:\?|$)/);
    await page.getByRole("heading", { name: "Bienvenue !" }).waitFor();
    await page.screenshot({ path: artifactDir + "/01-login-school.png", fullPage: true });
  });

  await t.test("school login controls and password visibility work", async () => {
    assert.equal(await page.locator("#email").isVisible(), true);
    assert.equal(await page.locator("#school-code").count(), 0);
    assert.equal(await page.locator("#password").getAttribute("type"), "password");
    await page.getByRole("button", { name: "Afficher le mot de passe" }).click();
    assert.equal(await page.locator("#password").getAttribute("type"), "text");
    await page.getByRole("button", { name: "Masquer le mot de passe" }).click();
    assert.equal(await page.locator("#password").getAttribute("type"), "password");
    await page.screenshot({ path: artifactDir + "/02-login-school-password-toggle.png", fullPage: true });
  });

  await t.test("student login switch reveals the correct fields and uppercases the school code", async () => {
    await page.getByRole("button", { name: "Espace Élève" }).click();
    assert.equal(await page.locator("#email").count(), 0);
    assert.equal(await page.locator("#school-code").isVisible(), true);
    assert.equal(await page.locator("#contract-number").isVisible(), true);
    await page.locator("#school-code").fill("cp-test01");
    assert.equal(await page.locator("#school-code").inputValue(), "CP-TEST01");
    await page.locator("#contract-number").fill("TEST-2026-001");
    await page.screenshot({ path: artifactDir + "/03-login-student.png", fullPage: true });
    await page.getByRole("button", { name: "Espace École" }).click();
    assert.equal(await page.locator("#email").isVisible(), true);
    assert.equal(await page.locator("#school-code").count(), 0);
  });

  await t.test("forgot password screen opens and its return link works without sending an email", async () => {
    await page.getByRole("link", { name: "Mot de passe oublié ?" }).click();
    await page.waitForURL(/\/forgot-password$/);
    await page.getByRole("heading", { name: "Mot de passe oublié ?" }).waitFor();
    assert.equal(await page.locator("#email").isVisible(), true);
    assert.equal(await page.getByRole("button", { name: "Envoyer le lien" }).isVisible(), true);
    await page.screenshot({ path: artifactDir + "/04-forgot-password.png", fullPage: true });
    await page.getByRole("link", { name: "Retour à la connexion" }).click();
    await page.waitForURL(/\/login(?:\?|$)/);
    await page.getByRole("heading", { name: "Bienvenue !" }).waitFor();
  });

  await t.test("admin, school and student portals redirect anonymous visitors to login", async () => {
    for (const path of ["/admin", "/school", "/student"]) {
      await page.goto(baseUrl + path, { waitUntil: "domcontentloaded" });
      await page.waitForURL(/\/login(?:\?|$)/, { timeout: 15_000 });
      assert.equal(new URL(page.url()).pathname, "/login", path + " did not redirect to login");
    }
  });

  await t.test("student creation and password reset reject cross-origin requests before authentication", async () => {
    const createResponse = await context.request.post(baseUrl + "/api/school/students", {
      headers: { Origin: "https://attacker.invalid", "Content-Type": "application/json" },
      data: {},
    });
    assert.equal(createResponse.status(), 403, "Student creation should reject a foreign Origin");
    const resetResponse = await context.request.post(
      baseUrl + "/api/school/students/11111111-1111-4111-8111-111111111111/reset-password",
      { headers: { Origin: "https://attacker.invalid" } },
    );
    assert.equal(resetResponse.status(), 403, "Password reset should reject a foreign Origin");
  });

  await t.test("same-origin student creation and reset requests require an authenticated owner", async () => {
    await page.goto(baseUrl + "/login", { waitUntil: "domcontentloaded" });
    const browserResults = await page.evaluate(async () => {
      const createResponse = await fetch("/api/school/students", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const resetResponse = await fetch(
        "/api/school/students/11111111-1111-4111-8111-111111111111/reset-password",
        { method: "POST" },
      );
      return {
        origin: location.origin,
        create: { status: createResponse.status, body: await createResponse.text() },
        reset: { status: resetResponse.status, body: await resetResponse.text() },
      };
    });

    const explicitOriginResponse = await context.request.post(baseUrl + "/api/school/students", {
      headers: { Origin: baseUrl, "Content-Type": "application/json" },
      data: {},
    });
    const explicitOriginBody = await explicitOriginResponse.text();

    assert.equal(
      explicitOriginResponse.status(),
      401,
      "An explicit matching Origin should pass the origin guard; body: " + explicitOriginBody,
    );
    assert.equal(
      browserResults.create.status,
      401,
      "Browser same-origin create request from " + browserResults.origin + " returned " +
        browserResults.create.status + ": " + browserResults.create.body,
    );
    assert.equal(
      browserResults.reset.status,
      401,
      "Browser same-origin reset request returned " + browserResults.reset.status + ": " +
        browserResults.reset.body,
    );
  });
});

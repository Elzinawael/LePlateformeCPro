import assert from "node:assert/strict";
import test from "node:test";
import { getPortalAccessRedirect } from "../src/lib/auth/portal-access.mjs";

test("Admin portal access is restricted to platform administrators", async (t) => {
  await t.test("allows a platform administrator", () => {
    assert.equal(getPortalAccessRedirect("/admin", {
      accountType: "school",
      isPlatformAdmin: true,
    }), null);
  });
  await t.test("sends a school account without platform admin rights to its school portal", () => {
    assert.equal(getPortalAccessRedirect("/admin/schools", {
      accountType: "school",
      isPlatformAdmin: false,
    }), "/school");
  });
  await t.test("sends a student away from the Admin portal", () => {
    assert.equal(getPortalAccessRedirect("/admin", {
      accountType: "student",
    }), "/student");
  });
});

test("School portal access requires an active school owner and active school", async (t) => {
  await t.test("allows an active school owner", () => {
    assert.equal(getPortalAccessRedirect("/school/students", {
      accountType: "school",
      hasActiveOwnerMembership: true,
      schoolStatus: "active",
    }), null);
  });
  await t.test("redirects student accounts to their own portal", () => {
    assert.equal(getPortalAccessRedirect("/school", {
      accountType: "student",
    }), "/student");
  });
  await t.test("rejects a school account without an active owner membership", () => {
    assert.equal(getPortalAccessRedirect("/school", {
      accountType: "school",
    }), "/login?error=school-access");
  });
  await t.test("blocks suspended schools", () => {
    assert.equal(getPortalAccessRedirect("/school/courses", {
      accountType: "school",
      hasActiveOwnerMembership: true,
      schoolStatus: "suspended",
    }), "/login?error=school-suspended");
  });
  await t.test("blocks archived schools", () => {
    assert.equal(getPortalAccessRedirect("/school", {
      accountType: "school",
      hasActiveOwnerMembership: true,
      schoolStatus: "archived",
    }), "/login?error=school-suspended");
  });
});

test("Student portal access requires a student profile and active school", async (t) => {
  await t.test("allows a student linked to an active school", () => {
    assert.equal(getPortalAccessRedirect("/student", {
      accountType: "student",
      hasStudentProfile: true,
      schoolStatus: "active",
    }), null);
  });
  await t.test("redirects school accounts away from the student portal", () => {
    assert.equal(getPortalAccessRedirect("/student/progress", {
      accountType: "school",
    }), "/admin");
  });
  await t.test("rejects a student login without a linked student record", () => {
    assert.equal(getPortalAccessRedirect("/student", {
      accountType: "student",
      hasStudentProfile: false,
    }), "/login?error=student-access");
  });
  await t.test("blocks students whose school is suspended or archived", () => {
    for (const status of ["suspended", "archived"]) {
      assert.equal(getPortalAccessRedirect("/student", {
        accountType: "student",
        hasStudentProfile: true,
        schoolStatus: status,
      }), "/login?error=school-suspended");
    }
  });
});

test("portal routing does not match similarly prefixed unrelated paths", () => {
  assert.equal(getPortalAccessRedirect("/student-help", {
    accountType: "school",
  }), null);
  assert.equal(getPortalAccessRedirect("/administrator", {
    accountType: "school",
  }), null);
});

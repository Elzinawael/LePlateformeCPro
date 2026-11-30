import assert from "node:assert/strict";
import test from "node:test";
import {
  canCompletePracticalLesson,
  getPermitFileExtension,
  isSupportedPaymentMethod,
  isValidCourseRequestStatus,
  isValidDateOnly,
  localDateTimeToIso,
  parsePositiveAmount,
  validatePermitReviewInput,
  validatePracticalScheduleInput,
  validateTheorySessionInput,
} from "../src/lib/workflows/validation.mjs";

const NOW = Date.parse("2026-11-30T17:00:00.000Z");

test("local date/time conversion validates calendar values and timezone offsets", async (t) => {
  await t.test("converts Montreal winter time (UTC-5) to UTC", () => {
    assert.equal(localDateTimeToIso("2026-12-01T09:30", 300), "2026-12-01T14:30:00.000Z");
  });
  await t.test("converts Montreal daylight time (UTC-4) to UTC", () => {
    assert.equal(localDateTimeToIso("2027-06-01T09:30", 240), "2027-06-01T13:30:00.000Z");
  });
  await t.test("supports timezone offsets east of UTC", () => {
    assert.equal(localDateTimeToIso("2026-12-01T09:30", -300), "2026-12-01T04:30:00.000Z");
  });
  await t.test("rejects impossible calendar dates", () => {
    assert.equal(localDateTimeToIso("2026-02-30T09:30", 300), null);
  });
  await t.test("rejects invalid clock values", () => {
    assert.equal(localDateTimeToIso("2026-12-01T24:00", 300), null);
    assert.equal(localDateTimeToIso("2026-12-01T12:60", 300), null);
  });
  await t.test("rejects malformed values and offsets", () => {
    assert.equal(localDateTimeToIso("tomorrow", 300), null);
    assert.equal(localDateTimeToIso("2026-12-01T09:30", 841), null);
    assert.equal(localDateTimeToIso("2026-12-01T09:30", 1.5), null);
  });
});

test("theory session validation enforces fields, future start and duration", async (t) => {
  const valid = {
    moduleId: "module-1",
    title: "Module 1",
    location: "Salle A",
    capacity: 12,
    startRaw: "2026-12-01T09:00",
    endRaw: "2026-12-01T10:00",
    timezoneOffset: 300,
  };
  await t.test("accepts a future 60-minute session", () => {
    assert.deepEqual(validateTheorySessionInput(valid, NOW), {
      ok: true,
      startAt: "2026-12-01T14:00:00.000Z",
      endAt: "2026-12-01T15:00:00.000Z",
    });
  });
  await t.test("accepts minimum and maximum capacity boundaries", () => {
    assert.equal(validateTheorySessionInput({ ...valid, capacity: 1 }, NOW).ok, true);
    assert.equal(validateTheorySessionInput({ ...valid, capacity: 50 }, NOW).ok, true);
  });
  await t.test("rejects missing module and invalid capacity", () => {
    assert.equal(validateTheorySessionInput({ ...valid, moduleId: "" }, NOW).reason, "invalid");
    assert.equal(validateTheorySessionInput({ ...valid, capacity: 0 }, NOW).reason, "invalid");
    assert.equal(validateTheorySessionInput({ ...valid, capacity: 51 }, NOW).reason, "invalid");
    assert.equal(validateTheorySessionInput({ ...valid, capacity: 1.5 }, NOW).reason, "invalid");
  });
  await t.test("rejects overlong title and location", () => {
    assert.equal(validateTheorySessionInput({ ...valid, title: "x".repeat(121) }, NOW).reason, "invalid");
    assert.equal(validateTheorySessionInput({ ...valid, location: "x".repeat(201) }, NOW).reason, "invalid");
  });
  await t.test("rejects sessions starting in the past", () => {
    assert.equal(validateTheorySessionInput({ ...valid, startRaw: "2026-11-30T11:00", endRaw: "2026-11-30T12:00" }, NOW).reason, "datetime-invalid");
  });
  await t.test("rejects duration below 30 or above 360 minutes", () => {
    assert.equal(validateTheorySessionInput({ ...valid, endRaw: "2026-12-01T09:29" }, NOW).reason, "datetime-invalid");
    assert.equal(validateTheorySessionInput({ ...valid, endRaw: "2026-12-01T15:01" }, NOW).reason, "datetime-invalid");
  });
});

test("practical lesson scheduling and completion enforce lifecycle rules", async (t) => {
  const valid = {
    progressId: "progress-1",
    localDateTime: "2026-12-01T09:30",
    timezoneOffset: 300,
    notes: "Conduite en ville",
  };
  await t.test("accepts a future practical lesson", () => {
    assert.deepEqual(validatePracticalScheduleInput(valid, NOW), {
      ok: true,
      scheduledAt: "2026-12-01T14:30:00.000Z",
    });
  });
  await t.test("rejects missing progress, excessive notes and invalid datetime", () => {
    assert.equal(validatePracticalScheduleInput({ ...valid, progressId: "" }, NOW).reason, "invalid");
    assert.equal(validatePracticalScheduleInput({ ...valid, notes: "x".repeat(1001) }, NOW).reason, "invalid");
    assert.equal(validatePracticalScheduleInput({ ...valid, localDateTime: "2026-02-30T09:30" }, NOW).reason, "invalid");
  });
  await t.test("rejects a practical lesson in the past", () => {
    assert.equal(validatePracticalScheduleInput({ ...valid, localDateTime: "2026-11-30T11:00" }, NOW).reason, "datetime-invalid");
  });
  await t.test("only scheduled or in-progress lessons at or before now can be completed", () => {
    assert.equal(canCompletePracticalLesson("scheduled", "2026-11-30T16:59:00.000Z", NOW), true);
    assert.equal(canCompletePracticalLesson("in_progress", "2026-11-30T17:00:00.000Z", NOW), true);
    assert.equal(canCompletePracticalLesson("not_started", "2026-11-30T16:00:00.000Z", NOW), false);
    assert.equal(canCompletePracticalLesson("completed", "2026-11-30T16:00:00.000Z", NOW), false);
    assert.equal(canCompletePracticalLesson("scheduled", "2026-11-30T17:01:00.000Z", NOW), false);
    assert.equal(canCompletePracticalLesson("scheduled", null, NOW), false);
  });
});

test("financial inputs accept positive amounts and known payment methods only", async (t) => {
  await t.test("parses decimal dot and decimal comma", () => {
    assert.equal(parsePositiveAmount("125.50"), 125.5);
    assert.equal(parsePositiveAmount("125,50"), 125.5);
  });
  await t.test("rejects empty, zero, negative, malformed and excessive amounts", () => {
    for (const value of ["", "0", "-10", "12,34,56", "1.2.3", "1,000.00", "1000000.01"]) {
      assert.equal(parsePositiveAmount(value), null, "Should reject " + value);
    }
  });
  await t.test("accepts only supported payment methods", () => {
    for (const method of ["cash", "debit", "credit", "transfer", "other"]) {
      assert.equal(isSupportedPaymentMethod(method), true);
    }
    for (const method of ["", "crypto", "cheque", "CASH", "refund"]) {
      assert.equal(isSupportedPaymentMethod(method), false);
    }
  });
});

test("date-only values must be real calendar dates", async (t) => {
  await t.test("accepts leap day in a leap year", () => {
    assert.equal(isValidDateOnly("2024-02-29"), true);
  });
  await t.test("rejects impossible days and malformed dates", () => {
    assert.equal(isValidDateOnly("2026-02-29"), false);
    assert.equal(isValidDateOnly("2026-04-31"), false);
    assert.equal(isValidDateOnly("2026-13-01"), false);
    assert.equal(isValidDateOnly("01-12-2026"), false);
    assert.equal(isValidDateOnly(""), false);
  });
});

test("permit uploads require matching MIME type, size and file signature", async (t) => {
  const pdf = Uint8Array.from([0x25, 0x50, 0x44, 0x46, 0x2d]);
  const jpg = Uint8Array.from([0xff, 0xd8, 0xff]);
  const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  await t.test("accepts PDF, JPEG and PNG signatures", () => {
    assert.equal(getPermitFileExtension("application/pdf", pdf.length, pdf), "pdf");
    assert.equal(getPermitFileExtension("image/jpeg", jpg.length, jpg), "jpg");
    assert.equal(getPermitFileExtension("image/png", png.length, png), "png");
  });
  await t.test("rejects MIME/signature mismatch and unsupported types", () => {
    assert.equal(getPermitFileExtension("image/png", pdf.length, pdf), null);
    assert.equal(getPermitFileExtension("image/gif", jpg.length, jpg), null);
  });
  await t.test("rejects empty, oversized and inconsistent file sizes", () => {
    assert.equal(getPermitFileExtension("application/pdf", 0, pdf), null);
    assert.equal(getPermitFileExtension("application/pdf", 10 * 1024 * 1024 + 1, pdf), null);
    assert.equal(getPermitFileExtension("application/pdf", pdf.length + 1, pdf), null);
  });
});

test("course request statuses and permit review inputs are restricted", async (t) => {
  await t.test("allows only the three school processing states", () => {
    for (const status of ["processing", "approved", "rejected"]) {
      assert.equal(isValidCourseRequestStatus(status), true);
    }
    for (const status of ["submitted", "cancelled", "deleted", "unknown"]) {
      assert.equal(isValidCourseRequestStatus(status), false);
    }
  });
  await t.test("requires a reason for rejected permits", () => {
    assert.equal(validatePermitReviewInput("license-1", "rejected", "Document illisible"), null);
    assert.equal(validatePermitReviewInput("license-1", "rejected", "   "), "reason-required");
  });
  await t.test("rejects invalid IDs, statuses and long rejection reasons", () => {
    assert.equal(validatePermitReviewInput("", "approved", ""), "invalid");
    assert.equal(validatePermitReviewInput("license-1", "pending", ""), "invalid");
    assert.equal(validatePermitReviewInput("license-1", "rejected", "x".repeat(501)), "invalid");
  });
});

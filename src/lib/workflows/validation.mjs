const PAYMENT_METHODS = new Set(["cash", "debit", "credit", "transfer", "other"]);
const COURSE_REQUEST_STATUSES = new Set(["processing", "approved", "rejected"]);
const MAX_PERMIT_SIZE = 10 * 1024 * 1024;

function toTimestamp(value) {
  return value instanceof Date ? value.getTime() : Number(value);
}

export function localDateTimeToIso(value, offset) {
  if (
    typeof value !== "string"
    || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)
    || !Number.isInteger(offset)
    || Math.abs(offset) > 840
  ) return null;

  const wallClock = new Date(value + ":00.000Z");
  if (Number.isNaN(wallClock.getTime()) || wallClock.toISOString().slice(0, 16) !== value) {
    return null;
  }

  const sign = offset <= 0 ? "+" : "-";
  const absolute = Math.abs(offset);
  const hours = String(Math.floor(absolute / 60)).padStart(2, "0");
  const minutes = String(absolute % 60).padStart(2, "0");
  const parsed = new Date(value + ":00" + sign + hours + ":" + minutes);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

export function isValidDateOnly(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(value + "T00:00:00.000Z");
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export function parsePositiveAmount(value, maximum = 1_000_000) {
  const text = String(value ?? "").trim();
  if (!/^\d+(?:[.,]\d+)?$/.test(text)) return null;
  const amount = Number(text.replace(",", "."));
  return Number.isFinite(amount) && amount > 0 && amount <= maximum ? amount : null;
}

export function isSupportedPaymentMethod(value) {
  return PAYMENT_METHODS.has(value);
}

export function isValidCourseRequestStatus(value) {
  return COURSE_REQUEST_STATUSES.has(value);
}

export function validateTheorySessionInput(input, now = Date.now()) {
  const { moduleId, title, location, capacity, startRaw, endRaw, timezoneOffset } = input;

  if (
    !moduleId
    || typeof title !== "string" || title.length > 120
    || typeof location !== "string" || location.length > 200
    || !Number.isInteger(capacity) || capacity < 1 || capacity > 50
  ) return { ok: false, reason: "invalid" };

  const startAt = localDateTimeToIso(startRaw, timezoneOffset);
  const endAt = localDateTimeToIso(endRaw, timezoneOffset);
  if (!startAt || !endAt) return { ok: false, reason: "datetime-invalid" };

  const startMs = Date.parse(startAt);
  const endMs = Date.parse(endAt);
  const durationMinutes = (endMs - startMs) / 60_000;
  if (startMs <= toTimestamp(now) || durationMinutes < 30 || durationMinutes > 360) {
    return { ok: false, reason: "datetime-invalid" };
  }

  return { ok: true, startAt, endAt };
}

export function validatePracticalScheduleInput(input, now = Date.now()) {
  const { progressId, localDateTime, timezoneOffset, notes } = input;
  if (!progressId || typeof notes !== "string" || notes.length > 1000) {
    return { ok: false, reason: "invalid" };
  }

  const scheduledAt = localDateTimeToIso(localDateTime, timezoneOffset);
  if (!scheduledAt) return { ok: false, reason: "invalid" };
  if (Date.parse(scheduledAt) <= toTimestamp(now)) {
    return { ok: false, reason: "datetime-invalid" };
  }
  return { ok: true, scheduledAt };
}

export function canCompletePracticalLesson(status, scheduledAt, now = Date.now()) {
  if (!["scheduled", "in_progress"].includes(status) || !scheduledAt) return false;
  const timestamp = Date.parse(scheduledAt);
  return Number.isFinite(timestamp) && timestamp <= toTimestamp(now);
}

export function getPermitFileExtension(mimeType, size, bytes) {
  if (!Number.isInteger(size) || size <= 0 || size > MAX_PERMIT_SIZE) return null;
  if (!(bytes instanceof Uint8Array) || bytes.byteLength !== size) return null;

  if (
    mimeType === "application/pdf"
    && bytes.length >= 5
    && bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44
    && bytes[3] === 0x46 && bytes[4] === 0x2d
  ) return "pdf";

  if (
    mimeType === "image/jpeg"
    && bytes.length >= 3
    && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
  ) return "jpg";

  if (
    mimeType === "image/png"
    && bytes.length >= 8
    && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e
    && bytes[3] === 0x47 && bytes[4] === 0x0d && bytes[5] === 0x0a
    && bytes[6] === 0x1a && bytes[7] === 0x0a
  ) return "png";

  return null;
}

export function validatePermitReviewInput(licenseId, status, reason) {
  if (!licenseId || !["approved", "rejected"].includes(status) || reason.length > 500) {
    return "invalid";
  }
  if (status === "rejected" && !reason.trim()) return "reason-required";
  return null;
}

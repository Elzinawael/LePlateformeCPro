export type ValidationResult<T> =
  | ({ ok: true } & T)
  | { ok: false; reason: string };

export function localDateTimeToIso(value: string, offset: number): string | null;
export function isValidDateOnly(value: string): boolean;
export function parsePositiveAmount(value: unknown, maximum?: number): number | null;
export function isSupportedPaymentMethod(value: string): boolean;
export function isValidCourseRequestStatus(value: string): boolean;
export function validateTheorySessionInput(
  input: {
    moduleId: string;
    title: string;
    location: string;
    capacity: number;
    startRaw: string;
    endRaw: string;
    timezoneOffset: number;
  },
  now?: number | Date
): ValidationResult<{ startAt: string; endAt: string }>;
export function validatePracticalScheduleInput(
  input: {
    progressId: string;
    localDateTime: string;
    timezoneOffset: number;
    notes: string;
  },
  now?: number | Date
): ValidationResult<{ scheduledAt: string }>;
export function canCompletePracticalLesson(
  status: string,
  scheduledAt: string | null,
  now?: number | Date
): boolean;
export function getPermitFileExtension(
  mimeType: string,
  size: number,
  bytes: Uint8Array
): "pdf" | "jpg" | "png" | null;
export function validatePermitReviewInput(
  licenseId: string,
  status: string,
  reason: string
): "invalid" | "reason-required" | null;

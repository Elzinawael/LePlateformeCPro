import { randomBytes } from "node:crypto";

/**
 * Generate a one-time temporary password.
 * The fixed prefix guarantees upper/lowercase letters, a digit, and a symbol;
 * 18 cryptographically random bytes add 144 bits of unpredictable entropy.
 */
export function makeTemporaryPassword() {
  return `CPro!7${randomBytes(18).toString("base64url")}`;
}

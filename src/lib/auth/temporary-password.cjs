"use strict";

const { randomBytes } = require("node:crypto");

/**
 * Generate a one-time temporary password.
 * The fixed prefix guarantees upper/lowercase letters, a digit, and a symbol;
 * 18 cryptographically random bytes add 144 bits of unpredictable entropy.
 * @returns {string}
 */
function makeTemporaryPassword() {
  return `CPro!7${randomBytes(18).toString("base64url")}`;
}

module.exports = { makeTemporaryPassword };

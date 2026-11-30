"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { makeTemporaryPassword } = require("../src/lib/auth/temporary-password.cjs");

test("temporary password meets the shared strength format", () => {
  const password = makeTemporaryPassword();

  assert.match(password, /^CPro!7[A-Za-z0-9_-]{24}$/);
  assert.match(password, /[A-Z]/);
  assert.match(password, /[a-z]/);
  assert.match(password, /[0-9]/);
  assert.match(password, /[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>/?~]/);
  assert.equal(Buffer.from(password.slice(6), "base64url").length, 18);
  assert.equal(makeTemporaryPassword.length, 0);
});

test("temporary passwords are independently generated", () => {
  const passwords = new Set(
    Array.from({ length: 500 }, () => makeTemporaryPassword()),
  );

  assert.equal(passwords.size, 500);
});

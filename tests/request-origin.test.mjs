import assert from "node:assert/strict";
import test from "node:test";
import { isSameOriginRequest } from "../src/lib/auth/request-origin.mjs";

test("same-origin request validation", async (t) => {
  await t.test("accepts an exact Origin match", () => {
    assert.equal(isSameOriginRequest({
      origin: "https://app.example.com",
      requestOrigin: "https://app.example.com",
      fetchSite: "same-origin",
    }), true);
  });

  await t.test("accepts same-origin Fetch Metadata when the reverse proxy rewrites request origin", () => {
    assert.equal(isSameOriginRequest({
      origin: "https://app.example.com",
      requestOrigin: "http://upstream.internal",
      fetchSite: "same-origin",
    }), true);
  });

  await t.test("rejects a foreign origin with cross-site metadata", () => {
    assert.equal(isSameOriginRequest({
      origin: "https://attacker.invalid",
      requestOrigin: "https://app.example.com",
      fetchSite: "cross-site",
    }), false);
  });

  await t.test("rejects same-site but cross-origin requests", () => {
    assert.equal(isSameOriginRequest({
      origin: "https://other.example.com",
      requestOrigin: "https://app.example.com",
      fetchSite: "same-site",
    }), false);
  });

  await t.test("rejects requests with no Origin and no same-origin metadata", () => {
    assert.equal(isSameOriginRequest({
      origin: null,
      requestOrigin: "https://app.example.com",
      fetchSite: null,
    }), false);
  });

  await t.test("rejects a request with missing Origin and cross-site metadata", () => {
    assert.equal(isSameOriginRequest({
      origin: null,
      requestOrigin: "https://app.example.com",
      fetchSite: "cross-site",
    }), false);
  });
});

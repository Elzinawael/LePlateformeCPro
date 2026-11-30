import type { NextRequest } from "next/server";

/**
 * Checks the request origin while accounting for reverse proxies.
 *
 * Hostinger may expose the public host in the browser Origin header while
 * NextRequest.nextUrl.origin reflects the upstream origin. Fetch Metadata is
 * browser-controlled: same-origin is allowed as a fallback, while cross-site,
 * same-site and navigation requests are not.
 */
export function isSameOriginRequest(request: NextRequest): boolean {
  const origin = request.headers.get("origin");
  if (origin && origin === request.nextUrl.origin) return true;

  return request.headers.get("sec-fetch-site") === "same-origin";
}

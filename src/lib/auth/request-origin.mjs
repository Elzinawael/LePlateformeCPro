export function isSameOriginRequest({ origin, requestOrigin, fetchSite }) {
  if (origin && origin === requestOrigin) return true;
  return fetchSite === "same-origin";
}

export function isSameOriginRequest(input: {
  origin: string | null;
  requestOrigin: string;
  fetchSite: string | null;
}): boolean;

export function sanitizeReturnTo(
  candidate: string | null | undefined,
  origin: string,
): string | undefined {
  const containsControlCharacter = candidate
    ? [...candidate].some((character) => {
        const code = character.charCodeAt(0);
        return code <= 31 || code === 127;
      })
    : false;
  if (
    !candidate ||
    !candidate.startsWith("/") ||
    candidate.startsWith("//") ||
    candidate.includes("\\") ||
    containsControlCharacter ||
    /%(?:2f|5c|0[0-9a-f]|1[0-9a-f]|7f)/i.test(candidate)
  ) {
    return undefined;
  }

  try {
    const url = new URL(candidate, origin);
    if (url.origin !== origin || url.username || url.password) {
      return undefined;
    }
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return undefined;
  }
}

export function resolveReturnTo(
  candidate: string | null | undefined,
  fallback: string,
  origin: string,
): string {
  return (
    sanitizeReturnTo(candidate, origin) ??
    sanitizeReturnTo(fallback, origin) ??
    "/dashboard"
  );
}

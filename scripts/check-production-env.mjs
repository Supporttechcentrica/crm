const apiBaseUrl =
  process.env.VITE_API_BASE_URL ??
  "https://recreate-veal-bullish.ngrok-free.dev/api/v1";
const containsControlCharacter = [...apiBaseUrl].some((character) => {
  const code = character.charCodeAt(0);
  return code <= 31 || code === 127;
});

if (
  apiBaseUrl.startsWith("/") &&
  !apiBaseUrl.startsWith("//") &&
  !apiBaseUrl.includes("\\") &&
  !containsControlCharacter
) {
  process.exit(0);
}

let parsedUrl;
try {
  parsedUrl = new URL(apiBaseUrl);
} catch {
  throw new Error(
    "VITE_API_BASE_URL must be a same-origin path or an absolute HTTPS URL in production.",
  );
}

if (parsedUrl.protocol !== "https:" || !parsedUrl.host) {
  throw new Error(
    "VITE_API_BASE_URL must be a same-origin path or an absolute HTTPS URL in production.",
  );
}

import { z } from "zod";

type RawEnvironment = {
  VITE_API_BASE_URL?: string;
  VITE_ENABLE_PROTOTYPES?: string;
};

const envSchema = z.object({
  VITE_API_BASE_URL: z.string().min(1).optional(),
  VITE_ENABLE_PROTOTYPES: z
    .string()
    .optional()
    .transform(
      (value) => value === "true" || value === "1" || value === undefined,
    )
    .pipe(z.boolean())
    .default(() => true),
});

export function validateEnv(raw: RawEnvironment, isProduction: boolean) {
  const parsed = envSchema.parse(raw);
  const configuredApiBaseUrl =
    parsed.VITE_API_BASE_URL ??
    "https://recreate-veal-bullish.ngrok-free.dev/api/v1";
  const apiBaseUrl =
    configuredApiBaseUrl.length > 1
      ? configuredApiBaseUrl.replace(/\/+$/, "")
      : configuredApiBaseUrl;
  const containsControlCharacter = [...apiBaseUrl].some((character) => {
    const code = character.charCodeAt(0);
    return code <= 31 || code === 127;
  });

  if (isProduction) {
    if (
      apiBaseUrl.startsWith("/") &&
      !apiBaseUrl.startsWith("//") &&
      !apiBaseUrl.includes("\\") &&
      !containsControlCharacter
    ) {
      return { ...parsed, VITE_API_BASE_URL: apiBaseUrl };
    }

    let parsedUrl: URL;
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
  }

  return { ...parsed, VITE_API_BASE_URL: apiBaseUrl };
}

export const env = validateEnv(
  {
    VITE_API_BASE_URL: import.meta.env.VITE_API_BASE_URL,
    VITE_ENABLE_PROTOTYPES: import.meta.env.VITE_ENABLE_PROTOTYPES,
  },
  import.meta.env.PROD,
);

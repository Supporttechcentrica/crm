import { readFile } from "node:fs/promises";

function fail(message) {
  console.error(`MISMATCH ${message}`);
  mismatches.push(message);
}

const mismatches = [];
const openApiFile = process.env.OPENAPI_FILE?.trim();
const openApiUrl = process.env.OPENAPI_URL?.trim();

if (!openApiFile && !openApiUrl) {
  console.log("skipped: no spec provided");
  process.exit(0);
}

let specText;
if (openApiFile) {
  specText = await readFile(openApiFile, "utf8");
} else {
  const response = await fetch(openApiUrl);
  if (!response.ok) {
    console.error(
      `MISMATCH Unable to fetch OpenAPI spec: HTTP ${response.status}`,
    );
    process.exit(1);
  }
  specText = await response.text();
}

let spec;
try {
  spec = JSON.parse(specText);
} catch {
  console.error("MISMATCH OpenAPI spec is not valid JSON");
  process.exit(1);
}

const paths = spec.paths ?? {};
const operations = [
  ["/auth/login", "post"],
  ["/auth/me", "get"],
  ["/auth/logout", "post"],
  ["/auth/password/change", "post"],
  ["/auth/sessions", "get"],
  ["/companies", "get"],
];

for (const [path, method] of operations) {
  const normalizedPath = path.trim();
  if (!paths[normalizedPath]?.[method]) {
    fail(`${method.toUpperCase()} ${normalizedPath} operation missing`);
  }
}

function collectRequiredProperties(source) {
  if (!source || typeof source !== "object") return [];
  if (Array.isArray(source.required)) return source.required;
  return [];
}

const loginResponse =
  paths["/auth/login"]?.post?.responses?.["200"] ??
  paths["/auth/login"]?.post?.responses?.[200];
const meResponse =
  paths["/auth/me"]?.get?.responses?.["200"] ??
  paths["/auth/me"]?.get?.responses?.[200];
const authSchemaText = await readFile(
  new URL("../src/shared/api/authSchemas.mjs", import.meta.url),
  "utf8",
);

for (const property of collectRequiredProperties(
  loginResponse?.content?.["application/json"]?.schema,
)) {
  if (
    ![
      "status",
      "access_token",
      "expires_at",
      "last_login_at",
      "last_login_ip",
      "user",
      "companies",
    ].includes(property)
  )
    continue;
  if (!authSchemaText.includes(`${property}:`)) {
    fail(
      `login required property ${property} is missing from frontend zod schema`,
    );
  }
}
for (const property of collectRequiredProperties(
  meResponse?.content?.["application/json"]?.schema,
)) {
  if (!["user", "companies"].includes(property)) continue;
  if (!authSchemaText.includes(`${property}:`)) {
    fail(
      `me required property ${property} is missing from frontend zod schema`,
    );
  }
}

if (mismatches.length > 0) process.exit(1);
console.log("contract check passed");

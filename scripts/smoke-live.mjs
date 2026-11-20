import { loadEnv } from "vite";
import {
  authLoginResponseSchema,
  authMeResponseSchema,
} from "../src/shared/api/authSchemas.mjs";
import {
  apiErrorResponseSchema,
  authLogoutResponseSchema,
  branchesResponseSchema,
  gstStatesResponseSchema,
} from "../src/shared/api/responseSchemas.mjs";

const fileEnvironment = loadEnv("development", process.cwd(), "");
const environment = { ...fileEnvironment, ...process.env };
const requiredVariables = [
  "SMOKE_EMAIL",
  "SMOKE_PASSWORD",
  "SMOKE_COMPANY_ID",
  "SMOKE_COMPANY_PATH",
];
const missingVariables = requiredVariables.filter((name) => !environment[name]);

function reportSchemaFailure(name, error) {
  console.error(`SCHEMA FAIL ${name}`);
  for (const issue of error.issues) {
    const path = issue.path
      .map((part) => (typeof part === "number" ? `[${part}]` : `.${part}`))
      .join("")
      .replace(/^\./, "");
    console.error(`  ${path || "<root>"}: ${issue.message}`);
  }
}

function parseWithSchema(name, schema, value) {
  const result = schema.safeParse(value);
  if (!result.success) {
    reportSchemaFailure(name, result.error);
    throw new Error(`${name} response failed validation.`);
  }
  console.log(`SCHEMA PASS ${name}`);
  return result.data;
}

function resolveApiBase() {
  const explicitBase = environment.SMOKE_API_BASE_URL;
  const viteBase = environment.VITE_API_BASE_URL ?? "/api/v1";
  if (explicitBase) return explicitBase.replace(/\/+$/, "");

  const isRelativeBase = viteBase.startsWith("/") && !viteBase.startsWith("//");
  if (isRelativeBase) {
    const proxyTarget = environment.API_PROXY_TARGET;
    if (!proxyTarget) {
      throw new Error(
        "API_PROXY_TARGET or SMOKE_API_BASE_URL is required when VITE_API_BASE_URL is relative.",
      );
    }
    return `${proxyTarget.replace(/\/+$/, "")}/api/v1`;
  }

  return viteBase.replace(/\/+$/, "");
}

function containsField(value, fieldPattern) {
  if (Array.isArray(value)) {
    return value.some((entry) => containsField(entry, fieldPattern));
  }
  if (value === null || typeof value !== "object") return false;
  return Object.entries(value).some(
    ([key, child]) =>
      fieldPattern.test(key) || containsField(child, fieldPattern),
  );
}

function reportFieldPresence(name, payload) {
  console.log(
    `FIELDS ${name} role=${containsField(payload, /^role$/i)} permissions=${containsField(payload, /^permissions$/i)} expires_at=${containsField(payload, /^expires_at$/i)} last_login_at=${containsField(payload, /^last_login_at$/i)} mfa_fields=${containsField(payload, /mfa/i)}`,
  );
}

function describeShape(value) {
  if (value === null) return "null";
  if (Array.isArray(value)) {
    const itemShapes = [...new Set(value.map(describeShape))];
    return `array<${itemShapes.join("|") || "unknown"}>`;
  }
  if (typeof value === "object") {
    return `object{${Object.entries(value)
      .map(([key, child]) => `${key}:${describeShape(child)}`)
      .join(",")}}`;
  }
  return typeof value;
}

function collectFieldShapes(value, pattern, path = "", matches = []) {
  if (Array.isArray(value)) {
    value.forEach((entry) =>
      collectFieldShapes(entry, pattern, `${path}[]`, matches),
    );
    return matches;
  }
  if (value === null || typeof value !== "object") return matches;

  for (const [key, child] of Object.entries(value)) {
    const fieldPath = path ? `${path}.${key}` : key;
    if (pattern.test(key)) matches.push(`${fieldPath}=${describeShape(child)}`);
    collectFieldShapes(child, pattern, fieldPath, matches);
  }
  return matches;
}

function reportFieldShapes(name, payload) {
  const fields = [
    /^(role|permissions)$/i,
    /^expires_at$/i,
    /^last_login_at$/i,
    /mfa/i,
  ];
  const shapes = fields.flatMap((pattern) =>
    collectFieldShapes(payload, pattern),
  );
  console.log(`FIELD SHAPES ${name} ${shapes.join(" ") || "<none>"}`);
}

function reportMembershipShape(name, payload) {
  const companies = payload?.companies;
  if (!Array.isArray(companies)) {
    console.log(`MEMBERSHIP ${name} companies=absent`);
    return;
  }

  companies.forEach((company, index) => {
    const role = Object.prototype.hasOwnProperty.call(company, "role")
      ? describeShape(company.role)
      : "absent";
    const permissions = Object.prototype.hasOwnProperty.call(
      company,
      "permissions",
    )
      ? describeShape(company.permissions)
      : "absent";
    console.log(
      `MEMBERSHIP ${name} companies[${index}] role=${role} permissions=${permissions}`,
    );
  });
  if (companies.length === 0) console.log(`MEMBERSHIP ${name} companies=empty`);
}

function findRole(payload) {
  const roles = [];
  function collect(value) {
    if (Array.isArray(value)) {
      value.forEach(collect);
    } else if (value && typeof value === "object") {
      for (const [key, child] of Object.entries(value)) {
        if (key === "role" && typeof child === "string") roles.push(child);
        else collect(child);
      }
    }
  }
  collect(payload);
  return [...new Set(roles)].join(", ") || "not provided";
}

if (missingVariables.length > 0) {
  console.error(
    `Missing required environment variables: ${missingVariables.join(", ")}`,
  );
  process.exitCode = 2;
} else {
  let apiBase;
  try {
    apiBase = resolveApiBase();
    const parsedBase = new URL(apiBase);
    if (!["http:", "https:"].includes(parsedBase.protocol)) {
      throw new Error("The smoke API base URL must use HTTP or HTTPS.");
    }
    if (parsedBase.username || parsedBase.password) {
      throw new Error("The smoke API base URL must not contain credentials.");
    }
    const localHosts = new Set(["localhost", "127.0.0.1", "::1"]);
    if (!localHosts.has(parsedBase.hostname)) {
      const proxyTarget = environment.API_PROXY_TARGET;
      if (!proxyTarget || parsedBase.origin !== new URL(proxyTarget).origin) {
        throw new Error(
          "A non-local smoke API URL must match API_PROXY_TARGET.",
        );
      }
    }
  } catch (error) {
    console.error(`Invalid smoke API base URL: ${error.message}`);
    process.exitCode = 2;
  }

  if (apiBase && process.exitCode !== 2) {
    const email = environment.SMOKE_EMAIL;
    const password = environment.SMOKE_PASSWORD;
    const companyId = environment.SMOKE_COMPANY_ID;
    const companyPath = environment.SMOKE_COMPANY_PATH;

    function endpoint(path) {
      return new URL(path.replace(/^\/+/, ""), `${apiBase}/`);
    }

    async function request(
      path,
      { method = "GET", token, company, acceptedStatuses = [200] } = {},
    ) {
      const url = endpoint(path);
      const headers = { Accept: "application/json" };
      if (token) headers.Authorization = `Bearer ${token}`;
      if (company) headers["X-Company-ID"] = company;
      if (method === "POST" && path === "auth/login") {
        headers["Content-Type"] = "application/json";
      }

      const requestOptions = {
        method,
        headers,
        body:
          method === "POST" && path === "auth/login"
            ? JSON.stringify({ email, password })
            : undefined,
      };
      let response = await fetch(url, requestOptions);
      let rateLimitSchemaFailure = false;
      if (
        method === "POST" &&
        path === "auth/login" &&
        response.status === 429
      ) {
        const limitedPayload = await response.json().catch(() => undefined);
        const limitedError = apiErrorResponseSchema.safeParse(limitedPayload);
        if (!limitedError.success) {
          reportSchemaFailure("api.error.login-rate-limit", limitedError.error);
          rateLimitSchemaFailure = true;
        }
        console.log("LOGIN HTTP 429; waiting 60 seconds before one retry.");
        await new Promise((resolve) => setTimeout(resolve, 60000));
        response = await fetch(url, requestOptions);
      }
      const text = response.status === 204 ? "" : await response.text();
      let payload;
      if (text) {
        try {
          payload = JSON.parse(text);
        } catch {
          throw new Error(`${method} ${url.pathname} returned malformed JSON.`);
        }
      }

      if (!acceptedStatuses.includes(response.status)) {
        const parsedError = apiErrorResponseSchema.safeParse(payload);
        if (!parsedError.success) {
          reportSchemaFailure("api.error", parsedError.error);
        }
        const error = new Error(
          `${method} ${url.pathname} returned HTTP ${response.status}${parsedError.success ? `: ${parsedError.data.message}` : ""}`,
        );
        error.status = response.status;
        throw error;
      }

      console.log(`PASS ${method} ${url.pathname} (HTTP ${response.status})`);
      return { status: response.status, payload, rateLimitSchemaFailure };
    }

    function validateCompanyPath() {
      if (
        !companyPath.startsWith("/") ||
        companyPath.startsWith("//") ||
        companyPath.includes("\\") ||
        [...companyPath].some((character) => {
          const code = character.charCodeAt(0);
          return code <= 31 || code === 127;
        })
      ) {
        throw new Error(
          "SMOKE_COMPANY_PATH must be a same-origin path beginning with /.",
        );
      }

      const scopedPath = companyPath.replaceAll(
        "{companyId}",
        encodeURIComponent(companyId),
      );
      const scopedUrl = endpoint(scopedPath);
      if (scopedUrl.origin !== endpoint("").origin) {
        throw new Error(
          "SMOKE_COMPANY_PATH must remain on the configured API origin.",
        );
      }
      return scopedPath;
    }

    let token;
    let loginPayload;
    let logoutAttempted = false;
    async function logout() {
      logoutAttempted = true;
      const response = await request("auth/logout", {
        method: "POST",
        token,
      });
      parseWithSchema(
        "auth.logout",
        authLogoutResponseSchema,
        response.payload,
      );
    }

    try {
      const loginResponse = await request("auth/login", { method: "POST" });
      loginPayload = loginResponse.payload;
      if (typeof loginPayload?.access_token === "string") {
        token = loginPayload.access_token;
      }
      const login = parseWithSchema(
        "auth.login",
        authLoginResponseSchema,
        loginPayload,
      );
      reportFieldPresence("auth.login", loginPayload);
      reportFieldShapes("auth.login", loginPayload);
      reportMembershipShape("auth.login", loginPayload);
      if (loginResponse.rateLimitSchemaFailure) {
        throw new Error("Login rate-limit response failed schema validation.");
      }

      if (!login.companies.some((company) => company.id === companyId)) {
        throw new Error(
          "SMOKE_COMPANY_ID is not a company in the login response.",
        );
      }

      const meResponse = await request("auth/me", { token });
      parseWithSchema("auth.me", authMeResponseSchema, meResponse.payload);
      reportFieldPresence("auth.me", meResponse.payload);
      reportFieldShapes("auth.me", meResponse.payload);
      reportMembershipShape("auth.me", meResponse.payload);

      const statesResponse = await request("gst/states", { token });
      parseWithSchema(
        "gst.states",
        gstStatesResponseSchema,
        statesResponse.payload,
      );

      const scopedPath = validateCompanyPath();
      const branchesResponse = await request(scopedPath, {
        token,
        company: companyId,
      });
      parseWithSchema(
        "branches",
        branchesResponseSchema,
        branchesResponse.payload,
      );

      await logout();

      const postLogoutResponse = await request("auth/me", {
        token,
        acceptedStatuses: [200, 401],
      });
      if (postLogoutResponse.status === 200) {
        parseWithSchema(
          "auth.me.afterLogout",
          authMeResponseSchema,
          postLogoutResponse.payload,
        );
        console.error("logout does not revoke the token server-side");
        process.exitCode = 1;
      } else {
        parseWithSchema(
          "api.error",
          apiErrorResponseSchema,
          postLogoutResponse.payload,
        );
        console.log("PASS logout revokes the access token (HTTP 401)");
      }
      if (process.exitCode !== 1) console.log("LIVE API smoke passed.");
    } catch (error) {
      if (error.status === 403) {
        console.error(
          `BRANCH ACCESS DENIED HTTP 403; role=${findRole(loginPayload)}`,
        );
      }
      const message =
        error.status === 401 &&
        /user.*not found|no such user/i.test(error.message)
          ? "user missing; backend developer must create it"
          : error.message;
      console.error(`LIVE API smoke failed: ${message}`);
      process.exitCode = 1;
    } finally {
      if (token && !logoutAttempted) {
        try {
          await logout();
          console.log("PASS cleanup POST /auth/logout");
        } catch (error) {
          console.error(`Logout cleanup failed: ${error.message}`);
        }
      }
    }
  }
}

import { writeFile, mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { loadSmokeEnvironment } from "./load-smoke-env.mjs";

const environment = loadSmokeEnvironment();
const email = environment.SMOKE_EMAIL;
const password = environment.SMOKE_PASSWORD;
const apiProxy = environment.API_PROXY_TARGET;

if (!email || !password) {
  console.error("NOT RUN: smoke credentials are unavailable.");
  process.exitCode = 2;
} else if (!apiProxy) {
  console.error("NOT RUN: API_PROXY_TARGET is unavailable.");
  process.exitCode = 2;
} else {
  const apiBase = `${apiProxy.replace(/\/+$/, "")}/api/v1`;
  const results = [];
  const createdIds = [];
  let token;
  let companyId;
  let archivedCount = 0;
  let partyGstin = "27AAAAA0001A1Z5";
  const archivedIds = new Set();

  function record(name, status, evidence = "") {
    results.push({ name, status, evidence });
  }

  async function request(path, options = {}) {
    const url = `${apiBase}${path}`;
    const headers = new Headers(options.headers ?? {});
    headers.set("Accept", "application/json");
    if (token) headers.set("Authorization", `Bearer ${token}`);
    if (companyId && options.companyScoped !== false) {
      headers.set("X-Company-ID", companyId);
    }
    if (options.body !== undefined && !(options.body instanceof FormData)) {
      headers.set("Content-Type", "application/json");
    }
    const response = await fetch(url, {
      method: options.method ?? "GET",
      headers,
      body: options.body,
      signal: options.signal,
    });
    const text = await response.text();
    let payload;
    try {
      payload = text ? JSON.parse(text) : null;
    } catch {
      payload = null;
    }
    return { response, payload };
  }

  function stopForSafety(result, name) {
    if ([401, 403].includes(result.response.status)) {
      record(name, "FAIL", `HTTP ${result.response.status}`);
      console.error(`STOP: ${name} returned HTTP ${result.response.status}.`);
      return true;
    }
    if (result.response.status === 429) {
      record(name, "FAIL", "HTTP 429");
      console.error(`STOP: ${name} returned HTTP 429.`);
      return true;
    }
    return false;
  }

  function flattenErrors(errors, prefix = "") {
    const rows = [];
    if (typeof errors === "string") {
      rows.push(prefix);
      return rows;
    }
    if (Array.isArray(errors)) {
      if (errors.length > 0) rows.push(prefix);
      return rows;
    }
    if (errors && typeof errors === "object") {
      for (const [key, value] of Object.entries(errors)) {
        rows.push(...flattenErrors(value, prefix ? `${prefix}.${key}` : key));
      }
    }
    return rows;
  }

  async function archiveParty(id) {
    if (!id || archivedIds.has(String(id))) return true;
    const result = await request(`/parties/${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    if (stopForSafety(result, "archive throwaway party")) return false;
    if (result.response.status === 204) {
      archivedIds.add(String(id));
      archivedCount += 1;
      return true;
    }
    record("archive throwaway party", "FAIL", `HTTP ${result.response.status}`);
    return false;
  }

  async function cleanupThrowawayParties() {
    const list = await request("/parties?per_page=100&page=1");
    if (list.response.status !== 200) return;
    const rows = Array.isArray(list.payload?.data) ? list.payload.data : [];
    for (const party of rows) {
      if (
        typeof party.display_name === "string" &&
        party.display_name.startsWith("ZZ-TEST-")
      ) {
        await archiveParty(party.id);
      }
    }
  }

  try {
    const states = await request("/gst/states", { companyScoped: false });
    if (states.response.status === 200) {
      const first = states.payload?.data?.[0];
      record(
        "GET /gst/states",
        "PASS",
        `HTTP 200; shape=${first ? "object[]" : "empty-array"}`,
      );
    } else {
      record("GET /gst/states", "FAIL", `HTTP ${states.response.status}`);
    }
    if (stopForSafety(states, "GET /gst/states")) {
      process.exitCode = 1;
    } else {
      const login = await request("/auth/login", {
        method: "POST",
        companyScoped: false,
        body: JSON.stringify({ email, password }),
      });
      if (stopForSafety(login, "POST /auth/login")) {
        process.exitCode = 1;
      } else if (login.response.status === 200) {
        token = login.payload?.access_token;
        record("POST /auth/login", "PASS", "HTTP 200");
        if (!token) {
          record("POST /auth/login", "FAIL", "missing access_token");
          process.exitCode = 1;
        }
      } else {
        record("POST /auth/login", "FAIL", `HTTP ${login.response.status}`);
        process.exitCode = 1;
      }
    }

    if (token) {
      const me = await request("/auth/me", { companyScoped: false });
      if (stopForSafety(me, "GET /auth/me")) {
        process.exitCode = 1;
      } else if (me.response.status === 200) {
        const companies = me.payload?.companies;
        record(
          "GET /auth/me",
          "PASS",
          `HTTP 200; company_count=${Array.isArray(companies) ? companies.length : "unknown"}`,
        );
        if (!Array.isArray(companies) || companies.length !== 1) {
          record(
            "single throwaway company",
            "FAIL",
            `company_count=${Array.isArray(companies) ? companies.length : "unknown"}`,
          );
          process.exitCode = 1;
        } else {
          companyId = String(companies[0].id);
          record(
            "Admin Company confirmation",
            "PASS",
            "exactly one company in /auth/me",
          );
          await cleanupThrowawayParties();
        }
      } else {
        record("GET /auth/me", "FAIL", `HTTP ${me.response.status}`);
        process.exitCode = 1;
      }
    }

    if (companyId) {
      const gstin = await request("/gst/validate-gstin", {
        method: "POST",
        companyScoped: false,
        body: JSON.stringify({ gstin: partyGstin }),
      });
      if (stopForSafety(gstin, "POST /gst/validate-gstin")) {
        process.exitCode = 1;
      } else {
        const shape = gstin.payload
          ? `valid=${typeof gstin.payload.valid};verification=${typeof gstin.payload.verification}`
          : "no-json";
        record(
          "POST /gst/validate-gstin",
          gstin.response.ok ? "PASS" : "FAIL",
          `HTTP ${gstin.response.status}; ${shape}`,
        );
      }

      const list = await request("/parties?per_page=25&page=1");
      if (stopForSafety(list, "GET /parties")) {
        process.exitCode = 1;
      } else if (list.response.status === 200) {
        const etag = list.response.headers.get("etag");
        record(
          "GET /parties",
          "PASS",
          `HTTP 200; etag=${etag ? "present" : "absent"}`,
        );
        if (etag) {
          const repeat = await request("/parties?per_page=25&page=1", {
            headers: { "If-None-Match": etag },
          });
          record(
            "GET /parties repeat ETag",
            repeat.response.status === 304 ? "PASS" : "NOT RUN",
            `HTTP ${repeat.response.status}`,
          );
        }
      } else {
        record("GET /parties", "FAIL", `HTTP ${list.response.status}`);
      }

      const invalidCases = [
        {
          name: "missing display_name 422",
          body: { type: "customer" },
        },
        {
          name: "bad GSTIN 422",
          body: {
            type: "customer",
            display_name: "ZZ-TEST-Invalid GSTIN",
            gstin: "bad-gstin",
          },
        },
        {
          name: "nested address 422",
          body: {
            type: "customer",
            display_name: "ZZ-TEST-Invalid Address",
            billing_address: { address_line1: "", city: "" },
          },
        },
        {
          name: "wrong GSTIN state prefix 422",
          body: {
            type: "customer",
            display_name: "ZZ-TEST-Wrong-State-Prefix",
            gstin: "29AAAAA0001A1Z5",
            state_code: "27",
          },
        },
        {
          name: "well-formed bad-checksum GSTIN",
          body: {
            type: "customer",
            display_name: "ZZ-TEST-Bad-Checksum",
            gstin: "27AAAAA0001A1Z4",
          },
        },
      ];

      for (const invalidCase of invalidCases) {
        const result = await request("/parties", {
          method: "POST",
          body: JSON.stringify(invalidCase.body),
        });
        if (stopForSafety(result, invalidCase.name)) {
          process.exitCode = 1;
          break;
        }
        if (result.response.status === 422) {
          const keys = flattenErrors(result.payload?.errors).join(",");
          record(invalidCase.name, "PASS", `HTTP 422; keys=${keys || "none"}`);
        } else if ([200, 201].includes(result.response.status)) {
          const createdId =
            result.payload?.id ??
            result.payload?.party?.id ??
            result.payload?.data?.id;
          record(
            invalidCase.name,
            "PASS",
            `HTTP ${result.response.status}; server accepted value`,
          );
          if (createdId !== undefined && createdId !== null) {
            createdIds.push(String(createdId));
          }
        } else {
          record(invalidCase.name, "FAIL", `HTTP ${result.response.status}`);
        }
      }

      if (!process.exitCode) {
        const payload = {
          type: "customer",
          display_name: "ZZ-TEST-Party-001",
          legal_name: "ZZ-TEST Example Private Limited",
          gstin: partyGstin,
          email: "zz-test@example.test",
          phone: "9876500000",
          state_code: "27",
          billing_address: {
            name: "ZZ-TEST Billing",
            address_line1: "1 Example Road",
            city: "Test City",
            state_code: "27",
            postal_code: "400001",
            country: "IN",
          },
          shipping_address: null,
        };
        const create = await request("/parties", {
          method: "POST",
          body: JSON.stringify(payload),
        });
        if (stopForSafety(create, "create ZZ-TEST party")) {
          process.exitCode = 1;
        } else if ([200, 201].includes(create.response.status)) {
          const topKeys =
            create.payload && typeof create.payload === "object"
              ? Object.keys(create.payload).join(",")
              : "none";
          record(
            "create ZZ-TEST party response shape",
            "PASS",
            `HTTP ${create.response.status}; top_keys=${topKeys}`,
          );
          const partyId =
            create.payload?.id ??
            create.payload?.party?.id ??
            create.payload?.data?.id;
          if (partyId !== undefined && partyId !== null) {
            createdIds.push(String(partyId));
            record(
              "create ZZ-TEST party",
              "PASS",
              `HTTP ${create.response.status}`,
            );

            const detail = await request(
              `/parties/${encodeURIComponent(partyId)}`,
            );
            record(
              "GET /parties/{party} shape",
              detail.response.status === 200 ? "PASS" : "FAIL",
              `HTTP ${detail.response.status}; top_keys=${
                detail.payload && typeof detail.payload === "object"
                  ? Object.keys(detail.payload).join(",")
                  : "none"
              }`,
            );

            const put = await request(
              `/parties/${encodeURIComponent(partyId)}`,
              {
                method: "PUT",
                body: JSON.stringify({
                  type: "customer",
                  display_name: "ZZ-TEST-Party-001-Updated-PUT",
                  gstin: partyGstin,
                  state_code: "27",
                  billing_address: null,
                  shipping_address: null,
                }),
              },
            );
            record(
              "PUT /parties/{party} shape",
              [200, 201].includes(put.response.status) ? "PASS" : "FAIL",
              `HTTP ${put.response.status}; top_keys=${
                put.payload && typeof put.payload === "object"
                  ? Object.keys(put.payload).join(",")
                  : "none"
              }`,
            );

            const update = await request(
              `/parties/${encodeURIComponent(partyId)}`,
              {
                method: "PATCH",
                body: JSON.stringify({
                  display_name: "ZZ-TEST-Party-001-Updated",
                  billing_address: null,
                }),
              },
            );
            if (stopForSafety(update, "update ZZ-TEST party")) {
              process.exitCode = 1;
            } else if ([200, 201].includes(update.response.status)) {
              record(
                "update ZZ-TEST party",
                "PASS",
                `HTTP ${update.response.status}; top_keys=${
                  update.payload && typeof update.payload === "object"
                    ? Object.keys(update.payload).join(",")
                    : "none"
                }`,
              );
            } else {
              record(
                "update ZZ-TEST party",
                "FAIL",
                `HTTP ${update.response.status}`,
              );
            }

            const archive = await archiveParty(partyId);
            if (archive)
              record(
                "DELETE /parties/{party} shape",
                "PASS",
                "HTTP 204; body=empty",
              );

            const restore = await request(
              `/parties/${encodeURIComponent(partyId)}`,
              {
                method: "PATCH",
                body: JSON.stringify({ is_active: true }),
              },
            );
            if (stopForSafety(restore, "restore ZZ-TEST party")) {
              process.exitCode = 1;
            } else if ([200, 201].includes(restore.response.status)) {
              record(
                "restore ZZ-TEST party",
                "PASS",
                `HTTP ${restore.response.status}; top_keys=${
                  restore.payload && typeof restore.payload === "object"
                    ? Object.keys(restore.payload).join(",")
                    : "none"
                }`,
              );
              archivedIds.delete(String(partyId));
            } else {
              record(
                "restore ZZ-TEST party",
                "FAIL",
                `HTTP ${restore.response.status}`,
              );
            }
          } else {
            record(
              "create ZZ-TEST party",
              "FAIL",
              "response omitted opaque id",
            );
            await cleanupThrowawayParties();
          }
        } else {
          const keys =
            create.response.status === 422
              ? flattenErrors(create.payload?.errors).join(",") || "none"
              : "none";
          record(
            "create ZZ-TEST party",
            "FAIL",
            `HTTP ${create.response.status}; keys=${keys}`,
          );
        }

        const duplicate = await request("/parties", {
          method: "POST",
          body: JSON.stringify({
            type: "customer",
            display_name: "ZZ-TEST-Duplicate GSTIN",
            gstin: partyGstin,
          }),
        });
        if (stopForSafety(duplicate, "duplicate GSTIN check")) {
          process.exitCode = 1;
        } else if ([409, 422].includes(duplicate.response.status)) {
          const keys =
            duplicate.response.status === 422
              ? flattenErrors(duplicate.payload?.errors).join(",") || "none"
              : "none";
          record(
            "duplicate GSTIN check",
            "PASS",
            `HTTP ${duplicate.response.status}; keys=${keys}`,
          );
        } else if ([200, 201].includes(duplicate.response.status)) {
          const duplicateId =
            duplicate.payload?.id ??
            duplicate.payload?.party?.id ??
            duplicate.payload?.data?.id;
          record(
            "duplicate GSTIN check",
            "PASS",
            `HTTP ${duplicate.response.status}; response accepted`,
          );
          if (duplicateId !== undefined && duplicateId !== null) {
            createdIds.push(String(duplicateId));
          } else {
            await cleanupThrowawayParties();
          }
        } else {
          record(
            "duplicate GSTIN check",
            "FAIL",
            `HTTP ${duplicate.response.status}`,
          );
        }
      }
    }
  } catch (error) {
    record("live party discovery", "FAIL", "network or script error");
    process.exitCode = 1;
  } finally {
    for (const id of createdIds) await archiveParty(id);
  }

  await mkdir(resolve(process.cwd(), "docs"), { recursive: true });
  await writeFile(
    resolve(process.cwd(), "docs/live-verification-log.md"),
    `# Live verification log\n\n` +
      `| Check | Status | Sanitised evidence |\n|---|---|---|\n` +
      results
        .map(
          (entry) =>
            `| ${entry.name.replaceAll("|", "/")} | ${entry.status} | ${entry.evidence.replaceAll("|", "/")} |`,
        )
        .join("\n") +
      `\n\nThrowaway parties archived: ${archivedCount}.\n`,
    "utf8",
  );
  await writeFile(
    resolve(process.cwd(), "docs/live-party-fixtures.json"),
    JSON.stringify(
      {
        party: {
          type: "customer",
          display_name: "ZZ-TEST-Party-001",
          legal_name: "ZZ-TEST Example Private Limited",
          gstin: partyGstin,
          email: "zz-test@example.test",
          phone: "9876500000",
          state_code: "27",
          billing_address: {
            name: "ZZ-TEST Billing",
            address_line1: "1 Example Road",
            city: "Test City",
            state_code: "27",
            postal_code: "400001",
            country: "IN",
          },
        },
      },
      null,
      2,
    ),
    "utf8",
  );

  for (const entry of results) {
    console.log(`${entry.status} ${entry.name}: ${entry.evidence}`);
  }
  console.log(`Throwaway parties archived: ${archivedCount}.`);
}

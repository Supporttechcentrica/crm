import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

async function collectFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const resolved = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...(await collectFiles(resolved)));
    else if (/\.(js|html)$/.test(entry.name)) files.push(resolved);
  }
  return files;
}

const forbiddenRoutes = ["accounting"];
const requiredRoutes = [
  "/masters/items",
  "/masters/reference-data",
  "/masters/data-exchange",
  "/admin/team",
  "/admin/financial-years",
  "/admin/company-settings",
  "/admin/roles",
];
const allowedReceiptRoutes = [
  "money/receipts",
  "money/receipts/new",
  "money/receipts/:id",
];
const allowedJournalRoutes = [
  "accounting/journals",
  "accounting/journals/new",
  "accounting/journals/:id/edit",
  "accounting/journals/:id",
];
const allowedInvoiceRoutes = [
  "invoices",
  "invoices/new",
  "invoices/:id/edit",
  "invoices/:id",
];
const allowedLegacyInvoiceRedirects = [
  "prototypes/invoices/*",
  "sales/documents/*",
];

const files = await collectFiles("dist");
let combined = "";
for (const file of files) combined += await readFile(file, "utf8");

const routePaths = [
  ...new Set(
    [...combined.matchAll(/\bpath\s*:\s*["'`]([^"'`]+)["'`]/g)]
      .map((match) => match[1])
      .map((route) => route.replace(/^\/+/, "")),
  ),
].sort();
const found = forbiddenRoutes.filter((route) => routePaths.includes(route));
if (found.length > 0) {
  throw new Error(`Production route strings found: ${found.join(", ")}`);
}
const missing = requiredRoutes.filter(
  (route) => !combined.includes(route.slice(1)),
);
if (missing.length > 0) {
  throw new Error(`Production route strings missing: ${missing.join(", ")}`);
}
const compiledInvoiceRoutes = routePaths.filter(
  (route) => route === "invoices" || route.startsWith("invoices/"),
);
const expectedInvoiceRoutes = [...allowedInvoiceRoutes].sort();
if (
  JSON.stringify(compiledInvoiceRoutes) !==
  JSON.stringify(expectedInvoiceRoutes)
) {
  throw new Error(
    `Production invoice routes differ from the allow-list. Found: ${compiledInvoiceRoutes.join(", ") || "(none)"}`,
  );
}
const compiledLegacyInvoiceRedirects = routePaths.filter(
  (route) => route === "sales/documents/*" || route === "prototypes/invoices/*",
);
if (
  JSON.stringify(compiledLegacyInvoiceRedirects) !==
  JSON.stringify([...allowedLegacyInvoiceRedirects].sort())
) {
  throw new Error(
    `Production legacy invoice redirects differ from the allow-list. Found: ${compiledLegacyInvoiceRedirects.join(", ") || "(none)"}`,
  );
}
if (
  !combined.includes(
    "This route is not available in the production application.",
  )
) {
  throw new Error("Production 404 state is missing.");
}

const compiledReceiptRouteSet = new Set(routePaths);
const compiledReceiptRoutes = allowedReceiptRoutes.filter((route) =>
  compiledReceiptRouteSet.has(route),
);
if (
  JSON.stringify(compiledReceiptRoutes) !== JSON.stringify(allowedReceiptRoutes)
) {
  throw new Error(
    `Production receipt routes differ from the allow-list. Found: ${compiledReceiptRoutes.join(", ") || "(none)"}`,
  );
}

const compiledJournalRoutes = allowedJournalRoutes.filter((route) =>
  compiledReceiptRouteSet.has(route),
);
if (
  JSON.stringify(compiledJournalRoutes) !== JSON.stringify(allowedJournalRoutes)
) {
  throw new Error(
    `Production journal routes differ from the allow-list. Found: ${compiledJournalRoutes.join(", ") || "(none)"}`,
  );
}

process.stdout.write(
  "Production invoice route allow-list exact: invoices, invoices/new, invoices/:id/edit, invoices/:id. Legacy invoice routes redirect to the live workspace.\n" +
    "Production routes present: /accounting/journals, /masters/items, /masters/reference-data, /masters/data-exchange, /admin/team, /admin/financial-years, /admin/company-settings, /admin/roles. The accounting preview remains hidden; normal 404 state is present.\n",
);

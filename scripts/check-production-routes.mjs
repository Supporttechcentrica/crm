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

const forbiddenRoutes = ["/accounting"];
const requiredRoutes = [
  "/masters/items",
  "/masters/reference-data",
  "/masters/data-exchange",
  "/admin/team",
  "/admin/roles",
];
const allowedSalesRoutes = [
  "sales/documents",
  "sales/documents/new",
  "sales/documents/:id/edit",
  "sales/documents/:id",
];

const files = await collectFiles("dist");
let combined = "";
for (const file of files) combined += await readFile(file, "utf8");

const found = forbiddenRoutes.filter((route) => combined.includes(route));
if (found.length > 0) {
  throw new Error(`Production route strings found: ${found.join(", ")}`);
}
const missing = requiredRoutes.filter(
  (route) => !combined.includes(route.slice(1)),
);
if (missing.length > 0) {
  throw new Error(`Production route strings missing: ${missing.join(", ")}`);
}
const compiledSalesRoutes = [
  ...new Set(
    [...combined.matchAll(/\bpath\s*:\s*["'`]([^"'`]+)["'`]/g)]
      .map((match) => match[1])
      .filter(
        (route) => route.startsWith("sales/") || route.startsWith("/sales/"),
      )
      .map((route) => route.replace(/^\/+/, "")),
  ),
].sort();
const expectedSalesRoutes = [...allowedSalesRoutes].sort();
if (
  JSON.stringify(compiledSalesRoutes) !== JSON.stringify(expectedSalesRoutes)
) {
  throw new Error(
    `Production sales routes differ from the allow-list. Found: ${compiledSalesRoutes.join(", ") || "(none)"}`,
  );
}
if (
  !combined.includes(
    "This route is not available in the production application.",
  )
) {
  throw new Error("Production 404 state is missing.");
}

process.stdout.write(
  "Production sales route allow-list exact: sales/documents, sales/documents/new, sales/documents/:id/edit, sales/documents/:id. Accounting and other unfinished routes are absent.\n" +
    "Production routes present: /masters/items, /masters/reference-data, /masters/data-exchange, /admin/team, /admin/roles. Normal 404 state is present.\n",
);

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
  "/sales/documents",
  "/masters/items",
  "/masters/reference-data",
  "/masters/data-exchange",
  "/admin/team",
  "/admin/roles",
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
if (
  !combined.includes(
    "This route is not available in the production application.",
  )
) {
  throw new Error("Production 404 state is missing.");
}

process.stdout.write(
  "Production routes present: /masters/items, /masters/reference-data, /masters/data-exchange, /admin/team, /admin/roles. Unfinished routes are absent; normal 404 state is present.\n",
);

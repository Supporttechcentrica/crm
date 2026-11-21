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

const forbiddenRoutes = [
  "/masters/items",
  "/masters/reference-data",
  "/masters/data-exchange",
  "/admin/team",
  "/admin/roles",
  "/accounting",
];

const files = await collectFiles("dist");
let combined = "";
for (const file of files) combined += await readFile(file, "utf8");

const found = forbiddenRoutes.filter((route) => combined.includes(route));
if (found.length > 0) {
  throw new Error(`Production route strings found: ${found.join(", ")}`);
}

process.stdout.write(
  "Production route scan OK; non-Party preview routes are absent.\n",
);

import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

async function collectFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const resolved = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...(await collectFiles(resolved)));
    else if (/\.(js|css|html)$/.test(entry.name)) files.push(resolved);
  }
  return files;
}

const files = await collectFiles("dist");
const forbidden = [
  "Acme Retail",
  "ZZ-TEST",
  "partyMockDataSource",
  "partyFixtures",
  "SAMPLE-R-",
  "SAMPLE-R-DRAFT",
  "sample-receipt-invoice",
  "fake-party",
];

for (const file of files) {
  const content = await readFile(file, "utf8");
  const found = forbidden.filter((sentinel) => content.includes(sentinel));
  if (found.length > 0) {
    throw new Error(
      `Production fixture data found in ${file}: ${found.join(", ")}`,
    );
  }
}

process.stdout.write("Production fixture scan OK.\n");

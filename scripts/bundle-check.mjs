import { readdir, readFile } from "node:fs/promises";
import { gzipSync } from "node:zlib";
import { join, relative, sep } from "node:path";

const KB = 1024;
const limits = { initial: 200 * KB, largestChunk: 300 * KB };
const distDir = join(process.cwd(), "dist");
const assetExtensions = new Set([".js", ".css"]);
const assets = [];

async function collectAssets(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const absolute = join(directory, entry.name);
    if (entry.isDirectory()) {
      await collectAssets(absolute);
    } else if (
      assetExtensions.has(entry.name.slice(entry.name.lastIndexOf(".")))
    ) {
      assets.push(absolute);
    }
  }
}

await collectAssets(distDir);

if (assets.length === 0) {
  throw new Error("No JavaScript or CSS assets were found in dist.");
}

const html = await readFile(join(distDir, "index.html"), "utf8");
const initialFiles = new Set(
  [...html.matchAll(/(?:src|href)="\/([^"]+\.(?:js|css))"/g)].map(
    ([, file]) => file,
  ),
);
const assetSizes = await Promise.all(
  assets.map(async (file) => {
    const name = relative(distDir, file).split(sep).join("/");
    const size = gzipSync(await readFile(file)).byteLength;
    return [name, size];
  }),
);
const sizesByName = new Map(assetSizes);

for (const file of initialFiles) {
  if (!sizesByName.has(file)) {
    throw new Error(
      `Initial asset referenced by dist/index.html was not found: ${file}`,
    );
  }
}

const initial = [...initialFiles].reduce(
  (total, file) => total + sizesByName.get(file),
  0,
);
const lazyChunks = assetSizes
  .filter(([file]) => file.endsWith(".js") && !initialFiles.has(file))
  .sort((a, b) => b[1] - a[1]);
const [largestName, largest] = lazyChunks[0] ?? ["none", 0];
const total = assetSizes.reduce((sum, [, size]) => sum + size, 0);
const fmt = (bytes) => `${(bytes / KB).toFixed(1)} KiB`;

console.log(
  `Initial load ${fmt(initial)} (limit ${fmt(limits.initial)}), largest lazy chunk ${largestName} ${fmt(largest)} (limit ${fmt(limits.largestChunk)}), total ${fmt(total)} (info only)`,
);

if (initial > limits.initial) {
  throw new Error(
    `Initial load ${fmt(initial)} exceeds ${fmt(limits.initial)}`,
  );
}
if (largest > limits.largestChunk) {
  throw new Error(
    `Chunk ${largestName} ${fmt(largest)} exceeds ${fmt(limits.largestChunk)}`,
  );
}

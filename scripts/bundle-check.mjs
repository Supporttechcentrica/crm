import { readdir, readFile } from "node:fs/promises";
import { gzipSync } from "node:zlib";
import { join, relative } from "node:path";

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

const totalGzipBytes = await assets.reduce(async (total, file) => {
  const accumulated = await total;
  return accumulated + gzipSync(await readFile(file)).byteLength;
}, Promise.resolve(0));
const assetNames = assets.map((file) => relative(distDir, file));

if (totalGzipBytes > 500 * 1024) {
  throw new Error(
    `Gzipped JS/CSS bundle exceeded threshold: ${totalGzipBytes} bytes > 512000 bytes`,
  );
}

console.log(
  `Gzipped JS/CSS bundle OK: ${totalGzipBytes} bytes across ${assetNames.length} assets (${assetNames.join(", ")})`,
);

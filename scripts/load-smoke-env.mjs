import { readFileSync } from "node:fs";
import { resolve } from "node:path";

export function loadSmokeEnvironment() {
  let fileEnvironment = {};
  try {
    const content = readFileSync(resolve(process.cwd(), ".env.local"), "utf8");
    for (const rawLine of content.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith("#")) continue;

      let match = /^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/.exec(line);
      if (match) {
        fileEnvironment[match[1]] = match[2].replace(/^(['"])(.*)\1$/, "$2");
        continue;
      }

      match = /^\$env:([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(['"])(.*)\2$/.exec(line);
      if (match) fileEnvironment[match[1]] = match[3];
    }
  } catch (error) {
    if (error?.code !== "ENOENT") throw error;
  }

  return { ...fileEnvironment, ...process.env };
}

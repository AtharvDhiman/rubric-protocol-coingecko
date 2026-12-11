import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

const root = ".next/server";
const files = await readdir(root, { recursive: true, withFileTypes: true });
const traces = files.filter(file => file.isFile() && file.name.endsWith(".nft.json"));
const chunks = files.filter(file => file.isFile() && file.name.endsWith(".js"));
const nativePath = /(?:bigint[-_]buffer[\\/]dist[\\/]node\.js|bigint_buffer\.node)/;
// Cover both file-traced native dependencies and a loader inlined by Turbopack.
const tracesNative = (await Promise.all(traces.map(async file => {
  const trace = JSON.parse(await readFile(path.join(file.parentPath, file.name), "utf8"));
  return trace.files.some(item => nativePath.test(item));
}))).some(Boolean);
const bundlesLoader = (await Promise.all(chunks.map(async file => {
  const chunk = await readFile(path.join(file.parentPath, file.name), "utf8");
  return /bigint: Failed to load bindings|bigint_buffer\.node/.test(chunk);
}))).some(Boolean);

if (!traces.length || !chunks.length || tracesNative || bundlesLoader) {
  throw new Error("Cannot verify that the Next.js build omits the native bigint-buffer loader.");
}
console.log("[bigint-bundle]", JSON.stringify({ platform: process.platform, arch: process.arch, traces: traces.length, nativeLoader: false }));

import { Buffer } from "node:buffer";
import type { IncomingMessage, ServerResponse } from "node:http";
import { env } from "node:process";

const defaultBackendOrigin = "https://recreate-veal-bullish.ngrok-free.dev";

export default async function handler(
  request: IncomingMessage,
  response: ServerResponse,
): Promise<void> {
  if (request.method !== "GET" && request.method !== "HEAD") {
    response.statusCode = 405;
    response.setHeader("Allow", "GET, HEAD");
    response.end("Method not allowed.");
    return;
  }

  const requestUrl = new URL(request.url ?? "/", "http://localhost");
  const requestedPath = requestUrl.searchParams.get("path");
  let pathSegments: string[];
  try {
    if (!requestedPath) throw new Error("Missing image path");
    pathSegments = requestedPath.split("/").map(decodeURIComponent);
  } catch {
    response.statusCode = 400;
    response.end("Invalid image path.");
    return;
  }

  if (
    pathSegments.length === 0 ||
    pathSegments.some(
      (segment) =>
        !segment ||
        segment === "." ||
        segment === ".." ||
        [...segment].some(
          (character) =>
            character === "\\" ||
            character === "/" ||
            character.charCodeAt(0) < 32,
        ),
    )
  ) {
    response.statusCode = 400;
    response.end("Invalid image path.");
    return;
  }

  const configuredApiUrl = env.VITE_API_BASE_URL;
  let backendOrigin = defaultBackendOrigin;
  if (configuredApiUrl && /^https:\/\//i.test(configuredApiUrl)) {
    backendOrigin = new URL(configuredApiUrl).origin;
  }

  const upstreamUrl = new URL(
    `/storage/${pathSegments.map(encodeURIComponent).join("/")}`,
    backendOrigin,
  );
  const upstreamQuery = new URLSearchParams(requestUrl.searchParams);
  upstreamQuery.delete("path");
  upstreamUrl.search = upstreamQuery.toString();

  try {
    const upstream = await fetch(upstreamUrl, {
      method: request.method,
      headers: {
        Accept: "image/*",
        "ngrok-skip-browser-warning": "true",
      },
    });
    const contentType = upstream.headers.get("content-type") ?? "";
    if (!upstream.ok || !contentType.toLowerCase().startsWith("image/")) {
      response.statusCode = upstream.ok ? 502 : upstream.status;
      response.setHeader("Content-Type", "text/plain; charset=utf-8");
      response.setHeader("Cache-Control", "no-store");
      response.end("The image could not be loaded from the backend.");
      return;
    }

    response.statusCode = upstream.status;
    response.setHeader("Content-Type", contentType);
    response.setHeader("Cache-Control", "no-store");
    const contentLength = upstream.headers.get("content-length");
    if (contentLength) response.setHeader("Content-Length", contentLength);
    response.end(
      request.method === "HEAD"
        ? undefined
        : Buffer.from(await upstream.arrayBuffer()),
    );
  } catch (error) {
    console.error("Vercel image proxy request failed.", error);
    response.statusCode = 502;
    response.setHeader("Content-Type", "text/plain; charset=utf-8");
    response.setHeader("Cache-Control", "no-store");
    response.end("The image proxy could not reach the backend.");
  }
}

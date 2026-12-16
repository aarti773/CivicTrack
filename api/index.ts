import type { IncomingMessage, ServerResponse } from "node:http";
import { app } from "../server/app.js";
import { connectDatabase } from "../server/database.js";
import { configuration } from "../server/config.js";

let pending: Promise<void> | undefined;
export default async function handler(
  req: IncomingMessage,
  res: ServerResponse,
) {
  try {
    pending ??= connectDatabase(configuration(process.env).MONGODB_URI);
    await pending;
  } catch {
    pending = undefined;
    res.writeHead(503, {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    });
    res.end(JSON.stringify({ error: "Service unavailable" }));
    return;
  }
  // Vercel appends the :path* rewrite capture to the original query.
  if (req.url?.includes("?")) {
    const start = req.url.indexOf("?");
    const route = req.url.slice(0, start);
    const params = new URLSearchParams(req.url.slice(start + 1));
    if (params.has("path")) {
      params.delete("path");
      req.url = params.size ? route + "?" + params.toString() : route;
    }
  }
  app(req, res);
}

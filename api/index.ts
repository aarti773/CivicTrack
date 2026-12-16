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
  app(req, res);
}

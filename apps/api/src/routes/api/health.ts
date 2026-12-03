import type { VercelRequest, VercelResponse } from "@vercel/node";

/**
 * Vercel Node.js Function health endpoint.
 * Node.js is the default Functions runtime; this handler intentionally does not
 * opt into the Edge Runtime.
 */
export default function handler(_req: VercelRequest, res: VercelResponse) {
  res.setHeader("Cache-Control", "no-store");
  return res.status(200).json({
    ok: true,
    service: "game9k-api",
    runtime: "nodejs",
    node: process.versions.node
  });
}

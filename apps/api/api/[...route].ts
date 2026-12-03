import type { VercelRequest, VercelResponse } from "@vercel/node";
import health from "../src/routes/api/health";
import adminAudit from "../src/routes/api/admin/worker/audit";
import adminRequeue from "../src/routes/api/admin/worker/versions/[versionId]/requeue";
import adminRetry from "../src/routes/api/admin/worker/versions/[versionId]/retry";
import battleClose from "../src/routes/api/arena/battles/[battleId]/close";
import battleSessions from "../src/routes/api/arena/battles/[battleId]/sessions";
import battles from "../src/routes/api/arena/battles";
import leaderboard from "../src/routes/api/arena/games/[gameId]/leaderboard";
import arenaPhase from "../src/routes/api/arena/sessions/[sessionId]/phase";
import arenaVote from "../src/routes/api/arena/sessions/[sessionId]/vote";
import enroll from "../src/routes/api/learning-paths/[pathId]/enroll";
import loyalty from "../src/routes/api/loyalty/me";
import playEnd from "../src/routes/api/play/sessions/[sessionId]/end";
import playHeartbeat from "../src/routes/api/play/sessions/[sessionId]/heartbeat";
import playStart from "../src/routes/api/play/sessions";

type RouteHandler = (req: VercelRequest, res: VercelResponse) => unknown;
const handlers: Record<string, RouteHandler> = {
  "GET /health": health, "GET /loyalty/me": loyalty,
  "POST /play/sessions": playStart,
  "GET /admin/worker/audit": adminAudit,
  "GET /arena/battles": battles, "POST /arena/battles": battles
};

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const raw = req.query.route;
  const parts = (Array.isArray(raw) ? raw : typeof raw === "string" ? [raw] : []).filter(Boolean);
  const path = "/" + parts.join("/");
  const method = (req.method || "GET").toUpperCase();
  let selected: RouteHandler | undefined = handlers[method + " " + path];
  const params: Record<string, string> = {};
  const match = (pattern: RegExp, names: string[], route: RouteHandler) => {
    const found = path.match(pattern);
    if (!found) return false;
    try { names.forEach((name, index) => { params[name] = decodeURIComponent(found[index + 1]); }); }
    catch { return false; }
    selected = route;
    return true;
  };

  if (!selected) match(/^\/admin\/worker\/versions\/([^/]+)\/requeue$/, ["versionId"], adminRequeue);
  if (!selected) match(/^\/admin\/worker\/versions\/([^/]+)\/retry$/, ["versionId"], adminRetry);
  if (!selected) match(/^\/arena\/battles\/([^/]+)\/close$/, ["battleId"], battleClose);
  if (!selected) match(/^\/arena\/battles\/([^/]+)\/sessions$/, ["battleId"], battleSessions);
  if (!selected) match(/^\/arena\/games\/([^/]+)\/leaderboard$/, ["gameId"], leaderboard);
  if (!selected) match(/^\/arena\/sessions\/([^/]+)\/phase$/, ["sessionId"], arenaPhase);
  if (!selected) match(/^\/arena\/sessions\/([^/]+)\/vote$/, ["sessionId"], arenaVote);
  if (!selected) match(/^\/learning-paths\/([^/]+)\/enroll$/, ["pathId"], enroll);
  if (!selected) match(/^\/play\/sessions\/([^/]+)\/end$/, ["sessionId"], playEnd);
  if (!selected) match(/^\/play\/sessions\/([^/]+)\/heartbeat$/, ["sessionId"], playHeartbeat);

  if (!selected) {
    res.setHeader("Cache-Control", "no-store");
    return res.status(404).json({ error: "API route not found." });
  }
  req.query = { ...req.query, ...params };
  return selected(req, res);
}

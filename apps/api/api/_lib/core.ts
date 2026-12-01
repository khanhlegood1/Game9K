import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import type { VercelRequest, VercelResponse } from "@vercel/node";

export function reply(res: VercelResponse, status: number, body: unknown) {
  res.setHeader("Cache-Control", "no-store");
  return res.status(status).json(body);
}
export function param(req: VercelRequest, name: string) {
  const value = req.query[name];
  return typeof value === "string" ? value : null;
}
export function uuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}
export function validWebOrigin(req: VercelRequest) {
  const expected = process.env.GAME9K_WEB_ORIGIN || (process.env.NODE_ENV !== "production" ? "http://localhost:3000" : "");
  return typeof req.headers.origin === "string" && !!expected && req.headers.origin === expected;
}
export function body<T>(req: VercelRequest): T | null {
  if (typeof req.body === "string") { try { return JSON.parse(req.body) as T; } catch { return null; } }
  return req.body && typeof req.body === "object" ? req.body as T : null;
}
function cookies(req: VercelRequest) {
  const raw = req.headers.cookie;
  if (typeof raw !== "string") return [];
  return raw.split(";").flatMap((item) => {
    const i = item.indexOf("=");
    return i > 0 ? [{ name: item.slice(0, i).trim(), value: item.slice(i + 1).trim() }] : [];
  });
}
function env(name: string) {
  const value = process.env[name];
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return value;
}
export async function currentUser(req: VercelRequest) {
  const client = createServerClient(env("NEXT_PUBLIC_SUPABASE_URL"), env("NEXT_PUBLIC_SUPABASE_ANON_KEY"), {
    cookies: { getAll: () => cookies(req), setAll: () => undefined }
  });
  const { data, error } = await client.auth.getUser();
  return error ? null : data.user;
}
export function admin() {
  return createClient(env("NEXT_PUBLIC_SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), {
    auth: { autoRefreshToken: false, persistSession: false }
  });
}

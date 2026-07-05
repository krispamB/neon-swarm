import type { Config, Context } from "@netlify/functions";
import { createClient } from "@libsql/client/web";

// Netlify runs this as a stateless serverless function, so there is no local
// SQLite fallback like the Bun dev server has — a Turso database is required.
const TOP_N = 10;
const SCHEMA = `CREATE TABLE IF NOT EXISTS scores (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  score INTEGER NOT NULL,
  wave INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
)`;

interface ScoreRow {
  id: number;
  name: string;
  score: number;
  wave: number;
}

const url = process.env.TURSO_DATABASE_URL;
const authToken = process.env.TURSO_AUTH_TOKEN;
const db = url ? createClient({ url, authToken }) : null;
const ready = db?.execute(SCHEMA);

async function top(): Promise<ScoreRow[]> {
  await ready;
  const rs = await db!.execute({
    sql: "SELECT id, name, score, wave FROM scores ORDER BY score DESC, id ASC LIMIT ?",
    args: [TOP_N],
  });
  return rs.rows.map((r) => ({
    id: Number(r.id),
    name: String(r.name),
    score: Number(r.score),
    wave: Number(r.wave),
  }));
}

export default async (req: Request, _context: Context) => {
  if (!db) {
    console.error("TURSO_DATABASE_URL not set — leaderboard is unavailable");
    return Response.json({ error: "leaderboard not configured" }, { status: 503 });
  }

  if (req.method === "GET") {
    try {
      return Response.json({ scores: await top() });
    } catch (err) {
      console.error("GET /api/scores failed:", err);
      return Response.json({ error: "leaderboard unavailable" }, { status: 500 });
    }
  }

  if (req.method === "POST") {
    try {
      const body = (await req.json()) as { name?: unknown; score?: unknown; wave?: unknown };
      const name = String(body.name ?? "")
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, "")
        .slice(0, 3);
      const score = Math.floor(Number(body.score));
      const wave = Math.max(0, Math.floor(Number(body.wave)) || 0);
      if (name.length === 0 || !Number.isFinite(score) || score <= 0 || score > 99_999_999) {
        return Response.json({ error: "invalid score submission" }, { status: 400 });
      }
      const rs = await db.execute({
        sql: "INSERT INTO scores (name, score, wave) VALUES (?, ?, ?)",
        args: [name, score, wave],
      });
      const id = Number(rs.lastInsertRowid);
      const scores = await top();
      const idx = scores.findIndex((s) => s.id === id);
      return Response.json({ id, rank: idx === -1 ? null : idx + 1, scores });
    } catch (err) {
      console.error("POST /api/scores failed:", err);
      return Response.json({ error: "leaderboard unavailable" }, { status: 500 });
    }
  }

  return Response.json({ error: "method not allowed" }, { status: 405 });
};

export const config: Config = {
  path: "/api/scores",
};

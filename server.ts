import { accountHandler } from "./accounts";
import index from "./index.html";
import { createClient } from "@libsql/client";
import { Database } from "bun:sqlite";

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

interface ScoreStore {
  top(): Promise<ScoreRow[]>;
  add(name: string, score: number, wave: number): Promise<number>;
}

function tursoStore(url: string, authToken: string | undefined): ScoreStore {
  const db = createClient({ url, authToken });
  const ready = db.execute(SCHEMA);
  return {
    async top() {
      await ready;
      const rs = await db.execute({
        sql: "SELECT id, name, score, wave FROM scores ORDER BY score DESC, id ASC LIMIT ?",
        args: [TOP_N],
      });
      return rs.rows.map((r) => ({
        id: Number(r.id),
        name: String(r.name),
        score: Number(r.score),
        wave: Number(r.wave),
      }));
    },
    async add(name, score, wave) {
      await ready;
      const rs = await db.execute({
        sql: "INSERT INTO scores (name, score, wave) VALUES (?, ?, ?)",
        args: [name, score, wave],
      });
      return Number(rs.lastInsertRowid);
    },
  };
}

// Keeps the game fully playable before Turso is configured — scores land in a
// local SQLite file with the identical schema instead.
function localStore(path: string): ScoreStore {
  const db = new Database(path);
  db.run(SCHEMA);
  return {
    async top() {
      return db
        .query("SELECT id, name, score, wave FROM scores ORDER BY score DESC, id ASC LIMIT ?")
        .all(TOP_N) as ScoreRow[];
    },
    async add(name, score, wave) {
      const r = db.run("INSERT INTO scores (name, score, wave) VALUES (?, ?, ?)", [name, score, wave]);
      return Number(r.lastInsertRowid);
    },
  };
}

const tursoUrl = process.env.TURSO_DATABASE_URL;
if (!tursoUrl) {
  console.warn("⚠ TURSO_DATABASE_URL not set — high scores go to local scores.local.db (see .env.example)");
}
const store = tursoUrl ? tursoStore(tursoUrl, process.env.TURSO_AUTH_TOKEN) : localStore("scores.local.db");

const server = Bun.serve({
  port: Number(process.env.PORT ?? 3210),
  routes: {
    "/api/account": accountHandler(createClient({url:tursoUrl || "file:scores.local.db",authToken:process.env.TURSO_AUTH_TOKEN})),
    "/": index,
    "/api/scores": {
      async GET() {
        try {
          return Response.json({ scores: await store.top() });
        } catch (err) {
          console.error("GET /api/scores failed:", err);
          return Response.json({ error: "leaderboard unavailable" }, { status: 500 });
        }
      },
      async POST(req) {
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
          const id = await store.add(name, score, wave);
          const scores = await store.top();
          const idx = scores.findIndex((s) => s.id === id);
          return Response.json({ id, rank: idx === -1 ? null : idx + 1, scores });
        } catch (err) {
          console.error("POST /api/scores failed:", err);
          return Response.json({ error: "leaderboard unavailable" }, { status: 500 });
        }
      },
    },
  },
  development: process.env.NODE_ENV !== "production",
});

console.log(`⚡ NEON SWARM ready at ${server.url}`);

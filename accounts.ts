import { randomBytes, createHash, scrypt, timingSafeEqual } from "node:crypto";
import type { Client } from "@libsql/client";
import { merge, progress } from "./src/progress";

const lifetime = 30 * 86400;
const digest = (value: string) => createHash("sha256").update(value).digest("hex");

function derive(password: string, salt: string) {
  return new Promise<Buffer>((resolve, reject) => {
    scrypt(password, salt, 64, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 }, (err, key) =>
      err ? reject(err) : resolve(key),
    );
  });
}

export function accountHandler(db: Client) {
  let ready: Promise<unknown> | undefined;
  return async function handle(req: Request) {
    const secure = new URL(req.url).protocol === "https:";
    const token = req.headers.get("cookie")?.match(/(?:^|;\s*)pilot=([a-f0-9]{64})(?:;|$)/)?.[1];
    const headers = new Headers({ "Cache-Control": "private, no-store" });
    const reply = (data: object, status = 200) => Response.json(data, { status, headers });
    const error = (message: string, status = 400) => reply({ error: message }, status);
    function cookie(value: string) {
      headers.set(
        "Set-Cookie",
        "pilot=" +
          value +
          "; HttpOnly; Path=/; SameSite=Strict; Max-Age=" +
          (value ? lifetime : 0) +
          (secure ? "; Secure" : ""),
      );
    }
    if (req.method !== "GET" && req.method !== "POST") return error("Unsupported method", 405);
    if (
      req.method === "POST" &&
      (req.headers.get("x-neon-client") !== "game" || req.headers.get("sec-fetch-site") === "cross-site")
    )
      return error("Invalid request", 403);
    try {
      ready ??= db
        .batch(
          [
            "CREATE TABLE IF NOT EXISTS pilots (name TEXT PRIMARY KEY,salt TEXT NOT NULL,hash TEXT NOT NULL,save TEXT NOT NULL DEFAULT '{}')",
            "CREATE TABLE IF NOT EXISTS sessions (id TEXT PRIMARY KEY,pilot TEXT NOT NULL REFERENCES pilots(name),expires INTEGER NOT NULL)",
            "CREATE TABLE IF NOT EXISTS login_limits (bucket TEXT PRIMARY KEY,attempts INTEGER NOT NULL,expires INTEGER NOT NULL)",
          ],
          "write",
        )
        .catch((err) => {
          ready = undefined;
          throw err;
        });
      await ready;
      const now = Math.floor(Date.now() / 1000);
      const query = async (sql: string, ...args: (string | number)[]) =>
        (await db.execute({ sql, args })).rows[0];
      const session = async () =>
        token
          ? query(
              "SELECT name,save FROM pilots JOIN sessions ON name=pilot WHERE id=? AND expires>?",
              digest(token),
              now,
            )
          : undefined;
      if (req.method === "GET") {
        const user = await session();
        return reply(
          user ? { name: user.name, save: progress(JSON.parse(String(user.save))) } : { name: null },
        );
      }
      if (Number(req.headers.get("content-length")) > 4096) return error("Request too large", 413);
      const body = await req.json().catch(() => null);
      if (!body || typeof body !== "object") return error("Invalid request");
      if (body.action === "logout") {
        if (token) await query("DELETE FROM sessions WHERE id=?", digest(token));
        cookie("");
        return reply({ name: null });
      }
      if (body.action === "save") {
        // Compare and retry so two devices can never undo one another's progress.
        for (let attempt = 0; attempt < 5; attempt++) {
          const user = await session();
          if (!user || user.name !== body.name) return error("Sign in again to sync", 401);
          const save = merge(progress(JSON.parse(String(user.save))), progress(body.save));
          const updated = await query(
            "UPDATE pilots SET save=? WHERE name=? AND save=? RETURNING name",
            JSON.stringify(save),
            String(user.name),
            String(user.save),
          );
          if (updated) return reply({ name: user.name, save });
        }
        return error("Save busy. Try again.", 409);
      }
      const { action, password } = body;
      if (action !== "register" && action !== "login") return error("Invalid action");
      const name = typeof body.name === "string" ? body.name.trim().toLowerCase() : "";
      if (!/^[a-z0-9_-]{3,20}$/.test(name))
        return error("Use 3–20 letters, numbers, underscores or hyphens.");
      if (typeof password !== "string" || password.length < 10 || password.length > 128)
        return error("Use a password of 10–128 characters.");
      const limit = await query(
        `INSERT INTO login_limits VALUES (?,1,?)
        ON CONFLICT(bucket) DO UPDATE SET attempts=CASE WHEN expires<=? THEN 1 ELSE attempts+1 END,
        expires=CASE WHEN expires<=? THEN excluded.expires ELSE expires END RETURNING attempts`,
        name,
        now + 300,
        now,
        now,
      );
      if (Number(limit?.attempts) > 12) return error("Too many attempts. Try again in five minutes.", 429);
      const user = await query("SELECT salt,hash,save FROM pilots WHERE name=?", name);
      const salt = String(user?.salt ?? randomBytes(16).toString("hex"));
      const key = await derive(password, salt);
      if (action === "register") {
        const created = await query(
          "INSERT INTO pilots(name,salt,hash) VALUES(?,?,?) ON CONFLICT(name) DO NOTHING RETURNING name",
          name,
          salt,
          key.toString("hex"),
        );
        if (!created) return error("That pilot name is taken.", 409);
      } else if (!user || !timingSafeEqual(key, Buffer.from(String(user.hash), "hex"))) {
        return error("Incorrect pilot name or password.", 401);
      }
      const secret = randomBytes(32).toString("hex");
      await db.batch(
        [
          { sql: "DELETE FROM login_limits WHERE expires<=? OR bucket=?", args: [now, name] },
          { sql: "DELETE FROM sessions WHERE expires<=? OR id=?", args: [now, digest(token ?? "")] },
          { sql: "INSERT INTO sessions VALUES(?,?,?)", args: [digest(secret), name, now + lifetime] },
        ],
        "write",
      );
      cookie(secret);
      return reply({ name, save: progress(JSON.parse(String(user?.save ?? "{}"))) });
    } catch {
      return error("Pilot service unavailable. Try again later.", 503);
    }
  };
}

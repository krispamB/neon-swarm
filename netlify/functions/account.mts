import { createClient } from "@libsql/client/web";
import { accountHandler } from "../../accounts";
const url = process.env.TURSO_DATABASE_URL;
const handle = url ? accountHandler(createClient({ url, authToken: process.env.TURSO_AUTH_TOKEN })) : null;
export default async (req: Request) =>
  handle
    ? handle(req)
    : Response.json({ error: "Account storage is unavailable. Guest saves still work." }, { status: 503 });
export const config = { path: "/api/account" };

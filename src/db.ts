/** Server only: uses the service role key. */
export function isDbConfigured(): boolean {
  return Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY);
}

export async function db<T>(path: string, body?: unknown): Promise<T> {
  const { SUPABASE_URL: url, SUPABASE_SERVICE_ROLE_KEY: key } = process.env;
  if (!url || !key) throw new Error("Database not configured");
  const res = await fetch(`${url}/rest/v1/${path}`, {
    method: body ? "POST" : "GET",
    headers: { apikey: key, authorization: `Bearer ${key}`, "content-type": "application/json", prefer: "return=representation" },
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Database error ${res.status}`);
  return res.json();
}

export async function allow(req: Request, name: string, perIp: number, global: number) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0] ?? "local";
  if (!(await db<boolean>("rpc/bump", { k: `${name}:${ip}`, max: perIp }))) return false;
  return db<boolean>("rpc/bump", { k: name, max: global });
}

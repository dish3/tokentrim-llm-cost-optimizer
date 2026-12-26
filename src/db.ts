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
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) throw new Error(`Database error ${res.status}`);
  return res.json();
}

/** Per-IP and global request counter via public.bump. Fails closed on DB errors or non-boolean responses. */
export async function allow(req: Request, name: string, perIp: number, global: number): Promise<boolean> {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  try {
    const ipAllowed = await db<unknown>("rpc/bump", { k: `${name}:${ip}`, max: perIp });
    if (ipAllowed !== true) return false;
    const globalAllowed = await db<unknown>("rpc/bump", { k: name, max: global });
    return globalAllowed === true;
  } catch {
    // Fail closed if rate limiting is unavailable.
    return false;
  }
}

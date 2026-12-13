/**
 * Counts one use and says whether it still fits. A single atomic upsert, so
 * concurrent requests cannot slip past the cap. Call it BEFORE the paid work.
 */
export async function consumeLimit(
  env: Env,
  key: string,
  max: number,
  window: "day" | "hour" = "day",
): Promise<boolean> {
  const row = await env.DB.prepare(
    `INSERT INTO usage_limits (identity_hash, window_start, count)
     VALUES (?, ?, 1)
     ON CONFLICT(identity_hash, window_start)
     DO UPDATE SET count = count + 1
     RETURNING count`,
  )
    .bind(key, new Date().toISOString().slice(0, window === "day" ? 10 : 13))
    .first<{ count: number }>();
  return (row?.count ?? max + 1) <= max;
}

/** The visitor's address for rate limiting: IPv6 is grouped by /64, one per home or phone. */
export function clientAddress(request: Request): string {
  const ip = (request.headers.get("cf-connecting-ip") ?? "local").toLowerCase();
  if (!ip.includes(":")) return ip;
  if (ip.includes(".")) return ip.slice(ip.lastIndexOf(":") + 1); // ::ffff:1.2.3.4
  const [head = "", tail] = ip.split("::");
  const left = head ? head.split(":") : [];
  const right = tail ? tail.split(":") : [];
  const groups =
    tail === undefined ? left : [...left, ...Array(8 - left.length - right.length).fill("0"), ...right];
  return `${groups
    .slice(0, 4)
    .map((group) => Number.parseInt(group, 16).toString(16))
    .join(":")}::/64`;
}

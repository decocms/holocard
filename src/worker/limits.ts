/**
 * Counts one use and says whether it still fits. A single atomic upsert, so
 * concurrent requests cannot slip past the cap. Refused uses are not counted.
 * Call it BEFORE the paid work.
 */
export async function consumeLimit(
  env: Env,
  key: string,
  max: number,
  window: "day" | "hour" | "minute" = "day",
): Promise<boolean> {
  const row = await env.DB.prepare(
    `INSERT INTO usage_limits (identity_hash, window_start, count)
     VALUES (?, ?, 1)
     ON CONFLICT(identity_hash, window_start)
     DO UPDATE SET count = count + 1 WHERE count < ?
     RETURNING count`,
  )
    .bind(key, new Date().toISOString().slice(0, { day: 10, hour: 13, minute: 16 }[window]), max)
    .first<{ count: number }>();
  return row !== null && row.count <= max;
}

/** How many uses were counted today, without counting one more. */
export async function usedToday(env: Env, key: string): Promise<number> {
  const row = await env.DB.prepare("SELECT count FROM usage_limits WHERE identity_hash = ? AND window_start = ?")
    .bind(key, new Date().toISOString().slice(0, 10))
    .first<{ count: number }>();
  return row?.count ?? 0;
}

/** Gives back one use counted today. */
export async function refundLimit(env: Env, key: string): Promise<void> {
  await env.DB.prepare(
    "UPDATE usage_limits SET count = count - 1 WHERE identity_hash = ? AND window_start = ? AND count > 0",
  )
    .bind(key, new Date().toISOString().slice(0, 10))
    .run();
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

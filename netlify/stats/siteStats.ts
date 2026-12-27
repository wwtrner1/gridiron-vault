import { and, eq, gte, isNull, ne, sql } from "drizzle-orm";
import { db } from "../../db/index.js";
import { plays, profiles } from "../../db/schema.js";
import type { SiteStats } from "../../src/lib/trust.js";

/**
 * The two real numbers the home page may show (src/lib/trust.ts decides whether they are big enough to). Only whole
 * counts leave the database: no names, ids or emails. Left out on purpose:
 *   - the owner's accounts (plan "master") and accounts switched off, so our own testing never counts;
 *   - copies of the starter plays and the Ready-to-Go playbook (tagged "starter" / "ready-to-go"), which a coach
 *     takes with one press and did not draw.
 * Signed-out coaches work in their own browser and never reach the database, so the numbers undercount; they never
 * overcount.
 */
const WEEK_MS = 7 * 86_400_000;

export async function siteStats(now = new Date()): Promise<SiteStats> {
  const theirOwn = and(
    sql`not (${plays.tags} @> '["starter"]'::jsonb)`,
    sql`not (${plays.tags} @> '["ready-to-go"]'::jsonb)`,
    ne(profiles.plan, "master"),
    isNull(profiles.suspendedAt),
  );
  const [row] = await db
    .select({
      plays: sql<number>`count(*)::int`,
      coaches: sql<number>`count(distinct ${plays.ownerId}) filter (where ${gte(plays.updatedAt, new Date(now.getTime() - WEEK_MS))})::int`,
    })
    .from(plays)
    .innerJoin(profiles, eq(profiles.id, plays.ownerId))
    .where(theirOwn);
  return { coaches: Number(row?.coaches ?? 0), plays: Number(row?.plays ?? 0) };
}

import type { User } from "@netlify/identity";

type IdentityUser = {
  id?: string;
  email?: string;
  confirmed_at?: string | null;
  created_at?: string;
  app_metadata?: { provider?: string };
  user_metadata?: Record<string, unknown>;
};

/** Who a sign-in belongs to when it came in the `Authorization` header instead of the cookie. */
export type BearerUser = Pick<User, "id" | "email" | "name" | "confirmedAt" | "createdAt" | "provider" | "userMetadata">;

const JWT = /^Bearer ([\w-]+\.[\w-]+\.[\w-]+)$/;

/**
 * The coach behind the sign-in the browser sent with the call (src/lib/accessToken.ts), for the calls whose cookie
 * did not arrive. Identity itself is asked about the token every time, so a made-up, changed or expired one is nobody;
 * nothing in the token is trusted here. The address comes from the site's own settings, never from the request.
 */
export async function userFromBearer(req: Request): Promise<BearerUser | null> {
  const token = (req.headers.get("authorization") ?? "").match(JWT)?.[1];
  const site = process.env.URL;
  if (!token || !site) return null;
  try {
    const res = await fetch(new URL("/.netlify/identity/user", site), {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return null;
    const u = (await res.json()) as IdentityUser;
    if (!u?.id) return null;
    const meta = u.user_metadata ?? {};
    return {
      id: u.id,
      email: u.email,
      name: typeof meta.full_name === "string" ? meta.full_name : undefined,
      confirmedAt: u.confirmed_at || undefined,
      createdAt: u.created_at,
      provider: u.app_metadata?.provider as BearerUser["provider"],
      userMetadata: meta,
    };
  } catch {
    return null;
  }
}

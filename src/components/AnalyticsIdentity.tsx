import { useEffect, useRef } from "react";
import { analytics } from "@heycatch/sdk";
import { useAuth } from "../lib/auth";
import { optedOut } from "../lib/visits";

/**
 * Tells HeyCatch who is signed in: the account's id right after sign-in and a reset on sign-out, so the
 * next person on a shared computer starts anonymous. Only the id goes, never a name or an email. A
 * browser that sends Do Not Track or Global Privacy Control is never identified. It draws nothing.
 */
export function AnalyticsIdentity() {
  const { account } = useAuth();
  const id = account?.id ?? null;
  const named = useRef(false);

  useEffect(() => {
    if (optedOut()) return;
    if (id) {
      analytics.setIdentity(id);
      named.current = true;
    } else if (named.current) {
      analytics.resetIdentity();
      named.current = false;
    }
  }, [id]);

  return null;
}

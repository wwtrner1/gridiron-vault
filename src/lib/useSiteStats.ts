import { useEffect, useState } from "react";
import { api } from "./api";
import { cleanStats, type SiteStats } from "./trust";

/** One ask per visit, shared by everything that shows the numbers. A failed ask is a visit with no numbers, never an error on the page. */
let asked: Promise<SiteStats | null> | null = null;

/** The home page's real counts, or null until they arrive (and for good if they can't). */
export function useSiteStats(): SiteStats | null {
  const [stats, setStats] = useState<SiteStats | null>(null);
  useEffect(() => {
    let live = true;
    asked ??= api.siteStats().then(cleanStats, () => null);
    void asked.then((s) => {
      if (live) setStats(s);
    });
    return () => {
      live = false;
    };
  }, []);
  return stats;
}

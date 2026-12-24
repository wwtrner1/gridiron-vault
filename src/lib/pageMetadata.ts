/** Shared by the React route layout and the crawler-facing HTML response. */
export const SITE = "https://gridiron-vault.com";
export const SITE_NAME = "GridIronVault";
export const SITE_DESCRIPTION = "The flag football playbook studio: draw plays, check them against any coverage, and print QB wristbands. Free to start, no card.";

export const TITLES: Record<string, string> = {
  "/": "GridIronVault — Flag Football Playbook Studio",
  "/build": "Designer — GridIronVault",
  "/vault": "The Vault — GridIronVault",
  "/playbooks": "Playbooks — GridIronVault",
  "/grid": "Call Sheet — GridIronVault",
  "/starters": "Starter plays for 11-man and flag football — GridIronVault",
  "/pricing": "Plans and prices for flag football coaches — GridIronVault",
  "/concepts": "Concept Library: flag football pass concepts — GridIronVault",
  "/account": "Your account — GridIronVault",
  "/signin": "Sign in — GridIronVault",
  "/help": "Help & feedback — GridIronVault",
  "/about": "About GridIronVault and who makes it",
  "/privacy": "Privacy Policy — GridIronVault",
  "/terms": "Terms of Use and ground rules — GridIronVault",
  "/wristbands": "Wristbands — GridIronVault",
  "/language": "Playbook language — GridIronVault",
  "/upload": "Upload plays — GridIronVault",
  "/assignments": "Assignments — GridIronVault",
  "/team": "Your playbook — GridIronVault",
  "/join": "Team texts sign-up — GridIronVault",
  "/practice": "Practice — GridIronVault",
  "/library": "Coaching videos — GridIronVault",
  "/drills": "Drill Vault — GridIronVault",
  "/coverage": "Coverage report — GridIronVault",
  "/admin": "Admin — GridIronVault",
  "/tools": "More tools — GridIronVault",
  "/front-office": "Front Office — GridIronVault",
  "/roster": "My team — GridIronVault",
  "/roster/text": "Text the team — GridIronVault",
  "/tutorials": "Tutorials and guided tours — GridIronVault",
};

export const PUBLIC_PAGES: Record<string, string> = {
  "/": SITE_DESCRIPTION,
  "/pricing":
    "GridIronVault plans for flag football coaches: free Sideline, Head Coach for one coach, Staff for a coaching staff and Program for a league.",
  "/concepts":
    "Smash, Flood, Mesh, Four Verts and Stick taught step by step for 5v5, 7v7 and 11-man: the look, the read and each player's job. Three are free to watch.",
  "/starters":
    "106 football starter plays on a real field: 50 for 11-man offense and 56 for 5-on-5 flag, each with why it works. Copy one into your Vault.",
  "/tutorials":
    "How every button in GridIronVault works: guided tours and short videos for the play designer, Vault, Call Sheet, wristbands, Coverage check and Griddy.",
  "/help": "Help and feedback for GridIronVault, the flag football playbook studio. Ask a question or tell us what to build next.",
  "/about":
    "Who makes GridIronVault, the flag football playbook studio: built by a football coach, run through Vaultline Sports LLC in Tennessee, and how to reach us.",
  "/privacy":
    "How GridIronVault handles coaches' and players' data: what we collect, who helps us run the site, your choices and rights, and how to delete it all.",
  "/terms":
    "The terms of use for GridIronVault, the flag football playbook studio: using the app, team texts, your plays, uploads, plans and billing, and changes.",
};

/** No blog routes exist yet; mark individual posts as articles when added. */
export function getPageMetadata(pathname: string) {
  const path = pathname.replace(/\/+$/, "") || "/";
  const key = ["/build", "/grid", "/team", "/join"].find(
    (base) => path === base || path.startsWith(base + "/"),
  ) ?? path;
  return {
    title: TITLES[key] || SITE_NAME,
    description: PUBLIC_PAGES[key] || SITE_DESCRIPTION,
    url: SITE + path,
    type: path.startsWith("/blog/") ? "article" : "website",
    indexable: PUBLIC_PAGES[path] !== undefined,
  };
}

import type { SetupsDoc } from "./bandSetupsData";
import type { PracticeVault } from "./practiceVaultData";
import type { Scene, StoredPlay } from "./types";
import { accessToken, renewSignIn } from "./accessToken";
import { deviceId } from "./device";
import type { AssistantRead, AssistantRequest } from "./assistant";
import type { Correction, PhotoRead, PhotoRequest } from "./photo";
import type { ScanFind, ScanRequest } from "./scan";
import type { GriddyReply, GriddyRequest } from "./griddy";
import type { QuizScore, ShareInfo, Snapshot } from "./share";
import type { FrontOfficeState, OrgShareDetail } from "./frontOffice";
import type { Delivery, DepthChart, HubFolder, DepthSlot, DepthUnit, EventDraft, HubMessage, MessageChannel, HubEvent, HubPlayer, HubState, HubTeam, PlayerInfo, MyTeamDoc, MyTeamsDoc, PlayerFile, TextSignup } from "./teamHub";
import type { TeamBrand } from "./brandData";
import type { StaffTerms, TermsState } from "./termsData";
import type { LivePatch, LivePlay } from "./live";
import type { Audience, TeamText } from "./textTeam";

export type ApiPlay = {
  id: string;
  ownerId: string;
  ownerName: string;
  name: string;
  formation: string;
  playType: string;
  personnel: string;
  description: string;
  tags: string[];
  fieldView: string;
  scene: Scene;
  preview: string;
  isPublic: boolean;
  saveCount: number;
  updatedAt: string;
};

/** Fired when a call is refused because the owner switched the account off, so the account's state is asked for again. */
export const ACCOUNT_EVENT = "grid1ronvault:security";

/** A team's family texts link and the people who signed up on it. */
export type TextList = { token: string; signups: TextSignup[]; sms: boolean };

/** A coach's own team's texts (Text the team): the sign-up link and list, the last texts sent from GridIronVault's number, and today's count. */
export type MyTeamTexts = TextList & { texts: TeamText[]; sentToday: number; perDay: number };

/** What a coach reads when a request never reached us (no signal, or the connection dropped). */
export const OFFLINE_MESSAGE = "No signal right now. Try again when you're back online.";

/** True when an API error was the connection, not the server saying no. */
export const isOffline = (e: unknown) => e instanceof Error && e.message === OFFLINE_MESSAGE;

/** The API (or the platform in front of it) answered with an error; `message` is always coach-facing. */
export class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

/** The words to show a coach for a caught error: the API's own (written for coaches), else `fallback`, never a library's text. */
export const coachError = (e: unknown, fallback: string) => (e instanceof ApiError || isOffline(e) ? (e as Error).message : fallback);

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  await renewSignIn();
  // The sign-in goes along with the cookie, so a phone that dropped the cookie is still this coach (lib/accessToken.ts).
  const token = accessToken();
  try {
    res = await fetch(`/api/${path}`, {
      credentials: "include",
      ...init,
      headers: { "Content-Type": "application/json", "X-Device": deviceId(), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    });
  } catch {
    // fetch only throws when nothing came back: never show the browser's own "Failed to fetch".
    throw new Error(OFFLINE_MESSAGE);
  }
  const text = await res.text();
  let data: { error?: string; code?: string } & Record<string, unknown> = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    /* a platform page (e.g. the rate limiter's 429), not our JSON */
  }
  if (res.status === 429 && !data.error) data.error = "That's a lot of requests at once. Wait a minute, then try again.";
  if (!res.ok) {
    if (data.code === "account_suspended") window.dispatchEvent(new Event(ACCOUNT_EVENT));
    // 502/504 without our JSON: the platform gave up waiting on the function.
    const fallback = res.status === 502 || res.status === 504 ? "That didn't get an answer in time. Try again in a minute." : "The playbook service is unavailable right now.";
    throw new ApiError(data.error ?? fallback, res.status);
  }
  return data as T;
}

export const api = {
  assistant: (body: AssistantRequest) =>
    request<{ read: AssistantRead }>("ai/assistant", { method: "POST", body: JSON.stringify(body) }),

  griddy: (body: GriddyRequest) =>
    request<{ reply: GriddyReply }>("ai/griddy", { method: "POST", body: JSON.stringify(body) }),

  photo: (body: PhotoRequest) =>
    request<{ read: PhotoRead }>("ai/photo", { method: "POST", body: JSON.stringify(body) }),

  /** Where the plays are on a scanned page (the reads that follow each use a photo review). */
  scan: (body: ScanRequest) =>
    request<ScanFind>("ai/scan", { method: "POST", body: JSON.stringify(body) }),

  /** What the coach fixed on a scanned or photographed play, so the reader learns their boards (netlify/ai/lessons.ts). */
  teachReader: (corrections: Correction[]) =>
    request<{ learned: number }>("read-lessons", { method: "POST", body: JSON.stringify({ corrections }) }),
  readLessons: () =>
    request<{ lessons: { id: string; kind: string; from: string; to: string; times: number }[] }>("read-lessons"),
  forgetLesson: (id?: string) => request<{ ok: true }>(id ? `read-lessons/${id}` : "read-lessons", { method: "DELETE" }),

  me: () => request<{ user: { id: string; email: string; name: string } | null; owner?: boolean; ownerHint?: string; billing?: boolean; plan?: string; trialEndsAt?: string; subscribed?: boolean; pausedUntil?: string; paymentFailed?: boolean; suspended?: boolean }>("me"),
  /** Tells the owner's sign-in audit that this was a fresh sign-in (not just an app open). */
  reportSignIn: () => request<void>("me/signin", { method: "POST", body: "{}" }),

  /** While billing is off a coach picks their own plan (Sideline only once billing is on); the server enforces it. */
  checkout: (offer: string) => request<{ url: string }>("billing/checkout", { method: "POST", body: JSON.stringify({ offer }) }),
  /** How many of the founding spots ($9 Head Coach for life) are left. Public: the Pricing page asks signed in or not. */
  foundingSpots: () => request<{ total: number; left: number }>("billing/founding"),
  /** Real counts for the home page's usage line (see src/lib/trust.ts). Public: signed in or not. */
  siteStats: () => request<unknown>("stats"),
  billingPortal: () => request<{ url: string }>("billing/portal", { method: "POST", body: "{}" }),
  pausePlan: (months: number) => request<{ pausedUntil: string }>("billing/pause", { method: "POST", body: JSON.stringify({ months }) }),
  resumePlan: () => request<{ ok: true }>("billing/resume", { method: "POST", body: "{}" }),
  setPlan: (plan: string) => request<{ plan: string }>("me/plan", { method: "PUT", body: JSON.stringify({ plan }) }),

  listPlays: (params: Record<string, string>) =>
    request<{ plays: ApiPlay[] }>(`plays?${new URLSearchParams(params)}`),

  /** One play by id: the coach's own, or a public one. A missing or private play throws an ApiError. */
  getPlay: (id: string) => request<{ play: ApiPlay }>(`plays/${id}`),

  createPlay: (body: Partial<ApiPlay>) =>
    request<{ play: ApiPlay }>("plays", { method: "POST", body: JSON.stringify(body) }),

  updatePlay: (id: string, body: Partial<ApiPlay>) =>
    request<{ play: ApiPlay }>(`plays/${id}`, { method: "PUT", body: JSON.stringify(body) }),

  /** Deletes the account and everything stored with it. `confirm` is the account email, typed. */
  deleteAccount: (confirm: string) => request<{ ok: true }>("me", { method: "DELETE", body: JSON.stringify({ confirm }) }),

  deletePlay: (id: string) => request<{ ok: true }>(`plays/${id}`, { method: "DELETE" }),

  copyPlay: (id: string) => request<{ play: ApiPlay }>(`plays/${id}/copy`, { method: "POST" }),

  listPlaybooks: () =>
    request<{ playbooks: Playbook[]; members: { playbookId: string; playId: string; sortOrder: number }[]; owner?: string }>("playbooks"),

  /** `playIds` replaces the playbook's whole list, in order. */
  updatePlaybook: (id: string, body: Partial<Playbook> & { playIds?: string[] }) =>
    request<{ playbook: Playbook }>(`playbooks/${id}`, { method: "PUT", body: JSON.stringify(body) }),

  deletePlaybook: (id: string) => request<{ ok: true }>(`playbooks/${id}`, { method: "DELETE" }),

  createPlaybook: (body: Partial<Playbook>) =>
    request<{ playbook: Playbook }>("playbooks", { method: "POST", body: JSON.stringify(body) }),

  /** Player links: a coach's shared playbooks, one link per playbook. */
  listShares: () => request<{ shares: ShareInfo[] }>("shares"),
  shareBook: (source: string, snapshot: Snapshot) =>
    request<{ token: string }>("shares", { method: "POST", body: JSON.stringify({ source, snapshot }) }),
  stopShare: (token: string) => request<{ ok: true }>(`shares/${token}`, { method: "DELETE" }),
  shareScores: (token: string) => request<{ results: QuizScore[] }>(`shares/${token}/results`),

  /** What a player opens: no account, no sign-in. */
  openShare: (token: string) =>
    request<{ share: { name: string; plays: Snapshot["plays"]; updatedAt: string } }>(`shares/${token}`),
  sendScore: (token: string, body: { name: string; letter: string; score: number; total: number }) =>
    request<{ ok: true }>(`shares/${token}/results`, { method: "POST", body: JSON.stringify(body) }),

  /** Front Office: the coach's own league or program, the ones they joined, and invites waiting for them. */
  frontOffice: () => request<FrontOfficeState>("orgs"),
  createOrg: (name: string) => request<FrontOfficeState>("orgs", { method: "POST", body: JSON.stringify({ name }) }),
  renameOrg: (id: string, name: string) => request<FrontOfficeState>(`orgs/${id}`, { method: "PUT", body: JSON.stringify({ name }) }),
  deleteOrg: (id: string) => request<FrontOfficeState>(`orgs/${id}`, { method: "DELETE" }),
  inviteCoaches: (id: string, emails: string[]) =>
    request<FrontOfficeState & { invited: number }>(`orgs/${id}/members`, { method: "POST", body: JSON.stringify({ emails }) }),
  shareToOrg: (id: string, body: { source: string; note: string; snapshot: Snapshot }) =>
    request<FrontOfficeState>(`orgs/${id}/shares`, { method: "POST", body: JSON.stringify(body) }),
  acceptInvite: (memberId: string) => request<FrontOfficeState>(`org-members/${memberId}/accept`, { method: "POST" }),
  /** Decline an invite, leave a Front Office, or (director) remove a coach. */
  removeMember: (memberId: string) => request<FrontOfficeState>(`org-members/${memberId}`, { method: "DELETE" }),
  openOrgShare: (shareId: string) => request<{ share: OrgShareDetail }>(`org-shares/${shareId}`),
  unshareFromOrg: (shareId: string) => request<FrontOfficeState>(`org-shares/${shareId}`, { method: "DELETE" }),

  /* Live plays: Staff coaches drawing one play together (src/lib/live.ts). */
  livePlays: (orgId: string) => request<{ plays: LivePlay[]; live: boolean }>(`live?org=${orgId}`),
  startLive: (name: string, scene: Scene, orgId?: string) => request<{ play: LivePlay }>("live", { method: "POST", body: JSON.stringify({ name, scene, orgId }) }),
  openLive: (id: string, since?: number) => request<{ rev: number; same?: boolean; name?: string; scene?: Scene; here: string[] }>(`live/${id}${since === undefined ? "" : `?since=${since}`}`),
  pushLive: (id: string, patch: LivePatch) => request<{ rev: number; scene: Scene; here: string[] }>(`live/${id}`, { method: "PUT", body: JSON.stringify({ patch }) }),
  deleteLive: (id: string) => request<{ ok: true }>(`live/${id}`, { method: "DELETE" }),

  /* My team: the coach's own teams (rosters and depth charts), one row per account. */
  myTeams: () => request<{ teams: MyTeamsDoc | null; team: MyTeamDoc | null }>("my-team"),
  brand: () => request<{ brand: TeamBrand | null; withheld?: boolean }>("brand"),
  /* Saved wristband setups: the account merges what it is sent with what it holds and answers with the whole list. */
  bandSetups: () => request<{ setups: SetupsDoc | null }>("wristband-setups"),
  saveBandSetups: (setups: SetupsDoc) => request<{ setups: SetupsDoc }>("wristband-setups", { method: "PUT", body: JSON.stringify({ setups }) }),
  /* Drill Vault and practice script: the account merges what it is sent with what it holds (PracticeSync). */
  practiceVault: () => request<{ vault: PracticeVault | null }>("practice"),
  savePracticeVault: (vault: PracticeVault) => request<{ vault: PracticeVault }>("practice", { method: "PUT", body: JSON.stringify({ vault }) }),
  saveBrand: (brand: TeamBrand) => request<{ brand: TeamBrand | null; withheld?: boolean }>("brand", { method: "PUT", body: JSON.stringify({ brand }) }),
  /* Playbook language: the coach's whole term list, newer copy wins (TermSync). */
  terms: () => request<{ terms: TermsState | null; staff?: StaffTerms | null; director?: boolean }>("terms"),
  saveTerms: (terms: TermsState) => request<{ terms: TermsState | null }>("terms", { method: "PUT", body: JSON.stringify({ terms }) }),
  saveMyTeams: (teams: MyTeamsDoc) => request<{ teams: MyTeamsDoc }>("my-team", { method: "PUT", body: JSON.stringify({ teams }) }),
  /* Team hub: teams and rosters, for the director and each team's staff. */
  hub: (orgId: string) => request<HubState>(`hub/${orgId}`),
  createTeam: (orgId: string, team: Partial<HubTeam>) =>
    request<HubState & { created: string }>("teams", { method: "POST", body: JSON.stringify({ ...team, orgId }) }),
  updateTeam: (id: string, team: Partial<HubTeam>) => request<HubState>(`teams/${id}`, { method: "PUT", body: JSON.stringify(team) }),
  deleteTeam: (id: string) => request<HubState>(`teams/${id}`, { method: "DELETE" }),
  roster: (teamId: string) => request<{ players: HubPlayer[] }>(`teams/${teamId}/players`),
  addPlayers: (teamId: string, players: PlayerInfo[]) =>
    request<{ players: HubPlayer[]; added: number }>(`teams/${teamId}/players`, { method: "POST", body: JSON.stringify({ players }) }),
  updatePlayer: (id: string, player: PlayerInfo) => request<{ players: HubPlayer[] }>(`team-players/${id}`, { method: "PUT", body: JSON.stringify({ player }) }),
  textSignups: (teamId: string, fresh = false) =>
    request<TextList>(`teams/${teamId}/texts`, fresh ? { method: "POST", body: JSON.stringify({ fresh: true }) } : undefined),
  removeTextSignup: (id: string) => request<TextList>(`text-signups/${id}`, { method: "DELETE" }),
  /* Text the team from GridIronVault's number (a coach's own team). */
  myTeamTexts: (teamId: string) => request<MyTeamTexts>(`my-team/${encodeURIComponent(teamId)}/texts`),
  sendTeamText: (teamId: string, body: string, audience: Audience) =>
    request<MyTeamTexts & { text: TeamText }>(`my-team/${encodeURIComponent(teamId)}/texts`, { method: "POST", body: JSON.stringify({ body, audience }) }),
  teamTextStatus: (teamId: string, textId: string) => request<{ text: TeamText }>(`my-team/${encodeURIComponent(teamId)}/texts/${textId}`),
  renewMyTeamLink: (teamId: string) => request<MyTeamTexts>(`my-team/${encodeURIComponent(teamId)}/link`, { method: "POST" }),
  removeMyTeamSignup: (id: string) => request<MyTeamTexts>(`my-team-signups/${id}`, { method: "DELETE" }),
  /** The public family sign-up page. */
  joinInfo: (token: string) => request<{ team: string; org: string }>(`join/${token}`),
  join: (token: string, body: { name: string; player: string; phone: string; consent: boolean }) =>
    request<{ ok: true; again?: boolean; confirmed?: boolean }>(`join/${token}`, { method: "POST", body: JSON.stringify(body) }),
  depthCharts: (teamId: string) => request<{ charts: DepthChart[] }>(`teams/${teamId}/depth`),
  saveDepth: (teamId: string, unit: DepthUnit, slots: DepthSlot[]) =>
    request<{ charts: DepthChart[] }>(`teams/${teamId}/depth`, { method: "PUT", body: JSON.stringify({ unit, slots }) }),
  events: (orgId: string) => request<{ events: HubEvent[] }>(`hub/${orgId}/events`),
  addEvent: (orgId: string, event: EventDraft, repeatWeeks = 0) =>
    request<{ events: HubEvent[]; added: number }>(`hub/${orgId}/events`, { method: "POST", body: JSON.stringify({ event, repeatWeeks }) }),
  updateEvent: (id: string, event: EventDraft) => request<{ events: HubEvent[] }>(`hub-events/${id}`, { method: "PUT", body: JSON.stringify({ event }) }),
  deleteEvent: (id: string) => request<{ events: HubEvent[] }>(`hub-events/${id}`, { method: "DELETE" }),
  messages: (orgId: string) => request<{ messages: HubMessage[]; delivery: Delivery }>(`hub/${orgId}/messages`),
  postMessage: (orgId: string, msg: { teamId: string | null; channel: MessageChannel; subject: string; body: string; email: boolean; sms: boolean }) =>
    request<{ messages: HubMessage[]; delivery: Delivery; emailed: number; texted: number }>(`hub/${orgId}/messages`, { method: "POST", body: JSON.stringify(msg) }),
  deleteMessage: (id: string) => request<{ messages: HubMessage[]; delivery: Delivery }>(`hub-messages/${id}`, { method: "DELETE" }),
  folders: (orgId: string) => request<{ folders: HubFolder[]; used: number }>(`hub/${orgId}/folders`),
  addFolders: (orgId: string, teamId: string | null, names: string[]) =>
    request<{ folders: HubFolder[]; used: number }>(`hub/${orgId}/folders`, { method: "POST", body: JSON.stringify({ teamId, names }) }),
  renameFolder: (id: string, name: string) => request<{ folders: HubFolder[]; used: number }>(`hub-folders/${id}`, { method: "PUT", body: JSON.stringify({ name }) }),
  deleteFolder: (id: string) => request<{ folders: HubFolder[]; used: number }>(`hub-folders/${id}`, { method: "DELETE" }),
  deleteFile: (id: string) => request<{ folders: HubFolder[]; used: number }>(`hub-files/${id}`, { method: "DELETE" }),
  /** The file's bytes go as the body; its name rides in a header. */
  uploadFile: async (folderId: string, file: File) => {
    const res = await fetch(`/api/hub-folders/${folderId}/files`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": file.type || "application/octet-stream", "X-File-Name": encodeURIComponent(file.name), "X-Device": deviceId() },
      body: file,
    }).catch(() => {
      throw new Error(OFFLINE_MESSAGE);
    });
    const data = (await res.json().catch(() => ({}))) as { folders?: HubFolder[]; used?: number; error?: string };
    if (res.status === 413 && !data.error) data.error = "That file is too big to upload. Keep files under 5 MB.";
    if (!res.ok) throw new ApiError(data.error ?? "That file didn't upload. Try again in a minute.", res.status);
    return data as { folders: HubFolder[]; used: number };
  },
  deletePlayer: (id: string) => request<{ players: HubPlayer[] }>(`team-players/${id}`, { method: "DELETE" }),
  deletePlayers: (teamId: string, ids: string[]) =>
    request<{ players: HubPlayer[] }>(`teams/${teamId}/players`, { method: "DELETE", body: JSON.stringify({ ids }) }),

  /* A coach's own voice on a Film Room lesson: the clip's bytes go as the body, its length in a header. */
  saveVoice: async (clip: Blob, ms: number) => {
    const res = await fetch("/api/voice", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": clip.type || "audio/webm", "X-Voice-Ms": String(Math.round(ms)), "X-Device": deviceId() },
      body: clip,
    }).catch(() => {
      throw new Error(OFFLINE_MESSAGE);
    });
    const data = (await res.json().catch(() => ({}))) as { id?: string; ms?: number; error?: string };
    if (!res.ok || !data.id) throw new ApiError(data.error ?? "That recording didn't save. Try again in a minute.", res.status);
    return { id: data.id, ms: data.ms ?? Math.round(ms) };
  },
  deleteVoice: (id: string) => request<{ ok: boolean }>(`voice/${id}`, { method: "DELETE" }),

  /* A player's documents and pictures: `scope` is `my.<team>` or a Front Office team id. */
  playerFiles: (scope: string, playerId: string) => request<{ files: PlayerFile[] }>(`player-files/${encodeURIComponent(scope)}/${encodeURIComponent(playerId)}`),
  uploadPlayerFile: async (scope: string, playerId: string, file: File) => {
    const res = await fetch(`/api/player-files/${encodeURIComponent(scope)}/${encodeURIComponent(playerId)}`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": file.type || "application/octet-stream", "X-File-Name": encodeURIComponent(file.name), "X-Device": deviceId() },
      body: file,
    }).catch(() => {
      throw new Error(OFFLINE_MESSAGE);
    });
    const data = (await res.json().catch(() => ({}))) as { files?: PlayerFile[]; error?: string };
    if (res.status === 413 && !data.error) data.error = "That file is too big to upload. Keep files under 5 MB.";
    if (!res.ok) throw new ApiError(data.error ?? "That file didn't upload. Try again in a minute.", res.status);
    return data as { files: PlayerFile[] };
  },
  deletePlayerFile: (id: string) => request<{ files: PlayerFile[] }>(`player-file/${id}`, { method: "DELETE" }),
  /** Every file of one player, or of a whole team when no player is named (that team was removed). */
  dropPlayerFiles: (scope: string, playerId?: string) =>
    request<{ ok: true }>(`player-files/${encodeURIComponent(scope)}${playerId ? `/${encodeURIComponent(playerId)}` : ""}`, { method: "DELETE" }),

  /** `owner` is the account the list came from: only a list that says whose it is can take a sheet out of this browser. */
  listSheets: () => request<{ sheets: RemoteSheet[]; owner?: string }>("call-sheets"),

  deleteSheet: (id: string) => request<{ ok: true }>(`call-sheets/${id}`, { method: "DELETE" }),

  /** `clientId` is the browser's own id for the sheet, so a create sent twice finds the first row instead of making a copy. */
  createSheet: (body: { name: string; columns: unknown; rows: unknown; clientId: string }) =>
    request<{ sheet: RemoteSheet }>("call-sheets", { method: "POST", body: JSON.stringify(body) }),

  updateSheet: (id: string, body: { name: string; columns: unknown; rows: unknown }) =>
    request<{ sheet: RemoteSheet }>(`call-sheets/${id}`, { method: "PUT", body: JSON.stringify(body) }),

  /** Owner console. The server answers 404 to anyone who isn't on the owner list. */
  admin: <T,>(path: string, init?: RequestInit) => request<T>(`admin/${path}`, init),

  /** The owner's CSV of every signup, as a file the browser can save. */
  adminUsersCsv: async () => {
    const res = await fetch("/api/admin/users.csv", { credentials: "include", headers: { "X-Device": deviceId() } }).catch(() => {
      throw new Error(OFFLINE_MESSAGE);
    });
    if (!res.ok) throw new ApiError("The export didn't download. Try again in a minute.", res.status);
    return res.blob();
  },
};

export type Playbook = {
  id: string;
  name: string;
  description: string;
  color: string;
  isPublic: boolean;
  updatedAt?: string;
  /** The browser's id for it, sent with the first save so a repeated create finds the same row. */
  clientId?: string | null;
};

export type RemoteSheet = {
  id: string;
  name: string;
  columns: unknown;
  rows: unknown;
  updatedAt: string;
  /** The browser id the sheet was first saved with (none on sheets saved before ids were sent). */
  clientId?: string | null;
};

export const toStoredPlay = (p: ApiPlay): StoredPlay => ({
  id: p.id,
  name: p.name,
  formation: p.formation,
  playType: p.playType as StoredPlay["playType"],
  personnel: p.personnel,
  description: p.description,
  tags: p.tags ?? [],
  isPublic: p.isPublic,
  ownerName: p.ownerName || "Coach",
  fieldView: p.fieldView as StoredPlay["fieldView"],
  scene: p.scene,
  preview: p.preview,
  saveCount: p.saveCount ?? 0,
  updatedAt: p.updatedAt,
  remote: true,
});

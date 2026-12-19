import {
  pgTable,
  text,
  timestamp,
  integer,
  boolean,
  jsonb,
  uuid,
  index,
  uniqueIndex,
} from "drizzle-orm/pg-core";

/** One row per Identity user who has saved anything. */
export const profiles = pgTable("profiles", {
  id: text().primaryKey(), // Netlify Identity user id
  email: text().notNull(),
  displayName: text("display_name").notNull().default(""),
  team: text().notNull().default(""),
  /**
   * A mobile number (E.164) the coach confirmed while sign-in phone codes were in use. The codes were taken out on
   * 2026-11-22, so nothing writes this or `phoneVerifiedAt` any more; numbers already here stay for the owner's user list.
   */
  phone: text().unique(),
  phoneVerifiedAt: timestamp("phone_verified_at"),
  /** Plan id from src/lib/plan.ts. The server enforces its limits; billing is its writer for anyone who pays. */
  plan: text().notNull().default("free"),
  createdAt: timestamp("created_at").defaultNow(),
  /** Last time the app talked to the server as this coach (throttled to every few minutes). */
  lastActiveAt: timestamp("last_active_at"),
  /** End of the 14-day Head Coach trial. Set only while plan is "trial"; the server drops the coach to Sideline after it. */
  trialEndsAt: timestamp("trial_ends_at"),
  /** Stripe's ids for this coach, set when they first pay. Billing (netlify/billing/stripe.ts) is the only writer of plan after that. */
  stripeCustomerId: text("stripe_customer_id").unique(),
  stripeSubscriptionId: text("stripe_subscription_id"),
  /** End of a one-time Season Pass. Past it, with no subscription, the coach is back on Sideline. */
  planEndsAt: timestamp("plan_ends_at"),
  /** A paused subscription (Season over? Pause instead of cancel): Sideline until this date, when Stripe resumes billing. */
  pausedUntil: timestamp("paused_until"),
  /** Stripe couldn't take the last payment (past_due or unpaid): Sideline until a paid invoice, and the app asks the coach to update the card. */
  paymentFailedAt: timestamp("payment_failed_at"),
  /** Switched off by the owner from /admin: every signed-in API call is refused until the owner switches it back on. */
  suspendedAt: timestamp("suspended_at"),
  suspendedReason: text("suspended_reason").notNull().default(""),
  /** Retired with the phone codes (2026-11-22): the owner's per-coach "skip the phone code" switch. No longer read or written. */
  phoneSkipAt: timestamp("phone_skip_at"),
  /** When the "your trial ends in a few days" email went (netlify/billing/trialReminders.ts). Set before the send, so it goes once. */
  trialSoonEmailAt: timestamp("trial_soon_email_at"),
  /** When the "your trial ends today" email went. */
  trialLastEmailAt: timestamp("trial_last_email_at"),
  /** When the trial ran out with no plan picked (its end time), written when the API drops the coach to Sideline. */
  trialLapsedAt: timestamp("trial_lapsed_at"),
  /** When the "your trial has ended" note went (the day after the trial runs out). Set before the send, so it goes once. */
  trialEndedEmailAt: timestamp("trial_ended_email_at"),
});

/**
 * The founding rate, Head Coach at $9 a month for life, goes to the first FOUNDING_SEATS (50) coaches who subscribe to
 * it: one row per coach who has, written when Stripe says their founding subscription is paid. Kept after the account
 * is deleted (like trial claims), so a deleted account's spot is not handed out again.
 */
export const foundingSeats = pgTable("founding_seats", {
  userId: text("user_id").primaryKey(),
  claimedAt: timestamp("claimed_at").defaultNow(),
});

/**
 * One row per person who has been given a trial: a fingerprint of their email
 * (variants folded together). Kept after the account is deleted, so deleting
 * and signing up again doesn't start another. Fingerprints only: never the
 * address. Rows of kind "phone" are from when sign-in phone codes were in use
 * (until 2026-11-22) and are no longer read.
 */
export const trialClaims = pgTable("trial_claims", {
  keyHash: text("key_hash").primaryKey(),
  kind: text().notNull(), // "email" (and "phone" on rows from before 2026-11-22)
  userId: text("user_id").notNull(),
  claimedAt: timestamp("claimed_at").defaultNow(),
});

/**
 * One row per account that deleted itself, so the owner's signup history and the
 * free-plan abuse checks survive deletion. Only fingerprints of the phone are
 * kept, never the number, and no plays.
 */
export const accountLedger = pgTable("account_ledger", {
  userId: text("user_id").primaryKey(),
  email: text().notNull(),
  name: text().notNull().default(""),
  /** SHA-256 of the phone number the account had on file, or "" when there was none (always "" for accounts made since 2026-11-22). */
  phoneHash: text("phone_hash").notNull().default(""),
  lastPlan: text("last_plan").notNull().default(""),
  playCount: integer("play_count").notNull().default(0),
  signedUpAt: timestamp("signed_up_at"),
  deletedAt: timestamp("deleted_at").defaultNow(),
});

/** Everything the owner does in /admin: who, what, to whom. Append-only. */
export const auditLog = pgTable(
  "audit_log",
  {
    id: uuid().primaryKey().defaultRandom(),
    actorId: text("actor_id").notNull(),
    actorEmail: text("actor_email").notNull(),
    action: text().notNull(),
    targetId: text("target_id").notNull().default(""),
    detail: jsonb().$type<Record<string, unknown>>().notNull().default({}),
    at: timestamp().defaultNow(),
  },
  (t) => [index("audit_log_at_idx").on(t.at)],
);

/**
 * Sign-ins, app opens and capture signals (print, screenshot keys, copy, exports) per account, for the owner's
 * activity audit. The IP is stored with its last part dropped (`ipPrefix`) and rows older than ACTIVITY_DAYS go.
 */
export const accountActivity = pgTable(
  "account_activity",
  {
    id: uuid().primaryKey().defaultRandom(),
    ownerId: text("owner_id").notNull(),
    kind: text().notNull(),
    /** "Chrome on Windows", read from the user agent. */
    browser: text().notNull().default(""),
    deviceHash: text("device_hash").notNull().default(""),
    ipPrefix: text("ip_prefix").notNull().default(""),
    /** City, region and country from Netlify's geolocation. */
    place: text().notNull().default(""),
    detail: jsonb().$type<Record<string, string | number | boolean>>().notNull().default({}),
    at: timestamp().defaultNow(),
  },
  (t) => [index("account_activity_owner_at_idx").on(t.ownerId, t.at), index("account_activity_at_idx").on(t.at)],
);

/**
 * Devices a coach confirmed with a code to his phone, while sign-in phone
 * codes were in use. Retired on 2026-11-22: nothing reads or adds rows, and a
 * deleted account still takes its rows with it. The owner's device counts come
 * from account_activity instead (netlify/admin/activity.ts, `deviceUse`).
 */
export const trustedDevices = pgTable(
  "trusted_devices",
  {
    id: uuid().primaryKey().defaultRandom(),
    ownerId: text("owner_id").notNull(),
    /** SHA-256 of the random device id the browser keeps; the id itself is never stored. */
    deviceHash: text("device_hash").notNull(),
    label: text().notNull().default(""),
    lastSeen: timestamp("last_seen").defaultNow(),
    createdAt: timestamp("created_at").defaultNow(),
  },
  (t) => [uniqueIndex("trusted_devices_owner_device_idx").on(t.ownerId, t.deviceHash)],
);

/** A single diagrammed play. `scene` holds the editor document. */
export const plays = pgTable(
  "plays",
  {
    id: uuid().primaryKey().defaultRandom(),
    ownerId: text("owner_id").notNull(),
    ownerName: text("owner_name").notNull().default(""),
    name: text().notNull(),
    formation: text().notNull().default(""),
    playType: text("play_type").notNull().default("pass"),
    personnel: text().notNull().default("5v5"),
    description: text().notNull().default(""),
    tags: jsonb().$type<string[]>().notNull().default([]),
    fieldView: text("field_view").notNull().default("full"),
    scene: jsonb().$type<unknown>().notNull(),
    preview: text().notNull().default(""), // inline SVG thumbnail
    isPublic: boolean("is_public").notNull().default(false),
    saveCount: integer("save_count").notNull().default(0),
    createdAt: timestamp("created_at").defaultNow(),
    updatedAt: timestamp("updated_at").defaultNow(),
  },
  (t) => [
    index("plays_owner_idx").on(t.ownerId),
    index("plays_public_idx").on(t.isPublic),
  ],
);

/** A folder of plays. */
export const playbooks = pgTable(
  "playbooks",
  {
    id: uuid().primaryKey().defaultRandom(),
    ownerId: text("owner_id").notNull(),
    name: text().notNull(),
    description: text().notNull().default(""),
    color: text().notNull().default("#DB5A33"),
    isPublic: boolean("is_public").notNull().default(false),
    /** The browser's own id for the playbook: a create sent twice (a retry, a lost answer, two tabs) finds the first row instead of making a copy. */
    clientId: text("client_id"),
    createdAt: timestamp("created_at").defaultNow(),
    updatedAt: timestamp("updated_at").defaultNow(),
  },
  (t) => [uniqueIndex("playbooks_owner_client_idx").on(t.ownerId, t.clientId)],
);

export const playbookPlays = pgTable(
  "playbook_plays",
  {
    id: uuid().primaryKey().defaultRandom(),
    playbookId: uuid("playbook_id")
      .notNull()
      .references(() => playbooks.id, { onDelete: "cascade" }),
    playId: uuid("play_id")
      .notNull()
      .references(() => plays.id, { onDelete: "cascade" }),
    sortOrder: integer("sort_order").notNull().default(0),
  },
  (t) => [index("playbook_plays_book_idx").on(t.playbookId)],
);

/** Copies of public plays that a coach pulled into their own library. */
export const playSaves = pgTable(
  "play_saves",
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: text("user_id").notNull(),
    playId: uuid("play_id")
      .notNull()
      .references(() => plays.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at").defaultNow(),
  },
  (t) => [index("play_saves_user_idx").on(t.userId)],
);

/** The playcaller's spreadsheet: free-form columns plus row data. */
export const callSheets = pgTable(
  "call_sheets",
  {
    id: uuid().primaryKey().defaultRandom(),
    ownerId: text("owner_id").notNull(),
    name: text().notNull(),
    columns: jsonb().$type<unknown>().notNull(),
    rows: jsonb().$type<unknown>().notNull(),
    /** The browser's own id for the sheet: a create sent twice (a retry, a lost answer, two tabs or devices) finds the first row instead of making a copy. */
    clientId: text("client_id"),
    createdAt: timestamp("created_at").defaultNow(),
    updatedAt: timestamp("updated_at").defaultNow(),
  },
  (t) => [index("call_sheets_owner_idx").on(t.ownerId), uniqueIndex("call_sheets_owner_client_idx").on(t.ownerId, t.clientId)],
);

/**
 * AI calls per coach per day, so one account can't run up the Claude bill.
 * `kind` is "assistant" (a Griddy message or single play read), "import" (one
 * play of a Griddy bulk import), "photo" (whiteboard photo review or one play read
 * from a scanned page) or "scan" (a scanned page looked over for plays). Rows of
 * kind "texts" counted sign-in codes sent, until those were taken out on 2026-11-22.
 */
export const aiUsage = pgTable(
  "ai_usage",
  {
    id: uuid().primaryKey().defaultRandom(),
    ownerId: text("owner_id").notNull(),
    day: text().notNull(), // YYYY-MM-DD, UTC
    kind: text().notNull(),
    count: integer().notNull().default(0),
    updatedAt: timestamp("updated_at").defaultNow(),
  },
  (t) => [uniqueIndex("ai_usage_owner_day_kind_idx").on(t.ownerId, t.day, t.kind)],
);

/**
 * The three usage events (play_created, call_sheet_opened, play_exported)
 * that track() beacons, kept for signed-in coaches only.
 */
export const events = pgTable(
  "events",
  {
    id: uuid().primaryKey().defaultRandom(),
    ownerId: text("owner_id").notNull(),
    name: text().notNull(),
    payload: jsonb().$type<Record<string, string | number | boolean | null>>().notNull().default({}),
    at: timestamp().defaultNow(),
  },
  (t) => [index("events_owner_idx").on(t.ownerId)],
);

/**
 * A playbook handed to players: a frozen copy of its plays behind an
 * unguessable link, so a player needs no account. `source` is the coach's own
 * playbook id (it can be a browser-only id), so any device finds its link.
 */
export const playbookShares = pgTable(
  "playbook_shares",
  {
    id: uuid().primaryKey().defaultRandom(),
    ownerId: text("owner_id").notNull(),
    token: text().notNull(),
    source: text().notNull().default(""),
    name: text().notNull(),
    snapshot: jsonb().$type<unknown>().notNull(),
    createdAt: timestamp("created_at").defaultNow(),
    updatedAt: timestamp("updated_at").defaultNow(),
  },
  (t) => [uniqueIndex("playbook_shares_token_idx").on(t.token), index("playbook_shares_owner_idx").on(t.ownerId)],
);

/** Griddy Quiz scores players send back to the coach who shared the playbook. */
export const quizResults = pgTable(
  "quiz_results",
  {
    id: uuid().primaryKey().defaultRandom(),
    shareId: uuid("share_id")
      .notNull()
      .references(() => playbookShares.id, { onDelete: "cascade" }),
    playerName: text("player_name").notNull().default(""),
    letter: text().notNull().default(""),
    score: integer().notNull(),
    total: integer().notNull(),
    at: timestamp().defaultNow(),
  },
  (t) => [index("quiz_results_share_idx").on(t.shareId)],
);

/**
 * One row per visit (a browser tab's session), for the owner's visitor counts and
 * time on site. No IP address, no cookie and no user id: `visitor` is a hash of the
 * browser's random id and the day, so it can't follow anyone from one day to the next.
 */
export const visits = pgTable(
  "visits",
  {
    id: uuid().primaryKey().defaultRandom(),
    sid: text().notNull(),
    day: text().notNull(), // YYYY-MM-DD, UTC
    visitor: text().notNull(),
    signedIn: boolean("signed_in").notNull().default(false),
    landing: text().notNull().default("/"),
    referrer: text().notNull().default(""), // host only
    device: text().notNull().default("desktop"),
    /** The link's utm_source (or ?ref=) tag, lowercased, for which post or campaign brought the visit. */
    campaign: text().notNull().default(""),
    /** The browser had visited before (a flag it keeps for itself; no id is sent or stored). */
    returning: boolean().notNull().default(false),
    pages: integer().notNull().default(1),
    /** Seconds the page was visible, summed from heartbeats. */
    seconds: integer().notNull().default(0),
    startedAt: timestamp("started_at").defaultNow(),
    lastBeatAt: timestamp("last_beat_at").defaultNow(),
  },
  (t) => [uniqueIndex("visits_sid_idx").on(t.sid), index("visits_day_idx").on(t.day)],
);

/**
 * One row per page opened in a visit, with the seconds that page was in view. It holds the same nothing as
 * `visits` (no IP, cookie or user id): it lets the owner console show every page's views, time on page and
 * where visits end. `pv` is a random id the browser makes for each page it opens.
 */
export const pageViews = pgTable(
  "page_views",
  {
    id: uuid().primaryKey().defaultRandom(),
    pv: text().notNull(),
    sid: text().notNull(),
    day: text().notNull(), // YYYY-MM-DD, UTC
    path: text().notNull(),
    seconds: integer().notNull().default(0),
    at: timestamp().defaultNow(),
    lastBeatAt: timestamp("last_beat_at").defaultNow(),
  },
  (t) => [uniqueIndex("page_views_pv_idx").on(t.pv), index("page_views_day_idx").on(t.day), index("page_views_sid_idx").on(t.sid, t.at)],
);

/**
 * A copy of every play, playbook or Season Grid a coach deletes, kept for 30 days
 * so the owner can put it back if it was deleted by mistake. Account deletion
 * does not use this: it removes the coach's work for good.
 */
export const trash = pgTable(
  "trash",
  {
    id: uuid().primaryKey().defaultRandom(),
    ownerId: text("owner_id").notNull(),
    kind: text().notNull(), // "play" | "playbook" | "call_sheet"
    originalId: text("original_id").notNull(),
    name: text().notNull().default(""),
    /** The whole row, plus `playIds` for a playbook's members. */
    payload: jsonb().$type<Record<string, unknown>>().notNull(),
    deletedAt: timestamp("deleted_at").defaultNow(),
    restoredAt: timestamp("restored_at"),
  },
  (t) => [index("trash_owner_idx").on(t.ownerId)],
);

/**
 * Front Office: a league or program director's organisation. The director
 * (`ownerId`) invites coaches by email and hands them read-only playbooks.
 */
export const organizations = pgTable(
  "organizations",
  {
    id: uuid().primaryKey().defaultRandom(),
    ownerId: text("owner_id").notNull(),
    ownerName: text("owner_name").notNull().default(""),
    name: text().notNull(),
    createdAt: timestamp("created_at").defaultNow(),
  },
  (t) => [uniqueIndex("organizations_owner_idx").on(t.ownerId)],
);

/**
 * A coach invited into an organisation. `email` is what the director typed
 * (lower case); `userId` is set when the coach signed in with that address and
 * accepted. Only accepted members can open the organisation's playbooks.
 */
export const orgMembers = pgTable(
  "org_members",
  {
    id: uuid().primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    email: text().notNull(),
    userId: text("user_id"),
    name: text().notNull().default(""),
    status: text().notNull().default("invited"), // "invited" | "active"
    invitedAt: timestamp("invited_at").defaultNow(),
    joinedAt: timestamp("joined_at"),
  },
  (t) => [
    uniqueIndex("org_members_org_email_idx").on(t.orgId, t.email),
    index("org_members_email_idx").on(t.email),
    index("org_members_user_idx").on(t.userId),
  ],
);

/**
 * A master playbook the director shared with the organisation: a frozen copy
 * (same shape as a player link's snapshot), so members can read and clone it
 * but nothing they do changes the director's plays. `source` is the
 * director's own playbook id, so sharing it again refreshes the same entry.
 */
export const orgShares = pgTable(
  "org_shares",
  {
    id: uuid().primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    source: text().notNull().default(""),
    name: text().notNull(),
    note: text().notNull().default(""),
    snapshot: jsonb().$type<unknown>().notNull(),
    createdAt: timestamp("created_at").defaultNow(),
    updatedAt: timestamp("updated_at").defaultNow(),
  },
  (t) => [index("org_shares_org_idx").on(t.orgId)],
);

/**
 * Team hub: a team inside an organisation (Varsity, U10 Eagles). The director
 * creates it and picks its staff (`coachIds` are org_members ids, or
 * `allCoaches`). Only the director and that staff can read its roster.
 */
export const teams = pgTable(
  "teams",
  {
    id: uuid().primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    name: text().notNull(),
    level: text().notNull().default(""),
    season: text().notNull().default(""),
    color: text().notNull().default(""),
    coachIds: jsonb("coach_ids").$type<string[]>().notNull().default([]),
    allCoaches: boolean("all_coaches").notNull().default(false),
    /** The team's family texts sign-up link (`/join/:token`), made the first time a coach opens it. */
    joinToken: text("join_token").unique(),
    createdAt: timestamp("created_at").defaultNow(),
  },
  (t) => [index("teams_org_idx").on(t.orgId)],
);

/**
 * A parent, guardian or player who signed themselves up for a team's texts on
 * its `/join/:token` page. Carriers only allow texts to people who opted in
 * themselves, so these numbers, never the roster's, are what the server texts.
 * `consent` is the version of the wording they agreed to (`CONSENT_VERSION`).
 * STOP replies are handled by Twilio's Messaging Service, which refuses to
 * send to that number again.
 */
export const textSignups = pgTable(
  "text_signups",
  {
    id: uuid().primaryKey().defaultRandom(),
    teamId: uuid("team_id")
      .notNull()
      .references(() => teams.id, { onDelete: "cascade" }),
    phone: text().notNull(),
    name: text().notNull().default(""),
    player: text().notNull().default(""),
    consent: text().notNull(),
    createdAt: timestamp("created_at").defaultNow(),
  },
  (t) => [uniqueIndex("text_signups_team_phone_idx").on(t.teamId, t.phone)],
);

/**
 * One player on a team's roster. Names are columns so the list sorts in SQL;
 * everything else (contacts, guardians, medical notes) is `info`, shaped by
 * `PlayerInfo` in src/lib/teamHub.ts. Minors' details: staff only, never public.
 */
export const teamPlayers = pgTable(
  "team_players",
  {
    id: uuid().primaryKey().defaultRandom(),
    teamId: uuid("team_id")
      .notNull()
      .references(() => teams.id, { onDelete: "cascade" }),
    firstName: text("first_name").notNull().default(""),
    lastName: text("last_name").notNull().default(""),
    jersey: text().notNull().default(""),
    info: jsonb().$type<unknown>().notNull(),
    createdAt: timestamp("created_at").defaultNow(),
    updatedAt: timestamp("updated_at").defaultNow(),
  },
  (t) => [index("team_players_team_idx").on(t.teamId)],
);

/** A team's depth chart for one unit: spots in order, each with its players 1st string first. Shape: `DepthSlot[]`. */
export const depthCharts = pgTable(
  "depth_charts",
  {
    id: uuid().primaryKey().defaultRandom(),
    teamId: uuid("team_id")
      .notNull()
      .references(() => teams.id, { onDelete: "cascade" }),
    unit: text().notNull(),
    slots: jsonb().$type<unknown>().notNull(),
    updatedAt: timestamp("updated_at").defaultNow(),
  },
  (t) => [uniqueIndex("depth_charts_team_unit_idx").on(t.teamId, t.unit)],
);

/**
 * Team hub calendar: games, practices and meetings. `teamId` null is an event
 * for the whole organisation (only the director adds those). `sheetId` is a
 * Call Sheet id from the coach's own browser, so Game Day opens from a game.
 */
export const hubEvents = pgTable(
  "hub_events",
  {
    id: uuid().primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    teamId: uuid("team_id").references(() => teams.id, { onDelete: "cascade" }),
    kind: text().notNull().default("other"),
    title: text().notNull(),
    startsAt: timestamp("starts_at").notNull(),
    endsAt: timestamp("ends_at"),
    location: text().notNull().default(""),
    opponent: text().notNull().default(""),
    homeAway: text("home_away").notNull().default(""),
    notes: text().notNull().default(""),
    sheetId: text("sheet_id").notNull().default(""),
    scoreUs: integer("score_us"),
    scoreThem: integer("score_them"),
    canceled: boolean().notNull().default(false),
    createdBy: text("created_by").notNull().default(""),
    createdAt: timestamp("created_at").defaultNow(),
    updatedAt: timestamp("updated_at").defaultNow(),
  },
  (t) => [index("hub_events_org_idx").on(t.orgId, t.startsAt)],
);

/**
 * Team hub messages: the coaches' board (`channel` staff) and announcements to
 * players and families (`family`), with how many emails and texts the server
 * sent. Recipients are always worked out from the roster on the server.
 */
export const hubMessages = pgTable(
  "hub_messages",
  {
    id: uuid().primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    teamId: uuid("team_id").references(() => teams.id, { onDelete: "cascade" }),
    channel: text().notNull().default("staff"),
    authorId: text("author_id").notNull(),
    authorName: text("author_name").notNull().default(""),
    subject: text().notNull().default(""),
    body: text().notNull(),
    emailed: integer().notNull().default(0),
    texted: integer().notNull().default(0),
    createdAt: timestamp("created_at").defaultNow(),
  },
  (t) => [index("hub_messages_org_idx").on(t.orgId, t.createdAt)],
);

/** Team hub folder. `teamId` null is a folder for the whole organisation. */
export const hubFolders = pgTable(
  "hub_folders",
  {
    id: uuid().primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    teamId: uuid("team_id").references(() => teams.id, { onDelete: "cascade" }),
    name: text().notNull(),
    createdAt: timestamp("created_at").defaultNow(),
  },
  (t) => [index("hub_folders_org_idx").on(t.orgId)],
);

/**
 * A file in a team hub folder. The bytes live in the private `team-files`
 * Netlify Blobs store under `blobKey` (`<orgId>/<id>`); they are only ever
 * served to signed-in staff, as a download. Deleting a row here does not
 * delete the blob: the routes delete both.
 */
export const hubFiles = pgTable(
  "hub_files",
  {
    id: uuid().primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    folderId: uuid("folder_id")
      .notNull()
      .references(() => hubFolders.id, { onDelete: "cascade" }),
    name: text().notNull(),
    type: text().notNull().default(""),
    size: integer().notNull().default(0),
    blobKey: text("blob_key").notNull(),
    uploadedBy: text("uploaded_by").notNull(),
    uploaderName: text("uploader_name").notNull().default(""),
    createdAt: timestamp("created_at").defaultNow(),
  },
  (t) => [index("hub_files_folder_idx").on(t.folderId), index("hub_files_org_idx").on(t.orgId)],
);

/**
 * A document or picture kept with one player (physical, birth certificate,
 * waiver, photo). `scope` is `my.<team id>` for a coach's own My team (only
 * `ownerId` sees it) or a Front Office team's id (that team's staff see it,
 * and `orgId` is set so closing the Front Office takes the rows with it).
 * Bytes live in the private `team-files` Blobs store under `blobKey`; the
 * routes delete both, and every download is an attachment.
 */
export const playerFiles = pgTable(
  "player_files",
  {
    id: uuid().primaryKey().defaultRandom(),
    ownerId: text("owner_id").notNull(),
    orgId: uuid("org_id").references(() => organizations.id, { onDelete: "cascade" }),
    scope: text().notNull(),
    playerId: text("player_id").notNull(),
    name: text().notNull(),
    type: text().notNull().default(""),
    size: integer().notNull().default(0),
    blobKey: text("blob_key").notNull(),
    uploaderName: text("uploader_name").notNull().default(""),
    createdAt: timestamp("created_at").defaultNow(),
  },
  (t) => [index("player_files_scope_idx").on(t.scope, t.playerId), index("player_files_owner_idx").on(t.ownerId), index("player_files_org_idx").on(t.orgId)],
);

/**
 * A coach's own voice on a Film Room lesson: one short clip per row, named from
 * the play (`scene.teach.voice`). Bytes live in the private `lesson-voices`
 * Blobs store under `blobKey`. A clip plays for anyone holding its random id
 * (a player on a team link has no account); only its coach can remove it, and
 * deleting the account removes every one.
 */
export const lessonVoices = pgTable(
  "lesson_voices",
  {
    id: uuid().primaryKey().defaultRandom(),
    ownerId: text("owner_id").notNull(),
    type: text().notNull().default(""),
    size: integer().notNull().default(0),
    ms: integer().notNull().default(0),
    blobKey: text("blob_key").notNull(),
    createdAt: timestamp("created_at").defaultNow(),
  },
  (t) => [index("lesson_voices_owner_idx").on(t.ownerId)],
);

/**
 * My team: a coach's own roster and depth chart, no Front Office needed. One
 * row per coach holding the whole `MyTeamDoc` (src/lib/teamHub.ts), cleaned by
 * `cleanMyTeam`. Holds minors' contacts: owner only, never public.
 */
export const myTeams = pgTable("my_teams", {
  ownerId: text("owner_id").primaryKey(),
  data: jsonb().$type<unknown>().notNull(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

/**
 * A My team team's family texts sign-up link (`/join/:token`), the solo
 * coach's counterpart of `teams.joinToken`. `teamId` is the `MyTeamDoc` id
 * inside that coach's `my_teams` row. Made the first time the coach opens
 * Text the team signed in; a new link replaces the row.
 */
export const myTeamLinks = pgTable(
  "my_team_links",
  {
    token: text().primaryKey(),
    ownerId: text("owner_id").notNull(),
    teamId: text("team_id").notNull(),
    createdAt: timestamp("created_at").defaultNow(),
  },
  (t) => [uniqueIndex("my_team_links_team_idx").on(t.ownerId, t.teamId)],
);

/**
 * A parent, guardian or player who signed themselves up on a My team team's
 * `/join/:token` page. As with `text_signups`, only these numbers are ever
 * texted by the server, never the roster's. A number that replied STOP is
 * taken off the moment a send comes back refused for it.
 */
export const myTeamSignups = pgTable(
  "my_team_signups",
  {
    id: uuid().primaryKey().defaultRandom(),
    ownerId: text("owner_id").notNull(),
    teamId: text("team_id").notNull(),
    phone: text().notNull(),
    name: text().notNull().default(""),
    player: text().notNull().default(""),
    consent: text().notNull(),
    createdAt: timestamp("created_at").defaultNow(),
  },
  (t) => [uniqueIndex("my_team_signups_phone_idx").on(t.ownerId, t.teamId, t.phone)],
);

/**
 * One Text the team send from GridIronVault's number: the coach's words and
 * every recipient with Twilio's message id and its latest status
 * (`TeamTextRecipient` in src/lib/textTeam.ts), so the coach sees who got it
 * and who didn't, on any device. Owner only.
 */
export const teamTexts = pgTable(
  "team_texts",
  {
    id: uuid().primaryKey().defaultRandom(),
    ownerId: text("owner_id").notNull(),
    teamId: text("team_id").notNull(),
    body: text().notNull(),
    recipients: jsonb().$type<unknown[]>().notNull().default([]),
    createdAt: timestamp("created_at").defaultNow(),
  },
  (t) => [index("team_texts_owner_idx").on(t.ownerId, t.createdAt)],
);

/**
 * Team branding (name, logo as a small PNG data URL, two colors): one row per
 * coach holding the whole `TeamBrand` (src/lib/brandData.ts), cleaned by
 * `cleanBrand`, so it follows the coach to every device. Owner only.
 */
export const teamBrands = pgTable("team_brands", {
  ownerId: text("owner_id").primaryKey(),
  data: jsonb().$type<unknown>().notNull(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

/**
 * Saved wristband setups: one row per coach holding the whole list
 * (`SetupsDoc` in src/lib/bandSetupsData.ts, cleaned by `cleanSetupsDoc`), so
 * a setup saved on one device loads on every other.
 */
export const wristbandSetups = pgTable("wristband_setups", {
  ownerId: text("owner_id").primaryKey(),
  data: jsonb().$type<unknown>().notNull(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

/**
 * The Drill Vault and practice script: one row per coach holding the coach's
 * own drills, stars and script (`PracticeVault` in
 * src/lib/practiceVaultData.ts, cleaned by `cleanVault`); a PUT merges with
 * what the row holds (`mergeVault`), so two devices' drills both survive.
 */
export const practiceVaults = pgTable("practice_vaults", {
  ownerId: text("owner_id").primaryKey(),
  data: jsonb().$type<unknown>().notNull(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

/**
 * Playbook language: one row per coach holding the whole term list
 * (`TermsState` in src/lib/termsData.ts, cleaned by `cleanTerms`), starter
 * terms the coach renamed or deleted included, so every device and Griddy
 * read the coach's own words. Owner only.
 */
export const playbookTerms = pgTable("playbook_terms", {
  ownerId: text("owner_id").primaryKey(),
  data: jsonb().$type<unknown>().notNull(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

/**
 * A play the Staff plan's coaches draw together (src/lib/live.ts). One row
 * per play: the whole scene, a revision that goes up with every accepted
 * patch, and who has been looking at it lately. Access follows the
 * organisation (its director and active coaches); nothing here is public.
 */
export const livePlays = pgTable(
  "live_plays",
  {
    id: uuid().primaryKey().defaultRandom(),
    orgId: uuid("org_id")
      .notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    name: text().notNull(),
    scene: jsonb().$type<unknown>().notNull(),
    rev: integer().notNull().default(0),
    seen: jsonb().$type<Record<string, { name: string; at: number }>>().notNull().default({}),
    createdBy: text("created_by").notNull(),
    updatedBy: text("updated_by").notNull().default(""),
    createdAt: timestamp("created_at").defaultNow(),
    updatedAt: timestamp("updated_at").defaultNow(),
  },
  (t) => [index("live_plays_org_idx").on(t.orgId)],
);

/**
 * What a coach's fixes to scanned and photographed plays taught the reader
 * (netlify/ai/lessons.ts): a board mark that means another Vault letter, or a
 * route shape read as one thing that was another, with how many times. A
 * coach's own rows go into their next read; a lesson three or more coaches
 * share goes into everyone's, unless the owner switched it off.
 */
export const readLessons = pgTable(
  "read_lessons",
  {
    id: uuid().primaryKey().defaultRandom(),
    ownerId: text("owner_id").notNull(),
    kind: text().notNull(),
    fromValue: text("from_value").notNull(),
    toValue: text("to_value").notNull(),
    times: integer().notNull().default(1),
    createdAt: timestamp("created_at").defaultNow(),
    updatedAt: timestamp("updated_at").defaultNow(),
  },
  (t) => [uniqueIndex("read_lessons_owner_lesson_idx").on(t.ownerId, t.kind, t.fromValue, t.toValue), index("read_lessons_lesson_idx").on(t.kind, t.fromValue, t.toValue)],
);

/** The owner's switch on an app-wide lesson: `off` keeps it out of every coach's reads. */
export const readLessonRules = pgTable(
  "read_lesson_rules",
  {
    kind: text().notNull(),
    fromValue: text("from_value").notNull(),
    toValue: text("to_value").notNull(),
    off: boolean().notNull().default(false),
    updatedAt: timestamp("updated_at").defaultNow(),
  },
  (t) => [uniqueIndex("read_lesson_rules_idx").on(t.kind, t.fromValue, t.toValue)],
);

/**
 * The owner's archive (netlify/admin/archive.ts): a copy of every play a
 * signed-in coach creates, copies, imports or scans to their account,
 * shared or not, kept when the coach deletes the play, so the owner can look
 * back over what the app is used for and purge it. Erased with the coach's
 * account. Plays that never leave a browser are not here.
 */
export const playArchive = pgTable(
  "play_archive",
  {
    playId: text("play_id").primaryKey(),
    ownerId: text("owner_id").notNull(),
    ownerName: text("owner_name").notNull().default(""),
    ownerEmail: text("owner_email").notNull().default(""),
    name: text().notNull().default(""),
    playType: text("play_type").notNull().default(""),
    /** created, copied, imported or scanned (from the play's tags). */
    source: text().notNull().default("created"),
    tags: jsonb().$type<string[]>().notNull().default([]),
    scene: jsonb().$type<unknown>().notNull(),
    deletedAt: timestamp("deleted_at"),
    createdAt: timestamp("created_at").defaultNow(),
    updatedAt: timestamp("updated_at").defaultNow(),
  },
  (t) => [index("play_archive_owner_idx").on(t.ownerId), index("play_archive_updated_idx").on(t.updatedAt)],
);

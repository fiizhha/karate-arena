/**
 * Idempotent schema used for both PGlite (development) and PostgreSQL
 * (production). Kept in sync with `schema.ts`.
 */
export const DDL: string[] = [
  `CREATE TABLE IF NOT EXISTS users (
    id text PRIMARY KEY,
    name text NOT NULL,
    email text NOT NULL,
    password_hash text NOT NULL,
    role text NOT NULL DEFAULT 'user',
    created_at timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS users_email_uq ON users (email)`,
  // Legacy global admins become super admins; new accounts default to 'user'
  // and receive access per competition through competition_members.
  `UPDATE users SET role = 'super_admin' WHERE role = 'admin'`,
  `ALTER TABLE users ALTER COLUMN role SET DEFAULT 'user'`,

  `CREATE TABLE IF NOT EXISTS competitions (
    id text PRIMARY KEY,
    slug text NOT NULL,
    name text NOT NULL,
    venue text,
    city text,
    organizer text,
    start_date text,
    end_date text,
    logo_url text,
    status text NOT NULL DEFAULT 'draft',
    settings jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS competitions_slug_uq ON competitions (slug)`,

  `CREATE TABLE IF NOT EXISTS contingents (
    id text PRIMARY KEY,
    competition_id text NOT NULL REFERENCES competitions(id) ON DELETE CASCADE,
    name text NOT NULL,
    short_name text,
    color text,
    logo_url text,
    created_at timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS contingents_competition_name_uq ON contingents (competition_id, name)`,
  `CREATE INDEX IF NOT EXISTS contingents_competition_idx ON contingents (competition_id)`,

  `CREATE TABLE IF NOT EXISTS events (
    id text PRIMARY KEY,
    competition_id text NOT NULL REFERENCES competitions(id) ON DELETE CASCADE,
    name text NOT NULL,
    code text,
    discipline text NOT NULL DEFAULT 'kata',
    gender text NOT NULL DEFAULT 'mixed',
    age_group text,
    weight_class text,
    bracket_size integer,
    third_place_mode text NOT NULL DEFAULT 'two_bronze',
    kata_mode text NOT NULL DEFAULT 'wkf',
    match_duration_sec integer NOT NULL DEFAULT 180,
    judges_count integer NOT NULL DEFAULT 5,
    tatami integer,
    status text NOT NULL DEFAULT 'draft',
    sort_order integer NOT NULL DEFAULT 0,
    created_at timestamptz NOT NULL DEFAULT now()
  )`,
  // Existing databases created before the tatami column was introduced.
  `ALTER TABLE events ADD COLUMN IF NOT EXISTS tatami integer`,
  `CREATE INDEX IF NOT EXISTS events_competition_idx ON events (competition_id)`,
  `CREATE INDEX IF NOT EXISTS events_tatami_idx ON events (competition_id, tatami)`,

  `CREATE TABLE IF NOT EXISTS athletes (
    id text PRIMARY KEY,
    competition_id text NOT NULL REFERENCES competitions(id) ON DELETE CASCADE,
    contingent_id text REFERENCES contingents(id) ON DELETE SET NULL,
    name text NOT NULL,
    gender text,
    birth_date text,
    weight text,
    bib_no integer,
    created_at timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE INDEX IF NOT EXISTS athletes_competition_idx ON athletes (competition_id)`,
  `CREATE INDEX IF NOT EXISTS athletes_name_idx ON athletes (name)`,

  `CREATE TABLE IF NOT EXISTS entries (
    id text PRIMARY KEY,
    event_id text NOT NULL REFERENCES events(id) ON DELETE CASCADE,
    athlete_id text NOT NULL REFERENCES athletes(id) ON DELETE CASCADE,
    seed integer,
    status text NOT NULL DEFAULT 'active',
    created_at timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS entries_event_athlete_uq ON entries (event_id, athlete_id)`,
  `CREATE INDEX IF NOT EXISTS entries_event_idx ON entries (event_id)`,

  `CREATE TABLE IF NOT EXISTS draws (
    id text PRIMARY KEY,
    event_id text NOT NULL REFERENCES events(id) ON DELETE CASCADE,
    version integer NOT NULL DEFAULT 1,
    status text NOT NULL DEFAULT 'draft',
    method text NOT NULL DEFAULT 'random',
    settings jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at timestamptz NOT NULL DEFAULT now(),
    published_at timestamptz
  )`,
  `CREATE INDEX IF NOT EXISTS draws_event_idx ON draws (event_id)`,

  `CREATE TABLE IF NOT EXISTS draw_slots (
    id text PRIMARY KEY,
    draw_id text NOT NULL REFERENCES draws(id) ON DELETE CASCADE,
    position integer NOT NULL,
    entry_id text REFERENCES entries(id) ON DELETE SET NULL
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS draw_slots_draw_position_uq ON draw_slots (draw_id, position)`,
  `CREATE INDEX IF NOT EXISTS draw_slots_draw_idx ON draw_slots (draw_id)`,

  `CREATE TABLE IF NOT EXISTS matches (
    id text PRIMARY KEY,
    draw_id text NOT NULL REFERENCES draws(id) ON DELETE CASCADE,
    event_id text NOT NULL REFERENCES events(id) ON DELETE CASCADE,
    round_index integer NOT NULL,
    match_index integer NOT NULL,
    match_no integer NOT NULL,
    is_bronze boolean NOT NULL DEFAULT false,
    entry_a_id text REFERENCES entries(id) ON DELETE SET NULL,
    entry_b_id text REFERENCES entries(id) ON DELETE SET NULL,
    winner_entry_id text REFERENCES entries(id) ON DELETE SET NULL,
    loser_entry_id text REFERENCES entries(id) ON DELETE SET NULL,
    score_a integer,
    score_b integer,
    status text NOT NULL DEFAULT 'pending',
    tatami integer,
    order_no integer,
    result jsonb,
    started_at timestamptz,
    completed_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE INDEX IF NOT EXISTS matches_draw_idx ON matches (draw_id)`,
  `CREATE INDEX IF NOT EXISTS matches_event_idx ON matches (event_id)`,
  `CREATE INDEX IF NOT EXISTS matches_tatami_idx ON matches (event_id, tatami)`,
  `CREATE INDEX IF NOT EXISTS matches_match_no_idx ON matches (draw_id, match_no)`,

  `CREATE TABLE IF NOT EXISTS results (
    id text PRIMARY KEY,
    event_id text NOT NULL REFERENCES events(id) ON DELETE CASCADE,
    entry_id text NOT NULL REFERENCES entries(id) ON DELETE CASCADE,
    rank_no integer NOT NULL,
    medal text,
    created_at timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS results_event_entry_uq ON results (event_id, entry_id)`,
  `CREATE INDEX IF NOT EXISTS results_event_idx ON results (event_id)`,

  `CREATE TABLE IF NOT EXISTS devices (
    id text PRIMARY KEY,
    competition_id text NOT NULL REFERENCES competitions(id) ON DELETE CASCADE,
    name text NOT NULL,
    tatami integer NOT NULL DEFAULT 1,
    pairing_code text NOT NULL,
    token_hash text,
    status text NOT NULL DEFAULT 'unpaired',
    last_seen_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS devices_pairing_code_uq ON devices (pairing_code)`,
  `CREATE INDEX IF NOT EXISTS devices_competition_idx ON devices (competition_id)`,
  `CREATE INDEX IF NOT EXISTS devices_token_idx ON devices (token_hash)`,

  `CREATE TABLE IF NOT EXISTS audit_logs (
    id text PRIMARY KEY,
    competition_id text,
    user_id text,
    action text NOT NULL,
    payload jsonb,
    created_at timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE INDEX IF NOT EXISTS audit_logs_competition_idx ON audit_logs (competition_id)`,

  `CREATE TABLE IF NOT EXISTS competition_members (
    competition_id text NOT NULL REFERENCES competitions(id) ON DELETE CASCADE,
    user_id text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role text NOT NULL DEFAULT 'admin',
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (competition_id, user_id)
  )`,
  `CREATE INDEX IF NOT EXISTS competition_members_user_idx ON competition_members (user_id)`,
  // Exactly one owner per competition.
  `CREATE UNIQUE INDEX IF NOT EXISTS competition_members_one_owner_uq ON competition_members (competition_id) WHERE role = 'owner'`,

  `CREATE TABLE IF NOT EXISTS competition_invitations (
    id text PRIMARY KEY,
    competition_id text NOT NULL REFERENCES competitions(id) ON DELETE CASCADE,
    email text NOT NULL,
    role text NOT NULL DEFAULT 'admin',
    token_hash text NOT NULL,
    created_by text REFERENCES users(id) ON DELETE SET NULL,
    expires_at timestamptz NOT NULL,
    accepted_at timestamptz,
    accepted_by text REFERENCES users(id) ON DELETE SET NULL,
    revoked_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS competition_invitations_token_uq ON competition_invitations (token_hash)`,
  `CREATE INDEX IF NOT EXISTS competition_invitations_competition_idx ON competition_invitations (competition_id)`,

  // Backfill: competitions created before per-competition ownership existed are
  // assigned to the earliest super admin (including legacy global admins, so
  // this also works when run before the role UPDATE above). Idempotent: skips
  // competitions that already have an owner.
  `INSERT INTO competition_members (competition_id, user_id, role)
   SELECT c.id, u.id, 'owner'
   FROM competitions c
   CROSS JOIN LATERAL (
     SELECT id FROM users WHERE role IN ('super_admin', 'admin') ORDER BY created_at ASC, id ASC LIMIT 1
   ) AS u
   WHERE NOT EXISTS (
     SELECT 1 FROM competition_members m WHERE m.competition_id = c.id AND m.role = 'owner'
   )
   ON CONFLICT (competition_id, user_id) DO NOTHING`,

  // Account-level invitations: accepting one creates (or promotes) an Owner
  // account that may create one competition of its own.
  `CREATE TABLE IF NOT EXISTS account_invitations (
    id text PRIMARY KEY,
    email text NOT NULL,
    token_hash text NOT NULL,
    created_by text REFERENCES users(id) ON DELETE SET NULL,
    expires_at timestamptz NOT NULL,
    accepted_at timestamptz,
    accepted_by text REFERENCES users(id) ON DELETE SET NULL,
    revoked_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS account_invitations_token_uq ON account_invitations (token_hash)`,
  `CREATE INDEX IF NOT EXISTS account_invitations_email_idx ON account_invitations (email)`,

  // Backfill: accounts that already own a competition keep the right to create
  // one after the Owner role is introduced. Idempotent.
  `UPDATE users SET role = 'owner'
   WHERE role = 'user'
     AND EXISTS (
       SELECT 1 FROM competition_members m WHERE m.user_id = users.id AND m.role = 'owner'
     )`,
];

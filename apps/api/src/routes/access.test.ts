import { PGlite } from '@electric-sql/pglite';
import bcrypt from 'bcryptjs';
import { and, eq, sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/pglite';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ensureSchema, useDbForTests, type Db } from '../db';
import { DDL } from '../db/ddl';
import * as schema from '../db/schema';
import { hashToken, newId } from '../lib/ids';
import { buildServer } from '../server';

const PASSWORD = 'rahasia123';
const PASSWORD_HASH = bcrypt.hashSync(PASSWORD, 4);
const SHEET_WEBAPP = 'https://script.google.com/macros/s/AKfycbTestDeployment/exec';
const SHEET_TOKEN = 'sheet-secret-token';
const SHEET_URL = 'https://docs.google.com/spreadsheets/d/1AbCdEfGhIjKlMnOpQrStUvWxYz/edit';

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

interface CompetitionJson {
  id: string;
  slug: string;
  name: string;
  ownerName: string | null;
  myRole: string;
  canManage: boolean;
}

interface InvitationJson {
  id: string;
  email: string;
  role: string;
  expiresAt: string;
  expired: boolean;
}

interface InvitationCreatedJson {
  invitation: InvitationJson;
  token: string;
  path: string;
}

interface AcceptJson {
  token: string;
  user: { id: string; name: string; email: string; role: string; isSuperAdmin: boolean };
  competition: { id: string; slug: string; name: string };
  joined: boolean;
}

interface MembersJson {
  members: Array<{ userId: string; name: string; email: string; role: string }>;
  invitations: InvitationJson[];
  me: { role: string; canManage: boolean };
}

interface PreviewJson {
  invitation: {
    competitionId: string;
    competitionName: string;
    competitionSlug: string;
    competitionVenue: string | null;
    competitionCity: string | null;
    competitionStatus: string;
    email: string;
    role: string;
    expiresAt: string;
    existingAccount: boolean;
  };
}

interface BracketSheetJson {
  config: {
    spreadsheetUrl: string | null;
    webAppUrl: string | null;
    token: string | null;
    hasToken: boolean;
    configured: boolean;
  };
  canManage: boolean;
}

let client: PGlite;
let db: Db;
let app: FastifyInstance;
let emailCounter = 0;

function uniqueEmail(prefix: string): string {
  emailCounter += 1;
  return `${prefix}.${emailCounter}@contoh.id`;
}

async function createAccount(
  name: string,
  role: 'user' | 'admin' | 'super_admin' = 'user',
  email?: string,
) {
  const id = newId();
  const address = (email ?? uniqueEmail('user')).trim().toLowerCase();
  await db
    .insert(schema.users)
    .values({ id, name, email: address, passwordHash: PASSWORD_HASH, role });
  return { id, name, email: address, role };
}

async function login(email: string, password = PASSWORD): Promise<string> {
  const res = await app.inject({
    method: 'POST',
    url: '/api/auth/login',
    payload: { email, password },
  });
  expect(res.statusCode, res.body).toBe(200);
  return (res.json() as { token: string }).token;
}

function bearer(token: string): { authorization: string } {
  return { authorization: `Bearer ${token}` };
}

async function call(method: Method, url: string, token: string | null, payload?: unknown) {
  return app.inject({
    method,
    url,
    headers: token ? bearer(token) : undefined,
    ...(payload !== undefined ? { payload: payload as Record<string, unknown> } : {}),
  });
}

async function expectStatus(
  method: Method,
  url: string,
  token: string | null,
  status: number,
  payload?: unknown,
) {
  const res = await call(method, url, token, payload);
  expect(res.statusCode, `${method} ${url} → ${res.statusCode} ${res.body}`).toBe(status);
  return res;
}

async function createCompetition(token: string, name: string): Promise<CompetitionJson> {
  const res = await expectStatus('POST', '/api/competitions', token, 201, { name });
  return (res.json() as { competition: CompetitionJson }).competition;
}

async function invite(
  ownerToken: string,
  competitionId: string,
  email: string,
): Promise<InvitationCreatedJson> {
  const res = await expectStatus('POST', `/api/competitions/${competitionId}/invitations`, ownerToken, 201, {
    email,
  });
  return res.json() as InvitationCreatedJson;
}

async function addAdmin(
  ownerToken: string,
  competitionId: string,
  name: string,
  email?: string,
): Promise<AcceptJson['user'] & { token: string; invitationId: string }> {
  const address = (email ?? uniqueEmail('admin')).toLowerCase();
  const created = await invite(ownerToken, competitionId, address);
  const res = await expectStatus(
    'POST',
    `/api/invitations/${created.token}/accept`,
    null,
    200,
    { name, password: PASSWORD },
  );
  const body = res.json() as AcceptJson;
  return { ...body.user, token: body.token, invitationId: created.invitation.id };
}

beforeAll(async () => {
  client = new PGlite();
  await client.waitReady;
  db = drizzle(client, { schema }) as unknown as Db;
  await ensureSchema(db);
  useDbForTests(db, async () => {
    await client.close();
  });
  ({ app } = await buildServer({ bootstrap: false, socketIo: false }));
});

afterAll(async () => {
  await app.close();
});

describe('competition ownership & isolation', () => {
  it('makes the creator the owner and lists it with owner metadata', async () => {
    const owner = await createAccount('Pemilik Satu');
    const outsider = await createAccount('Orang Luar');
    const ownerToken = await login(owner.email);
    const outsiderToken = await login(outsider.email);

    const comp = await createCompetition(ownerToken, 'Kejuaraan Pemilik');
    expect(comp).toMatchObject({
      myRole: 'owner',
      canManage: true,
      ownerName: owner.name,
    });

    const [member] = await db
      .select()
      .from(schema.competitionMembers)
      .where(eq(schema.competitionMembers.competitionId, comp.id));
    expect(member).toMatchObject({ userId: owner.id, role: 'owner' });

    const ownerList = (
      await expectStatus('GET', '/api/competitions', ownerToken, 200)
    ).json() as { competitions: CompetitionJson[] };
    expect(ownerList.competitions.find((row) => row.id === comp.id)).toMatchObject({
      myRole: 'owner',
      canManage: true,
      ownerName: owner.name,
    });

    const outsiderList = (
      await expectStatus('GET', '/api/competitions', outsiderToken, 200)
    ).json() as { competitions: CompetitionJson[] };
    expect(outsiderList.competitions.some((row) => row.id === comp.id)).toBe(false);

    const detail = await expectStatus('GET', `/api/competitions/${comp.id}`, ownerToken, 200);
    expect((detail.json() as { competition: CompetitionJson }).competition).toMatchObject({
      id: comp.id,
      myRole: 'owner',
      canManage: true,
      ownerName: owner.name,
    });
  });

  it('enforces exactly one owner per competition through the partial unique index', async () => {
    const owner = await createAccount('Pemilik Tunggal');
    const ownerToken = await login(owner.email);
    const comp = await createCompetition(ownerToken, 'Kompetisi Pemilik Tunggal');
    const second = await createAccount('Pemilik Kedua');

    await expect(
      db.insert(schema.competitionMembers).values({
        competitionId: comp.id,
        userId: second.id,
        role: 'owner',
      }),
    ).rejects.toThrow();

    const rows = await db
      .select()
      .from(schema.competitionMembers)
      .where(eq(schema.competitionMembers.competitionId, comp.id));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ userId: owner.id, role: 'owner' });
  });

  it('hides a competition and its resources from non-members with 404', async () => {
    const owner = await createAccount('Pemilik Rahasia');
    const outsider = await createAccount('Bukan Anggota');
    const ownerToken = await login(owner.email);
    const outsiderToken = await login(outsider.email);

    const comp = await createCompetition(ownerToken, 'Kompetisi Tertutup');
    const eventRes = await expectStatus('POST', `/api/competitions/${comp.id}/events`, ownerToken, 201, {
      name: 'Kata Beregu',
      discipline: 'kata',
    });
    const eventId = (eventRes.json() as { event: { id: string } }).event.id;

    const checks: Array<[Method, string, unknown?]> = [
      ['GET', `/api/competitions/${comp.id}`],
      ['PATCH', `/api/competitions/${comp.id}`, { name: 'Bajak Nama' }],
      ['DELETE', `/api/competitions/${comp.id}`],
      ['POST', `/api/competitions/${comp.id}/reset`, { draws: true }],
      ['GET', `/api/competitions/${comp.id}/events`],
      ['POST', `/api/competitions/${comp.id}/events`, { name: 'Nomor Bajak' }],
      ['GET', `/api/events/${eventId}`],
      ['PATCH', `/api/events/${eventId}`, { name: 'Nomor Bajak' }],
      ['DELETE', `/api/events/${eventId}`],
      ['GET', `/api/events/${eventId}/matches`],
      ['GET', `/api/competitions/${comp.id}/members`],
      ['GET', `/api/competitions/${comp.id}/athletes`],
      ['GET', `/api/competitions/${comp.id}/contingents`],
      ['GET', `/api/competitions/${comp.id}/devices`],
      ['POST', `/api/competitions/${comp.id}/invitations`, { email: 'x@contoh.id' }],
      ['GET', `/api/competitions/${comp.id}/bracket-sheet`],
      ['PUT', `/api/competitions/${comp.id}/bracket-sheet`, {}],
      ['GET', `/api/competitions/${comp.id}/schedule`],
    ];
    for (const [method, url, payload] of checks) {
      const res = await expectStatus(method, url, outsiderToken, 404, payload);
      expect(res.json().code, `${method} ${url}`).toBe('not_found');
    }

    const [still] = await db
      .select()
      .from(schema.competitions)
      .where(eq(schema.competitions.id, comp.id));
    expect(still?.name).toBe('Kompetisi Tertutup');
    const [eventStill] = await db.select().from(schema.events).where(eq(schema.events.id, eventId));
    expect(eventStill?.name).toBe('Kata Beregu');
  });

  it('keeps the Admin of one competition out of another competition', async () => {
    const ownerA = await createAccount('Pemilik A');
    const ownerB = await createAccount('Pemilik B');
    const tokenA = await login(ownerA.email);
    const tokenB = await login(ownerB.email);
    const compA = await createCompetition(tokenA, 'Kompetisi A');
    const compB = await createCompetition(tokenB, 'Kompetisi B');
    const adminA = await addAdmin(tokenA, compA.id, 'Admin A');

    await expectStatus('GET', `/api/competitions/${compA.id}`, adminA.token, 200);
    await expectStatus('GET', `/api/competitions/${compB.id}`, adminA.token, 404);
    await expectStatus('GET', `/api/competitions/${compB.id}/members`, adminA.token, 404);
    const list = (
      await expectStatus('GET', '/api/competitions', adminA.token, 200)
    ).json() as { competitions: CompetitionJson[] };
    expect(list.competitions.map((row) => row.id)).toEqual([compA.id]);
  });
});

describe('per-competition roles', () => {
  it('lets an Admin run operations and manage devices but blocks owner-only actions', async () => {
    const owner = await createAccount('Pemilik Peran');
    const ownerToken = await login(owner.email);
    const comp = await createCompetition(ownerToken, 'Kompetisi Peran');
    const admin = await addAdmin(ownerToken, comp.id, 'Admin Peran');
    const adminToken = admin.token;

    const detail = await expectStatus('GET', `/api/competitions/${comp.id}`, adminToken, 200);
    expect((detail.json() as { competition: CompetitionJson }).competition).toMatchObject({
      id: comp.id,
      myRole: 'admin',
      canManage: false,
      ownerName: owner.name,
    });
    const list = (
      await expectStatus('GET', '/api/competitions', adminToken, 200)
    ).json() as { competitions: CompetitionJson[] };
    expect(list.competitions).toHaveLength(1);
    expect(list.competitions[0]).toMatchObject({
      id: comp.id,
      myRole: 'admin',
      canManage: false,
      ownerName: owner.name,
    });

    // Tournament operations and devices are open to Admins.
    await expectStatus('PATCH', `/api/competitions/${comp.id}`, adminToken, 200, {
      venue: 'GOR Admin',
    });
    const eventRes = await expectStatus('POST', `/api/competitions/${comp.id}/events`, adminToken, 201, {
      name: 'Kata Perorangan',
      discipline: 'kata',
    });
    const eventId = (eventRes.json() as { event: { id: string } }).event.id;
    await expectStatus('PATCH', `/api/events/${eventId}`, adminToken, 200, { tatami: 1 });
    await expectStatus('GET', `/api/competitions/${comp.id}/events`, adminToken, 200);
    const athleteRes = await expectStatus('POST', `/api/competitions/${comp.id}/athletes`, adminToken, 201, {
      name: 'Atlet Admin',
      contingentName: 'Kontingen Admin',
    });
    const athleteId = (athleteRes.json() as { athlete: { id: string } }).athlete.id;
    await expectStatus('PATCH', `/api/athletes/${athleteId}`, adminToken, 200, { weight: '55 kg' });
    await expectStatus('GET', `/api/competitions/${comp.id}/athletes`, adminToken, 200);
    await expectStatus('POST', `/api/competitions/${comp.id}/devices`, adminToken, 201, {
      name: 'Tatami Admin',
      tatami: 2,
    });
    await expectStatus('GET', `/api/competitions/${comp.id}/devices`, adminToken, 200);

    const pending = await invite(ownerToken, comp.id, uniqueEmail('admin-blokir'));

    // Owner-only actions are rejected for Admins.
    const denied: Array<[Method, string, unknown?]> = [
      ['POST', `/api/competitions/${comp.id}/reset`, { draws: true }],
      ['DELETE', `/api/competitions/${comp.id}`],
      ['POST', `/api/competitions/${comp.id}/invitations`, { email: uniqueEmail('tidak-boleh') }],
      ['POST', `/api/competitions/${comp.id}/invitations/${pending.invitation.id}/revoke`],
      ['POST', `/api/competitions/${comp.id}/invitations/${pending.invitation.id}/regenerate`],
      ['DELETE', `/api/competitions/${comp.id}/members/${owner.id}`],
      ['DELETE', `/api/competitions/${comp.id}/members/${admin.id}`],
      ['PUT', `/api/competitions/${comp.id}/bracket-sheet`, { webAppUrl: SHEET_WEBAPP }],
      ['POST', `/api/competitions/${comp.id}/bracket-sheet/test`, {}],
    ];
    for (const [method, url, payload] of denied) {
      const res = await expectStatus(method, url, adminToken, 403, payload);
      expect(res.json().code, `${method} ${url}`).toBe('forbidden');
    }

    // Nothing the Admin attempted took effect.
    const [stored] = await db
      .select()
      .from(schema.competitions)
      .where(eq(schema.competitions.id, comp.id));
    expect(stored?.venue).toBe('GOR Admin');
    const [inviteStill] = await db
      .select()
      .from(schema.competitionInvitations)
      .where(eq(schema.competitionInvitations.id, pending.invitation.id));
    expect(inviteStill?.revokedAt).toBeNull();
    const memberRows = await db
      .select()
      .from(schema.competitionMembers)
      .where(eq(schema.competitionMembers.competitionId, comp.id));
    expect(memberRows).toHaveLength(2);

    // The owner can do all of it.
    await expectStatus('POST', `/api/competitions/${comp.id}/reset`, ownerToken, 200, { draws: true });
    await expectStatus('DELETE', `/api/competitions/${comp.id}/members/${pending.invitation.id}`, ownerToken, 404);
    await expectStatus(
      'POST',
      `/api/competitions/${comp.id}/invitations/${pending.invitation.id}/revoke`,
      ownerToken,
      200,
    );
  });

  it('exposes the Sheets token only to the Owner and blocks Admin configuration', async () => {
    const owner = await createAccount('Pemilik Sheets');
    const ownerToken = await login(owner.email);
    const comp = await createCompetition(ownerToken, 'Kompetisi Sheets');
    const admin = await addAdmin(ownerToken, comp.id, 'Admin Sheets');

    const initial = (
      await expectStatus('GET', `/api/competitions/${comp.id}/bracket-sheet`, admin.token, 200)
    ).json() as BracketSheetJson;
    expect(initial.canManage).toBe(false);
    expect(initial.config.token).toBeNull();
    expect(initial.config.configured).toBe(false);

    const saved = (
      await expectStatus('PUT', `/api/competitions/${comp.id}/bracket-sheet`, ownerToken, 200, {
        spreadsheetUrl: SHEET_URL,
        webAppUrl: SHEET_WEBAPP,
        token: SHEET_TOKEN,
      })
    ).json() as BracketSheetJson;
    expect(saved.canManage).toBe(true);
    expect(saved.config).toMatchObject({
      spreadsheetUrl: SHEET_URL,
      webAppUrl: SHEET_WEBAPP,
      token: SHEET_TOKEN,
    });

    const ownerView = (
      await expectStatus('GET', `/api/competitions/${comp.id}/bracket-sheet`, ownerToken, 200)
    ).json() as BracketSheetJson;
    expect(ownerView.canManage).toBe(true);
    expect(ownerView.config.token).toBe(SHEET_TOKEN);

    const adminView = (
      await expectStatus('GET', `/api/competitions/${comp.id}/bracket-sheet`, admin.token, 200)
    ).json() as BracketSheetJson;
    expect(adminView.canManage).toBe(false);
    expect(adminView.config).toMatchObject({
      spreadsheetUrl: SHEET_URL,
      webAppUrl: SHEET_WEBAPP,
      token: null,
      hasToken: true,
      configured: true,
    });

    await expectStatus('PUT', `/api/competitions/${comp.id}/bracket-sheet`, admin.token, 403, {
      token: 'dibajak',
    });
    await expectStatus('POST', `/api/competitions/${comp.id}/bracket-sheet/test`, admin.token, 403, {});

    const [stored] = await db
      .select()
      .from(schema.competitions)
      .where(eq(schema.competitions.id, comp.id));
    const bracketSheet = (stored?.settings as { bracketSheet?: { token?: string } } | undefined)
      ?.bracketSheet;
    expect(bracketSheet?.token).toBe(SHEET_TOKEN);
  });

  it('lets a legacy global admin act as super admin on every competition', async () => {
    const owner = await createAccount('Pemilik Super');
    const ownerToken = await login(owner.email);
    const compA = await createCompetition(ownerToken, 'Kompetisi Super A');
    const compB = await createCompetition(ownerToken, 'Kompetisi Super B');
    const legacy = await createAccount('Admin Lama', 'admin');
    const legacyToken = await login(legacy.email);

    const me = await expectStatus('GET', '/api/auth/me', legacyToken, 200);
    expect((me.json() as { user: Record<string, unknown> }).user).toMatchObject({
      id: legacy.id,
      role: 'admin',
      isSuperAdmin: true,
    });

    const list = (
      await expectStatus('GET', '/api/competitions', legacyToken, 200)
    ).json() as { competitions: CompetitionJson[] };
    expect(list.competitions.find((row) => row.id === compA.id)).toMatchObject({
      myRole: 'super_admin',
      canManage: true,
      ownerName: owner.name,
    });
    expect(list.competitions.some((row) => row.id === compB.id)).toBe(true);

    const detail = await expectStatus('GET', `/api/competitions/${compA.id}`, legacyToken, 200);
    expect((detail.json() as { competition: CompetitionJson }).competition).toMatchObject({
      myRole: 'super_admin',
      canManage: true,
    });

    // The override does not add a membership row.
    const memberRows = await db
      .select()
      .from(schema.competitionMembers)
      .where(eq(schema.competitionMembers.competitionId, compA.id));
    expect(memberRows.map((row) => row.userId)).toEqual([owner.id]);

    const invited = await invite(legacyToken, compA.id, uniqueEmail('super-invite'));
    expect(invited.invitation.role).toBe('admin');
    const membersView = (
      await expectStatus('GET', `/api/competitions/${compA.id}/members`, legacyToken, 200)
    ).json() as MembersJson;
    expect(membersView.me).toEqual({ role: 'super_admin', canManage: true });
    expect(membersView.invitations.map((row) => row.id)).toEqual([invited.invitation.id]);

    await expectStatus('PATCH', `/api/competitions/${compA.id}`, legacyToken, 200, {
      city: 'Kota Super',
    });
    await expectStatus('PUT', `/api/competitions/${compA.id}/bracket-sheet`, legacyToken, 200, {
      token: SHEET_TOKEN,
    });
    const sheet = (
      await expectStatus('GET', `/api/competitions/${compA.id}/bracket-sheet`, legacyToken, 200)
    ).json() as BracketSheetJson;
    expect(sheet.config.token).toBe(SHEET_TOKEN);
    expect(sheet.canManage).toBe(true);
    await expectStatus('POST', `/api/competitions/${compA.id}/reset`, legacyToken, 200, {
      draws: true,
    });

    // The owner still cannot be removed, even by a super admin.
    const removeOwner = await expectStatus(
      'DELETE',
      `/api/competitions/${compA.id}/members/${owner.id}`,
      legacyToken,
      409,
    );
    expect(removeOwner.json().error).toContain('Pemilik');

    // A super admin can delete another user's competition...
    await expectStatus('DELETE', `/api/competitions/${compB.id}`, legacyToken, 200);

    // ...and create one, becoming its owner in the membership table.
    const created = await createCompetition(legacyToken, 'Kompetisi Buatan Super');
    expect(created).toMatchObject({
      myRole: 'super_admin',
      canManage: true,
      ownerName: legacy.name,
    });
    const [membership] = await db
      .select()
      .from(schema.competitionMembers)
      .where(
        and(
          eq(schema.competitionMembers.competitionId, created.id),
          eq(schema.competitionMembers.userId, legacy.id),
        ),
      );
    expect(membership).toMatchObject({ role: 'owner' });
  });

  it('treats the canonical super_admin role the same way', async () => {
    const owner = await createAccount('Pemilik Kanonik');
    const ownerToken = await login(owner.email);
    const comp = await createCompetition(ownerToken, 'Kompetisi Kanonik');
    const superAdmin = await createAccount('Super Admin Kanonik', 'super_admin');
    const token = await login(superAdmin.email);

    const loginRes = await call('POST', '/api/auth/login', null, {
      email: superAdmin.email,
      password: PASSWORD,
    });
    expect((loginRes.json() as { user: Record<string, unknown> }).user).toMatchObject({
      role: 'super_admin',
      isSuperAdmin: true,
    });
    const me = await expectStatus('GET', '/api/auth/me', token, 200);
    expect((me.json() as { user: Record<string, unknown> }).user).toMatchObject({
      role: 'super_admin',
      isSuperAdmin: true,
    });

    const detail = await expectStatus('GET', `/api/competitions/${comp.id}`, token, 200);
    expect((detail.json() as { competition: CompetitionJson }).competition).toMatchObject({
      myRole: 'super_admin',
      canManage: true,
    });
    await expectStatus('POST', `/api/competitions/${comp.id}/reset`, token, 200, { draws: true });
    await expectStatus('DELETE', `/api/competitions/${comp.id}`, token, 200);
  });

  it('applies member removal and global role changes immediately to existing tokens', async () => {
    const owner = await createAccount('Pemilik Segera');
    const ownerToken = await login(owner.email);
    const comp = await createCompetition(ownerToken, 'Kompetisi Segera');
    const admin = await addAdmin(ownerToken, comp.id, 'Admin Segera');
    const outsider = await createAccount('Orang Luar Segera');
    const outsiderToken = await login(outsider.email);

    await expectStatus('GET', `/api/competitions/${comp.id}`, admin.token, 200);

    const removed = await expectStatus(
      'DELETE',
      `/api/competitions/${comp.id}/members/${admin.id}`,
      ownerToken,
      200,
    );
    expect(removed.json()).toEqual({ ok: true });

    // The same token loses access on the next request.
    await expectStatus('GET', `/api/competitions/${comp.id}`, admin.token, 404);
    await expectStatus('GET', `/api/competitions/${comp.id}/members`, admin.token, 404);
    const adminList = (
      await expectStatus('GET', '/api/competitions', admin.token, 200)
    ).json() as { competitions: CompetitionJson[] };
    expect(adminList.competitions.some((row) => row.id === comp.id)).toBe(false);
    // The account itself still works.
    await expectStatus('GET', '/api/auth/me', admin.token, 200);
    // Removing again (or removing the owner) is rejected.
    await expectStatus('DELETE', `/api/competitions/${comp.id}/members/${admin.id}`, ownerToken, 404);
    const removeOwner = await expectStatus(
      'DELETE',
      `/api/competitions/${comp.id}/members/${owner.id}`,
      ownerToken,
      409,
    );
    expect(removeOwner.json().code).toBe('conflict');

    // Global role changes are read from the database, never from the token.
    await expectStatus('GET', `/api/competitions/${comp.id}`, outsiderToken, 404);
    const forged = app.jwt.sign(
      { sub: outsider.id, email: outsider.email, name: outsider.name, role: 'super_admin' },
      { expiresIn: '1h' },
    );
    await expectStatus('GET', `/api/competitions/${comp.id}`, forged, 404);

    await db
      .update(schema.users)
      .set({ role: 'super_admin' })
      .where(eq(schema.users.id, outsider.id));
    const promoted = await expectStatus('GET', `/api/competitions/${comp.id}`, outsiderToken, 200);
    expect((promoted.json() as { competition: CompetitionJson }).competition.myRole).toBe(
      'super_admin',
    );
    await db.update(schema.users).set({ role: 'user' }).where(eq(schema.users.id, outsider.id));
    await expectStatus('GET', `/api/competitions/${comp.id}`, outsiderToken, 404);

    // A JWT for a deleted account is rejected with 401.
    const ghostId = newId();
    const ghostToken = app.jwt.sign(
      { sub: ghostId, email: 'hantu@contoh.id', name: 'Hantu', role: 'user' },
      { expiresIn: '1h' },
    );
    await expectStatus('GET', `/api/competitions/${comp.id}`, ghostToken, 401);
  });

  it('keeps paired-device operator tokens working and scopes web operators to members', async () => {
    const owner = await createAccount('Pemilik Perangkat');
    const ownerToken = await login(owner.email);
    const comp = await createCompetition(ownerToken, 'Kompetisi Perangkat');
    const admin = await addAdmin(ownerToken, comp.id, 'Admin Perangkat');

    const eventRes = await expectStatus('POST', `/api/competitions/${comp.id}/events`, admin.token, 201, {
      name: 'Kata Perangkat',
      discipline: 'kata',
    });
    const eventId = (eventRes.json() as { event: { id: string } }).event.id;

    const deviceRes = await expectStatus('POST', `/api/competitions/${comp.id}/devices`, admin.token, 201, {
      name: 'Tatami 1',
      tatami: 1,
    });
    const pairingCode = (deviceRes.json() as { device: { pairingCode: string } }).device.pairingCode;

    // Public pairing endpoint stays unauthenticated and exchanges the code for a device token.
    const paired = await expectStatus('POST', '/api/devices/pair', null, 200, { code: pairingCode });
    const deviceToken = (paired.json() as { token: string }).token;
    expect(deviceToken.startsWith('dev_')).toBe(true);

    const me = await expectStatus('GET', '/api/devices/me', deviceToken, 200);
    expect((me.json() as { competition: { id: string } }).competition.id).toBe(comp.id);
    await expectStatus('POST', '/api/devices/heartbeat', deviceToken, 200, {});
    await expectStatus('GET', '/api/devices/pack', deviceToken, 200);

    // A device token is not a web session.
    await expectStatus('GET', '/api/auth/me', deviceToken, 401);

    // Web operators must be members of the competition that owns the event.
    await expectStatus('GET', `/api/events/${eventId}/matches`, admin.token, 200);
    const outsider = await createAccount('Orang Luar Perangkat');
    const outsiderToken = await login(outsider.email);
    await expectStatus('GET', `/api/events/${eventId}/matches`, outsiderToken, 404);
  });

  it('guards the import commit by the target competition', async () => {
    const owner = await createAccount('Pemilik Impor');
    const outsider = await createAccount('Orang Luar Impor');
    const ownerToken = await login(owner.email);
    const outsiderToken = await login(outsider.email);
    const comp = await createCompetition(ownerToken, 'Kompetisi Impor');
    const admin = await addAdmin(ownerToken, comp.id, 'Admin Impor');

    const payload = {
      competitionId: comp.id,
      events: [
        {
          name: 'Kumite Impor',
          discipline: 'kumite',
          athletes: [{ name: 'Atlet Impor', contingent: 'Kontingen Impor' }],
        },
      ],
    };

    // A non-member cannot import into someone else's competition.
    await expectStatus('POST', '/api/import/commit', outsiderToken, 404, payload);
    expect(
      await db.select().from(schema.events).where(eq(schema.events.competitionId, comp.id)),
    ).toHaveLength(0);

    // A competition Admin can.
    const committed = await expectStatus('POST', '/api/import/commit', admin.token, 201, payload);
    expect((committed.json() as { eventsCreated: number }).eventsCreated).toBe(1);
    const rows = await db
      .select()
      .from(schema.events)
      .where(eq(schema.events.competitionId, comp.id));
    expect(rows.map((row) => row.name)).toEqual(['Kumite Impor']);
  });
});

describe('invitation lifecycle', () => {
  it('creates a hashed, 7-day, single-use invitation and accepts it with a new account', async () => {
    const owner = await createAccount('Pemilik Undangan');
    const ownerToken = await login(owner.email);
    const comp = await createCompetition(ownerToken, 'Kompetisi Undangan Baru');
    const email = 'Anggota.Baru@Contoh.ID';
    const created = await invite(ownerToken, comp.id, email);

    expect(created.path).toBe(`/undangan/${created.token}`);
    expect(created.invitation.email).toBe('anggota.baru@contoh.id');
    expect(created.invitation.role).toBe('admin');
    expect(created.invitation.expired).toBe(false);
    const ttlMs = new Date(created.invitation.expiresAt).getTime() - Date.now();
    expect(ttlMs).toBeGreaterThan(6.9 * 24 * 60 * 60 * 1000);
    expect(ttlMs).toBeLessThanOrEqual(7 * 24 * 60 * 60 * 1000 + 1000);

    // Only the hash is stored, never the raw token.
    const [stored] = await db
      .select()
      .from(schema.competitionInvitations)
      .where(eq(schema.competitionInvitations.id, created.invitation.id));
    expect(stored?.tokenHash).toBe(hashToken(created.token));
    expect(stored?.tokenHash).not.toBe(created.token);
    expect(stored?.createdBy).toBe(owner.id);

    // Public preview.
    const preview = (await expectStatus('GET', `/api/invitations/${created.token}`, null, 200)).json() as PreviewJson;
    expect(preview.invitation).toMatchObject({
      competitionId: comp.id,
      competitionName: 'Kompetisi Undangan Baru',
      competitionSlug: comp.slug,
      email: 'anggota.baru@contoh.id',
      role: 'admin',
      existingAccount: false,
    });

    // New-account validation.
    const missing = await expectStatus('POST', `/api/invitations/${created.token}/accept`, null, 400, {});
    expect(missing.json().code).toBe('validation_error');
    const badName = await expectStatus('POST', `/api/invitations/${created.token}/accept`, null, 400, {
      name: 'A',
      password: PASSWORD,
    });
    expect(badName.json().code).toBe('validation_error');
    const shortPassword = await expectStatus('POST', `/api/invitations/${created.token}/accept`, null, 400, {
      name: 'Anggota Baru',
      password: '123',
    });
    expect(shortPassword.json().code).toBe('validation_error');

    // Success: creates the account, joins as Admin and signs in.
    const accepted = await expectStatus('POST', `/api/invitations/${created.token}/accept`, null, 200, {
      name: 'Anggota Baru',
      password: PASSWORD,
    });
    const result = accepted.json() as AcceptJson;
    expect(result.joined).toBe(true);
    expect(result.user).toMatchObject({
      name: 'Anggota Baru',
      email: 'anggota.baru@contoh.id',
      role: 'user',
      isSuperAdmin: false,
    });
    expect(result.competition).toMatchObject({
      id: comp.id,
      slug: comp.slug,
      name: 'Kompetisi Undangan Baru',
    });
    expect(result.token).toBeTruthy();
    expect(String(accepted.headers['set-cookie'])).toContain('tatami_token=');

    // The new account is immediately an Admin of the competition.
    const detail = await expectStatus('GET', `/api/competitions/${comp.id}`, result.token, 200);
    expect((detail.json() as { competition: CompetitionJson }).competition).toMatchObject({
      myRole: 'admin',
      canManage: false,
      ownerName: owner.name,
    });
    const [member] = await db
      .select()
      .from(schema.competitionMembers)
      .where(
        and(
          eq(schema.competitionMembers.competitionId, comp.id),
          eq(schema.competitionMembers.userId, result.user.id),
        ),
      );
    expect(member).toMatchObject({ role: 'admin' });

    // The link is single-use.
    const second = await expectStatus('POST', `/api/invitations/${created.token}/accept`, null, 410, {
      name: 'Orang Lain',
      password: PASSWORD,
    });
    expect(second.json().code).toBe('invitation_accepted');
    const previewAfter = await expectStatus('GET', `/api/invitations/${created.token}`, null, 410);
    expect(previewAfter.json().code).toBe('invitation_accepted');

    // An unknown token is a 404.
    const unknown = await expectStatus('GET', '/api/invitations/token-yang-tidak-ada', null, 404);
    expect(unknown.json().code).toBe('invitation_not_found');
  });

  it('accepts an invitation with an existing account after checking its password', async () => {
    const owner = await createAccount('Pemilik Undangan Lama');
    const ownerToken = await login(owner.email);
    const comp = await createCompetition(ownerToken, 'Kompetisi Akun Lama');
    const existing = await createAccount('Akun Sudah Ada');
    const created = await invite(ownerToken, comp.id, existing.email.toUpperCase());

    const preview = (await expectStatus('GET', `/api/invitations/${created.token}`, null, 200)).json() as PreviewJson;
    expect(preview.invitation.existingAccount).toBe(true);
    expect(preview.invitation.email).toBe(existing.email);

    const noPassword = await expectStatus('POST', `/api/invitations/${created.token}/accept`, null, 400, {});
    expect(noPassword.json().code).toBe('login_required');
    const wrong = await expectStatus('POST', `/api/invitations/${created.token}/accept`, null, 401, {
      password: 'salah-sekali',
    });
    expect(wrong.json().code).toBe('invalid_password');

    // A failed attempt does not consume the link.
    await expectStatus('GET', `/api/invitations/${created.token}`, null, 200);

    const accepted = await expectStatus('POST', `/api/invitations/${created.token}/accept`, null, 200, {
      password: PASSWORD,
    });
    const result = accepted.json() as AcceptJson;
    expect(result.joined).toBe(true);
    expect(result.user).toMatchObject({
      id: existing.id,
      email: existing.email,
      role: 'user',
      isSuperAdmin: false,
    });

    const [userRow] = await db.select().from(schema.users).where(eq(schema.users.id, existing.id));
    expect(userRow?.role).toBe('user');
    const detail = await expectStatus('GET', `/api/competitions/${comp.id}`, result.token, 200);
    expect((detail.json() as { competition: CompetitionJson }).competition.myRole).toBe('admin');

    // Inviting someone who is already a member is rejected.
    const again = await expectStatus('POST', `/api/competitions/${comp.id}/invitations`, ownerToken, 409, {
      email: existing.email,
    });
    expect(again.json().error).toContain('sudah menjadi anggota');
  });

  it('joins a matching signed-in account without a password and rejects a different account', async () => {
    const owner = await createAccount('Pemilik Sesi');
    const ownerToken = await login(owner.email);
    const comp = await createCompetition(ownerToken, 'Kompetisi Sesi');
    const member = await createAccount('Anggota Sesi');
    const memberToken = await login(member.email);
    const created = await invite(ownerToken, comp.id, member.email);

    const accepted = await expectStatus('POST', `/api/invitations/${created.token}/accept`, memberToken, 200, {});
    const result = accepted.json() as AcceptJson;
    expect(result.joined).toBe(true);
    expect(result.user.id).toBe(member.id);

    // Another signed-in account cannot accept, even with the right password.
    const comp2 = await createCompetition(ownerToken, 'Kompetisi Sesi Dua');
    const other = await createAccount('Orang Lain Lagi');
    const otherToken = await login(other.email);
    const created2 = await invite(ownerToken, comp2.id, other.email);
    const mismatch = await expectStatus(
      'POST',
      `/api/invitations/${created2.token}/accept`,
      memberToken,
      409,
      { password: PASSWORD },
    );
    expect(mismatch.json().code).toBe('account_mismatch');

    // The link still works for the right account.
    const ok = await expectStatus('POST', `/api/invitations/${created2.token}/accept`, otherToken, 200, {});
    expect((ok.json() as AcceptJson).user.id).toBe(other.id);
  });

  it('lists pending invitations only for the Owner and revokes older links for the same email', async () => {
    const owner = await createAccount('Pemilik Daftar Undangan');
    const ownerToken = await login(owner.email);
    const comp = await createCompetition(ownerToken, 'Kompetisi Daftar Undangan');
    const admin = await addAdmin(ownerToken, comp.id, 'Admin Daftar');
    const targetEmail = uniqueEmail('tertunda');

    const first = await invite(ownerToken, comp.id, targetEmail);
    const second = await invite(ownerToken, comp.id, targetEmail);

    const oldLink = await expectStatus('GET', `/api/invitations/${first.token}`, null, 410);
    expect(oldLink.json().code).toBe('invitation_revoked');
    await expectStatus('GET', `/api/invitations/${second.token}`, null, 200);

    const ownerView = (
      await expectStatus('GET', `/api/competitions/${comp.id}/members`, ownerToken, 200)
    ).json() as MembersJson;
    expect(ownerView.me).toEqual({ role: 'owner', canManage: true });
    expect(ownerView.members.map((row) => `${row.email}:${row.role}`).sort()).toEqual(
      [`${owner.email}:owner`, `${admin.email}:admin`].sort(),
    );
    const pendingForTarget = ownerView.invitations.filter((row) => row.email === targetEmail);
    expect(pendingForTarget).toHaveLength(1);
    expect(pendingForTarget[0]?.id).toBe(second.invitation.id);

    // Admins see members but not invitations.
    const adminView = (
      await expectStatus('GET', `/api/competitions/${comp.id}/members`, admin.token, 200)
    ).json() as MembersJson;
    expect(adminView.me).toEqual({ role: 'admin', canManage: false });
    expect(adminView.members).toHaveLength(2);
    expect(adminView.invitations).toEqual([]);

    // Duplicate member invites and invalid emails are rejected.
    const duplicate = await expectStatus('POST', `/api/competitions/${comp.id}/invitations`, ownerToken, 409, {
      email: owner.email,
    });
    expect(duplicate.json().error).toContain('sudah menjadi anggota');
    const invalid = await expectStatus('POST', `/api/competitions/${comp.id}/invitations`, ownerToken, 400, {
      email: 'bukan-email',
    });
    expect(invalid.json().code).toBe('validation_error');
  });

  it('regenerates a pending link, invalidating the previous token and refreshing expiry', async () => {
    const owner = await createAccount('Pemilik Regenerasi');
    const ownerToken = await login(owner.email);
    const comp = await createCompetition(ownerToken, 'Kompetisi Regenerasi');
    const email = uniqueEmail('regenerasi');
    const created = await invite(ownerToken, comp.id, email);

    // Simulate an expired pending invitation.
    await db
      .update(schema.competitionInvitations)
      .set({ expiresAt: new Date(Date.now() - 60_000) })
      .where(eq(schema.competitionInvitations.id, created.invitation.id));
    const expired = await expectStatus('GET', `/api/invitations/${created.token}`, null, 410);
    expect(expired.json().code).toBe('invitation_expired');

    const regenerated = (
      await expectStatus(
        'POST',
        `/api/competitions/${comp.id}/invitations/${created.invitation.id}/regenerate`,
        ownerToken,
        200,
      )
    ).json() as InvitationCreatedJson;
    expect(regenerated.token).not.toBe(created.token);
    expect(regenerated.invitation.id).toBe(created.invitation.id);
    expect(regenerated.invitation.expired).toBe(false);
    expect(new Date(regenerated.invitation.expiresAt).getTime()).toBeGreaterThan(
      Date.now() + 6.9 * 24 * 60 * 60 * 1000,
    );

    const old = await expectStatus('GET', `/api/invitations/${created.token}`, null, 404);
    expect(old.json().code).toBe('invitation_not_found');
    await expectStatus('GET', `/api/invitations/${regenerated.token}`, null, 200);

    // Admins cannot regenerate; unknown ids are 404.
    const admin = await addAdmin(ownerToken, comp.id, 'Admin Regenerasi');
    await expectStatus(
      'POST',
      `/api/competitions/${comp.id}/invitations/${created.invitation.id}/regenerate`,
      admin.token,
      403,
    );
    await expectStatus(
      'POST',
      `/api/competitions/${comp.id}/invitations/${newId()}/regenerate`,
      ownerToken,
      404,
    );

    // Accepted invitations cannot be regenerated.
    await expectStatus('POST', `/api/invitations/${regenerated.token}/accept`, null, 200, {
      name: 'Anggota Regenerasi',
      password: PASSWORD,
    });
    const acceptedRegen = await expectStatus(
      'POST',
      `/api/competitions/${comp.id}/invitations/${created.invitation.id}/regenerate`,
      ownerToken,
      409,
    );
    expect(acceptedRegen.json().error).toContain('sudah diterima');
  });

  it('revokes a pending link idempotently and rejects revoked links', async () => {
    const owner = await createAccount('Pemilik Cabut');
    const ownerToken = await login(owner.email);
    const comp = await createCompetition(ownerToken, 'Kompetisi Cabut');
    const otherComp = await createCompetition(ownerToken, 'Kompetisi Cabut Lain');
    const created = await invite(ownerToken, comp.id, uniqueEmail('cabut'));
    const admin = await addAdmin(ownerToken, comp.id, 'Admin Cabut');

    // Admins cannot revoke; another competition's owner path cannot see this invitation.
    await expectStatus(
      'POST',
      `/api/competitions/${comp.id}/invitations/${created.invitation.id}/revoke`,
      admin.token,
      403,
    );
    await expectStatus(
      'POST',
      `/api/competitions/${otherComp.id}/invitations/${created.invitation.id}/revoke`,
      ownerToken,
      404,
    );

    const first = await expectStatus(
      'POST',
      `/api/competitions/${comp.id}/invitations/${created.invitation.id}/revoke`,
      ownerToken,
      200,
    );
    expect(first.json()).toEqual({ ok: true });
    await expectStatus(
      'POST',
      `/api/competitions/${comp.id}/invitations/${created.invitation.id}/revoke`,
      ownerToken,
      200,
    );

    const preview = await expectStatus('GET', `/api/invitations/${created.token}`, null, 410);
    expect(preview.json().code).toBe('invitation_revoked');
    const accept = await expectStatus('POST', `/api/invitations/${created.token}/accept`, null, 410, {
      name: 'Terlambat',
      password: PASSWORD,
    });
    expect(accept.json().code).toBe('invitation_revoked');
    const regen = await expectStatus(
      'POST',
      `/api/competitions/${comp.id}/invitations/${created.invitation.id}/regenerate`,
      ownerToken,
      409,
    );
    expect(regen.json().error).toContain('sudah dicabut');

    const list = (
      await expectStatus('GET', `/api/competitions/${comp.id}/members`, ownerToken, 200)
    ).json() as MembersJson;
    expect(list.invitations.some((row) => row.id === created.invitation.id)).toBe(false);

    await expectStatus('POST', `/api/competitions/${comp.id}/invitations/${newId()}/revoke`, ownerToken, 404);

    // Accepted invitations cannot be revoked.
    const accepted = await invite(ownerToken, comp.id, uniqueEmail('sudah-terima'));
    await expectStatus('POST', `/api/invitations/${accepted.token}/accept`, null, 200, {
      name: 'Sudah Terima',
      password: PASSWORD,
    });
    const revokeAccepted = await expectStatus(
      'POST',
      `/api/competitions/${comp.id}/invitations/${accepted.invitation.id}/revoke`,
      ownerToken,
      409,
    );
    expect(revokeAccepted.json().error).toContain('sudah diterima');
  });

  it('rejects expired links with invitation_expired and flags them in the pending list', async () => {
    const owner = await createAccount('Pemilik Kedaluwarsa');
    const ownerToken = await login(owner.email);
    const comp = await createCompetition(ownerToken, 'Kompetisi Kedaluwarsa');
    const created = await invite(ownerToken, comp.id, uniqueEmail('kedaluwarsa'));

    await db
      .update(schema.competitionInvitations)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(schema.competitionInvitations.id, created.invitation.id));

    const preview = await expectStatus('GET', `/api/invitations/${created.token}`, null, 410);
    expect(preview.json().code).toBe('invitation_expired');
    const accept = await expectStatus('POST', `/api/invitations/${created.token}/accept`, null, 410, {
      name: 'Kedaluwarsa',
      password: PASSWORD,
    });
    expect(accept.json().code).toBe('invitation_expired');

    const list = (
      await expectStatus('GET', `/api/competitions/${comp.id}/members`, ownerToken, 200)
    ).json() as MembersJson;
    expect(list.invitations.find((row) => row.id === created.invitation.id)).toMatchObject({
      expired: true,
    });
  });

  it('removes memberships and invitations when a competition is deleted', async () => {
    const owner = await createAccount('Pemilik Hapus');
    const ownerToken = await login(owner.email);
    const comp = await createCompetition(ownerToken, 'Kompetisi Akan Dihapus');
    const admin = await addAdmin(ownerToken, comp.id, 'Admin Akan Dihapus');
    const pending = await invite(ownerToken, comp.id, uniqueEmail('hapus'));

    const deleted = await expectStatus('DELETE', `/api/competitions/${comp.id}`, ownerToken, 200);
    expect(deleted.json()).toEqual({ ok: true });

    await expectStatus('GET', `/api/invitations/${pending.token}`, null, 404);
    expect(
      await db
        .select()
        .from(schema.competitionMembers)
        .where(eq(schema.competitionMembers.competitionId, comp.id)),
    ).toHaveLength(0);
    expect(
      await db
        .select()
        .from(schema.competitionInvitations)
        .where(eq(schema.competitionInvitations.competitionId, comp.id)),
    ).toHaveLength(0);

    // The removed Admin's token can no longer reach the deleted competition,
    // but the account itself still exists.
    await expectStatus('GET', `/api/competitions/${comp.id}`, admin.token, 404);
    const [account] = await db.select().from(schema.users).where(eq(schema.users.id, admin.id));
    expect(account).toBeTruthy();
  });
});

describe('auth session', () => {
  it('reports isSuperAdmin on login for every role', async () => {
    const user = await createAccount('Pengguna Biasa');
    const superAdmin = await createAccount('Super Admin', 'super_admin');
    const legacy = await createAccount('Admin Lama', 'admin');

    const userLogin = await call('POST', '/api/auth/login', null, { email: user.email, password: PASSWORD });
    expect((userLogin.json() as { user: Record<string, unknown> }).user).toMatchObject({
      role: 'user',
      isSuperAdmin: false,
    });
    const superLogin = await call('POST', '/api/auth/login', null, {
      email: superAdmin.email,
      password: PASSWORD,
    });
    expect((superLogin.json() as { user: Record<string, unknown> }).user).toMatchObject({
      role: 'super_admin',
      isSuperAdmin: true,
    });
    const legacyLogin = await call('POST', '/api/auth/login', null, {
      email: legacy.email,
      password: PASSWORD,
    });
    expect((legacyLogin.json() as { user: Record<string, unknown> }).user).toMatchObject({
      role: 'admin',
      isSuperAdmin: true,
    });
  });

  it('rejects a wrong current password with 400 and the unchanged password with 400', async () => {
    const account = await createAccount('Ganti Password');
    const token = await login(account.email);

    const wrong = await expectStatus('POST', '/api/auth/password', token, 400, {
      currentPassword: 'salah-sekali',
      newPassword: 'baru12345',
    });
    expect(wrong.json().code).toBe('invalid_password');

    const unchanged = await expectStatus('POST', '/api/auth/password', token, 400, {
      currentPassword: PASSWORD,
      newPassword: PASSWORD,
    });
    expect(unchanged.json().code).toBe('password_unchanged');

    await expectStatus('POST', '/api/auth/password', token, 200, {
      currentPassword: PASSWORD,
      newPassword: 'baru12345',
    });
    const oldLogin = await call('POST', '/api/auth/login', null, {
      email: account.email,
      password: PASSWORD,
    });
    expect(oldLogin.statusCode).toBe(401);
    const newLogin = await call('POST', '/api/auth/login', null, {
      email: account.email,
      password: 'baru12345',
    });
    expect(newLogin.statusCode).toBe(200);
  });
});

describe('schema migration & owner backfill', () => {
  it('rewrites legacy admins, backfills the earliest legacy admin as owner, and stays idempotent', async () => {
    const legacyClient = new PGlite();
    await legacyClient.waitReady;
    const legacyDb = drizzle(legacyClient, { schema }) as unknown as Db;
    try {
      await ensureSchema(legacyDb);

      // A database from before per-competition ownership existed: legacy global
      // admins, competitions with no membership rows, and a default user.
      await legacyDb.insert(schema.users).values([
        {
          id: 'legacy-late',
          name: 'Admin Lama Kedua',
          email: 'late@lama.id',
          passwordHash: 'x',
          role: 'admin',
          createdAt: new Date('2024-06-01T00:00:00Z'),
        },
        {
          id: 'legacy-early',
          name: 'Admin Lama Pertama',
          email: 'early@lama.id',
          passwordHash: 'x',
          role: 'admin',
          createdAt: new Date('2024-01-01T00:00:00Z'),
        },
      ]);
      await legacyDb.insert(schema.users).values({
        id: 'plain-user',
        name: 'Pengguna Baru',
        email: 'baru@lama.id',
        passwordHash: 'x',
      });
      const [plain] = await legacyDb
        .select()
        .from(schema.users)
        .where(eq(schema.users.id, 'plain-user'));
      expect(plain?.role).toBe('user');

      await legacyDb.insert(schema.competitions).values([
        { id: 'old-comp', slug: 'old-comp', name: 'Kompetisi Lama' },
        { id: 'owned-comp', slug: 'owned-comp', name: 'Kompetisi Baru' },
      ]);
      // This competition already has an explicit owner; the backfill must skip it.
      await legacyDb.insert(schema.competitionMembers).values({
        competitionId: 'owned-comp',
        userId: 'plain-user',
        role: 'owner',
      });

      // The backfill statement also works before the role UPDATE has run.
      const backfillSql = DDL.find((statement) =>
        statement.includes('INSERT INTO competition_members'),
      );
      expect(backfillSql).toBeTruthy();
      await legacyDb.execute(sql.raw(backfillSql as string));
      const earlyOwned = await legacyDb
        .select()
        .from(schema.competitionMembers)
        .where(eq(schema.competitionMembers.competitionId, 'old-comp'));
      expect(earlyOwned).toHaveLength(1);
      expect(earlyOwned[0]).toMatchObject({ userId: 'legacy-early', role: 'owner' });

      // Full migration rewrites legacy roles, then the backfill is a no-op.
      await ensureSchema(legacyDb);
      const usersAfter = await legacyDb.select().from(schema.users);
      expect(usersAfter.find((row) => row.id === 'legacy-early')?.role).toBe('super_admin');
      expect(usersAfter.find((row) => row.id === 'legacy-late')?.role).toBe('super_admin');
      expect(usersAfter.find((row) => row.id === 'plain-user')?.role).toBe('user');

      const ownedMembers = await legacyDb
        .select()
        .from(schema.competitionMembers)
        .where(eq(schema.competitionMembers.competitionId, 'owned-comp'));
      expect(ownedMembers).toHaveLength(1);
      expect(ownedMembers[0]).toMatchObject({ userId: 'plain-user', role: 'owner' });

      // Running the migration again changes nothing.
      await ensureSchema(legacyDb);
      const allMembers = await legacyDb.select().from(schema.competitionMembers);
      expect(allMembers).toHaveLength(2);

      // New accounts default to the regular 'user' role.
      await legacyDb.insert(schema.users).values({
        id: 'fresh-user',
        name: 'Akun Baru',
        email: 'fresh@lama.id',
        passwordHash: 'x',
      });
      const [fresh] = await legacyDb
        .select()
        .from(schema.users)
        .where(eq(schema.users.id, 'fresh-user'));
      expect(fresh?.role).toBe('user');
    } finally {
      await legacyClient.close();
    }
  });
});

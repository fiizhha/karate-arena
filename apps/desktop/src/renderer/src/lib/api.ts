import type { DevicePack } from './pack';

export class ApiError extends Error {
  status: number;
  code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }

  get offline(): boolean {
    return this.status === 0;
  }
}

const SERVER_KEY = 'tatami.server';
export const DEFAULT_SERVER = 'http://127.0.0.1:4000';

export function normalizeServer(value: string): string {
  return value.trim().replace(/\/+$/, '') || DEFAULT_SERVER;
}

export function getServer(): string {
  return normalizeServer(localStorage.getItem(SERVER_KEY) ?? DEFAULT_SERVER);
}

export function setServer(value: string): string {
  const normalized = normalizeServer(value);
  localStorage.setItem(SERVER_KEY, normalized);
  return normalized;
}

interface RequestOptions {
  method?: string;
  body?: unknown;
  token?: string | null;
  timeoutMs?: number;
}

export async function request<T>(
  path: string,
  { method = 'GET', body, token, timeoutMs = 9000 }: RequestOptions = {},
): Promise<T> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  let response: Response;
  try {
    response = await fetch(`${getServer()}/api${path}`, {
      method,
      headers: {
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
  } catch {
    throw new ApiError('Tidak dapat terhubung ke server. Periksa jaringan dan alamat server.', 0, 'offline');
  } finally {
    window.clearTimeout(timer);
  }

  const text = await response.text();
  let payload: unknown = null;
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = null;
    }
  }

  if (!response.ok) {
    const error = payload as { error?: string; code?: string } | null;
    throw new ApiError(
      error?.error ?? `Permintaan gagal (${response.status}).`,
      response.status,
      error?.code,
    );
  }
  return payload as T;
}

export interface PairedDevice {
  id: string;
  name: string;
  tatami: number;
  status: string;
}

export interface PairedCompetition {
  id: string;
  name: string;
  slug: string;
  venue: string | null;
  city: string | null;
  startDate: string | null;
  endDate: string | null;
}

export interface PairResponse {
  token: string;
  device: PairedDevice;
  competition: PairedCompetition;
}

export function pairDevice(code: string, name?: string): Promise<PairResponse> {
  return request<PairResponse>('/devices/pair', {
    method: 'POST',
    body: { code: code.trim().toUpperCase(), ...(name?.trim() ? { name: name.trim() } : {}) },
  });
}

export function fetchDeviceMe(token: string): Promise<{
  device: PairedDevice;
  competition: PairedCompetition;
}> {
  return request('/devices/me', { token });
}

export function fetchDevicePack(token: string): Promise<DevicePack> {
  return request<DevicePack>('/devices/pack', { token, timeoutMs: 15000 });
}

export function sendHeartbeat(token: string): Promise<{ ok: boolean; at: string }> {
  return request('/devices/heartbeat', { method: 'POST', token });
}

export function startMatch(token: string, matchId: string): Promise<{ ok: boolean }> {
  return request(`/matches/${matchId}/start`, { method: 'POST', token });
}

export function cancelMatch(
  token: string,
  matchId: string,
): Promise<{ ok: boolean; matchId: string; status: string }> {
  return request(`/matches/${matchId}/cancel`, { method: 'POST', token });
}

export function submitLiveState(
  token: string,
  matchId: string,
  payload: { result?: unknown; scoreA?: number | null; scoreB?: number | null },
): Promise<{ ok: boolean }> {
  return request(`/matches/${matchId}/state`, { method: 'POST', token, body: payload });
}

export interface ResultPayload {
  winner: 'aka' | 'ao';
  scoreA?: number | null;
  scoreB?: number | null;
  result?: unknown;
}

export function submitResult(
  token: string,
  matchId: string,
  payload: ResultPayload,
): Promise<{ ok: boolean; matchId: string; alreadyCompleted?: boolean }> {
  return request(`/matches/${matchId}/result`, { method: 'POST', token, body: payload });
}

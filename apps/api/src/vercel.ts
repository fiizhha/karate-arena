import type { IncomingMessage, ServerResponse } from 'node:http';
import { buildServer } from './server';

type ServerPromise = ReturnType<typeof buildServer>;

let cached: ServerPromise | null = null;

/**
 * Vercel Node function entry point. The Fastify app is created once per warm
 * lambda and reused; migrations/seeding are disabled through AUTO_MIGRATE and
 * AUTO_SEED because serverless instances must not race on schema changes.
 */
export default async function handler(
  request: IncomingMessage,
  response: ServerResponse,
): Promise<void> {
  if (!cached) cached = buildServer();
  try {
    const { app } = await cached;
    await app.ready();
    app.server.emit('request', request, response);
  } catch (error) {
    cached = null;
    throw error;
  }
}

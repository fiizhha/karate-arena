import { eq } from 'drizzle-orm';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { getDb } from '../db';
import { devices, type DeviceRow } from '../db/schema';
import { hashToken } from './ids';

declare module 'fastify' {
  interface FastifyRequest {
    device?: DeviceRow;
  }
}

export async function authenticateOperator(
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<unknown> {
  const header = request.headers.authorization;
  if (header?.startsWith('Bearer ')) {
    const token = header.slice('Bearer '.length).trim();
    if (token.startsWith('dev_')) {
      const db = await getDb();
      const [device] = await db
        .select()
        .from(devices)
        .where(eq(devices.tokenHash, hashToken(token)))
        .limit(1);
      if (!device) {
        return reply.code(401).send({ error: 'Token perangkat tidak valid.', code: 'unauthorized' });
      }
      request.device = device;
      await db
        .update(devices)
        .set({ lastSeenAt: new Date(), status: 'paired' })
        .where(eq(devices.id, device.id));
      return;
    }
  }
  try {
    await request.jwtVerify();
  } catch {
    return reply.code(401).send({ error: 'Sesi tidak valid. Silakan login kembali.', code: 'unauthorized' });
  }
}

export function assertDeviceScope(
  request: FastifyRequest,
  competitionId: string,
): boolean {
  if (!request.device) return true;
  return request.device.competitionId === competitionId;
}

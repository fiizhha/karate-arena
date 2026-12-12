import type { Server } from 'socket.io';

let io: Server | null = null;

export function setRealtime(server: Server): void {
  io = server;
}

export function getRealtime(): Server | null {
  return io;
}

export function emitEvent(eventId: string, event: string, payload: unknown): void {
  if (!io) return;
  io.to(`event:${eventId}`).emit(event, payload);
  io.to('public').emit(event, payload);
}

export function emitCompetition(slug: string, event: string, payload: unknown): void {
  if (!io) return;
  io.to(`comp:${slug}`).emit(event, payload);
  io.to('public').emit(event, payload);
}

export function emitDevice(deviceId: string, event: string, payload: unknown): void {
  io?.to(`device:${deviceId}`).emit(event, payload);
}

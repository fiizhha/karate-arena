import { io } from 'socket.io-client';
import { getServer } from './api';

export function connectRealtime(
  competitionSlug: string,
  deviceId: string,
  onEvent: (event: string, payload: unknown) => void,
): () => void {
  const socket = io(getServer(), {
    path: '/socket.io',
    transports: ['websocket', 'polling'],
    reconnectionDelayMax: 5000,
    timeout: 8000,
  });

  const join = () => {
    socket.emit('join', `comp:${competitionSlug}`);
    socket.emit('join', `device:${deviceId}`);
  };

  socket.on('connect', join);
  const handler = (event: string) => (payload: unknown) => onEvent(event, payload);
  const matchUpdate = handler('match:update');
  const resultsUpdate = handler('results:update');
  // `match:state` is deliberately not subscribed here: operators publish their
  // own state snapshots every few seconds, and refetching the whole device pack
  // on each one would hammer the API while scoring.
  socket.on('match:update', matchUpdate);
  socket.on('results:update', resultsUpdate);

  return () => {
    socket.off('match:update', matchUpdate);
    socket.off('results:update', resultsUpdate);
    socket.disconnect();
  };
}

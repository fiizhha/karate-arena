import { buildServer } from './server';
import { env } from './env';

const { app } = await buildServer();

try {
  await app.listen({ port: env.port, host: env.host });
  app.log.warn(`Tatami Arena API listening on http://${env.host}:${env.port}`);
} catch (error) {
  app.log.error(error);
  process.exit(1);
}

const shutdown = async (signal: string) => {
  app.log.warn(`Received ${signal}, shutting down.`);
  try {
    await app.close();
    process.exit(0);
  } catch (error) {
    app.log.error(error);
    process.exit(1);
  }
};

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));

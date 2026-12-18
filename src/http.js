import { createServer } from 'node:http';
import { config } from './config.js';
import { health } from './health.js';
import { log } from './logger.js';

const logger = log.child('http');

export function startHealthServer(client) {
  if (!config.healthPort) return null;

  const server = createServer((request, response) => {
    const path = new URL(request.url ?? '/', 'http://localhost').pathname;

    if (path === '/health' || path === '/healthz' || path === '/') {
      const { score, status, issues } = health.score({ ping: client.ws.ping });
      const snapshot = health.snapshot();
      const body = JSON.stringify(
        {
          service: 'sentinel',
          version: config.version,
          status,
          score,
          issues,
          uptimeSeconds: snapshot.uptimeSeconds,
          pingMs: client.ws.ping,
          guilds: client.guilds.cache.size,
          members: client.guilds.cache.reduce((sum, guild) => sum + (guild.memberCount ?? 0), 0),
          cpuPercent: snapshot.cpuPercent,
          memoryMb: Math.round(snapshot.memory.rss / 1_048_576),
          lastError: snapshot.lastError,
          counters: snapshot.counters,
          node: snapshot.node,
          startedAt: snapshot.startedAt,
          timestamp: new Date().toISOString(),
        },
        null,
        2,
      );
      response.writeHead(score >= 50 ? 200 : 503, {
        'content-type': 'application/json; charset=utf-8',
        'cache-control': 'no-store',
      });
      response.end(body);
      return;
    }

    response.writeHead(404, { 'content-type': 'application/json; charset=utf-8' });
    response.end(JSON.stringify({ error: 'not found' }));
  });

  server.on('error', (error) => logger.warn(`Health server error: ${error.message}`));
  server.listen(config.healthPort, '0.0.0.0', () => {
    logger.info(`Health endpoint on http://0.0.0.0:${config.healthPort}/health`);
  });
  return server;
}

import * as crypto from 'crypto';
import * as http from 'http';
import { AddressInfo } from 'net';
import { LiveEvent, ReadyEvent } from './events';

/**
 * Read-only local feed for dev overlays / editor integrations.
 *
 *   GET /health   -> { ok, version }
 *   GET /state    -> the current `ready`-shaped snapshot (JSON)
 *   GET /events   -> Server-Sent Events: `ready` once, then `update` / `error`
 *
 * Threat model: this serves source paths and violation text from the developer's
 * machine to a browser tab. It is hardened against other websites and DNS
 * rebinding, not against other local users:
 *   - binds 127.0.0.1 only (never a configurable host);
 *   - `Host` must be a loopback name (blocks DNS rebinding);
 *   - a present `Origin` must be a loopback origin (blocks other websites), and only
 *     such origins get CORS headers;
 *   - every request except CORS preflight needs the token (EventSource can't set
 *     headers, so `?token=` is accepted as well as `Authorization: Bearer`);
 *   - GET/OPTIONS only — there is deliberately no write endpoint.
 */
export interface LiveServerOptions {
  port: number;
  token: string;
  version: string;
  getState: () => ReadyEvent;
  /** Max concurrent SSE connections. */
  maxClients?: number;
}

export interface LiveServer {
  port: number;
  /** URL without the token. */
  url: string;
  clientCount(): number;
  broadcast(event: LiveEvent): void;
  close(): Promise<void>;
}

const LOOPBACK_HOST = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i;
const LOOPBACK_ORIGIN = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i;
const KEEPALIVE_MS = 15_000;

function safeEqual(a: string, b: string): boolean {
  const ha = crypto.createHash('sha256').update(a).digest();
  const hb = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(ha, hb);
}

/**
 * Caveat for clients: an SSE event *named* `error` is dispatched to the same
 * listeners EventSource uses for connection failures (`onerror`). A server-sent
 * `error` has `event.data` (a JSON string); a dropped connection does not. The
 * name is shared with the `--json` feed, so it is documented rather than renamed.
 */
function sse(event: LiveEvent): string {
  return `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`;
}

export function startLiveServer(options: LiveServerOptions): Promise<LiveServer> {
  const clients = new Set<http.ServerResponse>();
  const maxClients = options.maxClients ?? 16;

  const json = (res: http.ServerResponse, status: number, body: unknown) => {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(body));
  };

  const server = http.createServer((req, res) => {
    const origin = req.headers.origin;

    if (!LOOPBACK_HOST.test(req.headers.host ?? '')) return json(res, 403, { error: 'forbidden host' });
    if (origin !== undefined && !LOOPBACK_ORIGIN.test(origin)) return json(res, 403, { error: 'forbidden origin' });

    if (origin !== undefined) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
    }

    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Methods': 'GET, OPTIONS',
        'Access-Control-Allow-Headers': 'Authorization, Content-Type',
        'Access-Control-Max-Age': '600',
      });
      return res.end();
    }
    if (req.method !== 'GET') {
      res.setHeader('Allow', 'GET, OPTIONS');
      return json(res, 405, { error: 'read-only feed' });
    }

    // `new URL` throws on some request targets (e.g. "//a:b"). This runs before the
    // token check, so an uncaught throw would let anyone who can reach the port kill the process.
    let url: URL;
    try {
      url = new URL(req.url ?? '/', 'http://127.0.0.1');
    } catch {
      return json(res, 400, { error: 'bad request target' });
    }
    const bearer = /^Bearer (.+)$/.exec(req.headers.authorization ?? '')?.[1];
    const supplied = bearer ?? url.searchParams.get('token') ?? '';
    if (!supplied || !safeEqual(supplied, options.token)) {
      res.setHeader('WWW-Authenticate', 'Bearer');
      return json(res, 401, { error: 'missing or invalid token' });
    }

    switch (url.pathname) {
      case '/health':
        return json(res, 200, { ok: true, version: options.version });
      case '/state':
        return json(res, 200, options.getState());
      case '/events': {
        if (clients.size >= maxClients) return json(res, 503, { error: 'too many clients' });
        res.writeHead(200, {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-store',
          Connection: 'keep-alive',
          'X-Accel-Buffering': 'no',
        });
        res.write('retry: 2000\n\n');
        res.write(sse(options.getState()));
        clients.add(res);
        req.on('close', () => clients.delete(res));
        return;
      }
      default:
        return json(res, 404, { error: 'not found' });
    }
  });

  const keepalive = setInterval(() => {
    for (const res of clients) res.write(': ping\n\n');
  }, KEEPALIVE_MS);
  keepalive.unref();

  return new Promise<LiveServer>((resolve, reject) => {
    server.once('error', reject);
    server.listen(options.port, '127.0.0.1', () => {
      server.off('error', reject);
      const { port } = server.address() as AddressInfo;
      resolve({
        port,
        url: `http://127.0.0.1:${port}`,
        clientCount: () => clients.size,
        broadcast(event) {
          const frame = sse(event);
          for (const res of clients) res.write(frame);
        },
        close() {
          clearInterval(keepalive);
          for (const res of clients) res.end();
          clients.clear();
          return new Promise<void>((done) => {
            server.close(() => done());
            server.closeAllConnections();
          });
        },
      });
    });
  });
}

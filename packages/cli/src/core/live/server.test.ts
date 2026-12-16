import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as http from 'http';
import * as net from 'net';
import { startLiveServer, LiveServer } from './server';
import { ReadyEvent, UpdateEvent } from './events';

const TOKEN = 'secret-token';
const ready: ReadyEvent = {
  type: 'ready', at: '2026-01-01T00:00:00.000Z', score: 90,
  summary: { total: 1, errors: 0, warnings: 1, infos: 0 }, files: 3,
  violations: [{ id: 'v1', rule: 'colors/hardcoded', severity: 'warning', file: 'src/A.tsx', line: 1, column: 1, message: 'bad' }],
};

let server: LiveServer;
beforeEach(async () => {
  server = await startLiveServer({ port: 0, token: TOKEN, version: '9.9.9', getState: () => ready });
});
afterEach(() => server.close());

function request(
  path: string,
  opts: { method?: string; headers?: Record<string, string> } = {}
): Promise<{ status: number; headers: http.IncomingHttpHeaders; body: string }> {
  return new Promise((resolve, reject) => {
    const req = http.request(
      { host: '127.0.0.1', port: server.port, path, method: opts.method ?? 'GET', headers: opts.headers },
      (res) => {
        let body = '';
        res.on('data', (c) => (body += c));
        res.on('end', () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body }));
      }
    );
    req.on('error', reject);
    req.end();
  });
}
const auth = { Authorization: `Bearer ${TOKEN}` };

describe('live server — access control', () => {
  it('binds loopback only', () => {
    expect(server.url).toBe(`http://127.0.0.1:${server.port}`);
  });

  it('rejects requests without a valid token', async () => {
    expect((await request('/state')).status).toBe(401);
    expect((await request('/state', { headers: { Authorization: 'Bearer nope' } })).status).toBe(401);
    expect((await request('/state?token=nope')).status).toBe(401);
  });

  it('accepts the token as a bearer header or a query parameter', async () => {
    expect((await request('/state', { headers: auth })).status).toBe(200);
    expect((await request(`/state?token=${TOKEN}`)).status).toBe(200);
  });

  it('rejects a non-loopback Host header (DNS rebinding)', async () => {
    const r = await request('/state', { headers: { ...auth, Host: 'evil.example.com' } });
    expect(r.status).toBe(403);
  });

  it('rejects a foreign Origin and sends it no CORS headers', async () => {
    const r = await request('/state', { headers: { ...auth, Origin: 'https://evil.example.com' } });
    expect(r.status).toBe(403);
    expect(r.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('allows a localhost origin and echoes it in CORS headers', async () => {
    const r = await request('/state', { headers: { ...auth, Origin: 'http://localhost:5173' } });
    expect(r.status).toBe(200);
    expect(r.headers['access-control-allow-origin']).toBe('http://localhost:5173');
    expect(r.headers.vary).toBe('Origin');
  });

  it('answers CORS preflight for a localhost origin without a token', async () => {
    const r = await request('/events', {
      method: 'OPTIONS',
      headers: { Origin: 'http://localhost:5173', 'Access-Control-Request-Method': 'GET' },
    });
    expect(r.status).toBe(204);
    expect(r.headers['access-control-allow-methods']).toBe('GET, OPTIONS');
  });

  it('is read-only', async () => {
    for (const method of ['POST', 'PUT', 'DELETE', 'PATCH']) {
      const r = await request('/state', { method, headers: auth });
      expect(r.status, method).toBe(405);
    }
  });
});

describe('live server — malformed requests', () => {
  const raw = (target: string): Promise<string> =>
    new Promise((resolve, reject) => {
      const socket = net.connect(server.port, '127.0.0.1', () => {
        socket.write(`GET ${target} HTTP/1.1\r\nHost: 127.0.0.1\r\nConnection: close\r\n\r\n`);
      });
      let data = '';
      socket.on('data', (c) => (data += c));
      socket.on('end', () => resolve(data));
      socket.on('error', reject);
    });

  it.each(['//a:b', '//:80', 'http://[::1'])('answers 400 (and stays up) for target %s', async (target) => {
    expect(await raw(target)).toMatch(/^HTTP\/1\.1 400/);
    // the server survived and still serves valid requests
    expect((await request('/health', { headers: auth })).status).toBe(200);
  });
});

describe('live server — endpoints', () => {
  it('GET /health', async () => {
    const r = await request('/health', { headers: auth });
    expect(JSON.parse(r.body)).toEqual({ ok: true, version: '9.9.9' });
  });

  it('GET /state returns the current snapshot', async () => {
    const r = await request('/state', { headers: auth });
    expect(JSON.parse(r.body)).toEqual(ready);
    expect(r.headers['cache-control']).toBe('no-store');
  });

  it('404s unknown paths', async () => {
    expect((await request('/nope', { headers: auth })).status).toBe(404);
  });

  it('GET /events streams ready, then broadcast updates', async () => {
    const chunks: string[] = [];
    const res = await new Promise<http.IncomingMessage>((resolve, reject) => {
      http.get({ host: '127.0.0.1', port: server.port, path: `/events?token=${TOKEN}` }, resolve).on('error', reject);
    });
    res.setEncoding('utf8');
    res.on('data', (c) => chunks.push(c));

    const until = async (pred: () => boolean) => {
      for (let i = 0; i < 100 && !pred(); i++) await new Promise((r) => setTimeout(r, 10));
      expect(pred()).toBe(true);
    };

    expect(res.headers['content-type']).toContain('text/event-stream');
    await until(() => chunks.join('').includes('event: ready'));
    expect(server.clientCount()).toBe(1);

    const update: UpdateEvent = {
      type: 'update', at: 'x', score: 80, summary: { total: 2, errors: 0, warnings: 2, infos: 0 }, added: [], resolved: [],
    };
    server.broadcast(update);
    await until(() => chunks.join('').includes('event: update'));
    expect(chunks.join('')).toContain(`data: ${JSON.stringify(update)}`);

    res.destroy();
    await until(() => server.clientCount() === 0);
  });

  it('caps concurrent event streams', async () => {
    await server.close();
    server = await startLiveServer({ port: 0, token: TOKEN, version: '1', getState: () => ready, maxClients: 1 });
    const open = () => new Promise<http.IncomingMessage>((resolve, reject) =>
      http.get({ host: '127.0.0.1', port: server.port, path: `/events?token=${TOKEN}` }, resolve).on('error', reject));

    const first = await open();
    const second = await open();
    expect(first.statusCode).toBe(200);
    expect(second.statusCode).toBe(503);
    first.destroy();
    second.destroy();
  });
});

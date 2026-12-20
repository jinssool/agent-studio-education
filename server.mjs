import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { WebSocketServer } from 'ws';
import { classroom } from './server/classroom.mjs';
import { relay } from './server/voice.mjs';
import { pathToFileURL } from 'node:url';
const base = '/agent-studio';
export function server(app, { port = 8765, origin = 'http://127.0.0.1:' + port } = {}) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 32768, perMessageDeflate: false });
  const srv = http.createServer(async (req, res) => {
    try {
      if (req.headers.host !== new URL(origin).host) {
        res.writeHead(403);
        res.end();
        return;
      }
      const url = new URL(req.url, origin);
      if (url.origin !== origin) throw Error();
      const p = url.pathname;
      if (p.startsWith(base + '/api/')) {
        const chunks = [];
        let total = 0;
        for await (const chunk of req) {
          total += chunk.length;
          if (total > 76000) {
            res.writeHead(413);
            res.end();
            return;
          }
          chunks.push(chunk);
        }
        const headers = new Headers(req.headers);
        const request = new Request(url, {
          method: req.method,
          headers,
          body: total ? Buffer.concat(chunks) : undefined,
        });
        const response = await app.handle(request, req.socket.remoteAddress);
        res.writeHead(response.status, Object.fromEntries(response.headers));
        res.end(Buffer.from(await response.arrayBuffer()));
        return;
      }
      if (p === '/') {
        res.writeHead(302, { Location: base });
        res.end();
        return;
      }
      if (!p.startsWith(base + '/') && p !== base) throw Error();
      let name = p.slice(base.length + 1);
      if (['', 'teacher', 'voice'].includes(name)) name = 'index.html';
      if (!/^(lib\/)?[\w-]+\.(html|mjs|css|png)$/.test(name)) throw Error();
      const data = await readFile(new URL('./public/' + name, import.meta.url));
      res.writeHead(200, {
        'Content-Type': {
          html: 'text/html; charset=utf-8',
          css: 'text/css',
          mjs: 'text/javascript; charset=utf-8',
          png: 'image/png',
        }[name.split('.').pop()],
        'Cache-Control': 'private, no-store',
        'Referrer-Policy': 'no-referrer',
        'X-Frame-Options': 'DENY',
        'X-Content-Type-Options': 'nosniff',
        'Permissions-Policy':
          'camera=(), geolocation=(), microphone=' + (p === base + '/voice' ? '(self)' : '()'),
        'Content-Security-Policy':
          "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self' " +
          origin.replace('http', 'ws') +
          "; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
      });
      res.end(data);
    } catch {
      res.writeHead(404);
      res.end();
    }
  });
  srv.on('upgrade', (req, socket, head) => {
    if (
      req.url !== base + '/api/voice' ||
      req.headers.host !== new URL(origin).host ||
      req.headers.origin !== origin ||
      !app.usable
    ) {
      socket.destroy();
      return;
    }
    const request = new Request(origin + req.url, { headers: { cookie: req.headers.cookie || '' } });
    wss.handleUpgrade(req, socket, head, (ws) => relay(ws, request, app));
  });
  return srv;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const demo = process.argv.includes('--demo'),
    port = Number(process.env.PORT || 8765);
  const env = demo && process.argv.includes('--practice') ? { ...process.env, STUDIO_PRACTICE_ENABLED: '1' } : process.env;
  const app = classroom(env, { local: true, demo });
  server(app, { port }).listen(port, '127.0.0.1', () =>
    console.log((demo ? '모의 시험 · 외부 전송 없음' : '수업 서버') + '  http://127.0.0.1:' + port + base),
  );
}

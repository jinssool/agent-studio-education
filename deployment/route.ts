import { upgradeWebSocket } from '@vercel/functions';
import { classroom } from '../../../../../services/agent-studio/server/classroom.mjs';
import { relay } from '../../../../../services/agent-studio/server/voice.mjs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 150;

const studio = classroom(process.env);
async function endpoint(req: Request) {
  const url = new URL(req.url);
  if (url.pathname.endsWith('/voice')) {
    if (
      !studio.usable ||
      req.method !== 'GET' ||
      req.headers.get('origin') !== url.origin ||
      req.headers.get('upgrade')?.toLowerCase() !== 'websocket'
    ) {
      return new Response(null, { status: 403 });
    }
    return upgradeWebSocket((ws) => relay(ws, req, studio), { maxPayload: 32768 });
  }
  const length = Number(req.headers.get('content-length') || '0');
  if (length > 76000) return new Response(null, { status: 413 });
  return studio.handle(req, req.headers.get('x-vercel-forwarded-for')?.split(',')[0] || 'shared');
}
export { endpoint as GET, endpoint as POST, endpoint as PATCH };

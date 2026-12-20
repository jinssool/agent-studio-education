import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto';

// Only the Vercel server has this key. The storage RPC sees an independent
// access token and a sealed payload, never a readable activity log.
export function sharedStore(env) {
  const key = env.STUDIO_STORE_SECRET;
  const base = env.NEXT_PUBLIC_SUPABASE_URL;
  const apiKey = env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!key || key.length < 40 || !base?.startsWith('https://') || !apiKey) return null;
  const derive = (name) => Buffer.from(hkdfSync('sha256', key, 'agent-studio', name, 32));
  const sealKey = derive('state');
  const access = derive('rpc').toString('hex');
  const rpc = async (args) => {
    const response = await fetch(new URL('/rest/v1/rpc/agent_studio_session_v1', base), {
      method:'POST', headers: {apikey:apiKey, 'Content-Type':'application/json'},
      body: JSON.stringify({access_token:access, ...args}),
      signal:AbortSignal.timeout(4600), cache:'no-store', redirect:'error'
    });
    if (!response.ok) throw Error('Classroom store unavailable');
    return response.json();
  };
  return {
    async read() {
      const {rev,payload} = await rpc({});
      if (typeof rev !== 'string') throw Error('Classroom revision unavailable');
      if (!payload) return {rev,raw:null};
      const data = Buffer.from(payload,'base64');
      const d = createDecipheriv('aes-256-gcm',sealKey,data.subarray(0,12));
      d.setAuthTag(data.subarray(12,28));
      const raw = Buffer.concat([d.update(data.subarray(28)),d.final()]).toString('utf8');
      return {rev,raw};
    },
    async save(rev, raw, ttl) {
      const iv = randomBytes(12);
      const cipher = createCipheriv('aes-256-gcm',sealKey,iv);
      const encrypted = Buffer.concat([cipher.update(raw,'utf8'),cipher.final()]);
      const payload = Buffer.concat([iv,cipher.getAuthTag(),encrypted]).toString('base64');
      return (await rpc({expected_rev:rev, next_value:payload, keep_ms:ttl})).saved === true;
    }
  };
}

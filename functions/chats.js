import { KEEP_DAYS, validId, purge } from './_chatlib.js';

// Private list of website chats. Password = Pages secret CHATS_PASSWORD.
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const when = t => new Date(t).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
async function mac(key, text) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(text)));
}
const HEAD = {
  'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex, nofollow', 'referrer-policy': 'same-origin',
  'x-frame-options': 'DENY', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
};
const page = (body, status = 200, extra = {}) => new Response(`<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Moonreef chats</title><style>
*{box-sizing:border-box}body{margin:0;background:#FBF8F3;color:#2A2622;font:16px/1.5 system-ui,sans-serif}main{max-width:760px;margin:0 auto;padding:24px 16px 60px}
h1{font:400 30px/1.1 Georgia,serif;margin:0 0 6px}p{margin:0 0 14px}.m{color:#6E665C;font-size:14px}
nav{display:flex;gap:8px;flex-wrap:wrap;margin:18px 0}nav a,button,.b{display:inline-block;border:1px solid #d8cfc2;background:#fff;color:inherit;border-radius:99px;padding:9px 15px;font:inherit;font-size:14px;text-decoration:none;cursor:pointer}nav a.on{background:#1B1916;color:#fff}
details{background:#fff;border:1px solid #e5ddd1;border-radius:14px;margin:0 0 10px}details.lead{border-left:5px solid #B9532A}summary{padding:14px 16px;cursor:pointer}summary b{overflow-wrap:anywhere}
.in{padding:0 16px 16px}.t{padding:9px 13px;border-radius:13px;margin:0 0 8px;max-width:88%;width:fit-content;white-space:pre-wrap;overflow-wrap:anywhere;font-size:15px}.user{background:#B9532A;color:#fff;margin-left:auto}.assistant{background:#F3ECE2}
.row{display:flex;gap:8px;flex-wrap:wrap;margin-top:12px}.row form{margin:0}.call{background:#1B1916;color:#fff}
input{width:100%;height:48px;border:1px solid #d8cfc2;border-radius:12px;padding:0 14px;font:inherit;margin:0 0 12px}.err{color:#A5341B}
</style></head><body><main>${body}</main></body></html>`, { status, headers: { ...HEAD, ...extra } });
const login = (msg, status = 200) => page(`<h1>Moonreef chats</h1><p class="m">Private page.</p>${msg ? `<p class="err">${msg}</p>` : ''}<form method="post"><label>Password<input type="password" name="password" autocomplete="current-password" required autofocus></label><button>Open</button></form>`, status);

export async function onRequest({ request, env }) {
  if (!env.CHATS || !env.CHATS_PASSWORD) return page('<h1>Moonreef chats</h1><p>Not set up here yet.</p>', 503);
  const url = new URL(request.url), db = env.CHATS;
  const token = await mac(env.CHATS_PASSWORD, 'chats-login-v1');
  const given = (request.headers.get('Cookie') || '').match(/(?:^|;\s*)mrchats=([a-f0-9]{64})/)?.[1] || '';
  const authed = given && (await mac(token, given)) === (await mac(token, token));

  if (request.method === 'POST') {
    if (request.headers.get('Origin') !== url.origin) return new Response('Forbidden', { status: 403 });
    const f = await request.formData().catch(() => new FormData());
    if (f.has('password')) {
      if ((await mac(String(f.get('password')).trim(), 'chats-login-v1')) !== token) {
        await new Promise(r => setTimeout(r, 1000));
        return login('That password is not right.', 401);
      }
      return new Response(null, { status: 303, headers: { location: '/chats', 'cache-control': 'no-store', 'set-cookie': `mrchats=${token}; Path=/chats; Max-Age=2592000; HttpOnly; Secure; SameSite=Strict` } });
    }
    if (!authed) return login('Please sign in again.', 401);
    const id = f.get('id'), act = f.get('act');
    if (validId(id)) {
      if (act === 'delete' && f.get('sure') === 'yes') await db.batch([db.prepare('DELETE FROM messages WHERE chat_id=?').bind(id), db.prepare('DELETE FROM chats WHERE id=?').bind(id)]);
    }
    return new Response(null, { status: 303, headers: { location: '/chats' } });
  }
  if (request.method !== 'GET') return new Response('Method not allowed', { status: 405 });
  if (!authed) return login('');

  await db.batch(purge(db));
  const size = 50, p = Math.min(1000, Math.max(0, parseInt(url.searchParams.get('p')) || 0));
  const [list, count] = await db.batch([
    db.prepare('SELECT * FROM chats ORDER BY updated DESC LIMIT ? OFFSET ?').bind(size + 1, p * size),
    db.prepare('SELECT COUNT(*) n FROM chats'),
  ]);
  const chats = list.results.slice(0, size), by = {};
  if (chats.length) {
    const r = await db.prepare(`SELECT chat_id, role, text FROM messages WHERE chat_id IN (${chats.map(() => '?').join(',')}) ORDER BY id`).bind(...chats.map(x => x.id)).all();
    for (const m of r.results) (by[m.chat_id] ||= []).push(m);
  }
  const items = chats.map(x => {
    const ms = by[x.id] || [], qs = ms.filter(m => m.role === 'user');
    return `<details><summary><b>${esc((qs[0]?.text || 'Chat').slice(0, 90))}</b><br><span class="m">${when(x.updated)} · ${qs.length} question${qs.length === 1 ? '' : 's'} · ${esc(x.page)}</span></summary><div class="in">
${ms.map(m => `<div class="t ${m.role === 'user' ? 'user' : 'assistant'}">${esc(m.text)}</div>`).join('')}
<form method="post"><input type="hidden" name="id" value="${esc(x.id)}"><input type="hidden" name="act" value="delete"><input type="hidden" name="sure" value="yes"><button>Delete this chat</button></form></div></details>`;
  }).join('');
  return page(`<h1>Moonreef chats</h1><p class="m">${count.results[0].n} chats, anonymous. Deleted automatically ${KEEP_DAYS} days after the last message.</p>${items || '<p>Nothing here yet.</p>'}
<nav>${p ? `<a href="/chats?p=${p - 1}">Newer</a>` : ''}${list.results.length > size ? `<a href="/chats?p=${p + 1}">Older</a>` : ''}</nav>`);
}

// Shared by /api/chat, /chats and /spots. Storage is D1 (binding CHATS).
export const ALLOWED = /^https:\/\/([a-z0-9-]+\.)?(moonreef\.app|moonreef-app\.pages\.dev)$/;
export const KEEP_DAYS = 30;
export const MAX_TURNS = 40; // questions per chat
export const validId = id => typeof id === 'string' && /^[a-z0-9-]{16,40}$/i.test(id);
export const clean = (s, n) => String(s ?? '').replace(/[\u0000-\u0009\u000b-\u001f]/g, ' ').trim().slice(0, n);

// Saved chats are anonymous: take out emails, keys and phone numbers people paste in
export const redact = t => String(t)
  .replace(/[^\s@<>()]+@[^\s@<>()]+\.[a-z]{2,}/gi, m => (/^hello@moonreef\.app$/i.test(m) ? m : '[email]'))
  .replace(/\b[A-F0-9]{8}(?:-[A-F0-9]{4,12}){2,}\b/gi, '[key]')
  .replace(/(?<![\w./-])(?=[\w.-]*\d)[A-Za-z0-9_-]{20,}(?:\.[\w-]+)*/g, '[key]')
  .replace(/(?<![\w.])\+?\d(?:[\s-]?\d){9,14}(?![\w.])/g, '[number]');

const day = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);

// Daily limits so nobody can run up the AI bill. The visitor key is a one-way code of IP + day, deleted within two days.
// No working database means no limits, so the chat stays shut then.
export async function overLimit(env, request, perVisitor, total) {
  if (!env.CHATS) return true;
  try {
    const ip = request.headers.get('CF-Connecting-IP') || 'local';
    const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(env.ANTHROPIC_API_KEY), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    const sig = new Uint8Array(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(day(0) + ip)));
    const who = [...sig.slice(0, 12)].map(x => x.toString(16).padStart(2, '0')).join('');
    const hit = key => env.CHATS.prepare('INSERT INTO usage (day, key, n) VALUES (?,?,1) ON CONFLICT(day, key) DO UPDATE SET n = n + 1 RETURNING n').bind(day(0), key).first();
    if ((await hit(who)).n > perVisitor) return true; // a blocked visitor doesn't use up everyone's total
    return (await hit('all')).n > total;
  } catch (e) { console.error('limit check failed', e); return true; }
}

export async function saveTurn(db, { id, page, user, reply }) {
  const now = Date.now(), add = (role, text) => db.prepare('INSERT INTO messages (chat_id, ts, role, text) VALUES (?,?,?,?)').bind(id, now, role, redact(text));
  await db.batch([
    db.prepare('INSERT INTO chats (id, started, updated, page) VALUES (?1,?2,?2,?3) ON CONFLICT(id) DO UPDATE SET updated=?2').bind(id, now, page),
    add('user', user), add('assistant', reply), ...purge(db),
  ]);
}

export function purge(db) {
  const old = Date.now() - KEEP_DAYS * 864e5;
  return [
    db.prepare('DELETE FROM messages WHERE chat_id IN (SELECT id FROM chats WHERE updated < ?)').bind(old),
    db.prepare('DELETE FROM chats WHERE updated < ?').bind(old),
    db.prepare('DELETE FROM usage WHERE day < ?').bind(day(-1)),
  ];
}

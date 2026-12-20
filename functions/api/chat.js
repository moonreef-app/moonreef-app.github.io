import { ALLOWED, MAX_TURNS, validId, clean, saveTurn, overLimit } from '../_chatlib.js';
import { SYSTEM, PAGES } from '../_facts.js';
import { onRequestGet as spots } from '../spots.js';

// Split the model's text into the visible reply and the buttons under it
export function parseReply(raw) {
  const out = { reply: '', links: [], ask: [] };
  // A contact tag in the middle of a sentence becomes the address, so the sentence still reads right
  out.reply = raw.replace(/(\S[ \t]+)\[\[contact\]\](?=[ \t]+[a-z])/g, '$1hello@moonreef.app').replace(/\[\[\s*(\w+)\s*(?::([^\]]*))?\]\]/g, (_, k, v = '') => {
    k = k.toLowerCase();
    if (['get', 'install', 'home', 'contact'].includes(k)) { if (!out.links.includes(k)) out.links.push(k); }
    else if (k === 'ask') out.ask = [...new Set(v.split('|').map(x => x.trim()))].filter(x => x && x.length <= 80).slice(0, 2);
    return '';
  }).replace(/\[\[[^\]]*$/, '').replace(/\n{3,}/g, '\n\n').trim();
  return out;
}

// The page shows its Ask button only when this says on
export const onRequestGet = ({ env }) => Response.json({ on: !!(env.ANTHROPIC_API_KEY && env.CHATS) }, { headers: { 'cache-control': 'no-store' } });

export async function onRequestPost({ request, env, waitUntil }) {
  const origin = request.headers.get('Origin') || '';
  if (!ALLOWED.test(origin) && origin !== env.DEV_ORIGIN) return new Response('Forbidden', { status: 403 });
  if (!env.ANTHROPIC_API_KEY || !env.CHATS) return Response.json({ error: 'not configured' }, { status: 503 });

  let body;
  try { body = await request.json(); } catch { return Response.json({ error: 'bad json' }, { status: 400 }); }
  const messages = (Array.isArray(body?.messages) ? body.messages : [])
    .filter(m => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string' && m.content.trim())
    .slice(-16)
    .map(m => ({ role: m.role, content: m.content.slice(0, 1500) }));
  while (messages.length && messages[0].role !== 'user') messages.shift();
  if (!messages.length || messages[messages.length - 1].role !== 'user') return Response.json({ error: 'no message' }, { status: 400 });

  const db = env.CHATS, id = validId(body.id) ? body.id : null;
  if (id) {
    const row = await db.prepare("SELECT COUNT(*) n FROM messages WHERE chat_id=? AND role='user'").bind(id).first().catch(() => null);
    if (row && row.n >= MAX_TURNS) return Response.json({ reply: 'We have covered a lot here! For anything more, please write to us.', links: ['contact'], ask: [] });
  }
  if (await overLimit(env, request, 80, 500))
    return Response.json({ reply: 'The chat has reached its limit for today. The install guide covers most questions, or write to us.', links: ['install', 'contact'], ask: [] });

  const page = clean(body.page, 120), topic = PAGES[page.replace(/^\/|\/$/g, '')];
  const save = reply => id && waitUntil(saveTurn(db, { id, page, reply, user: messages[messages.length - 1].content }).catch(e => console.error('chat save failed', e)));

  let data, ok = false;
  try {
    const left = await spots({ request, env, waitUntil }).then(r => r.json()).then(d => d.left).catch(() => null);
    const now = (Number.isFinite(left) ? `Free beta spots left right now: ${left} of 1,000.` : 'The number of free spots left is not known right now.') + (topic ? ` The visitor is on ${topic}.` : '');
    const res = await fetch((env.ANTHROPIC_BASE_URL || 'https://api.anthropic.com') + '/v1/messages', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({
        model: 'claude-haiku-5-5', max_tokens: 700, thinking: { type: 'disabled' }, output_config: { effort: 'low' },
        system: [{ type: 'text', text: SYSTEM, cache_control: { type: 'ephemeral' } }, { type: 'text', text: now }],
        messages,
      }),
      signal: AbortSignal.timeout(25000),
    });
    data = await res.json(); ok = res.ok;
  } catch (e) { data = { error: { message: String(e) } }; }
  const out = ok ? parseReply((data.content || []).filter(b => b.type === 'text').map(b => b.text).join('')) : null;
  if (!out || !out.reply) {
    console.error('chat upstream', data?.error?.message || data?.stop_reason);
    save('(no answer: the assistant had a problem)');
    return Response.json({ error: 'unavailable' }, { status: 424 });
  }
  save(out.reply);
  return Response.json(out);
}

// GET /spots -> {"left":999,"claimed":1,"total":1000}, read from the public Gumroad page, cached 10 min.
export async function onRequestGet({ request }) {
  const cache = caches.default, key = new Request(new URL("/spots", request.url).toString());
  let hit = await cache.match(key);
  if (hit) return hit;
  let body = { left: null, claimed: null, total: 1000 };
  try {
    const r = await fetch("https://moonreef.gumroad.com/l/moonreef", { headers: { "User-Agent": "Mozilla/5.0" } });
    const t = (await r.text()).replace(/&quot;/g, '"');
    const left = t.match(/"quantity_remaining":(\d+)/), sold = t.match(/"sales_count":(\d+)/);
    if (left) { body.left = +left[1]; body.claimed = sold ? +sold[1] : body.total - body.left; }
  } catch (e) {}
  const res = new Response(JSON.stringify(body), { headers: {
    "content-type": "application/json", "cache-control": "public, max-age=600", "access-control-allow-origin": "*" } });
  if (body.left !== null) await cache.put(key, res.clone());
  return res;
}

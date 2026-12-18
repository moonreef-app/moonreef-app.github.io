// /r/<tag>/ -> the home page served under its own path, so Web Analytics counts clicks per post (e.g. /r/sideproject/).
// Reddit strips the referrer, so the path is the only way to tell posts apart.
export async function onRequestGet({ request, env }) {
  const home = await env.ASSETS.fetch(new URL("/", request.url));
  const html = (await home.text()).replace("<head>", '<head><base href="/">');
  return new Response(html, { headers: {
    "content-type": "text/html; charset=utf-8", "cache-control": "public, max-age=300", "x-robots-tag": "noindex" } });
}

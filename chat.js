/* "Ask about Moonreef" chat, shared by every page. Answers come from /api/chat; the AI key lives on the server. */
(function () {
  'use strict';
  var ua = navigator.userAgent, pg = location.pathname.replace(/^\/|\/$/g, '');
  if (pg === 'tv' && /Android/i.test(ua) && !/Mobile/i.test(ua)) return; // a TV is downloading here
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  var ASK = {
    'install': ['Downloader isn\u2019t in the list', 'It says \u201cApp not installed\u201d', 'How do I get a TMDB key?'],
    'tv': ['How do I allow Downloader to install apps?', 'Where is my licence key?', 'What do I do after installing?'],
    'privacy': ['What stays on my TV?', 'Why do I need my own TMDB key?', 'Is this chat saved?'],
    'guides/change-home-screen-google-tv': ['Can I undo this?', 'My TV refuses the connection', 'What stops working?'],
    'guides/remove-ads-google-tv': ['What is the easiest way?', 'Will Netflix still work?', 'Can I undo it?']
  };
  var LINKS = {
    get: [['Get Moonreef free', 'https://moonreef.gumroad.com/l/moonreef']], install: [['Install guide', '/install/']],
    home: [['Change the Home screen', '/guides/change-home-screen-google-tv/']],
    contact: [['Email us', 'mailto:hello@moonreef.app'], ['Report a problem', 'https://github.com/moonreef-app/moonreef/issues']]
  };
  var css = document.createElement('link'); css.rel = 'stylesheet'; css.href = '/chat.css?v=1';
  css.onload = build; // no flash of an unstyled chat
  fetch('/api/chat').then(function (r) { return r.json(); }).then(function (d) { if (d.on) document.head.appendChild(css); }).catch(function () {});

  function build() {
    var w = document.createElement('div');
    w.innerHTML = '<button class="mr-btn" aria-label="Ask about Moonreef" aria-expanded="false"><svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" aria-hidden="true"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12Z"/><path d="M8.5 11.5h.01M12 11.5h.01M15.5 11.5h.01" stroke-width="2.6" stroke-linecap="round"/></svg><span>Ask</span></button>' +
      '<div class="mr-chat" role="dialog" aria-label="Ask about Moonreef"><div class="mr-h"><div><b>Ask about Moonreef</b><small>AI helper \u00b7 can make mistakes</small></div><button aria-label="Close chat">\u00d7</button></div>' +
      '<div class="mr-m" aria-live="polite"></div><div class="mr-q">' + (ASK[pg] || ['Will it work on my TV?', 'Is it really free?', 'How do I install it?']).map(function (q) { return '<button type="button">' + esc(q) + '</button>'; }).join('') + '</div>' +
      '<form class="mr-f"><input placeholder="Ask anything\u2026" aria-label="Your question" maxlength="500" autocomplete="off"><button aria-label="Send">\u2192</button></form>' +
      '<p class="mr-n">Chats are kept for 30 days, without your name or IP address. <a href="/privacy/#chat">Privacy</a></p></div>';
    var open = w.children[0], chat = w.children[1];
    document.body.appendChild(open); document.body.appendChild(chat);
    var msgs = chat.querySelector('.mr-m'), input = chat.querySelector('input'), qs = chat.querySelector('.mr-q');
    var KEY = 'mr-chat', busy = false, greeted = false, st = null;
    try { st = JSON.parse(sessionStorage.getItem(KEY)); } catch (e) {}
    if (!st || !st.id || !Array.isArray(st.h)) st = { id: newId(), h: [], last: null };

    function newId() { return Array.prototype.map.call(crypto.getRandomValues(new Uint8Array(16)), function (x) { return (x + 256).toString(16).slice(1); }).join(''); }
    function keep() { try { sessionStorage.setItem(KEY, JSON.stringify(st)); } catch (e) {} }
    function bubble(mine, html) {
      var d = document.createElement('div'); d.className = mine ? 'b u' : 'b'; d.innerHTML = html;
      msgs.appendChild(d); msgs.scrollTop = msgs.scrollHeight; return d;
    }
    // Text is escaped first; only our own pages and address become links
    function fmt(t) {
      return esc(t).split(/(`[^`\n]+`)/).map(function (p) {
        if (/^`[^`]+`$/.test(p)) return '<code>' + p.slice(1, -1) + '</code>';
        return p.replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
          .replace(/hello@moonreef\.app/g, '<a href="mailto:hello@moonreef.app">$&</a>')
          .replace(/\n/g, '<br>');
      }).join('');
    }
    function clear() { msgs.querySelectorAll('.mr-a').forEach(function (x) { x.remove(); }); }
    function actions(r) {
      clear();
      var box = document.createElement('div'); box.className = 'mr-a';
      (r.links || []).forEach(function (k) {
        (LINKS[k] || []).forEach(function (l) {
          if (l[1].replace(/\/$/, '') === location.pathname.replace(/\/$/, '')) return; // already here
          var a = document.createElement('a'); a.textContent = l[0]; a.href = l[1];
          if (/^http/.test(l[1])) { a.target = '_blank'; a.rel = 'noopener'; }
          box.appendChild(a);
        });
      });
      (r.ask || []).forEach(function (t) { var b = document.createElement('button'); b.type = 'button'; b.textContent = t; b.onclick = function () { send(t); }; box.appendChild(b); });
      if (box.children.length) { msgs.appendChild(box); msgs.scrollTop = msgs.scrollHeight; }
    }
    function toggle(on) {
      chat.classList.toggle('on', on); open.setAttribute('aria-expanded', on);
      if (!on) { open.focus(); return; }
      if (!greeted) {
        greeted = true;
        bubble(false, 'Hi! Ask me if Moonreef works on your TV, how to install it, or how to fix something.');
        st.h.forEach(function (m) { bubble(m.role === 'user', m.role === 'user' ? esc(m.content) : fmt(m.content)); });
        if (st.h.length) qs.style.display = 'none';
        if (st.last) actions(st.last);
      }
      msgs.scrollTop = msgs.scrollHeight; input.focus();
    }
    async function send(text) {
      text = (text || '').trim();
      if (!text || busy) return;
      busy = true; input.value = ''; qs.style.display = 'none'; clear();
      bubble(true, esc(text)); st.h.push({ role: 'user', content: text });
      var t = bubble(false, '<span class="mr-t"><i></i><i></i><i></i></span>');
      try {
        var res = await fetch('/api/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: st.id, page: location.pathname, messages: st.h.slice(-15) }) });
        var data = await res.json().catch(function () { return {}; });
        if (!res.ok || !data.reply) throw new Error(data.error || res.status);
        t.innerHTML = fmt(data.reply); st.h.push({ role: 'assistant', content: data.reply });
        st.last = { links: data.links, ask: data.ask }; actions(st.last);
      } catch (e) {
        st.h.pop(); st.last = null; t.textContent = 'Sorry, I can\u2019t answer right now. The install guide covers most things, or write to us.';
        actions({ links: ['install', 'contact'] });
      }
      keep(); msgs.scrollTop = msgs.scrollHeight; busy = false;
    }
    open.onclick = function () { toggle(!chat.classList.contains('on')); };
    chat.querySelector('.mr-h button').onclick = function () { toggle(false); };
    chat.addEventListener('keydown', function (e) { if (e.key === 'Escape') toggle(false); });
    chat.querySelector('.mr-f').addEventListener('submit', function (e) { e.preventDefault(); send(input.value); });
    qs.querySelectorAll('button').forEach(function (b) { b.onclick = function () { send(b.textContent); }; });
  }
})();

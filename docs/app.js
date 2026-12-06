(function () {
  'use strict';

  var CFG = window.SANTA_CONFIG || {};
  var MOCK = !CFG.scriptUrl;
  var STATE_KEY = 'bdb-state-v1';

  // ---------- storage (never required to work) ----------
  function load(key) { try { return JSON.parse(localStorage.getItem(key)); } catch (e) { return null; } }
  function save(key, v) { try { localStorage.setItem(key, JSON.stringify(v)); } catch (e) { /* private mode etc. */ } }

  // ---------- API ----------
  var api = MOCK ? mockApi() : {
    get: function (params) {
      var u = new URL(CFG.scriptUrl);
      Object.keys(params).forEach(function (k) { u.searchParams.set(k, params[k]); });
      return fetch(u.toString()).then(function (r) { return r.json(); });
    },
    post: function (body) {
      // text/plain avoids a CORS preflight, which Apps Script can't answer.
      return fetch(CFG.scriptUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(body),
      }).then(function (r) { return r.json(); });
    },
  };

  function mockApi() {
    var DB = 'bdb-mockdb';
    function db() { return load(DB) || { people: [{ name: 'Danny Ocean', email: 'd@x.co', token: 't1', voted: true }, { name: 'Rusty', email: 'r@x.co', token: 't2', voted: false }], votes: [60] }; }
    function first(n) { var p = n.trim().split(/\s+/); return p.length > 1 ? p[0] + ' ' + p[p.length - 1][0] + '.' : p[0]; }
    function wait(v) { return new Promise(function (res) { setTimeout(function () { res(v); }, 450); }); }
    return {
      get: function () { var d = db(); return wait({ ok: true, count: d.people.length, names: d.people.map(function (p) { return first(p.name); }) }); },
      post: function (b) {
        var d = db();
        if (b.action === 'signup') {
          var ex = d.people.filter(function (p) { return p.email === b.email.toLowerCase(); })[0];
          if (ex) return wait({ ok: true, already: true, voted: ex.voted, token: ex.voted ? undefined : ex.token, name: ex.name });
          var t = 'tok' + Math.random().toString(36).slice(2);
          d.people.push({ name: b.name, email: b.email.toLowerCase(), wishlist: b.wishlist, token: t, voted: false });
          save(DB, d);
          return wait({ ok: true, token: t, name: b.name });
        }
        if (b.action === 'vote') {
          var p = d.people.filter(function (x) { return x.token === b.token; })[0];
          if (!p) return wait({ ok: false, error: 'Sign up first, then vote.' });
          if (p.voted) return wait({ ok: false, error: 'You already voted. One drink ticket per guest.' });
          p.voted = true; d.votes.push(Number(b.amount)); save(DB, d);
          return wait({ ok: true });
        }
        if (b.action === 'admin') {
          var a = d.votes.slice().sort(function (x, y) { return x - y; });
          var sum = a.reduce(function (x, y) { return x + y; }, 0);
          var mid = a.length ? (a.length % 2 ? a[(a.length - 1) / 2] : (a[a.length / 2 - 1] + a[a.length / 2]) / 2) : null;
          return wait({ ok: true, people: d.people, budget: { votes: a.length, average: a.length ? Math.round(sum / a.length * 100) / 100 : null, median: mid, min: a[0] || null, max: a[a.length - 1] || null } });
        }
        return wait({ ok: false, error: 'Unknown action' });
      },
    };
  }
  window.SantaAPI = api;
  window.SantaMOCK = MOCK;

  // Admin page reuses the API + snow and stops here.
  var isMain = !!document.getElementById('signup');
  startSnow();
  hangLights();
  if (!isMain) return;

  if (MOCK) document.getElementById('demo-flag').hidden = false;

  // ---------- countdown ----------
  var party = new Date(CFG.partyDate || '2026-12-26T00:00:00');
  function pad(n) { return String(n).padStart(2, '0'); }
  function tick() {
    var ms = party - new Date();
    if (ms <= 0) {
      ['d', 'h', 'm', 's'].forEach(function (k) { document.getElementById('cd-' + k).textContent = '00'; });
      document.getElementById('cd-label').textContent = "It's Boxing Day. Crawl time.";
      return;
    }
    var s = Math.floor(ms / 1000);
    document.getElementById('cd-d').textContent = pad(Math.floor(s / 86400));
    document.getElementById('cd-h').textContent = pad(Math.floor(s % 86400 / 3600));
    document.getElementById('cd-m').textContent = pad(Math.floor(s % 3600 / 60));
    document.getElementById('cd-s').textContent = pad(s % 60);
  }
  tick(); setInterval(tick, 1000);

  // ---------- roster ----------
  function renderRoster() {
    return api.get({ action: 'roster' }).then(function (r) {
      if (!r || !r.ok) return;
      document.getElementById('count').textContent = r.count;
      document.getElementById('count-top').textContent = r.count;
      var ul = document.getElementById('names');
      ul.innerHTML = '';
      r.names.forEach(function (n, i) {
        var li = document.createElement('li');
        li.textContent = n;
        li.style.animationDelay = (i * 40) + 'ms';
        ul.appendChild(li);
      });
      document.getElementById('roster-empty').hidden = r.count > 0;
    }).catch(function () {
      document.getElementById('count-top').textContent = '?';
    });
  }
  renderRoster();

  // ---------- steps ----------
  var state = load(STATE_KEY) || {};
  function show(step) {
    document.querySelectorAll('[data-panel]').forEach(function (p) { p.hidden = String(step) !== p.dataset.panel; });
    document.querySelectorAll('.step').forEach(function (s) {
      var n = Number(s.dataset.step);
      s.classList.toggle('active', n === step);
      s.classList.toggle('complete', n < step);
    });
    if (step === 3) document.getElementById('done-name').textContent = (state.name || 'legend').split(' ')[0];
  }
  show(state.voted ? 3 : state.token ? 2 : 1);

  function busy(btn, on, label) {
    btn.disabled = on;
    if (on) { btn.dataset.label = btn.textContent; btn.textContent = label; }
    else if (btn.dataset.label) btn.textContent = btn.dataset.label;
  }

  // Step 1: sign up
  var signup = document.getElementById('signup');
  signup.addEventListener('submit', function (e) {
    e.preventDefault();
    var f = new FormData(signup);
    var err = signup.querySelector('.error');
    var name = String(f.get('name') || '').trim();
    var email = String(f.get('email') || '').trim();
    if (!name) { err.textContent = 'Put your name down, legend.'; return; }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { err.textContent = "That email doesn't look right."; return; }
    err.textContent = '';
    var btn = signup.querySelector('button');
    busy(btn, true, 'Pouring…');
    api.post({ action: 'signup', name: name, email: email, wishlist: String(f.get('wishlist') || '') })
      .then(function (r) {
        if (!r.ok) { err.textContent = r.error || 'Something spilled. Try again.'; return; }
        state = { name: r.name || name, token: r.token, voted: !!r.voted };
        save(STATE_KEY, state);
        renderRoster();
        show(state.voted ? 3 : 2);
      })
      .catch(function () { err.textContent = "Couldn't reach the bar. Check your connection and try again."; })
      .finally(function () { busy(btn, false); });
  });

  // Step 2: budget
  var tiers = [
    [30, 'A 30-rack of Natty Light'],
    [50, 'A case of the good stuff'],
    [80, 'Craft beer money'],
    [120, 'Buying the whole bar a round'],
    [150, 'Open tab. Absolute legend.'],
  ];
  var range = document.getElementById('amount');
  function paint() {
    var v = Number(range.value);
    document.getElementById('amount-out').textContent = v;
    document.getElementById('tier').textContent = tiers.filter(function (t) { return v <= t[0]; })[0][1];
    range.style.setProperty('--fill', ((v - range.min) / (range.max - range.min) * 100) + '%');
  }
  range.addEventListener('input', paint); paint();

  var budget = document.getElementById('budget');
  budget.addEventListener('submit', function (e) {
    e.preventDefault();
    var err = budget.querySelector('.error');
    var btn = budget.querySelector('button');
    busy(btn, true, 'Counting…');
    api.post({ action: 'vote', token: state.token, amount: Number(range.value) })
      .then(function (r) {
        if (!r.ok) {
          err.textContent = r.error || 'Something spilled. Try again.';
          if (/already voted/i.test(r.error || '')) { state.voted = true; save(STATE_KEY, state); setTimeout(function () { show(3); }, 1200); }
          return;
        }
        state.voted = true;
        delete state.token;
        save(STATE_KEY, state);
        show(3);
      })
      .catch(function () { err.textContent = "Couldn't reach the bar. Check your connection and try again."; })
      .finally(function () { busy(btn, false); });
  });

  // ---------- string lights ----------
  // Bulbs hang along the wire drawn in CSS: a curve repeating every 92px,
  // y = 4 at the posts, dipping to 17 in the middle.
  function hangLights() {
    var ul = document.querySelector('.lights');
    if (!ul) return;
    var colors = ['#ff3b4e', '#ffd166', '#3fd17a', '#4aa8ff', '#ff9f43'];
    function draw() {
      ul.innerHTML = '';
      var w = ul.clientWidth || window.innerWidth;
      var i = 0;
      for (var x = 23; x < w; x += 46, i++) {
        var t = (x % 92) / 92;
        var y = 4 * (1 - t) * (1 - t) + 60 * t * (1 - t) + 4 * t * t;
        var slope = (52 * (1 - 2 * t)); // dy/dt
        var li = document.createElement('li');
        li.style.setProperty('--x', x + 'px');
        li.style.setProperty('--y', (y + 2) + 'px');
        li.style.setProperty('--r', (-slope / 6) + 'deg');
        li.style.setProperty('--c', colors[i % colors.length]);
        li.style.setProperty('--d', ((i * 0.37) % 2.4).toFixed(2) + 's');
        ul.appendChild(li);
      }
    }
    draw();
    var t0;
    window.addEventListener('resize', function () { clearTimeout(t0); t0 = setTimeout(draw, 150); });
  }

  // ---------- snow ----------
  function startSnow() {
    var c = document.getElementById('snow');
    if (!c || !c.getContext) return;
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    var ctx = c.getContext('2d');
    var flakes = [];
    var w, h, dpr;
    function size() {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = c.width = window.innerWidth * dpr;
      h = c.height = window.innerHeight * dpr;
    }
    size(); window.addEventListener('resize', size);
    var n = window.innerWidth < 600 ? 45 : 90;
    for (var i = 0; i < n; i++) flakes.push({ x: Math.random(), y: Math.random(), r: Math.random() * 2 + .6, v: Math.random() * .4 + .15, d: Math.random() * Math.PI * 2 });
    (function frame() {
      ctx.clearRect(0, 0, w, h);
      for (var i = 0; i < flakes.length; i++) {
        var f = flakes[i];
        f.y += f.v / 600; f.d += .01;
        if (f.y > 1.02) { f.y = -0.02; f.x = Math.random(); }
        ctx.beginPath();
        ctx.fillStyle = 'rgba(245,236,215,' + (0.25 + f.r / 8) + ')';
        ctx.arc((f.x + Math.sin(f.d) * .01) * w, f.y * h, f.r * dpr, 0, Math.PI * 2);
        ctx.fill();
      }
      requestAnimationFrame(frame);
    })();
  }
})();

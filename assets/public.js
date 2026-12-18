// Public bracket: live from Firebase, with voting for the game that is open.
(function () {
  const $ = id => document.getElementById(id);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // Desktop geometry (px)
  const P = 112, H = 72, CW = 180, COLW = 210, PAD = 12, TOP = 50, LAB = 44, BLOCK = LAB + P + H, GAP = 40;
  // Column per round: left side (cc, classics) 0..2, right side (nost, wild) 8..6, finals in the middle.
  const COL = {
    cc: { playin: 0, sweet16: 1, elite8: 2 },
    classics: { playin: 0, sweet16: 1, elite8: 2 },
    nost: { playin: 8, sweet16: 7, elite8: 6 },
    wild: { playin: 8, sweet16: 7, elite8: 6 },
  };
  const ROUND_BY_COL = ['playin', 'sweet16', 'elite8', 'final4', 'final', 'final4', 'elite8', 'sweet16', 'playin'];
  const NS = 'http://www.w3.org/2000/svg';

  const db = firebase.database();
  const auth = firebase.auth();
  let config = null, winners = {}, state = {}, votes = {}, uid = null;
  let data = null, resolved = {};

  function colOf(g) {
    if (g.round === 'final4') return g.id === 'sf1' ? 3 : 5;
    if (g.round === 'final') return 4;
    return COL[g.div][g.round];
  }
  function roundOf(id) {
    return data && data.rounds.find(x => x.id === id) || { name: id, time: '' };
  }
  function counts(gid) {
    const c = { a: 0, b: 0 };
    const v = votes[gid] || {};
    for (const k in v) if (v[k] === 'a' || v[k] === 'b') c[v[k]]++;
    return c;
  }
  function myVote(gid) { return uid && votes[gid] ? votes[gid][uid] : null; }

  function toast(msg) {
    const t = $('toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => t.classList.remove('show'), 2400);
  }

  // A matchup is votable when the admin has opened its round (state/open/<gameId> = true).
  function isOpen(gid) { return !!(state.open && state.open[gid]); }
  function openIds() { return Object.keys(state.open || {}).filter(k => state.open[k]); }

  function vote(gid, slot) {
    if (!uid) return toast('Still connecting. Try again in a moment.');
    if (!isOpen(gid)) return toast('Voting is not open for this matchup.');
    db.ref(`votes/${gid}/${uid}`).set(slot).catch(e => toast('Vote failed: ' + e.message));
  }

  // One matchup card, used by both the bracket and the phone list.
  function makeCard(g) {
    const r = resolved[g.id];
    const live = isOpen(g.id);
    const c = counts(g.id);
    const mine = myVote(g.id);
    const el = document.createElement('div');
    el.className = 'bgame' + (live ? ' kb-live' : '');
    for (const slot of ['a', 'b']) {
      const team = r[slot];
      const tappable = live && team;
      const row = document.createElement(tappable ? 'button' : 'div');
      if (tappable) row.type = 'button';
      let cls = 'bteam';
      if (!team) cls += ' tbd';
      else if (r.winner === slot) cls += ' won';
      else if (r.winner) cls += ' lost';
      if (mine === slot) cls += ' kb-mine';
      row.className = cls;
      const count = live && team ? `<em class="kb-cnt">${c[slot]}${mine === slot ? ' ✓' : ''}</em>` : '';
      row.innerHTML = `<i>${team && team.seed ? team.seed : ''}</i><span>${team ? esc(team.name) : 'TBD'}</span>${count}`;
      if (tappable) row.onclick = () => vote(g.id, slot);
      el.appendChild(row);
    }
    return el;
  }

  function renderStatus() {
    const el = $('status');
    const champ = resolved.champ && resolved.champ.champion;
    if (champ) {
      el.classList.remove('live');
      el.innerHTML = `Champion: <strong>${esc(champ.name)}</strong>`;
      return;
    }
    const ids = openIds().filter(id => resolved[id]);
    if (ids.length) {
      const first = resolved[ids[0]];
      const roundLabel = esc(roundOf(first.round).name.split(' — ')[0]);
      let label;
      if (ids.length === 1) {
        label = first.a && first.b ? `${esc(first.a.name)} vs ${esc(first.b.name)}` : 'Waiting for the matchup';
      } else {
        label = `${ids.length} matchups open. Tap a movie on the bracket.`;
      }
      el.classList.add('live');
      el.innerHTML = `<strong>VOTE NOW</strong> · ${roundLabel}<br>${label}`;
    } else {
      el.classList.remove('live');
      el.textContent = 'Voting is closed right now. Watch this page for updates.';
    }
  }

  function renderDesk() {
    const canvas = $('canvas');
    const W = PAD * 2 + COLW * 9;
    const Ht = TOP + BLOCK * 2 + GAP + 40;
    const cy = {};
    for (const g of Bracket.GAMES) {
      if (g.div) {
        const top = (g.div === 'cc' || g.div === 'nost') ? 0 : BLOCK + GAP;
        const sameRound = Bracket.GAMES.filter(x => x.div === g.div && x.round === g.round);
        const row = g.round === 'elite8' ? 0.5 : sameRound.findIndex(x => x.id === g.id);
        cy[g.id] = TOP + top + LAB + H / 2 + row * P;
      } else {
        cy[g.id] = (cy[g.a.game] + cy[g.b.game]) / 2;
      }
    }
    const x = col => PAD + col * COLW;

    canvas.innerHTML = '';
    canvas.style.width = W + 'px';
    canvas.style.height = Ht + 'px';

    // Round headers
    ROUND_BY_COL.forEach((rid, col) => {
      const rd = roundOf(rid);
      const h = document.createElement('div');
      h.className = 'bhead';
      h.style.left = x(col) + 'px';
      h.style.width = CW + 'px';
      h.innerHTML = `<b>${esc(rd.name.split(' — ')[0])}</b><span>${esc(rd.time || '')}</span>`;
      canvas.appendChild(h);
    });

    // Division labels
    for (const d of data.divisions) {
      const top = (d.id === 'cc' || d.id === 'nost') ? 0 : BLOCK + GAP;
      const right = d.id === 'nost' || d.id === 'wild';
      const l = document.createElement('div');
      l.className = 'bdiv' + (right ? ' right' : '');
      l.style.left = x(right ? 8 : 0) + 'px';
      l.style.width = CW + 'px';
      l.style.top = (TOP + top + 6) + 'px';
      l.textContent = d.name;
      canvas.appendChild(l);
    }

    // Connectors
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('class', 'blines');
    svg.setAttribute('width', W);
    svg.setAttribute('height', Ht);
    for (const g of Bracket.GAMES) {
      for (const ref of [g.a, g.b]) {
        if (!ref.game) continue;
        const src = Bracket.gameById[ref.game];
        const sc = colOf(src), dc = colOf(g);
        const toLeft = sc > dc;
        const x1 = toLeft ? x(sc) : x(sc) + CW;
        const x2 = toLeft ? x(dc) + CW : x(dc);
        const mx = (x1 + x2) / 2;
        const y1 = cy[src.id], y2 = cy[g.id];
        const p = document.createElementNS(NS, 'path');
        p.setAttribute('d', `M${x1} ${y1} H${mx} V${y2} H${x2}`);
        if (resolved[src.id].winner) p.setAttribute('class', 'on');
        svg.appendChild(p);
      }
    }
    canvas.appendChild(svg);

    // Game cards
    for (const g of Bracket.GAMES) {
      const el = makeCard(g);
      el.style.left = x(colOf(g)) + 'px';
      el.style.top = (cy[g.id] - H / 2) + 'px';
      canvas.appendChild(el);
    }

    // Champion box under the final game
    const champ = resolved.champ && resolved.champ.champion;
    if (champ) {
      const box = document.createElement('div');
      box.className = 'bchamp';
      box.style.left = x(4) + 'px';
      box.style.width = CW + 'px';
      box.style.top = (cy.champ + H / 2 + 14) + 'px';
      box.innerHTML = `Champion<strong>${esc(champ.name)}</strong>`;
      canvas.appendChild(box);
    }
  }

  function renderMobile() {
    const m = $('mobile');
    m.innerHTML = '';
    for (const rd of data.rounds) {
      const h = document.createElement('h2');
      h.textContent = rd.name.split(' — ')[0];
      m.appendChild(h);
      if (rd.time) {
        const t = document.createElement('p');
        t.className = 'kb-time';
        t.textContent = rd.time;
        m.appendChild(t);
      }
      const finals = rd.id === 'final4' || rd.id === 'final';
      const groups = finals
        ? [{ id: null, name: rd.id === 'final4' ? 'Semifinals' : 'Championship' }]
        : data.divisions;
      for (const dv of groups) {
        if (dv.name) {
          const h3 = document.createElement('h3');
          h3.textContent = dv.name;
          m.appendChild(h3);
        }
        for (const g of Bracket.GAMES.filter(x => x.round === rd.id && x.div === (dv.id || null))) {
          m.appendChild(makeCard(g));
        }
      }
    }
  }

  function render() {
    if (!config) {
      $('status').textContent = 'Bracket is not set up yet. Check back soon.';
      return;
    }
    data = Bracket.normalize({ ...config, winners });
    resolved = Bracket.resolve(data);
    $('title').textContent = data.title;
    $('subtitle').textContent = data.subtitle;
    renderStatus();
    renderDesk();
    renderMobile();
  }

  db.ref('config').on('value', s => { config = s.val(); render(); });
  db.ref('winners').on('value', s => { winners = s.val() || {}; render(); });
  db.ref('state').on('value', s => { state = s.val() || {}; render(); });
  db.ref('votes').on('value', s => { votes = s.val() || {}; render(); });

  auth.onAuthStateChanged(u => {
    if (u) {
      uid = u.uid;
      render();
    } else {
      uid = null;
      auth.signInAnonymously().catch(e => toast('Sign-in failed: ' + e.message));
    }
  });
})();

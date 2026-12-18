(async function () {
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // Geometry (px)
  const W = 190, H = 72, G = 36, V = 96, HDR = 74;
  const STEP = W + G;
  const colX = c => c * STEP;
  const CANVAS_W = colX(8) + W;
  const CANVAS_H = HDR + 4 * V + H + 40;

  // Left half: Comedy Chaos (top) and Classics (bottom) meet at sf1.
  // Right half: 90s (top) and Wildcards (bottom) meet at sf2.
  const ORDER = ['cc', 'nost', 'classics', 'wild'];
  const SPEC = {
    cc:       { side: 'L', yb: 0,     cols: [0, 1, 2] },
    nost:     { side: 'R', yb: 0,     cols: [8, 7, 6] },
    classics: { side: 'L', yb: 3 * V, cols: [0, 1, 2] },
    wild:     { side: 'R', yb: 3 * V, cols: [8, 7, 6] },
  };

  // Card top-left positions for every game (y excludes the header offset HDR).
  function layout() {
    const L = {};
    ORDER.forEach((id, i) => {
      const s = SPEC[id];
      const n1 = 2 * i + 1, n2 = 2 * i + 2;
      [n1, n2].forEach((n, k) => {
        L['pi' + n] = { x: colX(s.cols[0]), y: s.yb + k * V };
        L['s' + n] = { x: colX(s.cols[1]), y: s.yb + k * V };
      });
      L['f' + (i + 1)] = { x: colX(s.cols[2]), y: s.yb + V / 2 };
    });
    L.sf1 = { x: colX(3), y: (L.f1.y + L.f3.y) / 2 };
    L.sf2 = { x: colX(5), y: (L.f2.y + L.f4.y) / 2 };
    L.champ = { x: colX(4), y: (L.sf1.y + L.sf2.y) / 2 };
    return L;
  }

  async function load() {
    const res = await fetch('data.json?t=' + Date.now(), { cache: 'no-store' });
    return Bracket.normalize(await res.json());
  }

  function teamRow(team, slot, game) {
    if (!team) return '<div class="bteam tbd">TBD</div>';
    const won = game.winner === slot;
    const lost = game.winner && !won;
    const cls = won ? 'won' : lost ? 'lost' : '';
    const seed = team.seed ? `<i>${team.seed}</i>` : '';
    return `<div class="bteam ${cls}">${seed}<span>${esc(team.name)}</span></div>`;
  }

  function render(data) {
    const r = Bracket.resolve(data);
    const L = layout();
    document.getElementById('title').textContent = data.title;
    document.getElementById('subtitle').textContent = data.subtitle;
    const rounds = Object.fromEntries(data.rounds.map(x => [x.id, x]));
    let html = '';

    // Connector lines (drawn first so cards sit on top)
    const paths = [];
    for (const g of Bracket.GAMES) {
      for (const slot of ['a', 'b']) {
        const ref = g[slot];
        if (!ref.game) continue;
        const s = L[ref.game], t = L[g.id];
        const right = s.x < t.x;
        const sx = right ? s.x + W : s.x;
        const sy = HDR + s.y + H / 2;
        const ex = right ? t.x : t.x + W;
        const ey = HDR + t.y + (slot === 'a' ? H / 4 : (3 * H) / 4);
        const mx = (sx + ex) / 2;
        paths.push(`M${sx} ${sy} H${mx} V${ey} H${ex}`);
      }
    }
    html += `<svg class="blines" width="${CANVAS_W}" height="${CANVAS_H}"><path d="${paths.join(' ')}"/></svg>`;

    // Round headers above each column
    const roundCols = [['playin', [0, 8]], ['sweet16', [1, 7]], ['elite8', [2, 6]], ['final4', [3, 5]], ['final', [4]]];
    for (const [rid, cols] of roundCols) {
      for (const c of cols) {
        const rd = rounds[rid];
        html += `<div class="bhead" style="left:${colX(c)}px;width:${W}px"><b>${esc(rd.name)}</b><span>${esc(rd.time)}</span></div>`;
      }
    }

    // Division labels above each block
    for (const id of ORDER) {
      const d = data.divisions.find(x => x.id === id);
      const s = SPEC[id];
      html += `<div class="bdiv ${s.side === 'R' ? 'right' : ''}" style="left:${colX(s.cols[0])}px;top:${s.yb + HDR - 24}px;width:${W}px">${esc(d.name)}</div>`;
    }

    // Game cards
    for (const g of Bracket.GAMES) {
      const rg = r[g.id];
      const p = L[g.id];
      html += `<div class="bgame" style="left:${p.x}px;top:${HDR + p.y}px;width:${W}px;height:${H}px">${teamRow(rg.a, 'a', rg)}${teamRow(rg.b, 'b', rg)}</div>`;
    }

    // Champion banner under the final
    const champ = r.champ.champion;
    html += `<div class="bchamp" style="left:${L.champ.x}px;top:${HDR + L.champ.y + H + 14}px;width:${W}px">🎄 Champion 🎄<strong>${champ ? esc(champ.name) : 'To be decided'}</strong></div>`;

    const canvas = document.getElementById('canvas');
    canvas.style.width = CANVAS_W + 'px';
    canvas.style.height = CANVAS_H + 'px';
    canvas.innerHTML = html;
    document.getElementById('stamp').textContent = new Date().toLocaleTimeString();
  }

  async function refresh() {
    try { render(await load()); } catch (e) { console.error(e); }
  }
  await refresh();
  setInterval(refresh, 60000);
})();

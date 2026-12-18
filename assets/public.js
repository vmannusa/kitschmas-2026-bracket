(async function () {
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  async function load() {
    const res = await fetch('data.json?t=' + Date.now(), { cache: 'no-store' });
    return Bracket.normalize(await res.json());
  }

  function teamLine(team, slot, game) {
    if (!team) return '<div class="team tbd">TBD</div>';
    const won = game.winner === slot;
    const lost = game.winner && !won;
    const cls = won ? 'won' : lost ? 'lost' : '';
    const seed = team.seed ? `<span class="seed">(${team.seed})</span>` : '';
    return `<div class="team ${cls}"><span>${seed}${esc(team.name)}</span>${won ? '🏆' : ''}</div>`;
  }

  function render(data) {
    const r = Bracket.resolve(data);
    document.getElementById('title').textContent = data.title;
    document.getElementById('subtitle').textContent = data.subtitle;

    const champ = r.champ.champion;
    document.getElementById('champ').innerHTML = champ
      ? `<div class="champ">🎄 Kitschmas 2026 Champion 🎄<strong>${esc(champ.name)}</strong></div>`
      : '<div class="champ">Champion: to be decided by secret ballot</div>';

    const html = data.rounds.map(round => {
      const games = Bracket.GAMES.filter(g => g.round === round.id);
      const byDiv = {};
      for (const g of games) (byDiv[g.div || 'all'] = byDiv[g.div || 'all'] || []).push(g);
      const divs = Object.keys(byDiv).map(divId => {
        const div = data.divisions.find(d => d.id === divId);
        const title = div ? div.name : 'Finals';
        const cards = byDiv[divId].map(g => {
          const rg = r[g.id];
          return `<div class="game">${teamLine(rg.a, 'a', rg)}${teamLine(rg.b, 'b', rg)}</div>`;
        }).join('');
        return `<div class="div"><h3>${esc(title)}</h3>${cards}</div>`;
      }).join('');
      return `<section class="round"><h2>${esc(round.name)}</h2><div class="time">${esc(round.time)}</div><div class="divs">${divs}</div></section>`;
    }).join('');
    document.getElementById('rounds').innerHTML = html;
    document.getElementById('stamp').textContent = new Date().toLocaleTimeString();
  }

  async function refresh() {
    try { render(await load()); } catch (e) { console.error(e); }
  }
  await refresh();
  setInterval(refresh, 60000);
})();

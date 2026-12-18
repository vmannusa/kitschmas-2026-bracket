(function () {
  const DRAFT_KEY = 'kitschmas-draft';
  const CFG_KEY = 'kitschmas-config';
  const $ = id => document.getElementById(id);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  let data = null;

  function status(msg, ok = true) {
    $('status').textContent = msg;
    $('status').className = 'status ' + (ok ? 'ok' : 'err');
  }

  function saveCfg() {
    localStorage.setItem(CFG_KEY, JSON.stringify({
      owner: $('owner').value.trim(), repo: $('repo').value.trim(),
      branch: $('branch').value.trim() || 'main', token: $('token').value.trim(),
    }));
  }
  function loadCfg() {
    const c = JSON.parse(localStorage.getItem(CFG_KEY) || '{}');
    // Default owner/repo from the github.io URL: https://<owner>.github.io/<repo>/admin.html
    const host = location.hostname.split('.');
    const pathRepo = location.pathname.split('/').filter(Boolean)[0];
    $('owner').value = c.owner || (location.hostname.endsWith('github.io') ? host[0] : '');
    $('repo').value = c.repo || pathRepo || '';
    $('branch').value = c.branch || 'main';
    $('token').value = c.token || '';
  }

  function saveDraft() {
    localStorage.setItem(DRAFT_KEY, JSON.stringify(data));
  }

  function update() {
    data = Bracket.normalize(data);
    saveDraft();
    renderEntries();
    renderResults();
  }

  function renderEntries() {
    $('title').value = data.title;
    $('subtitle').value = data.subtitle;
    $('rounds').innerHTML = data.rounds.map((r, i) => `
      <div class="seedrow"><span></span><div class="row" style="grid-template-columns:2fr 1fr">
        <input type="text" value="${esc(r.name)}" data-round="${i}" data-field="name" aria-label="round name">
        <input type="text" value="${esc(r.time)}" data-round="${i}" data-field="time" aria-label="round time">
      </div></div>`).join('');
    $('divisions').innerHTML = data.divisions.map((d, di) => `
      <div class="panel" style="box-shadow:none;background:#fff">
        <label>Division name</label>
        <input type="text" value="${esc(d.name)}" data-div="${di}" data-field="name">
        ${d.seeds.map((s, si) => `
          <div class="seedrow"><span>(${si + 1})</span>
          <input type="text" value="${esc(s)}" data-div="${di}" data-seed="${si}"></div>`).join('')}
      </div>`).join('');
  }

  function teamButton(game, slot) {
    const team = game[slot];
    if (!team) return '<button class="pick" disabled>TBD</button>';
    const on = game.winner === slot;
    const seed = team.seed ? `(${team.seed}) ` : '';
    return `<button class="pick ${on ? 'on' : ''}" data-game="${game.id}" data-slot="${slot}">${on ? '🏆 ' : ''}${seed}${esc(team.name)}</button>`;
  }

  function renderResults() {
    const r = Bracket.resolve(data);
    $('games').innerHTML = data.rounds.map(round => {
      const games = Bracket.GAMES.filter(g => g.round === round.id);
      return `<h3 style="color:var(--red)">${esc(round.name)}</h3>` + games.map(g => {
        const rg = r[g.id];
        const label = g.div ? data.divisions.find(d => d.id === g.div).name : 'Finals';
        return `<div class="adm-game" style="margin-bottom:8px">
          <small>${esc(label)} · ${g.id}</small>
          <div class="row">${teamButton(rg, 'a')}${teamButton(rg, 'b')}</div>
        </div>`;
      }).join('');
    }).join('') + (r.champ.champion
      ? `<h2 style="color:var(--red)">Champion: ${esc(r.champ.champion.name)}</h2>` : '');
  }

  // Event delegation for results buttons
  $('games').addEventListener('click', e => {
    const b = e.target.closest('button[data-game]');
    if (!b) return;
    Bracket.setWinner(data, b.dataset.game, b.dataset.slot);
    update();
  });

  // Entry edits
  document.addEventListener('input', e => {
    const t = e.target;
    if (t.dataset.round !== undefined) data.rounds[+t.dataset.round][t.dataset.field] = t.value;
    else if (t.dataset.seed !== undefined) data.divisions[+t.dataset.div].seeds[+t.dataset.seed] = t.value;
    else if (t.dataset.div !== undefined) data.divisions[+t.dataset.div].name = t.value;
    else if (t.id === 'title') data.title = t.value;
    else if (t.id === 'subtitle') data.subtitle = t.value;
    else return;
    saveDraft();
    renderResults();
  });

  async function publish() {
    saveCfg();
    const { owner, repo, branch, token } = JSON.parse(localStorage.getItem(CFG_KEY));
    if (!owner || !repo || !token) return status('Fill in owner, repo, and token first.', false);
    status('Publishing…');
    const api = `https://api.github.com/repos/${owner}/${repo}/contents/data.json`;
    const headers = { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json' };
    try {
      const get = await fetch(`${api}?ref=${branch}`, { headers });
      const sha = get.ok ? (await get.json()).sha : undefined;
      const body = JSON.stringify(data, null, 2);
      const content = btoa(unescape(encodeURIComponent(body)));
      const put = await fetch(api, {
        method: 'PUT',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: 'Update bracket', content, branch, sha }),
      });
      if (!put.ok) throw new Error(`GitHub ${put.status}: ${(await put.text()).slice(0, 200)}`);
      status('Published. The public page updates within about a minute.');
    } catch (err) {
      status('Publish failed: ' + err.message, false);
    }
  }

  async function loadPublished() {
    const res = await fetch('data.json?t=' + Date.now(), { cache: 'no-store' });
    data = Bracket.normalize(await res.json());
    update();
    status('Loaded the published bracket.');
  }

  $('publish').onclick = publish;
  $('saveDraft').onclick = () => { saveDraft(); status('Draft saved in this browser.'); };
  $('loadPublished').onclick = () => loadPublished().catch(err => status(err.message, false));
  $('download').onclick = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    a.download = 'data.json';
    a.click();
  };
  $('importFile').onchange = async e => {
    const f = e.target.files[0];
    if (!f) return;
    data = Bracket.normalize(JSON.parse(await f.text()));
    update();
    status('Imported. Publish to make it live.');
  };
  $('reset').onclick = () => {
    if (!confirm('Clear all winners? Entries and times are kept.')) return;
    data.winners = {};
    update();
  };
  ['owner', 'repo', 'branch', 'token'].forEach(id => $(id).addEventListener('change', saveCfg));

  loadCfg();
  const draft = localStorage.getItem(DRAFT_KEY);
  data = Bracket.normalize(draft ? JSON.parse(draft) : null);
  if (!draft) loadPublished().catch(() => update());
  else update();
})();

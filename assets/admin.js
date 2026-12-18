// Admin: sign in with Google, edit the event, open/close voting, set winners.
// Writes succeed only for the admin account (enforced by the database rules).
(function () {
  const DEF = Bracket.DEFAULT_DATA;
  const $ = id => document.getElementById(id);
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const db = firebase.database();
  const auth = firebase.auth();
  let config = null, winners = {}, state = {}, votes = {}, user = null, filled = false;

  function toast(msg) {
    const t = $('toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => t.classList.remove('show'), 3000);
  }
  function setMsg(msg) { $('setmsg').textContent = msg; }

  function isAdminUser() { return !!user && !user.isAnonymous; }

  function counts(gid) {
    const c = { a: 0, b: 0 };
    const v = votes[gid] || {};
    for (const k in v) if (v[k] === 'a' || v[k] === 'b') c[v[k]]++;
    return c;
  }

  function buildForm() {
    $('rounds').innerHTML = DEF.rounds.map((r, i) =>
      `<div class="grid2"><div><label>Round ${i + 1} name</label><input id="rn${i}"></div>` +
      `<div><label>Time</label><input id="rt${i}"></div></div>`).join('');
    $('divs').innerHTML = DEF.divisions.map((d, i) =>
      `<div><label>Division ${i + 1} name</label><input id="dn${i}">` +
      `<label>Seeds 1 to 6, one movie per line</label><textarea id="ds${i}"></textarea></div>`).join('');
  }

  function fillForm(c) {
    $('title').value = c.title || '';
    $('subtitle').value = c.subtitle || '';
    (c.rounds || []).forEach((r, i) => {
      $('rn' + i).value = r.name || '';
      $('rt' + i).value = r.time || '';
    });
    (c.divisions || []).forEach((d, i) => {
      $('dn' + i).value = d.name || '';
      $('ds' + i).value = (d.seeds || []).join('\n');
    });
  }

  async function saveEvent() {
    if (!isAdminUser()) return setMsg('Sign in with the admin Google account first.');
    const divisions = DEF.divisions.map((d, i) => ({
      id: d.id,
      name: $('dn' + i).value.trim() || d.name,
      seeds: $('ds' + i).value.split('\n').map(s => s.trim()).filter(Boolean),
    }));
    if (divisions.some(d => d.seeds.length !== 6)) return setMsg('Each division needs exactly 6 seed lines.');
    const next = {
      title: $('title').value.trim() || DEF.title,
      subtitle: $('subtitle').value.trim() || DEF.subtitle,
      rounds: DEF.rounds.map((r, i) => ({ id: r.id, name: $('rn' + i).value.trim() || r.name, time: $('rt' + i).value.trim() })),
      divisions,
    };
    const cleaned = Bracket.normalize({ ...next, winners }).winners;
    try {
      await db.ref('config').set(next);
      await db.ref('winners').set(cleaned);
      setMsg('Saved.');
    } catch (e) {
      setMsg('Save failed: ' + e.message);
    }
  }

  async function pickWinner(gid, slot) {
    if (!isAdminUser()) return toast('Sign in with the admin account first.');
    const w = JSON.parse(JSON.stringify(winners || {}));
    const d = Bracket.setWinner({ winners: w }, gid, slot);
    try { await db.ref('winners').set(d.winners); }
    catch (e) { toast('Failed: ' + e.message); }
  }

  async function openVoting(gid) {
    if (!isAdminUser()) return toast('Sign in with the admin account first.');
    try { await db.ref('state').update({ voting: gid }); }
    catch (e) { toast('Failed: ' + e.message); }
  }

  async function closeVoting() {
    if (!isAdminUser()) return toast('Sign in with the admin account first.');
    try { await db.ref('state/voting').set(null); }
    catch (e) { toast('Failed: ' + e.message); }
  }

  // Clears every winner, every vote and any open voting game.
  async function resetBracket() {
    if (!isAdminUser()) return toast('Sign in with the admin account first.');
    if (!confirm('Reset the bracket? This clears all winners and all votes and closes voting.')) return;
    try {
      const snap = await db.ref('votes').once('value');
      const updates = { winners: null, 'state/voting': null };
      snap.forEach(game => {
        game.forEach(voter => { updates['votes/' + game.key + '/' + voter.key] = null; });
      });
      await db.ref().update(updates);
      setMsg('Bracket reset. Winners and votes are cleared.');
      toast('Bracket reset.');
    } catch (e) {
      setMsg('Reset failed: ' + e.message);
    }
  }

  async function closeAndSetLeader(gid) {
    const c = counts(gid);
    if (c.a === c.b) return toast('It is a tie. Tap the winner yourself.');
    const slot = c.a > c.b ? 'a' : 'b';
    if (winners[gid] !== slot) await pickWinner(gid, slot);
    await closeVoting();
  }

  function renderGames() {
    if (!config) return;
    const data = Bracket.normalize({ ...config, winners });
    const r = Bracket.resolve(data);
    const live = state && state.voting;
    const divName = id => (data.divisions.find(d => d.id === id) || {}).name || id;
    const roundName = id => (data.rounds.find(x => x.id === id) || {}).name || id;
    let html = '';
    let lastRound = null;
    for (const g of Bracket.GAMES) {
      if (g.round !== lastRound) {
        html += `<div class="gl">${esc(roundName(g.round))}</div>`;
        lastRound = g.round;
      }
      const res = r[g.id];
      const c = counts(g.id);
      const isLive = live === g.id;
      const pick = slot => {
        const t = res[slot];
        const cls = ['pick'];
        if (res.winner === slot) cls.push('on');
        else if (res.winner) cls.push('lost');
        const label = t ? `${t.seed ? t.seed + '. ' : ''}${esc(t.name)}` : 'TBD';
        return `<button class="${cls.join(' ')}" data-g="${g.id}" data-s="${slot}" ${t ? '' : 'disabled'}>` +
          `${label}<br><small>${c[slot]} votes</small></button>`;
      };
      const acts = isLive
        ? `<button data-act="close" data-g="${g.id}">Close voting</button> ` +
          `<button data-act="lead" data-g="${g.id}">Close and set leader</button>`
        : `<button data-act="open" data-g="${g.id}" ${res.a && res.b ? '' : 'disabled'}>Open voting</button>`;
      html += `<div class="adm-game"><div class="acts"><strong>${esc(g.div ? divName(g.div) + ' · ' : '')}${esc(g.id)}</strong>` +
        `${isLive ? '<span class="live">VOTING OPEN</span>' : ''}</div>` +
        `<div class="teams">${pick('a')}${pick('b')}</div><div class="acts">${acts}</div></div>`;
    }
    $('games').innerHTML = html;
  }

  function renderAll() {
    if (!filled && config) { fillForm(config); filled = true; }
    renderGames();
  }

  async function seedIfEmpty() {
    if (config !== null || !isAdminUser()) return;
    const { title, subtitle, rounds, divisions } = DEF;
    try { await db.ref('config').set({ title, subtitle, rounds, divisions }); }
    catch (e) { toast('Could not create the event: ' + e.message); }
  }

  // Wiring
  buildForm();
  $('save').onclick = saveEvent;
  $('create').onclick = async () => {
    if (!isAdminUser()) return setMsg('Sign in with the admin Google account first.');
    try {
      await db.ref('config').set({ title: DEF.title, subtitle: DEF.subtitle, rounds: DEF.rounds, divisions: DEF.divisions });
      await db.ref('winners').set({});
      setMsg('Event created.');
    } catch (e) { setMsg('Could not create the event: ' + e.message); }
  };
  $('signin').onclick = async () => {
    const provider = new firebase.auth.GoogleAuthProvider();
    try {
      await auth.signInWithPopup(provider);
    } catch (e) {
      // Popup blocked or closed: fall back to a full-page sign-in.
      if (e.code === 'auth/popup-blocked' || e.code === 'auth/popup-closed-by-user' || e.code === 'auth/cancelled-popup-request') {
        return auth.signInWithRedirect(provider);
      }
      setMsg('Sign-in failed: ' + e.message);
    }
  };
  auth.getRedirectResult().catch(e => setMsg('Sign-in failed: ' + e.message));
  $('signout').onclick = () => auth.signOut();
  $('closeall').onclick = closeVoting;
  $('reset').onclick = resetBracket;
  $('games').onclick = e => {
    const b = e.target.closest('button');
    if (!b || b.disabled) return;
    const gid = b.dataset.g;
    if (b.dataset.s) return pickWinner(gid, b.dataset.s);
    if (b.dataset.act === 'open') return openVoting(gid);
    if (b.dataset.act === 'close') return closeVoting();
    if (b.dataset.act === 'lead') return closeAndSetLeader(gid);
  };

  db.ref('config').on('value', s => {
    config = s.val();
    $('create').style.display = config ? 'none' : '';
    seedIfEmpty();
    renderAll();
  });
  db.ref('winners').on('value', s => { winners = s.val() || {}; renderAll(); });
  db.ref('state').on('value', s => { state = s.val() || {}; renderAll(); });
  db.ref('votes').on('value', s => { votes = s.val() || {}; renderAll(); });

  auth.onAuthStateChanged(u => {
    user = u;
    $('who').textContent = isAdminUser()
      ? `Signed in as ${u.email}`
      : 'Not signed in. Sign in with the admin Google account to make changes.';
    $('signin').style.display = isAdminUser() ? 'none' : '';
    $('signout').style.display = isAdminUser() ? '' : 'none';
    seedIfEmpty();
  });
})();

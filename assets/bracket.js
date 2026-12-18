// Shared bracket logic used by the public page and the admin page.
// Game structure is fixed; entries, round times, and winners live in data.json.
const Bracket = (() => {
  const GAMES = [
    // Round 1: Play-In (seeds 3-6)
    { id: 'pi1', round: 'playin', div: 'cc', a: { seed: 4 }, b: { seed: 5 } },
    { id: 'pi2', round: 'playin', div: 'cc', a: { seed: 3 }, b: { seed: 6 } },
    { id: 'pi3', round: 'playin', div: 'nost', a: { seed: 4 }, b: { seed: 5 } },
    { id: 'pi4', round: 'playin', div: 'nost', a: { seed: 3 }, b: { seed: 6 } },
    { id: 'pi5', round: 'playin', div: 'classics', a: { seed: 4 }, b: { seed: 5 } },
    { id: 'pi6', round: 'playin', div: 'classics', a: { seed: 3 }, b: { seed: 6 } },
    { id: 'pi7', round: 'playin', div: 'wild', a: { seed: 4 }, b: { seed: 5 } },
    { id: 'pi8', round: 'playin', div: 'wild', a: { seed: 3 }, b: { seed: 6 } },
    // Round 2: Sweet 16 (seeds 1-2 enter here)
    { id: 's1', round: 'sweet16', div: 'cc', a: { seed: 1 }, b: { game: 'pi1' } },
    { id: 's2', round: 'sweet16', div: 'cc', a: { seed: 2 }, b: { game: 'pi2' } },
    { id: 's3', round: 'sweet16', div: 'nost', a: { seed: 1 }, b: { game: 'pi3' } },
    { id: 's4', round: 'sweet16', div: 'nost', a: { seed: 2 }, b: { game: 'pi4' } },
    { id: 's5', round: 'sweet16', div: 'classics', a: { seed: 1 }, b: { game: 'pi5' } },
    { id: 's6', round: 'sweet16', div: 'classics', a: { seed: 2 }, b: { game: 'pi6' } },
    { id: 's7', round: 'sweet16', div: 'wild', a: { seed: 1 }, b: { game: 'pi7' } },
    { id: 's8', round: 'sweet16', div: 'wild', a: { seed: 2 }, b: { game: 'pi8' } },
    // Round 3: Elite 8 (division finals)
    { id: 'f1', round: 'elite8', div: 'cc', a: { game: 's1' }, b: { game: 's2' } },
    { id: 'f2', round: 'elite8', div: 'nost', a: { game: 's3' }, b: { game: 's4' } },
    { id: 'f3', round: 'elite8', div: 'classics', a: { game: 's5' }, b: { game: 's6' } },
    { id: 'f4', round: 'elite8', div: 'wild', a: { game: 's7' }, b: { game: 's8' } },
    // Round 4: Final Four (live vote)
    { id: 'sf1', round: 'final4', div: null, a: { game: 'f1' }, b: { game: 'f3' } },
    { id: 'sf2', round: 'final4', div: null, a: { game: 'f2' }, b: { game: 'f4' } },
    // Round 5: Championship (secret ballot)
    { id: 'champ', round: 'final', div: null, a: { game: 'sf1' }, b: { game: 'sf2' } },
  ];

  const DEFAULT_DATA = {
    title: 'KITSCHMAS 2026',
    subtitle: '24-Movie Holiday Bracket',
    rounds: [
      { id: 'playin', name: 'Round 1: Play-In', time: '7:00 – 7:45 PM' },
      { id: 'sweet16', name: 'Round 2: Sweet 16', time: '7:50 – 8:30 PM' },
      { id: 'elite8', name: 'Round 3: Elite 8 — Division Finals', time: '8:40 – 9:10 PM' },
      { id: 'final4', name: 'Round 4: Final Four — Live Vote', time: '9:30 PM' },
      { id: 'final', name: 'Round 5: Championship — Secret Ballot', time: '10:00 PM' },
    ],
    divisions: [
      { id: 'cc', name: 'Comedy Chaos', seeds: ['Elf', "National Lampoon's Christmas Vacation", 'The Santa Clause', 'Four Christmases', 'Jingle All the Way', 'Scrooged'] },
      { id: 'nost', name: '90s & Nostalgia', seeds: ['Home Alone', 'How the Grinch Stole Christmas (2000)', 'A Christmas Story', 'The Muppet Christmas Carol', 'The Polar Express', 'A Charlie Brown Christmas'] },
      { id: 'classics', name: 'Classics & Rom-Coms', seeds: ['Love Actually', 'The Holiday', 'White Christmas', "It's a Wonderful Life", 'The Family Stone', 'Miracle on 34th Street'] },
      { id: 'wild', name: 'Wildcards & Debates', seeds: ['Die Hard', 'The Nightmare Before Christmas', 'Bad Santa', 'Gremlins', 'Edward Scissorhands', 'Office Christmas Party'] },
    ],
    winners: {},
  };

  const gameById = Object.fromEntries(GAMES.map(g => [g.id, g]));

  // Resolve every game's two teams and winner from data.
  function resolve(data) {
    const results = {};
    for (const g of GAMES) {
      const a = slotTeam(g, g.a, data, results);
      const b = slotTeam(g, g.b, data, results);
      const w = data.winners && data.winners[g.id];
      const winner = (w === 'a' && a) ? 'a' : (w === 'b' && b) ? 'b' : null;
      results[g.id] = { ...g, a, b, winner, champion: winner ? (winner === 'a' ? a : b) : null };
    }
    return results;
  }

  function slotTeam(game, ref, data, results) {
    if (ref.seed) {
      const div = data.divisions.find(d => d.id === game.div);
      const name = div && div.seeds[ref.seed - 1];
      return name ? { name, seed: ref.seed } : null;
    }
    const src = results[ref.game];
    return src.champion;
  }

  // All games that depend (directly or indirectly) on gameId.
  function downstream(gameId) {
    const out = new Set();
    const visit = id => {
      for (const g of GAMES) {
        const refs = [g.a, g.b];
        if (refs.some(r => r.game === id) && !out.has(g.id)) {
          out.add(g.id);
          visit(g.id);
        }
      }
    };
    visit(gameId);
    return [...out];
  }

  // Set or clear a winner. Changing a result clears every later result that depended on it.
  function setWinner(data, gameId, slot) {
    data.winners = data.winners || {};
    const current = data.winners[gameId] || null;
    if (current === slot) {
      delete data.winners[gameId];
    } else if (slot) {
      data.winners[gameId] = slot;
    } else {
      delete data.winners[gameId];
    }
    if (current !== (data.winners[gameId] || null)) {
      for (const id of downstream(gameId)) delete data.winners[id];
    }
    return data;
  }

  function normalize(raw) {
    const d = JSON.parse(JSON.stringify(raw || DEFAULT_DATA));
    d.rounds = d.rounds && d.rounds.length ? d.rounds : DEFAULT_DATA.rounds;
    d.divisions = d.divisions && d.divisions.length ? d.divisions : DEFAULT_DATA.divisions;
    d.winners = d.winners || {};
    d.title = d.title || DEFAULT_DATA.title;
    d.subtitle = d.subtitle || DEFAULT_DATA.subtitle;
    // Drop winners that no longer point to a real team.
    const r = resolve(d);
    for (const id of Object.keys(d.winners)) if (!r[id] || !r[id].winner) delete d.winners[id];
    return d;
  }

  return { GAMES, gameById, DEFAULT_DATA, resolve, setWinner, normalize, downstream };
})();

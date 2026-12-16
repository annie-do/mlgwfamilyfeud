const connectionStatus = document.getElementById('connection');

async function requestJson(url, data) {
  const options = data === undefined ? {} : {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  };
  const response = await fetch(url, options);
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'Check-in could not be reached.');
  return result;
}

if (document.body.dataset.checkIn === 'host') {
  const session = location.hash.slice(1);
  const openerOrigin = new URLSearchParams(location.search).get('opener');
  const trustedOpener = openerOrigin === location.origin || openerOrigin === 'https://annie-do.github.io';
  const targetOrigin = trustedOpener ? openerOrigin : '*';
  let lastReply = 0;
  let displayedTeams;

  function renderTeams(teams) {
    if (!Array.isArray(teams)) return;
    const snapshot = JSON.stringify(teams);
    if (displayedTeams === snapshot) return;
    displayedTeams = snapshot;

    const rosters = document.getElementById('qr-rosters');
    rosters.hidden = !teams.some(({ players }) => players.length);
    const cards = teams.map(({ name, players }) => {
      const card = document.createElement('section');
      card.className = 'roster-card';
      const heading = document.createElement('h3');
      heading.textContent = `${name} · ${players.length}`;
      card.append(heading);
      if (players.length) {
        const list = document.createElement('ul');
        for (const player of players) {
          const item = document.createElement('li');
          item.textContent = player;
          list.append(item);
        }
        card.append(list);
      }
      return card;
    });
    document.getElementById('qr-teams').replaceChildren(...cards);
  }

  async function pollRoster() {
    try {
      const records = await requestJson('/host/players');
      window.opener.postMessage({ kind: 'mlgw-check-in', session, records }, targetOrigin);
      if (Date.now() - lastReply > 3500) connectionStatus.textContent = 'Waiting for the host game. Keep the original window open.';
    } catch {
      connectionStatus.textContent = 'Check-in helper disconnected. Restart it and reopen this screen.';
    } finally {
      setTimeout(pollRoster, 1000);
    }
  }

  window.addEventListener('message', async (event) => {
    if (event.source !== window.opener || event.data?.kind !== 'mlgw-check-in-assignments' || event.data.session !== session) return;
    if (trustedOpener && event.origin !== openerOrigin) return;
    renderTeams(event.data.teams);
    try {
      await requestJson('/host/teams', event.data.assignments);
      lastReply = Date.now();
      connectionStatus.textContent = 'Phone check-in is open';
    } catch {
      connectionStatus.textContent = 'Team assignments could not be sent. Retrying…';
    }
  });

  const fullscreen = document.getElementById('check-in-fullscreen');
  async function toggleFullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {
      connectionStatus.textContent = 'Use your browser’s full screen command.';
    }
  }
  fullscreen?.addEventListener('click', toggleFullscreen);
  document.addEventListener('keydown', (event) => {
    if (event.key.toLowerCase() === 'f' && !event.repeat) toggleFullscreen();
  });
  document.addEventListener('fullscreenchange', () => {
    if (fullscreen) fullscreen.textContent = document.fullscreenElement ? 'Exit full screen' : 'Full screen';
  });

  if (window.opener && session && (trustedOpener || document.body.dataset.online === 'false')) pollRoster();
  else if (window.opener && session) connectionStatus.textContent = 'Open the GitHub Pages game or the game served by the local helper to assign teams online.';
  else connectionStatus.textContent = 'To assign teams, open Team check-in → Open QR screen from the game window.';
} else {
  const form = document.getElementById('join-form');
  const nameField = document.getElementById('name');
  const submit = form.querySelector('button');
  const playersUrl = `${location.pathname}/players`;
  const storageKey = `mlgw-feud-check-in-${location.pathname}`;
  let playerId;
  let refreshTimer;

  function showAssignment(player) {
    form.hidden = true;
    connectionStatus.textContent = player.processed
      ? player.team ? `You’re on ${player.team}!` : 'Ask the host about your team.'
      : 'Checked in. Waiting for your team…';
  }

  async function refreshAssignment() {
    try {
      showAssignment(await requestJson(`${playersUrl}/${playerId}`));
    } catch (error) {
      if (error.message === 'Check-in not found.') {
        try { localStorage.removeItem(storageKey); } catch { /* Storage is optional. */ }
        playerId = null;
        form.hidden = false;
        connectionStatus.textContent = 'Enter your name to check in again.';
        return;
      }
      connectionStatus.textContent = 'Waiting to reconnect to check-in…';
    }
    refreshTimer = setTimeout(refreshAssignment, 2500);
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const name = nameField.value.trim();
    if (!name) return;
    clearTimeout(refreshTimer);
    submit.disabled = true;
    playerId ??= Array.from(crypto.getRandomValues(new Uint8Array(16)), (value) => value.toString(16).padStart(2, '0')).join('');
    try {
      showAssignment(await requestJson(playersUrl, { id: playerId, name }));
      try { localStorage.setItem(storageKey, playerId); } catch { /* Storage is optional. */ }
      refreshTimer = setTimeout(refreshAssignment, 1000);
    } catch (error) {
      connectionStatus.textContent = error instanceof TypeError ? 'Check-in could not be reached. Check your connection and try again.' : error.message;
    } finally {
      submit.disabled = false;
    }
  });

  try { playerId = localStorage.getItem(storageKey); } catch { /* Storage is optional. */ }
  if (playerId && /^[a-f0-9]{32}$/.test(playerId)) refreshAssignment();
  else playerId = null;
}

function randomHex(bytes) {
  return Array.from(crypto.getRandomValues(new Uint8Array(bytes)), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function checkInRequest(room, path = '', { method = 'GET', token, data } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (data !== undefined) headers['Content-Type'] = 'application/json';
  const response = await fetch(`${checkInApi}/${room}${path}`, {
    method, headers, body: JSON.stringify(data), signal: AbortSignal.timeout(10000),
  });
  const result = await response.json();
  if (!response.ok) throw Object.assign(new Error(result.error), { status: response.status });
  return result;
}

function startOnlineCheckIn(onPlayers, getTeams) {
  const form = document.getElementById('online-check-in-form');
  const password = document.getElementById('check-in-password');
  const link = document.getElementById('online-check-in-link');
  const openRoom = document.getElementById('online-check-in-room');
  const status = document.getElementById('online-check-in-status');
  const start = form.querySelector('button');
  const close = document.getElementById('close-online-check-in');
  const show = document.getElementById('show-online-check-in');
  const storageKey = `mlgw-feud-room:${location.pathname}`;
  let credentials;
  let timer;
  let lastSavedAssignments;
  let closing = false;
  let displayWindow;
  const displayPage = new URL('check-in-screen.html?v=qr-rosters', location.href);

  function publishTeams(room) {
    if (displayWindow && !displayWindow.closed) {
      displayWindow.postMessage({ kind: 'mlgw-qr-rosters', room: room.id, teams: getTeams() }, location.origin);
    }
  }

  function showRoom(room) {
    credentials = room;
    try {
      if (room) sessionStorage.setItem(storageKey, JSON.stringify(room));
      else sessionStorage.removeItem(storageKey);
    } catch { /* The room still works if browser storage is unavailable. */ }
    form.hidden = Boolean(room);
    openRoom.hidden = !room;
    if (!room) {
      displayWindow?.close();
      displayWindow = undefined;
      return;
    }
    const guestPage = new URL('join.html', location.href);
    guestPage.hash = room.id;
    link.href = guestPage.href;
    link.textContent = guestPage.href;
    drawCheckInQr(document.getElementById('online-check-in-qr'), guestPage.href);
    poll(room);
  }

  async function poll(room) {
    if (credentials !== room || closing) return;
    try {
      const players = await checkInRequest(room.id, '/players', { token: room.token });
      if (credentials !== room || closing) return;
      const assignments = onPlayers(players);
      const serialized = JSON.stringify(assignments);
      if (serialized !== lastSavedAssignments || players.some((player) => player.pending)) {
        await checkInRequest(room.id, '/teams', { method: 'POST', token: room.token, data: assignments });
        lastSavedAssignments = serialized;
      }
      if (credentials === room && !closing) {
        status.textContent = 'Online check-in is open.';
        publishTeams(room);
      }
    } catch (error) {
      if (credentials !== room || closing) return;
      if (error.status === 404 || error.status === 403) {
        showRoom(null);
        status.textContent = error.message;
        return;
      }
      status.textContent = 'Reconnecting to online check-in…';
    }
    if (credentials === room && !closing) timer = setTimeout(() => poll(room), 3000);
  }

  if (!checkInApi || location.origin !== 'https://annie-do.github.io') {
    form.hidden = true;
    status.textContent = checkInApi ? 'Open the GitHub Pages game to start an online check-in.' : 'The online check-in service needs to be configured.';
    return;
  }
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    start.disabled = true;
    status.textContent = 'Opening online check-in…';
    const room = { id: randomHex(12), token: randomHex(32) };
    try {
      await checkInRequest(room.id, '', { method: 'POST', token: password.value, data: { hostToken: room.token } });
      password.value = '';
      lastSavedAssignments = undefined;
      showRoom(room);
    } catch (error) {
      status.textContent = error.status ? error.message : 'Could not reach online check-in. Try again.';
    } finally {
      start.disabled = false;
    }
  });
  window.addEventListener('message', (event) => {
    if (!credentials || closing || event.origin !== location.origin || event.data?.kind !== 'mlgw-qr-ready' ||
        event.data.room !== credentials.id || event.source?.opener !== window ||
        event.source.location.pathname !== displayPage.pathname) return;
    displayWindow = event.source;
    publishTeams(credentials);
  });
  show.addEventListener('click', () => {
    if (!credentials) return;
    if (displayWindow && !displayWindow.closed) {
      displayWindow.focus();
      return;
    }
    displayPage.hash = credentials.id;
    displayWindow = window.open(displayPage.href, `mlgw-online-check-in-${credentials.id}`, 'popup');
    if (!displayWindow) status.textContent = 'Allow pop-ups to open the QR display.';
  });
  close.addEventListener('click', async () => {
    const room = credentials;
    closing = true;
    close.disabled = true;
    clearTimeout(timer);
    try {
      await checkInRequest(room.id, '', { method: 'DELETE', token: room.token });
      showRoom(null);
      status.textContent = 'Online check-in ended.';
    } catch (error) {
      if (error.status === 404) {
        showRoom(null);
        status.textContent = 'Online check-in ended.';
      } else {
        status.textContent = 'Could not close online check-in. Try again.';
      }
    } finally {
      closing = false;
      close.disabled = false;
      if (credentials === room) timer = setTimeout(() => poll(room), 3000);
    }
  });
  let savedRoom;
  try { savedRoom = JSON.parse(sessionStorage.getItem(storageKey)); } catch { /* No saved room. */ }
  if (/^[a-f0-9]{24}$/.test(savedRoom?.id) && /^[a-f0-9]{64}$/.test(savedRoom?.token)) showRoom(savedRoom);
}

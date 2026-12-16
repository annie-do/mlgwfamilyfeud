const guestRoom = location.hash.slice(1);
const guestForm = document.getElementById('guest-form');
const guestStatus = document.getElementById('guest-status');
const guestName = document.getElementById('guest-name');
const guestSubmit = guestForm.querySelector('button');
const guestKey = `mlgw-feud-guest:${guestRoom}`;
let guestId;

function checkGuestAssignment() {
  checkInRequest(guestRoom, `/players/${guestId}`).then((record) => {
    guestStatus.textContent = record.processed
      ? record.team ? `You’re on ${record.team}!` : 'Ask the host about your team.'
      : 'Checked in. Waiting for your team…';
    setTimeout(checkGuestAssignment, record.processed ? 15000 : 3500);
  }).catch((error) => {
    if (error.status === 404) {
      guestStatus.textContent = error.message;
      if (error.message === 'Player not found.') guestForm.hidden = false;
      return;
    }
    guestStatus.textContent = 'Reconnecting to check-in…';
    setTimeout(checkGuestAssignment, 5000);
  });
}

async function openGuestCheckIn() {
  if (!checkInApi) {
    guestStatus.textContent = 'The online check-in service is currently unavailable.';
    return;
  }
  if (!/^[a-f0-9]{24}$/.test(guestRoom)) {
    guestStatus.textContent = 'Scan the host’s QR code to open your game.';
    return;
  }
  try {
    await checkInRequest(guestRoom);
  } catch (error) {
    guestStatus.textContent = error.status ? error.message : 'Could not connect. Reload this page to try again.';
    return;
  }
  try { guestId = localStorage.getItem(guestKey); } catch { /* Storage is optional. */ }
  if (/^[a-f0-9]{32}$/.test(guestId)) {
    checkGuestAssignment();
  } else {
    guestId = randomHex(16);
    guestForm.hidden = false;
    guestStatus.textContent = '';
  }
}

guestForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const name = guestName.value.trim();
  if (!name) return;
  guestSubmit.disabled = true;
  try {
    await checkInRequest(guestRoom, `/players/${guestId}`, { method: 'POST', data: { name } });
    try { localStorage.setItem(guestKey, guestId); } catch { /* Storage is optional. */ }
    guestForm.hidden = true;
    guestStatus.textContent = 'Checked in. Waiting for your team…';
    checkGuestAssignment();
  } catch (error) {
    guestStatus.textContent = error.status ? error.message : 'Could not check in. Try again.';
  } finally {
    guestSubmit.disabled = false;
  }
});

openGuestCheckIn();

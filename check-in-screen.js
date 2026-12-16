const displayRoom = location.hash.slice(1);
const displayContent = document.getElementById('check-in-display-link');
const displayStatus = document.getElementById('check-in-display-status');
const fullscreenButton = document.getElementById('check-in-fullscreen');

async function toggleCheckInFullscreen() {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  } catch {
    displayStatus.textContent = 'Use your browser’s full screen command.';
  }
}

fullscreenButton.addEventListener('click', toggleCheckInFullscreen);
document.addEventListener('keydown', (event) => {
  if (event.key.toLowerCase() === 'f' && !event.repeat) toggleCheckInFullscreen();
});
document.addEventListener('fullscreenchange', () => {
  fullscreenButton.textContent = document.fullscreenElement ? 'Exit full screen' : 'Full screen';
});

window.addEventListener('message', (event) => {
  if (event.source !== window.opener || event.origin !== location.origin ||
      event.data?.kind !== 'mlgw-qr-rosters' || event.data.room !== displayRoom || displayContent.hidden) return;
  renderCheckInTeams(event.data.teams);
});

async function checkRoomIsOpen() {
  window.opener?.postMessage({ kind: 'mlgw-qr-ready', room: displayRoom }, location.origin);
  try {
    await checkInRequest(displayRoom);
  } catch (error) {
    if (error.status === 404) {
      displayContent.hidden = true;
      renderCheckInTeams([]);
      displayStatus.textContent = 'This check-in has ended. Ask the host for a current QR code.';
      return;
    }
  }
  setTimeout(checkRoomIsOpen, 15000);
}

if (/^[a-f0-9]{24}$/.test(displayRoom) && checkInApi) {
  const guestPage = new URL('join.html', location.href);
  guestPage.hash = displayRoom;
  document.getElementById('check-in-guest-link').href = guestPage.href;
  drawCheckInQr(document.getElementById('check-in-display-qr'), guestPage.href);
  displayContent.hidden = false;
  checkRoomIsOpen();
} else {
  displayStatus.textContent = 'Start online check-in in the host game to open a QR code.';
}

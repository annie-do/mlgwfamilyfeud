let displayedCheckInTeams;

function renderCheckInTeams(teams) {
  if (!Array.isArray(teams)) return;
  const snapshot = JSON.stringify(teams);
  if (displayedCheckInTeams === snapshot) return;
  displayedCheckInTeams = snapshot;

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

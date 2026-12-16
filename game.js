const byId = (id) => document.getElementById(id);
const stageIds = ['scoreboard', 'round-label', 'answer-clock', 'question', 'answers', 'stage-status'];
const questionPool = [...new Set([...questionBank.rounds, ...questionBank.bonusSets.flatMap(({ questions }) => questions), questionBank.tiebreaker])];
const defaultRoundCount = Math.min(3, questionBank.rounds.length);
const customBonusSet = questionBank.bonusSets.length;
const fastMoneyQuestionCount = 5;
const fastMoneyGoal = 200;
const minTeams = 2;
const maxTeams = 100;
const defaultCheckInPort = 8766;
const answerClockOptions = [3, 5, 10];
const audienceMatch = location.hash.match(/^#audience(?:=([a-z0-9-]+))?$/);
const audienceMode = Boolean(audienceMatch);
const saveKey = 'mlgw-family-feud.game.v1';
let audienceWindow;
let audienceConnected = false;
let checkInWindow;
let editingPlayer;
let viewedRosterTeam = null;
let presentedRosterTeam = null;
let audienceRosters = [];
let state;
let audioContext;
let soundEnabled = true;
let strikeTimeout;
let answerTimer;
let bonusTimer;
let feedback = '';

function escapeHtml(value) {
  const node = document.createElement('span');
  node.textContent = value;
  return node.innerHTML;
}

function normalize(value) {
  return value.trim().toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '').replace(/[^a-z0-9]+/g, ' ').trim();
}

function matchAnswer(answers, guess) {
  const normalized = normalize(guess);
  return answers.findIndex(([label, , aliases = []]) => [label, ...aliases].some((item) => normalize(item) === normalized));
}

function gameSnapshot() {
  const { playedQuestions, round } = state;
  const typedOpen = byId('typed-entry').open;
  return {
    ...state,
    playedQuestions: [...playedQuestions],
    round: { ...round, revealed: [...round.revealed] },
    soundEnabled,
    typedOpen,
    draft: typedOpen ? byId('guess')?.value : '',
  };
}

function saveGame() {
  try {
    localStorage.setItem(saveKey, JSON.stringify(gameSnapshot()));
    byId('storage-status').hidden = true;
  } catch {
    const status = byId('storage-status');
    if (status.hidden) {
      status.textContent = 'Browser storage is unavailable. Keep this page open to retain the game.';
      status.hidden = false;
    }
  }
}

function restoreGame(saved) {
  if (saved === undefined) {
    try {
      saved = JSON.parse(localStorage.getItem(saveKey));
    } catch {
      return false;
    }
  }
  if (!saved || !Array.isArray(saved.names) || saved.names.length < minTeams || saved.names.length > maxTeams || !Array.isArray(saved.scores) ||
      (saved.scores.length !== saved.names.length && saved.scores.length !== minTeams) ||
      !Array.isArray(saved.playedQuestions) || !Array.isArray(saved.round?.revealed) || !Array.isArray(saved.round?.question?.answers) ||
      (saved.bonus && (!Array.isArray(saved.bonus.questions) || !Array.isArray(saved.bonus.answers)))) return false;

  clearInterval(answerTimer);
  clearInterval(bonusTimer);
  clearTimeout(strikeTimeout);
  byId('strike-flash').hidden = true;
  feedback = '';
  const { round, playedQuestions, typedOpen, draft, soundEnabled: savedSound, ...game } = saved;
  round.revealed = new Set(round.revealed);
  // Earlier saves only made room for one opponent in the face-off and steal.
  if (!Array.isArray(round.faceoffQueue)) {
    round.faceoffQueue = round.phase === 'faceoff-first' ? [1 - round.team] : [];
    round.faceoffLeader = round.highest >= 0 ? round.firstTeam : null;
  }
  round.stealQueue ??= [];
  if (!round.turnsKeepActiveTeam) {
    // Earlier saves removed the active opponent from the queue before they answered.
    const queue = round.phase === 'faceoff-second' ? round.faceoffQueue : round.phase === 'steal' ? round.stealQueue : null;
    if (queue && Number.isInteger(round.team) && !queue.includes(round.team)) queue.push(round.team);
    round.turnsKeepActiveTeam = true;
  }
  if (round.clock?.deadline) {
    round.clock.deadline = null;
    round.clock.paused = true;
  }
  if (game.bonus?.phase === 'running') {
    game.bonus.phase = 'paused';
    game.bonus.deadline = null;
  }
  if (game.bonus && game.bonus.phase !== 'result') {
    const updatedQuestions = questionBank.bonusSets.flatMap(({ questions }) => questions);
    game.bonus.questions = game.bonus.questions.map((question) => {
      if (question?.answers?.length !== 1) return question;
      const [topAnswer, topPoints] = question.answers[0];
      return updatedQuestions.find((updated) => updated.question === question.question &&
        updated.answers[0][0] === topAnswer && updated.answers[0][1] === topPoints) ?? question;
    });
  }
  state = { ...game, round, playedQuestions: new Set(playedQuestions), scores: game.names.map((_, team) => game.scores[team] ?? 0), roster: Array.isArray(game.roster) ? game.roster : [] };
  state.roster.forEach((player, index) => {
    if (!Number.isInteger(player.team) || player.team < 0 || player.team >= state.names.length) player.team = index % state.names.length;
  });
  state.clearedCheckIns ??= [];
  state.checkInPort ??= defaultCheckInPort;
  if (state.questionBankRevision !== questionBank.revision) {
    state.questionBankRevision = questionBank.revision;
    state.playedQuestions.clear();
    round.questionIndex = questionPool.findIndex(({ question }) => question === round.question.question);
    if (state.bonus) {
      state.bonus.setIndex = 0;
      state.bonus.questionIndexes = null;
    } else if (round.phase === 'buzz' && round.questionIndex < 0) {
      round.questionIndex = defaultQuestionIndex(round.index);
      round.question = round.tiebreak ? questionBank.tiebreaker : questionPool[round.questionIndex];
      round.answerPoints = undefined;
    }
  }
  soundEnabled = savedSound !== false;
  renderSoundSetting();
  byId('typed-entry').open = Boolean(typedOpen);
  renderStage();
  renderControls();
  if (byId('guess') && typeof draft === 'string') byId('guess').value = draft;
  publishStage();
  saveGame();
  return true;
}

function validGameFile(game) {
  const integer = (value, min = 0, max = Number.MAX_SAFE_INTEGER) => Number.isSafeInteger(value) && value >= min && value <= max;
  const question = (value) => typeof value?.question === 'string' && Array.isArray(value.answers) && value.answers.length > 0 &&
    value.answers.every((entry) => Array.isArray(entry) && typeof entry[0] === 'string' && integer(entry[1]) &&
      (entry[2] === undefined || Array.isArray(entry[2]) && entry[2].every((alias) => typeof alias === 'string')));
  if (!Array.isArray(game?.names) || !integer(game.names.length, minTeams, maxTeams) ||
      !game.names.every((name) => typeof name === 'string' && name.trim() && name.length <= 24) ||
      !Array.isArray(game.scores) || game.scores.length !== game.names.length ||
      !game.scores.every((score) => integer(score)) ||
      !Array.isArray(game.playedQuestions) || !game.playedQuestions.every((index) => integer(index)) ||
      !Array.isArray(game.roster) || !Array.isArray(game.clearedCheckIns) ||
      !integer(game.checkInPort, 1024, 65535)) return false;
  const team = (index) => integer(index, 0, game.names.length - 1);
  if (!game.roster.every((player) => typeof player?.name === 'string' && team(player.team)) ||
      !game.clearedCheckIns.every((id) => typeof id === 'string')) return false;
  const { round, bonus } = game;
  if (!round || !question(round.question) || !integer(round.index) || !integer(round.questionIndex, -1, questionPool.length - 1) ||
      !integer(round.multiplier, 1) || !integer(round.pot) || !integer(round.strikes, 0, 3) ||
      !['buzz', 'faceoff-first', 'faceoff-pick', 'faceoff-second', 'choice', 'play', 'steal-pick', 'steal', 'round-end', 'champion'].includes(round.phase) ||
      ![round.team, round.playingTeam, round.winner, round.faceoffLeader, game.champion].every((value) => value == null || team(value)) ||
      !Array.isArray(round.faceoffQueue) || !round.faceoffQueue.every(team) || !Array.isArray(round.stealQueue) || !round.stealQueue.every(team) ||
      !Array.isArray(round.revealed) || !round.revealed.every((index) => integer(index, 0, round.question.answers.length - 1)) ||
      (round.clock && !integer(round.clock.remaining, 1, 10)) ||
      (round.award && (!team(round.award.team) || !integer(round.award.points)))) return false;
  if (!bonus) return true;
  if (!team(bonus.team) || !integer(bonus.player, 0, 1) || !integer(bonus.remaining, 0, 25) ||
      !['ready', 'running', 'paused', 'result'].includes(bonus.phase) ||
      !Array.isArray(bonus.questions) || bonus.questions.length !== fastMoneyQuestionCount || !bonus.questions.every(question) ||
      !Array.isArray(bonus.answers) || bonus.answers.length !== 2) return false;
  if (bonus.phase === 'result' && !bonus.answers.every((answers) => answers?.length === fastMoneyQuestionCount)) return false;
  if (bonus.phase !== 'result' && !(bonus.answers[bonus.player]?.length < fastMoneyQuestionCount)) return false;
  if (bonus.player === 1 && bonus.answers[0]?.length !== fastMoneyQuestionCount) return false;
  return bonus.answers.every((answers) => Array.isArray(answers) && answers.length <= fastMoneyQuestionCount &&
    answers.every((answer, index) => typeof answer?.answer === 'string' && integer(answer.index, -1, bonus.questions[index].answers.length - 1)));
}

function downloadGameFile() {
  const file = new Blob([JSON.stringify({ format: saveKey, game: gameSnapshot() }, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = `mlgw-family-feud-${new Date().toISOString().slice(0, 10)}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function loadGameFile(event) {
  const file = event.target.files[0];
  event.target.value = '';
  if (!file) return;
  const status = byId('game-file-status');
  let saved;
  try {
    saved = JSON.parse(await file.text());
  } catch {
    status.textContent = 'This file could not be read as a game save.';
    return;
  }
  if (saved?.format !== saveKey || !validGameFile(saved.game) || !restoreGame(saved.game)) {
    status.textContent = 'Choose a valid MLGW Family Feud game save.';
    return;
  }
  byId('game-file-dialog').close();
  showFeedback('Game file loaded. Any running clock has been paused.');
}

function startGame(names, roster = [], clearedCheckIns = []) {
  clearTimeout(strikeTimeout);
  byId('strike-flash').hidden = true;
  const checkInPort = state?.checkInPort ?? defaultCheckInPort;
  const autoBankPoints = state?.autoBankPoints === true;
  state = { names, scores: names.map(() => 0), roster, clearedCheckIns, checkInPort, autoBankPoints, playedQuestions: new Set(), questionBankRevision: questionBank.revision };
  startRound(0);
}

function defaultQuestionIndex(index) {
  const preferred = index % questionBank.rounds.length;
  if (!state.playedQuestions.has(preferred)) return preferred;
  const unplayed = questionBank.rounds.findIndex((_, candidate) => !state.playedQuestions.has(candidate));
  return unplayed >= 0 ? unplayed : preferred;
}

function startRound(index, { questionIndex = defaultQuestionIndex(index), multiplier = Math.min(index + 1, 3), tiebreak = false, answerPoints } = {}) {
  clearInterval(answerTimer);
  clearInterval(bonusTimer);
  state.bonus = null;
  const source = tiebreak ? questionBank.tiebreaker : questionPool[questionIndex];
  const question = answerPoints ? {
    ...source,
    answers: source.answers.map(([label, , aliases], rank) => [label, answerPoints[rank], aliases ?? []]).sort((a, b) => b[1] - a[1]),
  } : source;
  state.round = {
    index, questionIndex, question, answerPoints, multiplier, tiebreak, phase: 'buzz', team: null, playingTeam: null,
    highest: -1, faceoffLeader: null, faceoffQueue: [], stealQueue: [], strikes: 0, revealed: new Set(), pot: 0, winner: null, clock: null, turnsKeepActiveTeam: true,
  };
  update();
}

function roundData() {
  return state.round.question;
}

function teamName(team) {
  return state.names[team];
}

function opponentsAfter(team) {
  return Array.from({ length: state.names.length - 1 }, (_, index) => (team + index + 1) % state.names.length);
}

function leadingTeams() {
  const high = Math.max(...state.scores);
  return state.scores.flatMap((score, team) => score === high ? [team] : []);
}

function faceoffTeams() {
  return state.round.tiebreak ? leadingTeams() : state.names.map((_, team) => team);
}

async function playSound(kind) {
  const Context = window.AudioContext || window.webkitAudioContext;
  if (!soundEnabled || !Context) return false;
  try {
    if (!audioContext || audioContext.state === 'closed') audioContext = new Context();
    if (audioContext.state !== 'running') await audioContext.resume();
    if (!soundEnabled || audioContext.state !== 'running') return false;
    const notes = { buzz: [220, 294], clock: [440], correct: [523, 659, 784], strike: [145, 110], win: [392, 523, 659, 784, 1047] }[kind];
    const now = audioContext.currentTime + .02;
    notes.forEach((pitch, index) => {
      const oscillator = audioContext.createOscillator();
      const gain = audioContext.createGain();
      const start = now + index * .09;
      oscillator.type = kind === 'strike' ? 'sawtooth' : 'triangle';
      oscillator.frequency.value = pitch;
      gain.gain.setValueAtTime(.001, start);
      gain.gain.exponentialRampToValueAtTime(.21, start + .012);
      gain.gain.exponentialRampToValueAtTime(.001, start + .18);
      oscillator.connect(gain).connect(audioContext.destination);
      oscillator.start(start);
      oscillator.stop(start + .19);
    });
    return true;
  } catch {
    return false;
  }
}

function flashStrike(send = true) {
  const flash = byId('strike-flash');
  flash.hidden = false;
  clearTimeout(strikeTimeout);
  strikeTimeout = setTimeout(() => { flash.hidden = true; }, 460);
  if (send && audienceWindow && !audienceWindow.closed) {
    audienceWindow.postMessage({ kind: 'showdown-strike' }, '*');
  }
}

function finishRound(winner, autoBank = state.autoBankPoints) {
  const round = state.round;
  clearInterval(answerTimer);
  round.clock = null;
  round.phase = 'round-end';
  round.team = winner;
  round.winner = winner;
  round.awardPending = !autoBank || !Number.isSafeInteger(state.scores[winner] + round.pot);
  if (!round.awardPending) {
    state.scores[winner] += round.pot;
    round.award = { team: winner, points: round.pot };
  }
  if (!round.tiebreak && round.questionIndex >= 0) state.playedQuestions.add(round.questionIndex);
  playSound('win');
}

function roundCanAnswer(round) {
  return ['faceoff-first', 'faceoff-second', 'play', 'steal'].includes(round.phase);
}

function roundHasEnded(round) {
  return round.phase === 'round-end' || round.phase === 'champion';
}

function postedRoundAward(round) {
  if (!roundHasEnded(round) || round.awardPending) return null;
  return round.award ?? { team: round.winner, points: round.pot };
}

function answerSeconds(round) {
  return round.phase === 'steal' ? 5 : 3;
}

function startAnswerClock(duration) {
  const round = state.round;
  if (!roundCanAnswer(round) || (round.clock && !round.clock.paused) || state.bonus) return;
  if (!round.clock && !answerClockOptions.includes(duration)) return;
  const remaining = round.clock?.remaining ?? duration;
  round.clock = { remaining, deadline: performance.now() + remaining * 1000 };
  playSound('clock');
  answerTimer = setInterval(() => {
    const seconds = Math.max(0, Math.ceil((round.clock.deadline - performance.now()) / 1000));
    if (!seconds) {
      submitRoundAnswer(-1);
    } else if (round.clock.remaining !== seconds) {
      round.clock.remaining = seconds;
      renderAnswerClock();
      publishStage();
      saveGame();
    }
  }, 50);
  update('', true);
}

function lockAnswerClock() {
  const { clock } = state.round;
  if (!clock?.deadline) return;
  const remaining = Math.max(0, Math.ceil((clock.deadline - performance.now()) / 1000));
  if (!remaining) {
    submitRoundAnswer(-1);
    return;
  }
  clearInterval(answerTimer);
  clock.deadline = null;
  clock.remaining = remaining;
  update('', true);
}

function settleFaceoff(round) {
  round.team = round.faceoffLeader;
  if (round.team === null) {
    round.phase = 'buzz';
    return 'No team found an answer. Start a new face-off.';
  }
  round.phase = 'choice';
  return '';
}

function startBoardPlay(team) {
  const { round } = state;
  if (round.tiebreak || !['faceoff-first', 'faceoff-second', 'choice', 'play'].includes(round.phase)) return;
  clearInterval(answerTimer);
  round.clock = null;
  round.team = team;
  round.playingTeam = team;
  round.faceoffQueue = [];
  round.phase = 'play';
  playSound('buzz');
  update();
}

function submitRoundAnswer(index) {
  const round = state.round;
  if (!roundCanAnswer(round)) return;
  const expired = round.clock?.deadline != null && performance.now() >= round.clock.deadline;
  if (expired) index = -1;
  if (round.revealed.has(index)) {
    showFeedback('That answer is already on the board. Try another.');
    byId('guess')?.select();
    return;
  }
  clearInterval(answerTimer);
  round.clock = null;
  let message = expired ? 'Time expired.' : '';

  const answers = roundData().answers;
  if (index >= 0 && (!round.tiebreak || index === 0)) {
    round.revealed.add(index);
    round.pot += round.tiebreak ? 1 : answers[index][1] * round.multiplier;
    playSound('correct');
    if (round.tiebreak || round.revealed.size === answers.length) {
      finishRound(round.team);
      update();
      return;
    }
  } else {
    index = -1;
    playSound('strike');
    flashStrike();
  }

  switch (round.phase) {
    case 'faceoff-first':
    case 'faceoff-second':
      round.faceoffQueue = round.faceoffQueue.filter((team) => team !== round.team);
      if (index >= 0 && (round.highest < 0 || index < round.highest)) {
        round.highest = index;
        round.faceoffLeader = round.team;
      }
      if (index !== 0 && round.faceoffQueue.length) {
        round.team = null;
        round.phase = 'faceoff-pick';
      } else {
        message = settleFaceoff(round) || message;
      }
      break;
    case 'play':
      if (index < 0) round.strikes += 1;
      if (round.strikes === 3) {
        round.stealQueue = opponentsAfter(round.playingTeam);
        round.team = null;
        round.phase = 'steal-pick';
      }
      break;
    case 'steal':
      round.stealQueue = round.stealQueue.filter((team) => team !== round.team);
      if (index < 0 && round.stealQueue.length) {
        round.team = null;
        round.phase = 'steal-pick';
      } else finishRound(index < 0 ? round.playingTeam : round.team);
      break;
  }
  update(message);
}

function advanceRound() {
  if (state.round.awardPending) return;
  const next = state.round.index + 1;
  if (next < defaultRoundCount) {
    startRound(next);
    return;
  }
  const leaders = leadingTeams();
  if (leaders.length > 1) {
    startRound(next, { tiebreak: true });
    return;
  }
  state.champion = leaders[0];
  state.round.phase = 'champion';
  update();
}

function prepareBonus(team = state.champion, setIndex = 0, questionIndexes = null) {
  clearInterval(answerTimer);
  clearInterval(bonusTimer);
  state.round.clock = null;
  const questions = questionIndexes ? questionIndexes.map((index) => questionPool[index]) : questionBank.bonusSets[setIndex].questions;
  state.bonus = { team, setIndex, questionIndexes, questions, player: 0, answers: [[], []], phase: 'ready', remaining: 20 };
  update();
}

function beginBonusPlayer() {
  const bonus = state.bonus;
  bonus.phase = 'running';
  bonus.deadline = performance.now() + bonus.remaining * 1000;
  bonusTimer = setInterval(() => {
    if (!syncBonusClock()) return;
    const timer = byId('bonus-time');
    if (timer.textContent !== `${bonus.remaining}s`) {
      timer.textContent = `${bonus.remaining}s`;
      publishStage();
      saveGame();
    }
  }, 100);
  playSound('buzz');
  update('', true);
}

function syncBonusClock() {
  const bonus = state.bonus;
  bonus.remaining = Math.max(0, Math.ceil((bonus.deadline - performance.now()) / 1000));
  if (bonus.remaining > 0) return true;
  playSound('strike');
  finishBonusPlayer();
  return false;
}

function finishBonusPlayer() {
  clearInterval(bonusTimer);
  const bonus = state.bonus;
  const current = bonus.answers[bonus.player];
  while (current.length < bonus.questions.length) current.push({ answer: '', index: -1 });
  if (bonus.player === 0) {
    bonus.player = 1;
    bonus.phase = 'ready';
    bonus.remaining = 25;
  } else {
    bonus.phase = 'result';
    if (bonusScore() >= fastMoneyGoal) playSound('win');
  }
  update();
}

function submitBonusAnswer(guess, acceptedIndex) {
  const bonus = state.bonus;
  if (bonus.phase !== 'running' || !syncBonusClock()) return;
  const current = bonus.answers[bonus.player];
  const questionIndex = current.length;
  const { answers } = bonus.questions[questionIndex];
  const index = acceptedIndex ?? matchAnswer(answers, guess);
  const answer = index >= 0 ? answers[index][0] : guess;
  const earlier = bonus.answers[0][questionIndex];
  if (bonus.player === 1 && earlier.answer && answer && ((index >= 0 && earlier.index === index) || normalize(earlier.answer) === normalize(answer))) {
    showFeedback('Duplicate answer. Ask for another guess.');
    playSound('buzz');
    byId('guess')?.select();
    return;
  }
  current.push({ answer, index });
  if (current.length === bonus.questions.length) finishBonusPlayer();
  else update();
}

function bonusPoints(questionIndex, response) {
  return state.bonus.questions[questionIndex].answers[response.index]?.[1] ?? 0;
}

function bonusScore() {
  return state.bonus.answers.reduce((total, entries) => total + entries.reduce((sum, entry, index) => sum + bonusPoints(index, entry), 0), 0);
}

function showFeedback(message) {
  feedback = message;
  byId('host-feedback').textContent = message;
}

function update(message = '', keepGuess = false) {
  const draft = keepGuess ? byId('guess')?.value : undefined;
  feedback = message;
  renderStage();
  renderControls();
  if (draft !== undefined && byId('guess')) byId('guess').value = draft;
  publishStage();
  saveGame();
}

function strikeMarks(count) {
  const marks = Array.from({ length: 3 }, (_, index) =>
    index < count ? '<span class="strike on">✕</span>' : '<span class="strike"></span>'
  ).join('');
  return `<div class="strikes" role="img" aria-label="${count} of 3 strikes">${marks}</div>`;
}

function renderAnswerClock() {
  const { round, bonus } = state;
  if (bonus || !roundCanAnswer(round)) {
    setStageHtml('answer-clock', '');
    return;
  }
  const clock = round.clock;
  const seconds = clock?.remaining;
  const status = clock?.paused ? 'paused' : clock?.deadline ? 'running' : clock ? 'locked' : 'ready';
  const labels = { paused: `${seconds}s paused`, running: `${seconds}s`, locked: 'Answer given', ready: 'Clock ready' };
  setStageHtml('answer-clock', `<span class="${status}">${labels[status]}</span>`);
}

function selectScoreCardTeam(team) {
  const { round, bonus } = state;
  if (!Number.isInteger(team) || team < 0 || team >= state.names.length) return;
  if (bonus) {
    bonus.team = team;
    update('', true);
    return;
  }
  if (roundHasEnded(round)) {
    openScoreForm(true, team);
    return;
  }
  if (round.team === team && roundCanAnswer(round)) return;
  if (round.phase === 'choice' || round.phase === 'play') {
    startBoardPlay(team);
    return;
  }
  clearInterval(answerTimer);
  round.clock = null;
  round.team = team;
  switch (round.phase) {
    case 'buzz':
    case 'faceoff-first': {
      round.highest = -1;
      round.faceoffLeader = null;
      const eligible = faceoffTeams();
      round.faceoffQueue = opponentsAfter(team).filter((opponent) => eligible.includes(opponent));
      round.phase = 'faceoff-first';
      break;
    }
    case 'faceoff-pick':
      round.phase = 'faceoff-second';
      break;
    case 'steal-pick':
      round.phase = 'steal';
      break;
  }
  playSound('buzz');
  update();
}

function renderScoreboard() {
  const { round, bonus } = state;
  const active = bonus ? bonus.team : round.phase === 'champion' ? state.champion : round.team;
  const teams = rosterByTeam().map(({ name, players }, team) => {
    const count = team === round.playingTeam ? round.strikes : 0;
    const marks = bonus || round.tiebreak ? '' : strikeMarks(count);
    const turn = `<button type="button" class="score-turn-button" data-action="pick-card-team" data-value="${team}" aria-labelledby="score-team-${team}" title="Select team"></button>`;
    const roster = players.length ? `<button type="button" class="score-roster-button" data-score-team="${team}" aria-haspopup="dialog" aria-describedby="score-team-${team}">${playerCount(players.length)}</button>` : '';
    return `<div class="score-card${active === team ? ' active' : ''}"><span id="score-team-${team}">${escapeHtml(name)}</span><strong>${state.scores[team]}</strong>${marks}${turn}${roster}</div>`;
  });
  const potLabel = bonus ? 'Bonus goal' : round.tiebreak ? 'Tie-break' : 'Round pot';
  const multiTeam = teams.length > minTeams;
  const pot = `<div class="score-card pot${multiTeam ? ' wide-pot' : ''}"><span>${potLabel}</span><strong>${bonus ? fastMoneyGoal : round.pot}</strong></div>`;
  setStageHtml('scoreboard', multiTeam
    ? `<div class="team-cards" style="--team-columns: ${Math.min(teams.length, 6)}">${teams.join('')}</div>${pot}`
    : `${teams[0]}${pot}${teams[1]}`);
}

function renderStage() {
  const { round, bonus } = state;
  renderScoreboard();
  renderAnswerClock();

  if (bonus) {
    renderBonusStage();
    return;
  }

  const data = roundData();
  const answered = roundHasEnded(round);
  const { team: pointsTeam, points } = postedRoundAward(round) ?? { team: round.winner, points: round.pot };
  const roundResult = round.awardPending
    ? `${teamName(round.winner)} wins the round · Points pending`
    : points === 0 ? 'Round complete · No points awarded' : `${teamName(pointsTeam)} banks ${points} ${points === 1 ? 'point' : 'points'}`;
  const status = {
    buzz: 'Get ready for the face-off',
    'faceoff-first': `${teamName(round.team)} buzzed in`,
    'faceoff-pick': 'Waiting for the next face-off team',
    'faceoff-second': `${teamName(round.team)} has one chance to beat the board`,
    choice: `${teamName(round.team)} can play or pass`,
    play: `${teamName(round.team)} plays the board`,
    'steal-pick': 'Waiting for a team to attempt the steal',
    steal: `${teamName(round.team)} has one guess to steal`,
    'round-end': roundResult,
    champion: `${teamName(state.champion)} wins the game!`,
  };
  byId('round-label').textContent = round.tiebreak ? 'Sudden death · Top answer' : `Round ${round.index + 1} · ${round.multiplier}× points`;
  byId('question').textContent = data.question;
  const boardAnswers = round.tiebreak ? data.answers.slice(0, 1) : data.answers;
  const split = Math.ceil(boardAnswers.length / 2);
  const tiles = [];
  for (let row = 0; row < split; row += 1) {
    for (const index of [row, row + split]) {
      if (index >= boardAnswers.length) continue;
      const [label, points] = boardAnswers[index];
      const visible = answered || round.revealed.has(index);
      tiles.push(visible
        ? `<div class="answer-tile revealed"><span class="answer-name">${escapeHtml(label)}</span><span class="answer-points">${points}</span></div>`
        : `<div class="answer-tile"><span class="rank" aria-label="Hidden answer ${index + 1}">${index + 1}</span></div>`);
    }
  }
  setStageHtml('answers', tiles.join(''));
  byId('stage-status').textContent = status[round.phase];
}

function renderBonusStage() {
  const bonus = state.bonus;
  byId('round-label').textContent = 'Fast Money';
  if (bonus.phase === 'result') {
    const score = bonusScore();
    byId('question').textContent = `${score} points · ${score >= fastMoneyGoal ? 'Bonus won!' : 'Bonus complete'}`;
    const results = bonus.questions.map(({ question }, index) => {
      const responses = bonus.answers.map((entries) => {
        const response = entries[index];
        return `<td><div class="bonus-row"><span>${escapeHtml(response.answer || 'Passed')}</span><strong>${bonusPoints(index, response)}</strong></div></td>`;
      }).join('');
      return `<tr><th scope="row">${escapeHtml(question)}</th>${responses}</tr>`;
    }).join('');
    setStageHtml('answers', `<table class="bonus-results" aria-label="Fast Money results">
      <thead><tr><th scope="col">Question</th><th scope="col">Player 1</th><th scope="col">Player 2</th></tr></thead>
      <tbody>${results}</tbody>
    </table>`);
    byId('stage-status').textContent = `${teamName(bonus.team)} · ${score} of ${fastMoneyGoal} points`;
    return;
  }

  const index = bonus.answers[bonus.player].length;
  byId('question').textContent = bonus.questions[index].question;
  setStageHtml('answers', `<div class="bonus-clock"><strong id="bonus-time">${bonus.remaining}s</strong><span>${bonus.phase === 'ready' ? `${bonus.questions.length} questions` : `Question ${index + 1} of ${bonus.questions.length}`}</span></div>`);
  const status = bonus.phase === 'ready' ? ' · Get ready' : bonus.phase === 'paused' ? ' · Clock paused' : '';
  byId('stage-status').textContent = `${teamName(bonus.team)} · Player ${bonus.player + 1}${status} · ${fastMoneyGoal} or more points to win`;
}

function setStageHtml(id, html) {
  const element = byId(id);
  if (element.innerHTML === html) return;
  if (id === 'answers' && element.firstElementChild?.classList.contains('answer-tile') && html.startsWith('<div class="answer-tile')) {
    const next = document.createElement('template');
    next.innerHTML = html;
    const tiles = [...next.content.children];
    if (element.children.length === tiles.length) {
      tiles.forEach((tile, index) => {
        const current = element.children[index];
        if (!current.isEqualNode(tile)) current.replaceWith(tile);
      });
      return;
    }
  }
  element.innerHTML = html;
}

function button(label, action, style = '', value = '') {
  return `<button type="button" class="${style}" data-action="${action}" data-value="${value}">${escapeHtml(label)}</button>`;
}

function guessForm(bonus = false) {
  return `<form class="guess-form" id="guess-form"><input id="guess" aria-label="Contestant answer" placeholder="Type the contestant’s answer" autocomplete="off" maxlength="100" required><button type="submit" class="primary">${bonus ? 'Record answer' : 'Check answer'}</button></form>`;
}

function playOrPassButtons(team) {
  return button('Play the board', 'play', 'primary') +
    opponentsAfter(team).map((opponent) => button(`Pass to ${teamName(opponent)}`, 'pass', '', opponent)).join('');
}

function renderHostKey(answers, { selectable = false, revealed = new Set() } = {}) {
  byId('host-key').hidden = answers.length === 0;
  byId('key-instruction').hidden = !selectable;
  byId('key-instruction').textContent = state.bonus ? 'Click an answer to record it.' : 'Click an answer to flip it and add its points to the round pot.';
  byId('key-answers').innerHTML = answers.map(([label, points], index) => {
    const isRevealed = revealed.has(index);
    const entry = `<span class="key-rank">${index + 1}</span><span>${escapeHtml(label)}${isRevealed ? '<small>Revealed</small>' : ''}</span><strong>${points}</strong>`;
    const row = selectable && !isRevealed
      ? `<button type="button" class="key-answer" data-action="manual" data-value="${index}">${entry}</button>`
      : `<div class="key-answer">${entry}</div>`;
    return `<li>${row}</li>`;
  }).join('');
}

function renderControls() {
  const { round, bonus } = state;
  let instruction;
  let controls;

  if (bonus) {
    switch (bonus.phase) {
      case 'ready':
        instruction = bonus.player === 0 ? 'Send player two out of earshot. Read the first question, then start the clock.' : 'Bring player two back. Read the first question, then start the clock.';
        controls = button(`Start ${bonus.remaining}s clock`, 'start-player', 'primary');
        break;
      case 'paused':
        instruction = 'The clock paused when the game reloaded. Resume when the player is ready.';
        controls = button(`Resume ${bonus.remaining}s clock`, 'start-player', 'primary');
        break;
      case 'running':
        instruction = 'Click the answer given to record its points and advance. Use Pass / next question to skip a question.';
        controls = button('Pass / next question', 'skip') + button('End attempt', 'end-attempt');
        break;
      case 'result':
        instruction = 'Review both players’ answers and their survey points.';
        controls = button('Reset game', 'reset-game', 'danger');
        break;
    }
  } else {
    switch (round.phase) {
      case 'buzz':
        instruction = round.tiebreak ? 'Pick the team that buzzed first. Only the top answer wins.' : 'Pick the team that buzzed first to start the face-off.';
        controls = faceoffTeams().map((team, index) => button(`${teamName(team)} buzzed`, 'buzz', index === 0 ? 'primary' : '', team)).join('');
        break;
      case 'faceoff-pick':
        instruction = 'Click a team’s scorecard or button to choose who answers next.';
        controls = round.faceoffQueue.map((team) => button(`${teamName(team)} answers`, 'select-team', '', team)).join('');
        break;
      case 'steal-pick':
        instruction = 'Click a team’s scorecard or button to choose who tries to steal.';
        controls = round.stealQueue.map((team) => button(`${teamName(team)} tries to steal`, 'select-team', '', team)).join('');
        break;
      case 'choice':
        instruction = `Ask ${teamName(round.team)} whether they want to play or pass the board.`;
        controls = playOrPassButtons(round.team);
        break;
      case 'round-end': {
        if (round.awardPending) {
          instruction = 'Choose who receives the round points and confirm the amount.';
          controls = button('Award round points', 'award-points', 'primary');
          break;
        }
        const next = round.index + 1;
        const label = next < defaultRoundCount ? 'Next round' : leadingTeams().length > 1 ? 'Sudden death' : 'Show winner';
        instruction = 'Review the completed board before continuing.';
        controls = button(label, 'advance', 'primary') + button('Reassign round pot', 'award-points');
        break;
      }
      case 'champion':
        instruction = 'Choose two players from the winning team for Fast Money.';
        controls = button('Set up Fast Money', 'bonus', 'primary') + button('Reassign round pot', 'award-points');
        break;
      default:
        instruction = `Start the clock when ${teamName(round.team)} is ready. If you need time to find their answer, click Answer given to stop the clock.`;
        controls = '';
        if (round.clock?.paused) {
          instruction = 'The clock paused when the game reloaded. Resume when the team is ready.';
          controls = button(`Resume ${round.clock.remaining}s clock`, 'start-clock', 'primary');
        } else if (!round.clock) {
          controls = answerClockOptions.map((seconds) => button(
            `Start ${seconds}s clock`, 'start-clock', seconds === answerSeconds(round) ? 'primary' : '', seconds,
          )).join('');
        } else if (round.clock.deadline) controls = button('Answer given', 'lock-clock', 'primary');
        controls += button(round.phase === 'play' ? 'Mark strike' : 'Mark miss', 'miss', 'danger');
        if (!round.tiebreak && (round.phase === 'faceoff-first' || round.phase === 'faceoff-second')) {
          if (!round.clock) instruction = `Let ${teamName(round.team)} play or pass, or start a clock to continue the face-off.`;
          controls = playOrPassButtons(round.team) + controls;
        }
    }
    if (!roundHasEnded(round) && round.pot > 0) controls += button('Award round pot', 'award-points');
  }

  byId('instruction').textContent = instruction;
  byId('controls').innerHTML = controls;
  byId('host-feedback').textContent = feedback;
  const accepting = bonus ? bonus.phase === 'running' : roundCanAnswer(round);
  if (bonus) {
    renderHostKey(accepting ? bonus.questions[bonus.answers[bonus.player].length].answers : [], { selectable: accepting });
  } else {
    const answers = round.tiebreak ? roundData().answers.slice(0, 1) : roundData().answers;
    renderHostKey(answers, { selectable: accepting, revealed: round.revealed });
  }
  const typedEntry = byId('typed-entry');
  const canType = accepting || bonus?.phase === 'paused';
  typedEntry.hidden = !canType;
  if (!canType) typedEntry.open = false;
  byId('typed-form').innerHTML = canType ? guessForm(Boolean(bonus)) : '';
  if (typedEntry.open) byId('guess')?.focus({ preventScroll: true });
}

function handleControl(event) {
  const control = event.target.closest('[data-action]');
  if (!control) return;
  const round = state.round;
  const value = Number(control.dataset.value);
  switch (control.dataset.action) {
    case 'buzz':
    case 'pick-card-team':
      selectScoreCardTeam(value);
      break;
    case 'select-team': {
      const selectingSteal = round.phase === 'steal-pick';
      if (!selectingSteal && round.phase !== 'faceoff-pick') return;
      const remaining = selectingSteal ? round.stealQueue : round.faceoffQueue;
      if (remaining.includes(value)) selectScoreCardTeam(value);
      break;
    }
    case 'manual':
      if (state.bonus) submitBonusAnswer('', value);
      else submitRoundAnswer(value);
      break;
    case 'miss': submitRoundAnswer(-1); break;
    case 'start-clock': startAnswerClock(value); break;
    case 'lock-clock': lockAnswerClock(); break;
    case 'pass':
      startBoardPlay(value);
      break;
    case 'play':
      startBoardPlay(round.team);
      break;
    case 'advance': advanceRound(); break;
    case 'award-points': openScoreForm(true); break;
    case 'bonus': openRoundPicker('bonus'); break;
    case 'start-player': beginBonusPlayer(); break;
    case 'skip': submitBonusAnswer(''); break;
    case 'end-attempt': finishBonusPlayer(); break;
    case 'reset-game': byId('reset-dialog').showModal(); break;
  }
}

function openSetup() {
  const countField = byId('team-count');
  countField.value = String(state.names.length);
  countField.max = String(maxTeams);
  byId('auto-bank-points').checked = state.autoBankPoints === true;
  byId('team-name-fields').innerHTML = '';
  syncTeamSetup();
  byId('setup-dialog').showModal();
}

function openScoreForm(awardRound, selectedTeam) {
  const dialog = byId('score-dialog');
  const points = byId('score-points');
  const { round } = state;
  const previous = awardRound ? postedRoundAward(round) : null;
  const startingTeam = awardRound
    ? selectedTeam ?? previous?.team ?? round.winner ?? round.team ?? 0
    : state.bonus?.team ?? round.team ?? 0;
  const early = awardRound && !roundHasEnded(round);
  dialog.dataset.mode = awardRound ? 'award' : 'adjust';
  byId('score-title').textContent = previous ? 'Reassign round pot' : awardRound ? 'Award round points' : 'Adjust team points';
  let help = 'Enter a positive number to add points or a negative number to remove them.';
  if (previous) help = 'Change the team or amount. This replaces the previous award.';
  else if (early) help = 'Confirming ends this round. Choose the team and amount to award.';
  else if (awardRound) help = 'Choose a team and amount. Enter 0 to finish without awarding points.';
  byId('score-help').textContent = help;
  byId('save-score').textContent = awardRound ? 'Confirm round points' : 'Apply adjustment';
  fillSelect('score-team', state.names, startingTeam);
  points.value = awardRound ? String(previous?.points ?? round.pot) : '';
  points.setCustomValidity('');
  if (awardRound) points.min = '0';
  else points.removeAttribute('min');
  dialog.showModal();
}

function saveScore(event) {
  event.preventDefault();
  const dialog = byId('score-dialog');
  if (!dialog.open) return;
  const points = byId('score-points');
  const team = Number(byId('score-team').value);
  const amount = points.valueAsNumber;
  const { round } = state;
  const awardRound = dialog.dataset.mode === 'award';
  const previous = awardRound ? postedRoundAward(round) : null;
  const oldAmount = previous?.points ?? 0;
  const updated = state.scores[team] - (previous?.team === team ? oldAmount : 0) + amount;
  if (previous && previous.team !== team && oldAmount > state.scores[previous.team]) {
    points.setCustomValidity(`Restore the previous award to ${teamName(previous.team)} with Adjust points before moving it.`);
    points.reportValidity();
    return;
  }
  if (!Number.isSafeInteger(amount) || !Number.isSafeInteger(updated) || updated < 0 || (awardRound ? amount < 0 : amount === 0)) {
    points.setCustomValidity('Enter a supported whole number that keeps the team score at or above zero.');
    points.reportValidity();
    return;
  }
  if (awardRound) {
    if (!roundHasEnded(round)) finishRound(team, false);
    if (oldAmount && previous.team !== team) state.scores[previous.team] -= oldAmount;
    round.award = { team, points: amount };
    round.awardPending = false;
  }
  state.scores[team] = updated;
  if (round.phase === 'champion' && !state.bonus) {
    const leaders = leadingTeams();
    if (leaders.length === 1) state.champion = leaders[0];
    else {
      state.champion = null;
      round.phase = 'round-end';
    }
  }
  dialog.close();
  update(`${teamName(team)} now has ${updated} ${updated === 1 ? 'point' : 'points'}.`, true);
}

function minimumTeamCount() {
  const { round, scores, bonus, champion } = state;
  const involved = [round.team, round.playingTeam, round.faceoffLeader, bonus?.team];
  if (round.award?.points > 0) involved.push(round.award.team);
  if (round.phase === 'champion') involved.push(champion);
  return scores.reduce((minimum, score, team) => score > 0 || involved.includes(team) ? Math.max(minimum, team + 1) : minimum, minTeams);
}

function syncTeamSetup() {
  const countField = byId('team-count');
  const minimum = minimumTeamCount();
  countField.min = String(minimum);
  const note = byId('team-count-note');
  note.hidden = minimum === minTeams;
  note.textContent = `${teamName(minimum - 1)} has banked points or is involved in this round. Reset the game to remove that team now.`;

  const count = countField.valueAsNumber;
  if (!Number.isInteger(count) || count < minimum || count > maxTeams) return false;

  const fields = byId('team-name-fields');
  const inputs = [...fields.querySelectorAll('input')];
  if (inputs.length === count) return true;

  fields.innerHTML = Array.from({ length: count }, (_, team) =>
    `<div><label for="team-name-${team}">Team ${team + 1}</label><input id="team-name-${team}" maxlength="24" required></div>`
  ).join('');
  for (let team = 0; team < count; team += 1) {
    byId(`team-name-${team}`).value = inputs[team]?.value ?? teamName(team) ?? `Team ${team + 1}`;
  }
  return true;
}

function groupRoster() {
  const teams = state.names.map((name) => ({ name, players: [] }));
  state.roster.forEach((player, index) => teams[player.team].players.push({ player, index }));
  return teams;
}

function rosterByTeam() {
  return groupRoster().map(({ name, players }) => ({ name, players: players.map(({ player }) => player.name) }));
}

function playerCount(count) {
  return `${count} ${count === 1 ? 'player' : 'players'}`;
}

function renderTeamRoster() {
  const dialog = byId('team-roster-dialog');
  const team = (audienceMode ? audienceRosters : rosterByTeam())[viewedRosterTeam];
  if (!team) {
    if (dialog.open) dialog.close();
    return false;
  }
  byId('team-roster-title').textContent = `${team.name} roster`;
  byId('team-roster-count').textContent = playerCount(team.players.length);
  setStageHtml('team-roster-members', team.players.map((name) => `<li>${escapeHtml(name)}</li>`).join(''));
  const button = byId('present-roster');
  button.hidden = audienceMode || !audienceWindow || audienceWindow.closed;
  const isPresented = !audienceMode && presentedRosterTeam === viewedRosterTeam;
  button.textContent = isPresented ? 'Hide from audience screen' : 'Show on audience screen';
  button.setAttribute('aria-pressed', String(isPresented));
  return true;
}

function openTeamRoster(team) {
  viewedRosterTeam = team;
  const dialog = byId('team-roster-dialog');
  if (renderTeamRoster() && !dialog.open) dialog.showModal();
}

function addRosterPlayer(name, { id, sizes = groupRoster().map(({ players }) => players.length), team = sizes.indexOf(Math.min(...sizes)) } = {}) {
  const player = { name, id, team };
  state.roster.push(player);
  sizes[team] += 1;
  return player;
}

function rebalanceRoster() {
  const { roster, names } = state;
  const counts = names.map(() => 0);
  for (const { team } of roster) {
    if (team < names.length) counts[team] += 1;
  }
  const largestTeams = names.map((_, team) => team).sort((a, b) => counts[b] - counts[a]);
  const capacity = names.map(() => Math.floor(roster.length / names.length));
  largestTeams.slice(0, roster.length % names.length).forEach((team) => { capacity[team] += 1; });

  const moving = [];
  for (const player of roster) {
    if (capacity[player.team] > 0) capacity[player.team] -= 1;
    else moving.push(player);
  }
  for (const player of moving) {
    player.team = capacity.findIndex((slots) => slots > 0);
    capacity[player.team] -= 1;
  }
}

function renderRoster() {
  byId('roster-teams').innerHTML = groupRoster().map(({ name, players }) => {
    const names = players.map(({ player, index }) => `<li><span id="roster-name-${index}">${escapeHtml(player.name)}</span><button type="button" class="small-button" data-roster-player="${index}" aria-describedby="roster-name-${index}">Edit</button></li>`).join('');
    return `<section class="roster-card"><h3>${escapeHtml(name)} · ${players.length}</h3>${names ? `<ul>${names}</ul>` : ''}</section>`;
  }).join('');
  byId('clear-roster').disabled = state.roster.length === 0;
  byId('shuffle-roster').disabled = state.roster.length < 2;
}

function closePlayerEditor() {
  editingPlayer = null;
  byId('player-edit-form').hidden = true;
}

function refreshRoster(save = true) {
  if (byId('roster-dialog').open) renderRoster();
  renderScoreboard();
  if (byId('team-roster-dialog').open) renderTeamRoster();
  publishStage();
  if (save) saveGame();
}

function syncCheckIns(records) {
  const assignments = new Map(state.roster.filter((player) => player.id).map((player) => [player.id, player]));
  const sizes = groupRoster().map(({ players }) => players.length);
  const cleared = new Set(state.clearedCheckIns);
  let added = 0;
  for (const record of records) {
    if (!record || !/^[a-f0-9]{32}$/.test(record.id) || typeof record.name !== 'string') continue;
    const name = record.name.trim().slice(0, 60);
    if (name && record.pending && !assignments.has(record.id) && !cleared.has(record.id)) {
      assignments.set(record.id, addRosterPlayer(name, { id: record.id, sizes }));
      added += 1;
    }
  }
  if (added) {
    refreshRoster();
    if (byId('roster-dialog').open) {
      byId('roster-feedback').textContent = `${added} ${added === 1 ? 'player joined' : 'players joined'} by phone.`;
    }
  }
  return records.flatMap((record) => {
    if (!record || !/^[a-f0-9]{32}$/.test(record.id)) return [];
    const player = assignments.get(record.id);
    return [{ id: record.id, team: player ? teamName(player.team) : null }];
  });
}

function selectedRoundIndex() {
  const { index, phase } = state.round;
  return phase === 'round-end' || phase === 'champion' ? index + 1 : index;
}

function fillSelect(id, labels, selected) {
  const select = byId(id);
  select.innerHTML = labels.map((label, index) => `<option value="${index}">${escapeHtml(label)}</option>`).join('');
  select.value = String(selected);
}

function fillQuestionSelect(id, selected, played) {
  const groups = new Map();
  questionPool.forEach(({ question, category = 'Fast Money' }, index) => {
    if (!groups.has(category)) groups.set(category, []);
    const label = `${question}${played?.has(index) ? ' (played)' : ''}`;
    groups.get(category).push(`<option value="${index}">${escapeHtml(label)}</option>`);
  });
  const select = byId(id);
  select.innerHTML = [...groups].map(([category, options]) =>
    `<optgroup label="${escapeHtml(category).replaceAll('"', '&quot;')}">${options.join('')}</optgroup>`
  ).join('');
  select.value = String(selected);
}

function syncRoundPicker() {
  const type = byId('round-type').value;
  const bonus = type === 'bonus';
  const customBonus = bonus && Number(byId('bonus-set').value) === customBonusSet;
  byId('round-question-field').hidden = bonus;
  byId('round-question-field').disabled = bonus;
  byId('round-bonus-fields').hidden = !bonus;
  byId('bonus-questions').hidden = !customBonus;
  byId('bonus-questions').disabled = !customBonus;
  byId('round-multiplier-field').hidden = type !== 'custom';
  byId('round-multiplier').disabled = type !== 'custom';
}

function renderPointInputs() {
  const index = Number(byId('round-question').value);
  const { round } = state;
  const savedPoints = selectedRoundIndex() === round.index && index === round.questionIndex ? round.answerPoints : null;
  byId('round-point-inputs').innerHTML = questionPool[index].answers.map(([label, points], rank) => {
    const id = `answer-points-${rank}`;
    return `<label for="${id}">${escapeHtml(label)}</label><input id="${id}" type="number" min="0" step="1" value="${savedPoints?.[rank] ?? points}" required>`;
  }).join('');
}

function renderBonusQuestionInputs(questionIndexes) {
  const selected = questionIndexes ?? questionBank.bonusSets[0].questions.map((question) => questionPool.indexOf(question));
  const ids = Array.from({ length: fastMoneyQuestionCount }, (_, index) => `bonus-question-${index}`);
  byId('bonus-question-inputs').innerHTML = ids.map((id, index) =>
    `<label for="${id}">Question ${index + 1}</label><select id="${id}"></select>`
  ).join('');
  ids.forEach((id, index) => fillQuestionSelect(id, selected[index]));
}

function openRoundPicker(type) {
  const { round, bonus } = state;
  if (round.awardPending) {
    showFeedback('Confirm the round points before choosing another question.');
    return;
  }
  const index = selectedRoundIndex();
  const current = index === round.index && !round.tiebreak && round.questionIndex >= 0;
  const multiplier = current ? round.multiplier : Math.min(index + 1, 3);
  byId('round-multiplier').value = String(multiplier);
  byId('round-type').value = type ?? (bonus ? 'bonus' : multiplier > 3 ? 'custom' : String(multiplier));
  fillQuestionSelect('round-question', current ? round.questionIndex : defaultQuestionIndex(index), state.playedQuestions);
  fillSelect('bonus-set', [...questionBank.bonusSets.map(({ name }) => name), 'Pick five questions'], bonus?.questionIndexes ? customBonusSet : bonus?.setIndex ?? 0);
  renderBonusQuestionInputs(bonus?.questionIndexes);
  fillSelect('bonus-team', state.names, bonus?.team ?? leadingTeams()[0]);
  byId('round-picker-note').textContent = roundCanAnswer(round) ||
    ['choice', 'faceoff-pick', 'steal-pick'].includes(round.phase) || bonus?.phase === 'running'
    ? 'Starting another round clears the current board and any unbanked points.'
    : 'Select a question and point value, or set up a Fast Money round.';
  syncRoundPicker();
  byId('round-points').open = false;
  renderPointInputs();
  byId('round-dialog').showModal();
}

function startSelectedRound() {
  const type = byId('round-type').value;
  if (type === 'bonus') {
    const setIndex = Number(byId('bonus-set').value);
    const questionIndexes = setIndex === customBonusSet
      ? Array.from({ length: fastMoneyQuestionCount }, (_, index) => Number(byId(`bonus-question-${index}`).value))
      : null;
    if (questionIndexes && new Set(questionIndexes).size !== fastMoneyQuestionCount) {
      byId('round-picker-note').textContent = 'Choose five different questions for Fast Money.';
      return;
    }
    byId('round-dialog').close();
    prepareBonus(Number(byId('bonus-team').value), setIndex, questionIndexes);
    return;
  }

  const questionIndex = Number(byId('round-question').value);
  const multiplier = type === 'custom' ? byId('round-multiplier').valueAsNumber : Number(type);
  const answerPoints = questionPool[questionIndex].answers.map((_, rank) => byId(`answer-points-${rank}`).valueAsNumber);
  const nextMax = Math.max(...state.scores) + answerPoints.reduce((sum, points) => sum + points * multiplier, 0);
  if (!Number.isSafeInteger(multiplier) || multiplier < 1 || !answerPoints.every((points) => Number.isSafeInteger(points) && points >= 0) || !Number.isSafeInteger(nextMax)) {
    byId('round-picker-note').textContent = 'Use whole-number points and a positive multiplier. The total must stay within the game’s supported whole-number range.';
    return;
  }
  byId('round-dialog').close();
  startRound(selectedRoundIndex(), { questionIndex, multiplier, answerPoints });
}

function publishStage() {
  if (!audienceWindow || audienceWindow.closed) return;
  const stage = Object.fromEntries(stageIds.map((id) => [id, byId(id).innerHTML]));
  const scoreboard = byId('scoreboard');
  if (scoreboard.querySelector('.score-turn-button')) {
    const display = scoreboard.cloneNode(true);
    display.querySelectorAll('.score-turn-button').forEach((button) => button.remove());
    stage.scoreboard = display.innerHTML;
  }
  audienceWindow.postMessage({ kind: 'showdown-stage', stage, teams: rosterByTeam(), presentedRosterTeam }, '*');
}

function getAudienceSession() {
  const key = `${saveKey}.audience`;
  const newSession = () => Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-');
  try {
    const session = sessionStorage.getItem(key) || newSession();
    sessionStorage.setItem(key, session);
    return session;
  } catch {
    return newSession();
  }
}

function renderSoundSetting() {
  byId('sound').textContent = soundEnabled ? 'Sound on' : 'Sound off';
  byId('sound').setAttribute('aria-pressed', String(soundEnabled));
}

function checkInOrigin() {
  return `http://127.0.0.1:${state.checkInPort}`;
}

async function toggleFullscreen() {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  } catch {
    if (audienceMode) byId('audience-fullscreen').title = 'Use your browser’s full screen command.';
    else showFeedback('Full screen is unavailable here. Try your browser’s full screen command.');
  }
}

byId('scoreboard').addEventListener('click', (event) => {
  const button = event.target.closest('[data-score-team]');
  if (button) openTeamRoster(Number(button.dataset.scoreTeam));
  else if (!audienceMode) handleControl(event);
});
byId('close-team-roster').addEventListener('click', () => byId('team-roster-dialog').close());
byId('team-roster-dialog').addEventListener('close', () => {
  if (byId('team-roster-dialog').open) return;
  viewedRosterTeam = null;
  if (!audienceMode && presentedRosterTeam !== null) {
    presentedRosterTeam = null;
    publishStage();
  }
});

if (audienceMode) {
  document.body.classList.add('audience');
  byId('audience-fullscreen').hidden = false;
  byId('audience-fullscreen').addEventListener('click', toggleFullscreen);
  document.title = 'MLGW Family Feud · Audience';
  byId('question').textContent = 'Waiting for the host…';
  window.addEventListener('message', (event) => {
    if (event.source !== window.opener) return;
    if (event.data?.kind === 'showdown-strike') flashStrike(false);
    if (event.data?.kind !== 'showdown-stage') return;
    stageIds.forEach((id) => setStageHtml(id, event.data.stage[id]));
    audienceRosters = event.data.teams ?? [];
    const previous = presentedRosterTeam;
    presentedRosterTeam = event.data.presentedRosterTeam ?? null;
    if (presentedRosterTeam !== previous) {
      if (presentedRosterTeam !== null) openTeamRoster(presentedRosterTeam);
      else if (viewedRosterTeam === previous && byId('team-roster-dialog').open) byId('team-roster-dialog').close();
    } else if (byId('team-roster-dialog').open) {
      renderTeamRoster();
    }
  });
  const announce = () => window.opener?.postMessage({ kind: 'showdown-ready', session: audienceMatch[1] }, '*');
  announce();
  if (window.opener) setInterval(announce, 1500);
  document.addEventListener('keydown', (event) => {
    if (event.key.toLowerCase() === 'f' && !event.repeat) toggleFullscreen();
  });
} else {
  const audienceSession = getAudienceSession();
  const publishCheckInRoster = startOnlineCheckIn(syncCheckIns, rosterByTeam);
  window.addEventListener('storage', (event) => {
    if (event.key !== saveKey || !event.newValue) return;
    let saved;
    try { saved = JSON.parse(event.newValue); } catch { return; }
    if (!Array.isArray(saved?.roster) || !Array.isArray(saved.clearedCheckIns) ||
        JSON.stringify(saved.names) !== JSON.stringify(state.names) ||
        JSON.stringify(saved.roster) === JSON.stringify(state.roster) &&
        JSON.stringify(saved.clearedCheckIns) === JSON.stringify(state.clearedCheckIns)) return;
    state.roster = saved.roster;
    state.clearedCheckIns = saved.clearedCheckIns;
    refreshRoster(false);
    publishCheckInRoster?.();
  });
  byId('present-roster').addEventListener('click', () => {
    presentedRosterTeam = presentedRosterTeam === viewedRosterTeam ? null : viewedRosterTeam;
    renderTeamRoster();
    publishStage();
  });
  byId('controls').addEventListener('click', handleControl);
  byId('key-answers').addEventListener('click', handleControl);
  byId('typed-form').addEventListener('input', saveGame);
  byId('typed-entry').addEventListener('toggle', saveGame);
  byId('typed-form').addEventListener('submit', (event) => {
    event.preventDefault();
    const guess = byId('guess').value.trim();
    if (!normalize(guess)) {
      showFeedback('Enter an answer first.');
      return;
    }
    if (state.bonus) submitBonusAnswer(guess);
    else submitRoundAnswer(matchAnswer(roundData().answers, guess));
  });
  byId('settings').addEventListener('click', openSetup);
  byId('game-file').addEventListener('click', () => {
    byId('game-file-status').textContent = '';
    byId('game-file-dialog').showModal();
  });
  byId('download-game').addEventListener('click', downloadGameFile);
  byId('choose-game-file').addEventListener('click', () => byId('load-game-file').click());
  byId('load-game-file').addEventListener('change', loadGameFile);
  byId('adjust-score').addEventListener('click', () => openScoreForm(false));
  byId('score-form').addEventListener('submit', saveScore);
  byId('score-form').addEventListener('input', () => byId('score-points').setCustomValidity(''));
  byId('team-count').addEventListener('input', syncTeamSetup);
  byId('round-picker').addEventListener('click', () => openRoundPicker());
  byId('round-type').addEventListener('change', syncRoundPicker);
  byId('bonus-set').addEventListener('change', syncRoundPicker);
  byId('round-question').addEventListener('change', renderPointInputs);
  byId('round-point-inputs').addEventListener('invalid', () => { byId('round-points').open = true; }, true);
  byId('round-form').addEventListener('submit', (event) => {
    event.preventDefault();
    startSelectedRound();
  });
  byId('reset').addEventListener('click', () => byId('reset-dialog').showModal());
  byId('reset-form').addEventListener('submit', (event) => {
    event.preventDefault();
    byId('reset-dialog').close();
    startGame(state.names, state.roster, state.clearedCheckIns);
  });
  byId('roster').addEventListener('click', () => {
    byId('roster-feedback').textContent = '';
    byId('check-in-port').value = String(state.checkInPort);
    fillSelect('add-player-team', ['Smallest team', ...state.names], 0);
    renderRoster();
    byId('roster-dialog').showModal();
  });
  byId('roster-dialog').addEventListener('close', closePlayerEditor);
  byId('roster-form').addEventListener('submit', (event) => {
    event.preventDefault();
    const input = byId('player-name');
    const name = input.value.trim();
    if (!name) return;
    const chosen = Number(byId('add-player-team').value) - 1;
    const player = addRosterPlayer(name, { team: chosen >= 0 && chosen < state.names.length ? chosen : undefined });
    input.value = '';
    refreshRoster();
    byId('roster-feedback').textContent = `${name} joined ${teamName(player.team)}.`;
    input.focus();
  });
  byId('roster-teams').addEventListener('click', (event) => {
    const button = event.target.closest('[data-roster-player]');
    if (!button) return;
    editingPlayer = state.roster[Number(button.dataset.rosterPlayer)];
    byId('edit-player-name').value = editingPlayer.name;
    fillSelect('edit-player-team', state.names, editingPlayer.team);
    byId('player-edit-form').hidden = false;
    byId('edit-player-name').focus();
  });
  byId('player-edit-form').addEventListener('submit', (event) => {
    event.preventDefault();
    const player = editingPlayer;
    const name = byId('edit-player-name').value.trim();
    const team = Number(byId('edit-player-team').value);
    if (!player || !name || !Number.isInteger(team) || team < 0 || team >= state.names.length) return;
    player.name = name;
    player.team = team;
    closePlayerEditor();
    refreshRoster();
    byId('roster-feedback').textContent = `${name} is on ${teamName(team)}.`;
  });
  byId('cancel-player-edit').addEventListener('click', closePlayerEditor);
  byId('remove-player').addEventListener('click', () => {
    const player = editingPlayer;
    if (!player || !window.confirm(`Remove ${player.name} from the roster?`)) return;
    const index = state.roster.indexOf(player);
    if (index < 0) return;
    if (player.id) state.clearedCheckIns.push(player.id);
    state.roster.splice(index, 1);
    closePlayerEditor();
    refreshRoster();
    byId('roster-feedback').textContent = `${player.name} was removed.`;
  });
  byId('clear-roster').addEventListener('click', () => {
    if (!window.confirm('Clear every player name from the roster?')) return;
    state.clearedCheckIns.push(...state.roster.flatMap(({ id }) => id ? [id] : []));
    state.roster = [];
    closePlayerEditor();
    refreshRoster();
    byId('roster-feedback').textContent = 'Roster cleared.';
  });
  byId('shuffle-roster').addEventListener('click', () => {
    const { roster } = state;
    for (let index = roster.length - 1; index > 0; index -= 1) {
      const other = Math.floor(Math.random() * (index + 1));
      [roster[index], roster[other]] = [roster[other], roster[index]];
    }
    roster.forEach((player, index) => { player.team = index % state.names.length; });
    closePlayerEditor();
    refreshRoster();
    byId('roster-feedback').textContent = 'Team assignments shuffled.';
  });
  byId('open-check-in').addEventListener('click', () => {
    const field = byId('check-in-port');
    if (!field.reportValidity()) return;
    const port = field.valueAsNumber;
    if (port === state.checkInPort && checkInWindow && !checkInWindow.closed) {
      checkInWindow.focus();
      return;
    }
    state.checkInPort = port;
    saveGame();
    const hostPage = new URL('/host', checkInOrigin());
    hostPage.searchParams.set('opener', location.origin);
    hostPage.hash = audienceSession;
    checkInWindow = window.open(hostPage.href, `mlgw-check-in-${audienceSession}`, 'popup');
    if (!checkInWindow) byId('roster-feedback').textContent = 'Allow pop-ups to open the QR screen.';
  });
  byId('guide-button').addEventListener('click', () => byId('guide-dialog').showModal());
  document.querySelectorAll('[data-close]').forEach((control) => control.addEventListener('click', () => control.closest('dialog').close()));
  byId('setup-form').addEventListener('submit', (event) => {
    event.preventDefault();
    if (!syncTeamSetup()) return;
    const names = [...byId('team-name-fields').querySelectorAll('input')].map((input) => input.value.trim());
    if (names.some((name) => !name)) return;
    byId('setup-dialog').close();
    const countChanged = state.names.length !== names.length;
    state.scores = names.map((_, team) => state.scores[team] ?? 0);
    state.names = names;
    state.autoBankPoints = byId('auto-bank-points').checked;
    if (countChanged) rebalanceRoster();
    const { round } = state;
    round.faceoffQueue = round.faceoffQueue.filter((team) => team < names.length);
    round.stealQueue = round.stealQueue.filter((team) => team < names.length);
    let message = '';
    if (round.phase === 'faceoff-pick' && !round.faceoffQueue.length) message = settleFaceoff(round);
    if (round.phase === 'steal-pick' && !round.stealQueue.length) finishRound(round.playingTeam);
    update(message, true);
  });
  byId('sound').addEventListener('click', async () => {
    soundEnabled = !soundEnabled;
    renderSoundSetting();
    saveGame();
    if (soundEnabled && !(await playSound('correct')) && soundEnabled) {
      showFeedback('Sound could not start. Check your browser’s audio settings and try again.');
    }
  });
  byId('fullscreen').addEventListener('click', toggleFullscreen);
  document.addEventListener('fullscreenchange', () => {
    byId('fullscreen').textContent = document.fullscreenElement ? 'Exit full screen' : 'Full screen';
  });
  byId('audience').addEventListener('click', () => {
    const display = new URL(location.href);
    display.searchParams.set('view', 'audience-v2');
    display.hash = `audience=${audienceSession}`;
    if (audienceWindow && !audienceWindow.closed) {
      try {
        if (audienceWindow.location.href !== display.href) {
          audienceConnected = false;
          audienceWindow.location.replace(display.href);
        }
      } catch {
        audienceConnected = false;
        audienceWindow.location.href = display.href;
      }
      audienceWindow.focus();
      return;
    }
    audienceConnected = false;
    audienceWindow = window.open(display.href, '_blank', 'popup');
    if (!audienceWindow) showFeedback('Allow pop-ups in your browser to open the audience screen.');
  });
  window.addEventListener('message', (event) => {
    if (event.origin === checkInOrigin() && event.data?.kind === 'mlgw-check-in' && event.data.session === audienceSession && event.source && Array.isArray(event.data.records)) {
      if (checkInWindow && !checkInWindow.closed && checkInWindow !== event.source) return;
      checkInWindow = event.source;
      const assignments = syncCheckIns(event.data.records);
      checkInWindow.postMessage({ kind: 'mlgw-check-in-assignments', session: audienceSession, assignments, teams: rosterByTeam() }, checkInOrigin());
      return;
    }
    if (event.data?.kind !== 'showdown-ready' || event.data.session !== audienceSession || !event.source) return;
    if (audienceWindow && !audienceWindow.closed && (audienceWindow !== event.source || audienceConnected)) return;
    audienceWindow = event.source;
    audienceConnected = true;
    publishStage();
  });
  window.addEventListener('pagehide', saveGame);
  if (!restoreGame()) startGame(['Team Voltage', 'Team Current']);
}

const STORAGE_KEY = "bat7a-domino-state-v1";
const DEFAULT_TOURNAMENT_NAME = "بطولة BAT7A DOMINO";
const WINNING_SCORE = 100;
const FORM_WINDOW = 5;

const state = loadState();
const ui = {
  editorTeamId: null
};

// Cache static DOM references once and let render functions replace inner content.
const elements = {
  wizardView: document.getElementById("wizard-view"),
  dashboardView: document.getElementById("dashboard-view"),
  tournamentNameBanner: document.getElementById("tournament-name-banner"),
  wizardStepBadges: document.getElementById("wizard-step-badges"),
  wizardContent: document.getElementById("wizard-content"),
  standingsTableWrap: document.getElementById("standings-table-wrap"),
  leagueMeta: document.getElementById("league-meta"),
  nextMatchCard: document.getElementById("next-match-card"),
  progressPanel: document.getElementById("progress-panel"),
  adminPanel: document.getElementById("admin-panel"),
  remainingMatches: document.getElementById("remaining-matches"),
  liveMatchPanel: document.getElementById("live-match-panel"),
  recentMatches: document.getElementById("recent-matches"),
  teamAdmin: document.getElementById("team-admin"),
  teamEditorModal: document.getElementById("team-editor-modal"),
  teamEditorTitle: document.getElementById("team-editor-title"),
  teamEditorForm: document.getElementById("team-editor-form"),
  exportJsonButton: document.getElementById("export-json"),
  backupJsonButton: document.getElementById("backup-json"),
  importJsonInput: document.getElementById("import-json"),
  resetTournamentButton: document.getElementById("reset-tournament"),
  generateNextMatchButton: document.getElementById("generate-next-match")
};

bindEvents();
renderApp();

// Core application state lives entirely in localStorage-backed JSON.
function bindEvents() {
  elements.wizardContent.addEventListener("click", handleWizardClick);
  elements.wizardContent.addEventListener("submit", handleWizardSubmit);
  elements.wizardContent.addEventListener("input", handleWizardInput);

  elements.dashboardView.addEventListener("click", handleDashboardClick);
  elements.dashboardView.addEventListener("submit", handleDashboardSubmit);
  elements.dashboardView.addEventListener("toggle", handleDashboardToggle, true);

  elements.teamEditorModal.addEventListener("click", handleEditorClick);
  elements.teamEditorForm.addEventListener("submit", handleTeamEditorSubmit);

  elements.exportJsonButton.addEventListener("click", () => exportState("bat7a-domino-export.json"));
  elements.backupJsonButton.addEventListener("click", () => exportState(`bat7a-domino-backup-${timestampSlug()}.json`));
  elements.importJsonInput.addEventListener("change", importStateFromFile);
  elements.resetTournamentButton.addEventListener("click", resetTournament);
  elements.generateNextMatchButton.addEventListener("click", generateNextMatch);
  window.addEventListener("beforeunload", saveState);
  document.addEventListener("visibilitychange", handleVisibilityChange);
}

function createDefaultState() {
  return {
    settings: {
      tournamentName: DEFAULT_TOURNAMENT_NAME
    },
    players: [],
    teams: [],
    wizard: {
      step: 1,
      teamMode: "manual",
      manualSelectedPlayerIds: [],
      randomPreviewTeams: [],
      randomLeftoverPlayerIds: []
    },
    ui: {
      playerSearch: "",
      dashboardPanels: {
        nextMatch: true,
        progress: false,
        admin: false,
        remainingMatches: false,
        history: false,
        teams: false
      }
    },
    tournament: {
      started: false,
      matches: [],
      nextMatchId: null,
      liveMatchId: null
    }
  };
}

function loadState() {
  const defaultState = createDefaultState();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return defaultState;
    }
    return normalizeState(JSON.parse(raw));
  } catch (error) {
    console.error("Failed to load BAT7A DOMINO state", error);
    return defaultState;
  }
}

function normalizeState(input) {
  const base = createDefaultState();
  const players = Array.isArray(input.players)
    ? input.players
        .filter((player) => player && typeof player === "object")
        .map((player) => ({
          id: player.id || makeId(),
          name: String(player.name || "").trim()
        }))
        .filter((player) => player.name)
    : [];

  const teams = Array.isArray(input.teams)
    ? input.teams
        .filter((team) => team && typeof team === "object")
        .map((team, index) => ({
          id: team.id || makeId(),
          name: normalizeGeneratedTeamName(String(team.name || ""), index),
          playerIds: Array.isArray(team.playerIds) ? team.playerIds.filter(Boolean).slice(0, 2) : []
        }))
    : [];

  const matches = Array.isArray(input.tournament?.matches)
    ? input.tournament.matches
        .filter((match) => match && typeof match === "object")
        .map((match) => ({
          id: match.id || makeId(),
          teamAId: match.teamAId || null,
          teamBId: match.teamBId || null,
          status: ["pending", "live", "completed"].includes(match.status) ? match.status : "pending",
          scoreA: clampScore(match.scoreA),
          scoreB: clampScore(match.scoreB),
          winnerId: match.winnerId || null,
          loserId: match.loserId || null,
          resultType: match.resultType === "kapo" ? "kapo" : match.resultType === "normal" ? "normal" : null,
          startedAt: match.startedAt || null,
          completedAt: match.completedAt || null,
          scoreHistory: Array.isArray(match.scoreHistory)
            ? match.scoreHistory
                .filter((entry) => entry && typeof entry === "object")
                .map((entry) => ({
                  teamKey: entry.teamKey === "A" ? "A" : "B",
                  amount: Math.max(1, Number(entry.amount) || 0),
                  previousScoreA: clampScore(entry.previousScoreA),
                  previousScoreB: clampScore(entry.previousScoreB),
                  createdAt: entry.createdAt || new Date().toISOString()
                }))
            : []
        }))
    : [];

  return {
    ...base,
    settings: {
      tournamentName: normalizeTournamentName(String(input.settings?.tournamentName || DEFAULT_TOURNAMENT_NAME).trim())
    },
    players,
    teams,
    wizard: {
      step: clampStep(input.wizard?.step),
      teamMode: input.wizard?.teamMode === "random" ? "random" : "manual",
      manualSelectedPlayerIds: Array.isArray(input.wizard?.manualSelectedPlayerIds)
        ? input.wizard.manualSelectedPlayerIds.filter(Boolean)
        : [],
      randomPreviewTeams: Array.isArray(input.wizard?.randomPreviewTeams)
        ? input.wizard.randomPreviewTeams.map((team, index) => ({
            id: team.id || makeId(),
            name: normalizeGeneratedTeamName(String(team.name || ""), index),
            playerIds: Array.isArray(team.playerIds) ? team.playerIds.filter(Boolean).slice(0, 2) : []
          }))
        : [],
      randomLeftoverPlayerIds: Array.isArray(input.wizard?.randomLeftoverPlayerIds)
        ? input.wizard.randomLeftoverPlayerIds.filter(Boolean)
        : []
    },
    ui: {
      playerSearch: String(input.ui?.playerSearch || ""),
      dashboardPanels: {
        ...base.ui.dashboardPanels,
        ...(input.ui?.dashboardPanels || {})
      }
    },
    tournament: {
      started: Boolean(input.tournament?.started),
      matches,
      nextMatchId: input.tournament?.nextMatchId || null,
      liveMatchId: input.tournament?.liveMatchId || null
    }
  };
}

function clampStep(step) {
  const numeric = Number(step) || 1;
  return Math.min(4, Math.max(1, numeric));
}

function clampScore(score) {
  return Math.max(0, Number(score) || 0);
}

function saveState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function renderApp() {
  document.title = state.settings.tournamentName;
  elements.tournamentNameBanner.textContent = state.settings.tournamentName;
  renderWizardBadges();
  renderWizard();
  renderDashboard();
  syncViews();
  saveState();
}

function syncViews() {
  const tournamentStarted = state.tournament.started;
  elements.wizardView.classList.toggle("hidden", tournamentStarted);
  elements.dashboardView.classList.toggle("hidden", !tournamentStarted);
  elements.generateNextMatchButton.disabled = !state.tournament.started || Boolean(state.tournament.liveMatchId) || getPendingMatches().length === 0;
}

function renderWizardBadges() {
  const labels = ["الاسم", "اللاعبون", "الطريقة", "المراجعة"];
  elements.wizardStepBadges.innerHTML = labels
    .map((label, index) => {
      const stepNumber = index + 1;
      const classes = ["step-badge"];
      if (stepNumber < state.wizard.step) {
        classes.push("done");
      }
      if (stepNumber === state.wizard.step) {
        classes.push("active");
      }
      return `<span class="${classes.join(" ")}">الخطوة ${stepNumber}: ${escapeHtml(label)}</span>`;
    })
    .join("");
}

function renderWizard() {
  const step = state.wizard.step;
  if (step === 1) {
    elements.wizardContent.innerHTML = renderStepOne();
    return;
  }
  if (step === 2) {
    elements.wizardContent.innerHTML = renderStepTwo();
    return;
  }
  if (step === 3) {
    elements.wizardContent.innerHTML = renderStepThree();
    return;
  }
  elements.wizardContent.innerHTML = renderStepFour();
}

function renderStepOne() {
  return `
    <div class="wizard-layout">
      <div class="wizard-panel">
        <h3>اسم البطولة</h3>
        <p class="helper-text">استخدم الاسم الافتراضي أو غيّره إلى اسم الدوري الذي تريده.</p>
        <div class="input-group">
          <label for="tournament-name" class="helper-text">الاسم</label>
          <input id="tournament-name" class="text-input" type="text" maxlength="80" value="${escapeHtml(state.settings.tournamentName)}">
        </div>
      </div>
      <div class="wizard-footer">
        <button class="button secondary" type="button" disabled>رجوع</button>
        <button class="button" type="button" data-action="next-step">التالي</button>
      </div>
    </div>
  `;
}

function renderStepTwo() {
  const filteredPlayers = getFilteredPlayers();
  return `
    <div class="wizard-layout">
      <div class="wizard-panel stack">
        <div>
          <h3>إضافة اللاعبين</h3>
          <p class="helper-text">أضف عددًا غير محدود من اللاعبين. تحتاج إلى 4 لاعبين على الأقل لتكوين فريقين كاملين.</p>
        </div>
        <form data-form="add-player" class="stack">
          <div class="input-group">
            <label for="player-name-input" class="helper-text">اسم اللاعب</label>
            <input id="player-name-input" class="text-input" name="playerName" type="text" maxlength="40" placeholder="أدخل اسم اللاعب" required>
          </div>
          <button class="button" type="submit">إضافة لاعب</button>
        </form>
        <div class="input-group">
          <label for="player-search-input" class="helper-text">البحث عن لاعب</label>
          <input id="player-search-input" class="text-input" type="search" value="${escapeHtml(ui.playerSearch)}" placeholder="ابحث عن لاعب">
        </div>
        <div class="pill-row">
          <span class="stat-chip">${state.players.length} لاعب مسجل</span>
          <span class="stat-chip">${Math.floor(state.players.length / 2)} فرق ممكنة</span>
        </div>
      </div>
      <div class="wizard-panel">
        <h3>قائمة اللاعبين</h3>
        <div class="player-list">
          ${filteredPlayers.length ? filteredPlayers.map(renderPlayerRow).join("") : '<div class="empty-state">لا يوجد لاعبون مطابقون.</div>'}
        </div>
      </div>
      <div class="wizard-footer">
        <button class="button secondary" type="button" data-action="prev-step">رجوع</button>
        <button class="button" type="button" data-action="next-step">التالي</button>
      </div>
    </div>
  `;
}

function renderPlayerRow(player) {
  const assignment = getTeamByPlayerId(player.id);
  const label = assignment ? assignment.name : "غير منضم";
  return `
    <div class="player-row">
      <div>
        <strong>${escapeHtml(player.name)}</strong>
        <div class="inline-note">${escapeHtml(label)}</div>
      </div>
      <button class="button secondary small" type="button" data-action="remove-player" data-player-id="${player.id}">حذف</button>
    </div>
  `;
}

function renderStepThree() {
  const manualSelectedPlayers = state.wizard.manualSelectedPlayerIds.map(getPlayerById).filter(Boolean);
  const availablePlayers = getAvailablePlayersForNewTeam();
  const previewTeams = state.wizard.randomPreviewTeams;
  const leftoverPlayers = state.wizard.randomLeftoverPlayerIds.map(getPlayerById).filter(Boolean);

  return `
    <div class="wizard-layout">
      <div class="wizard-panel stack">
        <div>
          <h3>طريقة تكوين الفرق</h3>
          <p class="helper-text">اختر التكوين اليدوي أو دع النظام يخلط كل اللاعبين بطريقة Fisher-Yates.</p>
        </div>
        <div class="mode-switch">
          <button class="mode-card ${state.wizard.teamMode === "manual" ? "active" : ""}" type="button" data-action="set-team-mode" data-mode="manual">
            <strong>فرق يدوية</strong>
            <p class="muted-text">اختر لاعبين في كل مرة وأنشئ كل فريق يدويًا.</p>
          </button>
          <button class="mode-card ${state.wizard.teamMode === "random" ? "active" : ""}" type="button" data-action="set-team-mode" data-mode="random">
            <strong>فرق عشوائية</strong>
            <p class="muted-text">اخلط قائمة اللاعبين بالكامل واعرض الأزواج قبل التأكيد.</p>
          </button>
        </div>
      </div>

      ${state.wizard.teamMode === "manual" ? `
        <div class="wizard-panel stack">
          <div>
            <h3>بناء الفرق يدويًا</h3>
            <p class="helper-text">كل فريق يجب أن يحتوي على لاعبين بالضبط. اللاعب المنضم سابقًا يكون مقفلًا.</p>
          </div>
          <div class="pill-row">
            ${manualSelectedPlayers.map((player) => `<span class="status-pill live">${escapeHtml(player.name)}</span>`).join("") || '<span class="stat-chip">لا يوجد لاعبون محددون</span>'}
          </div>
          <div class="manual-player-grid">
            ${availablePlayers.length ? availablePlayers.map(renderManualPlayerOption).join("") : '<div class="empty-state">لا يوجد لاعبون متاحون لتكوين فريق جديد.</div>'}
          </div>
          <div class="inline-actions">
            <button class="button" type="button" data-action="create-manual-team">إنشاء فريق</button>
            <button class="button secondary" type="button" data-action="clear-manual-selection">مسح الاختيار</button>
          </div>
        </div>
      ` : `
        <div class="wizard-panel stack">
          <div>
            <h3>مولد الفرق العشوائية</h3>
            <p class="helper-text">هذا يعيد بناء قائمة الفرق من جميع اللاعبين الحاليين. أي لاعب زائد يبقى غير منضم لأن الفرق يجب أن تكون ثنائية.</p>
          </div>
          <div class="inline-actions">
            <button class="button" type="button" data-action="generate-random-preview">توليد فرق عشوائية</button>
            <button class="button secondary" type="button" data-action="apply-random-preview" ${previewTeams.length ? "" : "disabled"}>اعتماد المعاينة</button>
          </div>
          ${leftoverPlayers.length ? `
            <div class="warning-box">
              ${leftoverPlayers.map((player) => escapeHtml(player.name)).join("، ")} بقي/بقوا بدون فريق لأن العدد الفردي لا يصنع فريقًا من لاعبين.
            </div>
          ` : ""}
          <div class="preview-grid">
            ${previewTeams.length ? previewTeams.map((team) => renderTeamCard(team, false)).join("") : '<div class="empty-state">لا توجد معاينة عشوائية بعد.</div>'}
          </div>
        </div>
      `}

      <div class="wizard-panel">
        <h3>الفرق الحالية</h3>
        <div class="team-card-grid">
          ${state.teams.length ? state.teams.map((team) => renderTeamCard(team, false)).join("") : '<div class="empty-state">لم يتم إنشاء أي فرق بعد.</div>'}
        </div>
      </div>

      <div class="wizard-footer">
        <button class="button secondary" type="button" data-action="prev-step">رجوع</button>
        <button class="button" type="button" data-action="next-step">التالي</button>
      </div>
    </div>
  `;
}

function renderManualPlayerOption(player) {
  const selected = state.wizard.manualSelectedPlayerIds.includes(player.id);
  return `
    <button class="manual-player-option ${selected ? "selected" : ""}" type="button" data-action="toggle-manual-player" data-player-id="${player.id}">
      <span>${escapeHtml(player.name)}</span>
    </button>
  `;
}

function renderStepFour() {
  const leftoverPlayers = getUnassignedPlayers();
  return `
    <div class="wizard-layout">
      <div class="wizard-panel stack">
        <div>
          <h3>مراجعة الفرق</h3>
          <p class="helper-text">يمكنك إعادة التسمية أو التعديل أو الحذف أو إعادة التوليد قبل بدء الدوري. كل فريق يجب أن يبقى من لاعبين.</p>
        </div>
        ${state.wizard.teamMode === "random" ? `
          <div class="inline-actions">
            <button class="button secondary" type="button" data-action="generate-random-preview">إعادة توليد الفرق العشوائية</button>
            <button class="button secondary" type="button" data-action="apply-random-preview" ${state.wizard.randomPreviewTeams.length ? "" : "disabled"}>استبدال بالمعاينة</button>
          </div>
        ` : ""}
        <div class="team-card-grid">
          ${state.teams.length ? state.teams.map((team) => renderTeamCard(team, true)).join("") : '<div class="empty-state">لا توجد فرق متاحة. ارجع للخطوة السابقة وأنشئ الفرق أولًا.</div>'}
        </div>
      </div>

      <div class="wizard-panel stack">
        <h3>قائمة البدء</h3>
        <div class="pill-row">
          <span class="stat-chip">${state.players.length} لاعب</span>
          <span class="stat-chip">${state.teams.length} فريق</span>
          <span class="stat-chip">${getProjectedMatchCount()} مباراة</span>
        </div>
        ${leftoverPlayers.length ? `
          <div class="info-box">
            اللاعبون غير المنضمين: ${leftoverPlayers.map((player) => escapeHtml(player.name)).join("، ")}
          </div>
        ` : ""}
        <div class="inline-note">
          بدء البطولة ينشئ دوريًا واحدًا للمجموعة A حيث يلعب كل فريق ضد كل فريق مرة واحدة.
        </div>
      </div>

      <div class="wizard-footer">
        <button class="button secondary" type="button" data-action="prev-step">رجوع</button>
        <button class="button" type="button" data-action="start-tournament">بدء البطولة</button>
      </div>
    </div>
  `;
}

function renderTeamCard(team, editable) {
  return `
    <article class="team-card">
      <div>
        <h3>${escapeHtml(team.name)}</h3>
        <div class="inline-note">${team.playerIds.length} / 2 لاعبين</div>
      </div>
      <ul class="team-members">
        ${team.playerIds.map((playerId) => `<li>${escapeHtml(getPlayerName(playerId))}</li>`).join("")}
      </ul>
      ${editable ? `
        <div class="team-actions">
          <button class="button secondary small" type="button" data-action="open-team-editor" data-team-id="${team.id}">تعديل الفريق</button>
          <button class="button secondary small" type="button" data-action="delete-team" data-team-id="${team.id}">حذف الفريق</button>
        </div>
      ` : ""}
    </article>
  `;
}

function renderDashboard() {
  if (!state.tournament.started) {
    return;
  }

  // Standings are derived from completed fixtures so the table always rebuilds consistently.
  const standings = buildStandings();
  const completedMatches = getCompletedMatches();
  const pendingMatches = getPendingMatches();

  elements.leagueMeta.textContent = `${state.teams.length} فرق | ${state.tournament.matches.length} مباراة`;
  elements.standingsTableWrap.innerHTML = renderStandingsTable(standings);
  elements.nextMatchCard.innerHTML = renderNextMatchCard();
  elements.progressPanel.innerHTML = renderProgressPanel(completedMatches.length, state.tournament.matches.length);
  elements.adminPanel.innerHTML = renderAdminPanel();
  elements.remainingMatches.innerHTML = pendingMatches.length ? `<div class="fixture-list">${pendingMatches.map(renderFixtureCard).join("")}</div>` : '<div class="empty-state">لا توجد مباريات متبقية. انتهت المجموعة A.</div>';
  elements.liveMatchPanel.innerHTML = renderLiveMatchPanel();
  elements.recentMatches.innerHTML = completedMatches.length ? `<div class="history-list">${completedMatches.slice(0, 8).map(renderHistoryCard).join("")}</div>` : '<div class="empty-state">لا توجد مباريات مكتملة بعد.</div>';
  elements.teamAdmin.innerHTML = state.teams.length ? `<div class="team-admin-grid">${state.teams.map(renderTeamAdminCard).join("")}</div>` : '<div class="empty-state">لا توجد فرق متاحة.</div>';
  renderDashboardPanelState();
}

function renderDashboardPanelState() {
  const panels = elements.dashboardView.querySelectorAll("details[data-panel]");
  panels.forEach((panel) => {
    const panelKey = panel.dataset.panel;
    if (!panelKey) {
      return;
    }
    panel.open = Boolean(state.ui.dashboardPanels[panelKey]);
  });
}

function renderStandingsTable(standings) {
  if (!standings.length) {
    return '<div class="empty-state">سيظهر الترتيب بعد تسجيل نتائج المباريات.</div>';
  }

  return `
    <div class="table-shell">
      <table>
        <thead>
          <tr>
            <th>الترتيب</th>
            <th>الفريق</th>
            <th>لعب</th>
            <th>فوز</th>
            <th>خسارة</th>
            <th>كابو</th>
            <th>النقاط</th>
            <th>الحالة</th>
          </tr>
        </thead>
        <tbody>
          ${standings.map((row) => `
            <tr>
              <td class="table-rank">${row.position}</td>
              <td>${escapeHtml(row.name)}</td>
              <td>${row.played}</td>
              <td>${row.wins}</td>
              <td>${row.losses}</td>
              <td>${row.kapoWins}</td>
              <td>${row.tournamentPoints}</td>
              <td><div class="form-track">${row.form.map((value) => `<span class="form-pill">${value}</span>`).join("") || '<span class="form-pill">-</span>'}</div></td>
            </tr>
          `).join("")}
        </tbody>
      </table>
    </div>
  `;
}

function renderStandingsCard(row) {
  return `
    <article class="standings-card">
      <div class="pill-row">
        <span class="status-pill live">#${row.position}</span>
        <span class="stat-chip">${row.tournamentPoints} نقطة</span>
      </div>
      <h3>${escapeHtml(row.name)}</h3>
      <p class="muted-text">لعب ${row.played} | فوز ${row.wins} | خسارة ${row.losses} | كابو ${row.kapoWins}</p>
      <div class="form-track">${row.form.map((value) => `<span class="form-pill">${value}</span>`).join("") || '<span class="form-pill">-</span>'}</div>
    </article>
  `;
}

function renderNextMatchCard() {
  const liveMatch = getLiveMatch();
  if (liveMatch) {
    return `
      <div class="next-match-card">
        <span class="status-pill live">مباراة مباشرة جارية</span>
        <div class="versus">
          <div class="team-banner">
            <strong>${escapeHtml(getTeamName(liveMatch.teamAId))}</strong>
            <span>النقاط ${liveMatch.scoreA}</span>
          </div>
          <div class="vs-mark">ضد</div>
          <div class="team-banner">
            <strong>${escapeHtml(getTeamName(liveMatch.teamBId))}</strong>
            <span>النقاط ${liveMatch.scoreB}</span>
          </div>
        </div>
      </div>
    `;
  }

  const nextMatch = getMatchById(state.tournament.nextMatchId) || null;
  if (!nextMatch) {
    return '<div class="empty-state">أنشئ مباراة عشوائية من قائمة المباريات المتبقية.</div>';
  }

  return `
    <div class="next-match-card">
      <span class="status-pill pending">المباراة القادمة جاهزة</span>
      <div class="versus">
        <div class="team-banner">
          <strong>${escapeHtml(getTeamName(nextMatch.teamAId))}</strong>
          <span>${escapeHtml(getTeamPlayersLabel(nextMatch.teamAId))}</span>
        </div>
        <div class="vs-mark">ضد</div>
        <div class="team-banner">
          <strong>${escapeHtml(getTeamName(nextMatch.teamBId))}</strong>
          <span>${escapeHtml(getTeamPlayersLabel(nextMatch.teamBId))}</span>
        </div>
      </div>
      <div class="inline-actions">
        <button class="button" type="button" data-action="open-match" data-match-id="${nextMatch.id}">فتح المباراة</button>
        <button class="button secondary" type="button" data-action="generate-next-match">اختيار مباراة أخرى</button>
      </div>
    </div>
  `;
}

function renderProgressPanel(completedCount, totalCount) {
  const remaining = totalCount - completedCount;
  const percent = totalCount ? Math.round((completedCount / totalCount) * 100) : 0;
  return `
    <div class="progress-meter">
      <div class="summary-grid">
        <div class="summary-card">
          <span>إجمالي المباريات</span>
          <strong>${totalCount}</strong>
        </div>
        <div class="summary-card">
          <span>المكتملة</span>
          <strong>${completedCount}</strong>
        </div>
        <div class="summary-card">
          <span>المتبقية</span>
          <strong>${remaining}</strong>
        </div>
      </div>
      <div class="progress-bar">
        <div class="progress-fill" style="width:${percent}%"></div>
      </div>
      <div class="muted-text">${completedCount} / ${totalCount} مباريات مكتملة</div>
    </div>
  `;
}

function renderAdminPanel() {
  const liveMatch = getLiveMatch();
  const lastCompleted = getCompletedMatches()[0] || null;
  return `
    <div class="stack">
      <button class="button secondary" type="button" data-action="undo-last-score" ${liveMatch ? "" : "disabled"}>تراجع عن آخر إضافة نقاط</button>
      <button class="button secondary" type="button" data-action="undo-last-result" ${lastCompleted ? "" : "disabled"}>تراجع عن نتيجة المباراة</button>
      <div class="info-box">
        استخدم التراجع عن نتيجة المباراة لإعادة فتح آخر مباراة مكتملة. المباراة المعاد فتحها تعود بوضع مباشر مع النقاط المسجلة.
      </div>
    </div>
  `;
}

function renderFixtureCard(match) {
  const status = match.id === state.tournament.nextMatchId ? "المباراة المختارة" : "بانتظار اللعب";
  return `
    <article class="fixture-card">
      <div class="pill-row">
        <span class="status-pill pending">${escapeHtml(status)}</span>
      </div>
      <strong>${escapeHtml(getTeamName(match.teamAId))} ضد ${escapeHtml(getTeamName(match.teamBId))}</strong>
      <div class="inline-note">${escapeHtml(getTeamPlayersLabel(match.teamAId))} ضد ${escapeHtml(getTeamPlayersLabel(match.teamBId))}</div>
      <div class="fixture-actions">
        <button class="button secondary small" type="button" data-action="open-match" data-match-id="${match.id}">فتح المباراة</button>
      </div>
    </article>
  `;
}

function renderLiveMatchPanel() {
  const liveMatch = getLiveMatch();
  if (!liveMatch) {
    return '<div class="empty-state">لا توجد مباراة مباشرة. أنشئ المباراة القادمة وافتحها هنا.</div>';
  }

  const winnerText = liveMatch.status === "completed" && liveMatch.winnerId
    ? `${getTeamName(liveMatch.winnerId)} فاز ${liveMatch.resultType === "kapo" ? "بكابو" : "فوزًا عاديًا"}`
    : "أول فريق يصل إلى 100 نقطة يفوز تلقائيًا.";

  return `
    <div class="live-match-card">
      <div class="pill-row">
        <span class="status-pill ${liveMatch.status === "completed" ? "completed" : "live"}">${escapeHtml(getMatchStatusLabel(liveMatch.status))}</span>
        ${liveMatch.resultType ? `<span class="result-pill ${liveMatch.resultType}">${liveMatch.resultType === "kapo" ? "كابو" : "فوز عادي"}</span>` : ""}
      </div>
      <div class="versus">
        <div class="team-banner">
          <strong>${escapeHtml(getTeamName(liveMatch.teamAId))}</strong>
          <span>${escapeHtml(getTeamPlayersLabel(liveMatch.teamAId))}</span>
        </div>
        <div class="vs-mark">ضد</div>
        <div class="team-banner">
          <strong>${escapeHtml(getTeamName(liveMatch.teamBId))}</strong>
          <span>${escapeHtml(getTeamPlayersLabel(liveMatch.teamBId))}</span>
        </div>
      </div>
      <div class="scoreboard">
        <div class="score-teams">
          ${renderScorePanel(liveMatch, "A")}
          ${renderScorePanel(liveMatch, "B")}
        </div>
        <div class="info-box">${escapeHtml(winnerText)}</div>
      </div>
    </div>
  `;
}

function renderScorePanel(match, teamKey) {
  const teamId = teamKey === "A" ? match.teamAId : match.teamBId;
  const score = teamKey === "A" ? match.scoreA : match.scoreB;
  const disabled = match.status === "completed" ? "disabled" : "";
  return `
    <div class="score-panel">
      <strong>${escapeHtml(getTeamName(teamId))}</strong>
      <div class="score-value">${score}</div>
      <form data-form="add-score" data-match-id="${match.id}" data-team-key="${teamKey}" class="stack">
        <div class="score-input-row">
          <input class="number-input" name="scoreAmount" type="number" min="1" step="1" placeholder="أضف نقاطًا" ${disabled}>
          <button class="button small" type="submit" ${disabled}>إضافة</button>
        </div>
      </form>
    </div>
  `;
}

function renderHistoryCard(match) {
  const completedAt = formatDateTime(match.completedAt);
  return `
    <article class="history-card">
      <div class="pill-row">
        <span class="status-pill completed">مكتملة</span>
        <span class="result-pill ${match.resultType || "normal"}">${match.resultType === "kapo" ? "فوز كابو" : "فوز عادي"}</span>
      </div>
      <strong>${escapeHtml(getTeamName(match.teamAId))} ${match.scoreA} - ${match.scoreB} ${escapeHtml(getTeamName(match.teamBId))}</strong>
      <div class="inline-note">${escapeHtml(completedAt)}</div>
      <div class="history-actions">
        <button class="button secondary small" type="button" data-action="reopen-match" data-match-id="${match.id}">إعادة فتح المباراة</button>
      </div>
    </article>
  `;
}

function renderTeamAdminCard(team) {
  return `
    <article class="editor-card">
      <h3>${escapeHtml(team.name)}</h3>
      <p class="muted-text">${escapeHtml(getTeamPlayersLabel(team.id))}</p>
      <div class="inline-actions">
        <button class="button secondary small" type="button" data-action="open-team-editor" data-team-id="${team.id}">إعادة تسمية الفريق</button>
      </div>
    </article>
  `;
}

function handleWizardClick(event) {
  const actionTarget = event.target.closest("[data-action]");
  if (!actionTarget) {
    return;
  }

  const { action } = actionTarget.dataset;

  if (action === "next-step") {
    moveWizardStep(1);
  } else if (action === "prev-step") {
    moveWizardStep(-1);
  } else if (action === "remove-player") {
    removePlayer(actionTarget.dataset.playerId);
  } else if (action === "set-team-mode") {
    state.wizard.teamMode = actionTarget.dataset.mode === "random" ? "random" : "manual";
    renderApp();
  } else if (action === "toggle-manual-player") {
    toggleManualPlayer(actionTarget.dataset.playerId);
  } else if (action === "clear-manual-selection") {
    state.wizard.manualSelectedPlayerIds = [];
    renderApp();
  } else if (action === "create-manual-team") {
    createManualTeam();
  } else if (action === "generate-random-preview") {
    generateRandomPreview();
  } else if (action === "apply-random-preview") {
    applyRandomPreview();
  } else if (action === "open-team-editor") {
    openTeamEditor(actionTarget.dataset.teamId);
  } else if (action === "delete-team") {
    deleteTeam(actionTarget.dataset.teamId);
  } else if (action === "start-tournament") {
    startTournament();
  }
}

function handleWizardSubmit(event) {
  const form = event.target;
  if (!(form instanceof HTMLFormElement)) {
    return;
  }

  if (form.dataset.form === "add-player") {
    event.preventDefault();
    const formData = new FormData(form);
    addPlayer(String(formData.get("playerName") || ""));
    form.reset();
  }
}

function handleWizardInput(event) {
  const target = event.target;
  if (!(target instanceof HTMLElement)) {
    return;
  }

  if (target.id === "tournament-name" && target instanceof HTMLInputElement) {
    state.settings.tournamentName = target.value.trim() || DEFAULT_TOURNAMENT_NAME;
    saveState();
  }

  if (target.id === "player-search-input" && target instanceof HTMLInputElement) {
    state.ui.playerSearch = target.value;
    renderWizard();
  }
}

function handleDashboardToggle(event) {
  const panel = event.target;
  if (!(panel instanceof HTMLDetailsElement) || !panel.dataset.panel) {
    return;
  }

  state.ui.dashboardPanels[panel.dataset.panel] = panel.open;
  saveState();
}

function handleVisibilityChange() {
  if (document.visibilityState === "hidden") {
    saveState();
  }
}

function handleDashboardClick(event) {
  const actionTarget = event.target.closest("[data-action]");
  if (!actionTarget) {
    return;
  }

  const { action } = actionTarget.dataset;

  if (action === "generate-next-match") {
    generateNextMatch();
  } else if (action === "open-match") {
    openMatch(actionTarget.dataset.matchId);
  } else if (action === "undo-last-score") {
    undoLastScoreAddition();
  } else if (action === "undo-last-result") {
    undoLastMatchResult();
  } else if (action === "reopen-match") {
    reopenMatch(actionTarget.dataset.matchId);
  } else if (action === "open-team-editor") {
    openTeamEditor(actionTarget.dataset.teamId);
  }
}

function handleDashboardSubmit(event) {
  const form = event.target;
  if (!(form instanceof HTMLFormElement)) {
    return;
  }

  if (form.dataset.form === "add-score") {
    event.preventDefault();
    const formData = new FormData(form);
    addScoreToMatch(form.dataset.matchId, form.dataset.teamKey, formData.get("scoreAmount"));
    form.reset();
  }
}

function handleEditorClick(event) {
  const actionTarget = event.target.closest("[data-action]");
  if (!actionTarget) {
    return;
  }

  if (actionTarget.dataset.action === "close-team-editor") {
    closeTeamEditor();
  }
}

function handleTeamEditorSubmit(event) {
  event.preventDefault();
  const team = getTeamById(ui.editorTeamId);
  if (!team) {
    closeTeamEditor();
    return;
  }

  const formData = new FormData(elements.teamEditorForm);
  const nextName = String(formData.get("teamName") || "").trim();
  const selectedPlayerIds = formData.getAll("playerIds").map(String);

  if (!nextName) {
    alert("اسم الفريق مطلوب.");
    return;
  }

  if (isDuplicateTeamName(nextName, team.id)) {
    alert("اسم الفريق موجود بالفعل.");
    return;
  }

  if (!state.tournament.started && selectedPlayerIds.length !== 2) {
    alert("كل فريق يجب أن يحتوي على لاعبين بالضبط.");
    return;
  }

  team.name = nextName;
  if (!state.tournament.started) {
    team.playerIds = selectedPlayerIds;
  }

  closeTeamEditor();
  renderApp();
}

function moveWizardStep(delta) {
  if (delta > 0 && !validateWizardStep(state.wizard.step)) {
    return;
  }

  state.wizard.step = clampStep(state.wizard.step + delta);
  renderApp();
}

function validateWizardStep(step) {
  if (step === 1) {
    state.settings.tournamentName = state.settings.tournamentName.trim() || DEFAULT_TOURNAMENT_NAME;
    return true;
  }

  if (step === 2) {
    if (state.players.length < 4) {
      alert("أضف 4 لاعبين على الأقل قبل المتابعة.");
      return false;
    }
    return true;
  }

  if (step === 3) {
    if (state.teams.length < 2) {
      alert("أنشئ فريقين على الأقل قبل المتابعة.");
      return false;
    }
    return true;
  }

  return true;
}

function addPlayer(name) {
  const trimmed = name.trim();
  if (!trimmed) {
    alert("اسم اللاعب مطلوب.");
    return;
  }

  if (state.players.some((player) => player.name.toLowerCase() === trimmed.toLowerCase())) {
    alert("اسم اللاعب موجود بالفعل.");
    return;
  }

  state.players.push({
    id: makeId(),
    name: trimmed
  });
  renderApp();
}

function removePlayer(playerId) {
  if (getTeamByPlayerId(playerId)) {
    alert("أزل اللاعب من الفريق قبل حذفه.");
    return;
  }

  state.players = state.players.filter((player) => player.id !== playerId);
  state.wizard.manualSelectedPlayerIds = state.wizard.manualSelectedPlayerIds.filter((id) => id !== playerId);
  state.wizard.randomLeftoverPlayerIds = state.wizard.randomLeftoverPlayerIds.filter((id) => id !== playerId);
  state.wizard.randomPreviewTeams = state.wizard.randomPreviewTeams
    .map((team) => ({ ...team, playerIds: team.playerIds.filter((id) => id !== playerId) }))
    .filter((team) => team.playerIds.length === 2);
  renderApp();
}

function toggleManualPlayer(playerId) {
  const selected = state.wizard.manualSelectedPlayerIds;
  if (selected.includes(playerId)) {
    state.wizard.manualSelectedPlayerIds = selected.filter((id) => id !== playerId);
    renderApp();
    return;
  }

  if (selected.length >= 2) {
    alert("الفريق اليدوي يجب أن يحتوي على لاعبين بالضبط.");
    return;
  }

  state.wizard.manualSelectedPlayerIds = [...selected, playerId];
  renderApp();
}

function createManualTeam() {
  const selected = state.wizard.manualSelectedPlayerIds;
  if (selected.length !== 2) {
    alert("اختر لاعبين بالضبط.");
    return;
  }

  state.teams.push({
    id: makeId(),
    name: nextTeamName(),
    playerIds: [...selected]
  });
  state.wizard.manualSelectedPlayerIds = [];
  renderApp();
}

function generateRandomPreview() {
  if (state.players.length < 4) {
    alert("أضف 4 لاعبين على الأقل قبل توليد الفرق العشوائية.");
    return;
  }

  const shuffledPlayers = fisherYates([...state.players]);
  const previewTeams = [];
  const leftoverPlayerIds = [];

  while (shuffledPlayers.length >= 2) {
    const pair = shuffledPlayers.splice(0, 2);
    previewTeams.push({
      id: makeId(),
      name: `الفريق ${previewTeams.length + 1}`,
      playerIds: pair.map((player) => player.id)
    });
  }

  if (shuffledPlayers.length === 1) {
    leftoverPlayerIds.push(shuffledPlayers[0].id);
  }

  state.wizard.randomPreviewTeams = previewTeams;
  state.wizard.randomLeftoverPlayerIds = leftoverPlayerIds;
  renderApp();
}

function applyRandomPreview() {
  if (!state.wizard.randomPreviewTeams.length) {
    alert("أنشئ المعاينة العشوائية أولًا.");
    return;
  }

  state.teams = state.wizard.randomPreviewTeams.map((team) => ({
    id: makeId(),
    name: team.name,
    playerIds: [...team.playerIds]
  }));
  state.wizard.manualSelectedPlayerIds = [];
  renderApp();
}

function deleteTeam(teamId) {
  const team = getTeamById(teamId);
  if (!team) {
    return;
  }

  const confirmed = window.confirm(`هل تريد حذف ${team.name}؟`);
  if (!confirmed) {
    return;
  }

  state.teams = state.teams.filter((entry) => entry.id !== teamId);
  renderApp();
}

function openTeamEditor(teamId) {
  const team = getTeamById(teamId);
  if (!team) {
    return;
  }

  ui.editorTeamId = team.id;
  elements.teamEditorTitle.textContent = state.tournament.started ? "إعادة تسمية الفريق" : "تعديل الفريق";
  elements.teamEditorForm.innerHTML = renderTeamEditorForm(team);
  elements.teamEditorModal.classList.remove("hidden");
  elements.teamEditorModal.setAttribute("aria-hidden", "false");
}

function closeTeamEditor() {
  ui.editorTeamId = null;
  elements.teamEditorModal.classList.add("hidden");
  elements.teamEditorModal.setAttribute("aria-hidden", "true");
}

function renderTeamEditorForm(team) {
  const editablePlayers = getEditablePlayersForTeam(team.id);
  return `
    <div class="input-group">
      <label for="team-name-input" class="helper-text">اسم الفريق</label>
      <input id="team-name-input" class="text-input" name="teamName" type="text" maxlength="40" value="${escapeHtml(team.name)}" required>
    </div>
    ${state.tournament.started ? `
      <div class="info-box">توزيع اللاعبين يُقفل بعد بدء البطولة. يمكن تغيير اسم الفريق فقط الآن.</div>
      <div class="team-card">
        <ul class="team-members">
          ${team.playerIds.map((playerId) => `<li>${escapeHtml(getPlayerName(playerId))}</li>`).join("")}
        </ul>
      </div>
    ` : `
      <div class="input-group">
        <span class="helper-text">اختر لاعبين بالضبط</span>
        <div class="checkbox-grid">
          ${editablePlayers.map((player) => `
            <label class="checkbox-card">
              <input type="checkbox" name="playerIds" value="${player.id}" ${team.playerIds.includes(player.id) ? "checked" : ""}>
              <span>${escapeHtml(player.name)}</span>
            </label>
          `).join("")}
        </div>
      </div>
    `}
    <div class="inline-actions">
      <button class="button" type="submit">حفظ الفريق</button>
      <button class="button secondary" type="button" data-action="close-team-editor">إلغاء</button>
    </div>
  `;
}

function startTournament() {
  if (state.teams.length < 2) {
    alert("تحتاج إلى فريقين على الأقل لبدء الدوري.");
    return;
  }

  const invalidTeam = state.teams.find((team) => team.playerIds.length !== 2);
  if (invalidTeam) {
    alert(`${invalidTeam.name} لا يحتوي على لاعبين بالضبط.`);
    return;
  }

  state.tournament = {
    started: true,
    matches: buildLeagueFixtures(),
    nextMatchId: null,
    liveMatchId: null
  };
  state.wizard.step = 4;
  closeTeamEditor();
  renderApp();
}

function buildLeagueFixtures() {
  // Round-robin generation: every team plays every other team exactly once.
  const fixtures = [];

  for (let first = 0; first < state.teams.length; first += 1) {
    for (let second = first + 1; second < state.teams.length; second += 1) {
      fixtures.push({
        id: makeId(),
        teamAId: state.teams[first].id,
        teamBId: state.teams[second].id,
        status: "pending",
        scoreA: 0,
        scoreB: 0,
        winnerId: null,
        loserId: null,
        resultType: null,
        startedAt: null,
        completedAt: null,
        scoreHistory: []
      });
    }
  }

  return fixtures;
}

function generateNextMatch() {
  if (!state.tournament.started) {
    return;
  }

  if (state.tournament.liveMatchId) {
    alert("أنهِ المباراة المباشرة الحالية أو أعد فتحها قبل إنشاء مباراة أخرى.");
    return;
  }

  const pendingMatches = getPendingMatches();
  if (!pendingMatches.length) {
    alert("لا توجد مباريات متبقية.");
    return;
  }

  const chosen = pendingMatches[Math.floor(Math.random() * pendingMatches.length)];
  state.tournament.nextMatchId = chosen.id;
  renderApp();
}

function openMatch(matchId) {
  const match = getMatchById(matchId);
  if (!match) {
    return;
  }

  if (state.tournament.liveMatchId && state.tournament.liveMatchId !== matchId) {
    alert("هناك مباراة مباشرة أخرى مفتوحة بالفعل.");
    return;
  }

  if (match.status === "completed") {
    reopenMatch(matchId);
    return;
  }

  match.status = "live";
  match.startedAt = match.startedAt || new Date().toISOString();
  state.tournament.liveMatchId = match.id;
  state.tournament.nextMatchId = match.id;
  renderApp();
}

function addScoreToMatch(matchId, teamKey, amountInput) {
  const match = getMatchById(matchId);
  if (!match || match.status === "completed") {
    return;
  }

  const amount = Math.floor(Number(amountInput));
  if (!Number.isFinite(amount) || amount <= 0) {
    alert("أدخل عدد نقاط موجب.");
    return;
  }

  const previousScoreA = match.scoreA;
  const previousScoreB = match.scoreB;

  if (teamKey === "A") {
    match.scoreA += amount;
  } else {
    match.scoreB += amount;
  }

  match.status = "live";
  match.startedAt = match.startedAt || new Date().toISOString();
  state.tournament.liveMatchId = match.id;
  state.tournament.nextMatchId = match.id;
  // Score changes are logged so the admin can undo the latest increment safely.
  match.scoreHistory.push({
    teamKey: teamKey === "A" ? "A" : "B",
    amount,
    previousScoreA,
    previousScoreB,
    createdAt: new Date().toISOString()
  });

  if (match.scoreA >= WINNING_SCORE || match.scoreB >= WINNING_SCORE) {
    finalizeMatch(match);
  }

  renderApp();
}

function finalizeMatch(match) {
  const winnerKey = match.scoreA >= WINNING_SCORE ? "A" : "B";
  const loserScore = winnerKey === "A" ? match.scoreB : match.scoreA;

  match.status = "completed";
  match.winnerId = winnerKey === "A" ? match.teamAId : match.teamBId;
  match.loserId = winnerKey === "A" ? match.teamBId : match.teamAId;
  match.resultType = loserScore <= 12 ? "kapo" : "normal";
  match.completedAt = new Date().toISOString();

  state.tournament.liveMatchId = null;
  state.tournament.nextMatchId = null;
}

function undoLastScoreAddition() {
  const liveMatch = getLiveMatch();
  if (!liveMatch) {
    alert("لا توجد مباراة مباشرة مفتوحة.");
    return;
  }

  const lastEntry = liveMatch.scoreHistory.pop();
  if (!lastEntry) {
    alert("لا توجد إضافة نقاط للتراجع عنها.");
    return;
  }

  liveMatch.scoreA = lastEntry.previousScoreA;
  liveMatch.scoreB = lastEntry.previousScoreB;
  liveMatch.status = "live";
  liveMatch.winnerId = null;
  liveMatch.loserId = null;
  liveMatch.resultType = null;
  liveMatch.completedAt = null;
  state.tournament.liveMatchId = liveMatch.id;
  state.tournament.nextMatchId = liveMatch.id;
  renderApp();
}

function undoLastMatchResult() {
  const lastCompletedMatch = getCompletedMatches()[0];
  if (!lastCompletedMatch) {
    alert("لا توجد مباراة مكتملة للتراجع عن نتيجتها.");
    return;
  }

  reopenMatch(lastCompletedMatch.id);
}

function reopenMatch(matchId) {
  const match = getMatchById(matchId);
  if (!match) {
    return;
  }

  if (state.tournament.liveMatchId && state.tournament.liveMatchId !== matchId) {
    alert("هناك مباراة مباشرة أخرى مفتوحة بالفعل.");
    return;
  }

  match.status = "live";
  match.winnerId = null;
  match.loserId = null;
  match.resultType = null;
  match.completedAt = null;
  state.tournament.liveMatchId = match.id;
  state.tournament.nextMatchId = match.id;
  renderApp();
}

function resetTournament() {
  if (!window.confirm("هل تريد إعادة ضبط البطولة والعودة إلى خطوة المراجعة؟ سيتم الاحتفاظ باللاعبين والفرق.")) {
    return;
  }

  state.tournament = {
    started: false,
    matches: [],
    nextMatchId: null,
    liveMatchId: null
  };
  state.wizard.step = 4;
  closeTeamEditor();
  renderApp();
}

function exportState(fileName) {
  const payload = JSON.stringify(state, null, 2);
  const blob = new Blob([payload], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function importStateFromFile(event) {
  const [file] = event.target.files;
  if (!file) {
    return;
  }

  const reader = new FileReader();
  reader.onload = () => {
    try {
      const parsed = JSON.parse(String(reader.result));
      const normalized = normalizeState(parsed);
      Object.assign(state, normalized);
      closeTeamEditor();
      renderApp();
    } catch (error) {
      console.error("Invalid import file", error);
      alert("ملف JSON المستورد غير صالح.");
    } finally {
      event.target.value = "";
    }
  };
  reader.readAsText(file);
}

function buildStandings() {
  // Ranking order follows the requested league rules:
  // 1. Tournament Points
  // 2. Wins
  // 3. Score Difference
  // 4. Points Scored
  const rows = state.teams.map((team) => ({
    teamId: team.id,
    name: team.name,
    played: 0,
    wins: 0,
    losses: 0,
    kapoWins: 0,
    tournamentPoints: 0,
    scoreDifference: 0,
    pointsScored: 0,
    pointsAgainst: 0,
    form: []
  }));

  const rowByTeamId = new Map(rows.map((row) => [row.teamId, row]));
  const completedMatches = [...state.tournament.matches]
    .filter((match) => match.status === "completed" && match.winnerId && match.completedAt)
    .sort((left, right) => new Date(left.completedAt) - new Date(right.completedAt));

  completedMatches.forEach((match) => {
    const rowA = rowByTeamId.get(match.teamAId);
    const rowB = rowByTeamId.get(match.teamBId);
    if (!rowA || !rowB) {
      return;
    }

    rowA.played += 1;
    rowB.played += 1;
    rowA.pointsScored += match.scoreA;
    rowA.pointsAgainst += match.scoreB;
    rowB.pointsScored += match.scoreB;
    rowB.pointsAgainst += match.scoreA;

    if (match.winnerId === match.teamAId) {
      applyWinningResult(rowA, rowB, match.resultType);
    } else {
      applyWinningResult(rowB, rowA, match.resultType);
    }
  });

  rows.forEach((row) => {
    row.scoreDifference = row.pointsScored - row.pointsAgainst;
    row.form = row.form.slice(-FORM_WINDOW);
  });

  rows.sort((left, right) =>
    right.tournamentPoints - left.tournamentPoints ||
    right.wins - left.wins ||
    right.scoreDifference - left.scoreDifference ||
    right.pointsScored - left.pointsScored ||
    left.name.localeCompare(right.name)
  );

  return rows.map((row, index) => ({
    ...row,
    position: index + 1
  }));
}

function applyWinningResult(winnerRow, loserRow, resultType) {
  winnerRow.wins += 1;
  loserRow.losses += 1;
  winnerRow.tournamentPoints += resultType === "kapo" ? 2 : 1;
  if (resultType === "kapo") {
    winnerRow.kapoWins += 1;
    winnerRow.form.push("ك");
  } else {
    winnerRow.form.push("ف");
  }
  loserRow.form.push("خ");
}

function getCompletedMatches() {
  return [...state.tournament.matches]
    .filter((match) => match.status === "completed" && match.completedAt)
    .sort((left, right) => new Date(right.completedAt) - new Date(left.completedAt));
}

function getPendingMatches() {
  return state.tournament.matches.filter((match) => match.status === "pending");
}

function getLiveMatch() {
  return getMatchById(state.tournament.liveMatchId);
}

function getMatchById(matchId) {
  return state.tournament.matches.find((match) => match.id === matchId) || null;
}

function getTeamById(teamId) {
  return state.teams.find((team) => team.id === teamId) || null;
}

function getTeamByPlayerId(playerId) {
  return state.teams.find((team) => team.playerIds.includes(playerId)) || null;
}

function getPlayerById(playerId) {
  return state.players.find((player) => player.id === playerId) || null;
}

function getPlayerName(playerId) {
  return getPlayerById(playerId)?.name || "لاعب غير معروف";
}

function getTeamName(teamId) {
  return getTeamById(teamId)?.name || "فريق غير معروف";
}

function getTeamPlayersLabel(teamId) {
  const team = getTeamById(teamId);
  if (!team) {
    return "فريق غير معروف";
  }
  return team.playerIds.map(getPlayerName).join(" / ");
}

function getAvailablePlayersForNewTeam() {
  const assignedIds = new Set(state.teams.flatMap((team) => team.playerIds));
  return state.players.filter((player) => !assignedIds.has(player.id));
}

function getEditablePlayersForTeam(teamId) {
  const assignedIds = new Set(state.teams.flatMap((team) => team.id === teamId ? [] : team.playerIds));
  return state.players.filter((player) => !assignedIds.has(player.id) || getTeamById(teamId)?.playerIds.includes(player.id));
}

function getUnassignedPlayers() {
  const assignedIds = new Set(state.teams.flatMap((team) => team.playerIds));
  return state.players.filter((player) => !assignedIds.has(player.id));
}

function getFilteredPlayers() {
  const query = ui.playerSearch.trim().toLowerCase();
  if (!query) {
    return state.players;
  }
  return state.players.filter((player) => player.name.toLowerCase().includes(query));
}

function getProjectedMatchCount() {
  return (state.teams.length * (state.teams.length - 1)) / 2;
}

function nextTeamName() {
  let counter = state.teams.length + 1;
  let candidate = `الفريق ${counter}`;
  while (isDuplicateTeamName(candidate)) {
    counter += 1;
    candidate = `الفريق ${counter}`;
  }
  return candidate;
}

function isDuplicateTeamName(name, ignoredTeamId = null) {
  return state.teams.some((team) =>
    team.id !== ignoredTeamId &&
    team.name.toLowerCase() === name.trim().toLowerCase()
  );
}

function fisherYates(items) {
  for (let index = items.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [items[index], items[swapIndex]] = [items[swapIndex], items[index]];
  }
  return items;
}

function formatDateTime(value) {
  if (!value) {
    return "وقت غير معروف";
  }

  const date = new Date(value);
  return new Intl.DateTimeFormat("ar", {
    dateStyle: "medium",
    timeStyle: "short"
  }).format(date);
}

function getMatchStatusLabel(status) {
  if (status === "completed") {
    return "مكتملة";
  }
  if (status === "live") {
    return "مباشرة";
  }
  return "بانتظار اللعب";
}

function normalizeTournamentName(name) {
  if (!name || name === "BAT7A DOMINO TOURNAMENT") {
    return DEFAULT_TOURNAMENT_NAME;
  }
  return name;
}

function normalizeGeneratedTeamName(name, index) {
  const trimmed = name.trim();
  if (!trimmed) {
    return `الفريق ${index + 1}`;
  }

  const match = /^Team\s+(\d+)$/i.exec(trimmed);
  if (match) {
    return `الفريق ${match[1]}`;
  }

  return trimmed;
}

function formatSigned(value) {
  return value > 0 ? `+${value}` : String(value);
}

function timestampSlug() {
  const now = new Date();
  const pad = (value) => String(value).padStart(2, "0");
  return [
    now.getFullYear(),
    pad(now.getMonth() + 1),
    pad(now.getDate())
  ].join("") + "-" + [
    pad(now.getHours()),
    pad(now.getMinutes()),
    pad(now.getSeconds())
  ].join("");
}

function makeId() {
  if (window.crypto && typeof window.crypto.randomUUID === "function") {
    return window.crypto.randomUUID();
  }
  return `id-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

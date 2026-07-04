// main.js — 진입점: 화면 전환과 모듈 연결
import { TimerController, MODES } from './timer.js';
import { getSettings, saveSettings, getMountainState } from './store.js';
import { onFocusSessionCompleted, allEarnedStickers } from './gamification.js';
import * as coach from './coach.js';
import * as review from './review.js';
import * as ui from './ui.js';

function refreshGamificationViews() {
  ui.renderMountain(getMountainState());
  ui.renderStats();
  ui.renderStickerGrid(allEarnedStickers());
}

function refreshCoachViews() {
  const plan = coach.getPlan();
  const selectedIndex = coach.getSelectedSessionIndex();
  ui.renderCoachPlan(plan, selectedIndex);
  ui.renderMission(coach.getSelectedSession());

  const due = review.getDueTodayNotes().map((note) => ({ note, status: review.getStatus(note) }));
  ui.renderReviewToday(due);
  ui.renderReviewTeaser(due.length);

  const all = review.getAllNotes().map((note) => ({ note, status: review.getStatus(note) }));
  ui.renderWrongNotes(all);

  ui.renderRetroList(coach.listRetrospectives());
}

async function refreshPatternView() {
  const { insightText } = await coach.analyzeFocusPatterns();
  ui.renderPatternText(insightText);
}

// showModal은 클릭 시 자체적으로 닫히므로, 닫힘을 기다렸다가 다음 단계로 넘어가기 위한 래퍼
function showModalAndWait(opts) {
  return new Promise((resolve) => {
    ui.showModal(opts);
    ui.els.modalRoot.querySelector('.modal-close').addEventListener('click', () => resolve(), { once: true });
  });
}

async function handleFocusCompleted() {
  // 완료 시점의 선택된 미션 정보를 먼저 캡처(completeSelectedSession이 상태를 바꾸기 전에)
  const activeSession = coach.getSelectedSession();
  const activePlan = coach.getPlan();
  const sessionTitle = activeSession?.title ?? null;
  const subject = activePlan?.subject ?? '일반';

  const { summit, newStickers } = await onFocusSessionCompleted();
  refreshGamificationViews();

  if (summit) {
    await showModalAndWait({
      title: `🎉 ${summit.mountain.name} 정상 도달!`,
      body: summit.message,
      emoji: summit.sticker?.emoji ?? '⛰️',
    });
  }

  const summitStickerId = summit?.sticker?.id;
  for (const s of newStickers.filter((st) => st.id !== summitStickerId)) {
    await showModalAndWait({ title: `🏅 새 스티커 획득: ${s.name}`, body: s.description, emoji: s.emoji });
  }

  if (activeSession) {
    coach.completeSelectedSession();
  }
  refreshCoachViews();

  coach.openRetroFlow({ sessionTitle, subject }, () => {
    refreshCoachViews();
  });
}

function init() {
  ui.initTheme();
  ui.initTabs();

  const settings = getSettings();
  ui.loadSettingsForm(settings);
  refreshGamificationViews();
  refreshCoachViews();
  refreshPatternView();

  const timer = new TimerController({
    getSessionMeta: () => coach.getCurrentSessionMeta() ?? {},
    onTick: (remainingMs, durationMs, mode) => ui.renderTick(remainingMs, durationMs, mode),
    onModeChange: (mode) => ui.renderMode(mode, timer.getSessionInCycle()),
    onStateChange: (state) => ui.renderControls(state),
    onFocusCompleted: () => {
      handleFocusCompleted();
    },
    onSessionComplete: (mode) => {
      ui.playChime();
      ui.resetDocumentTitle();
      if (mode === MODES.FOCUS) {
        ui.notify('집중 세션 완료!', '잠깐 쉬어가세요. 🌿');
      } else {
        ui.notify('휴식 종료!', '다시 집중할 시간이에요. 🔥');
      }
    },
  });

  // 초기 렌더
  ui.renderMode(timer.mode, timer.getSessionInCycle());
  ui.renderTick(timer.remainingMs, timer.durationMs, timer.mode);
  ui.renderControls(timer.getState());

  ui.els.btnStart.addEventListener('click', () => timer.start());
  ui.els.btnPause.addEventListener('click', () => timer.pause());
  ui.els.btnResume.addEventListener('click', () => timer.resume());
  ui.els.btnReset.addEventListener('click', () => timer.reset());
  ui.els.btnSkip.addEventListener('click', () => timer.skip());

  document.addEventListener('keydown', (e) => {
    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    if (e.code === 'Space') {
      e.preventDefault();
      if (!timer.isRunning) timer.start();
      else if (timer.isPaused) timer.resume();
      else timer.pause();
    }
  });

  ui.els.btnSaveSettings.addEventListener('click', () => {
    const next = saveSettings(ui.readSettingsForm());
    ui.loadSettingsForm(next);
    if (!timer.isRunning) {
      timer.durationMs = timer.getDurationForMode(timer.mode);
      timer.remainingMs = timer.durationMs;
      ui.renderTick(timer.remainingMs, timer.durationMs, timer.mode);
    }
  });

  ui.els.btnNotifPermission.addEventListener('click', async () => {
    await ui.requestNotificationPermission();
  });

  // ---------- AI 학습 코치 ----------
  ui.els.btnGeneratePlan.addEventListener('click', async () => {
    ui.els.btnGeneratePlan.disabled = true;
    ui.els.btnGeneratePlan.textContent = '생성 중...';
    try {
      await coach.generatePlan({
        goal: ui.els.coachGoal.value.trim(),
        subject: ui.els.coachSubject.value.trim(),
        availableMinutes: Number(ui.els.coachMinutes.value) || 50,
        difficulty: ui.els.coachDifficulty.value,
        style: ui.els.coachStyle.value,
        focusMin: getSettings().focusMin,
      });
      refreshCoachViews();
    } finally {
      ui.els.btnGeneratePlan.disabled = false;
      ui.els.btnGeneratePlan.textContent = 'AI 계획 생성';
    }
  });

  ui.els.coachSessionList.addEventListener('click', (e) => {
    const btn = e.target.closest('.session-item');
    if (!btn) return;
    coach.selectSession(Number(btn.dataset.index));
    refreshCoachViews();
  });

  ui.els.btnChangeMission.addEventListener('click', () => ui.showView('coach'));
  ui.els.btnGotoReview.addEventListener('click', () => ui.showView('coach'));

  function handleReviewListClick(e) {
    const btn = e.target.closest('.btn-mark-reviewed');
    if (!btn) return;
    review.markReviewed(btn.dataset.id);
    refreshCoachViews();
  }
  ui.els.reviewTodayList.addEventListener('click', handleReviewListClick);
  ui.els.wrongnoteList.addEventListener('click', handleReviewListClick);

  ui.els.btnRefreshPattern.addEventListener('click', async () => {
    ui.els.btnRefreshPattern.disabled = true;
    ui.els.btnRefreshPattern.textContent = '분석 중...';
    try {
      await refreshPatternView();
    } finally {
      ui.els.btnRefreshPattern.disabled = false;
      ui.els.btnRefreshPattern.textContent = '분석 새로고침';
    }
  });
}

init();

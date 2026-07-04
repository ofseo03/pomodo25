// main.js — 진입점: 화면 전환과 모듈 연결
import { TimerController, MODES } from './timer.js';
import { getSettings, saveSettings, getMountainState } from './store.js';
import { onFocusSessionCompleted, allEarnedStickers } from './gamification.js';
import * as ui from './ui.js';

let modalQueue = [];

function enqueueModal(modal) {
  modalQueue.push(modal);
  if (modalQueue.length === 1) showNextModal();
}

function showNextModal() {
  const next = modalQueue[0];
  if (!next) return;
  ui.showModal(next);
  const closeBtn = ui.els.modalRoot.querySelector('.modal-close');
  closeBtn.addEventListener('click', () => {
    modalQueue.shift();
    ui.closeModal();
    if (modalQueue.length > 0) showNextModal();
  }, { once: true });
}

function refreshGamificationViews() {
  ui.renderMountain(getMountainState());
  ui.renderStats();
  ui.renderStickerGrid(allEarnedStickers());
}

async function handleFocusCompleted() {
  const { summit, newStickers } = await onFocusSessionCompleted();
  refreshGamificationViews();

  if (summit) {
    enqueueModal({
      title: `🎉 ${summit.mountain.name} 정상 도달!`,
      body: summit.message,
      emoji: summit.sticker?.emoji ?? '⛰️',
    });
  }

  const summitStickerId = summit?.sticker?.id;
  newStickers
    .filter((s) => s.id !== summitStickerId)
    .forEach((s) => {
      enqueueModal({
        title: `🏅 새 스티커 획득: ${s.name}`,
        body: s.description,
        emoji: s.emoji,
      });
    });
}

function init() {
  ui.initTheme();
  ui.initTabs();

  const settings = getSettings();
  ui.loadSettingsForm(settings);
  refreshGamificationViews();

  const timer = new TimerController({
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
}

init();

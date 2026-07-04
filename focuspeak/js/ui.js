// ui.js — DOM 렌더링, 다크모드, 알림, 사운드
import { getTheme, saveTheme, getLast7Days, getStats, MOUNTAINS } from './store.js';
import { STICKER_DEFS } from './gamification.js';

const RING_RADIUS = 100;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

const els = {
  app: document.getElementById('app'),
  themeToggle: document.getElementById('theme-toggle'),
  themeIcon: document.getElementById('theme-icon'),
  modeLabel: document.getElementById('mode-label'),
  ringProgress: document.getElementById('ring-progress'),
  timeDisplay: document.getElementById('time-display'),
  cycleLabel: document.getElementById('cycle-label'),
  btnStart: document.getElementById('btn-start'),
  btnPause: document.getElementById('btn-pause'),
  btnResume: document.getElementById('btn-resume'),
  btnReset: document.getElementById('btn-reset'),
  btnSkip: document.getElementById('btn-skip'),
  mountainName: document.getElementById('mountain-name'),
  mountainProgressText: document.getElementById('mountain-progress-text'),
  mountainSvg: document.getElementById('mountain-svg'),
  climber: document.getElementById('climber'),
  seasonIndex: document.getElementById('season-index'),
  statToday: document.getElementById('stat-today'),
  statStreak: document.getElementById('stat-streak'),
  statTotal: document.getElementById('stat-total'),
  weekChart: document.getElementById('week-chart'),
  stickerGrid: document.getElementById('sticker-grid'),
  settingFocus: document.getElementById('setting-focus'),
  settingShort: document.getElementById('setting-short'),
  settingLong: document.getElementById('setting-long'),
  settingApiKey: document.getElementById('setting-api-key'),
  btnSaveSettings: document.getElementById('btn-save-settings'),
  btnNotifPermission: document.getElementById('btn-notif-permission'),
  modalRoot: document.getElementById('modal-root'),
  tabBtns: Array.from(document.querySelectorAll('.tab-btn')),
  views: Array.from(document.querySelectorAll('.view')),
};

export { els };

// ---------- 초기 SVG 링 세팅 ----------
els.ringProgress.style.strokeDasharray = `${RING_CIRCUMFERENCE}`;
els.ringProgress.style.strokeDashoffset = '0';

// ---------- 탭 전환 ----------
export function initTabs(onChange) {
  els.tabBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = btn.dataset.target;
      showView(target);
      onChange?.(target);
    });
  });
}

export function showView(target) {
  els.views.forEach((v) => {
    const isTarget = v.dataset.view === target;
    v.classList.toggle('hidden', !isTarget);
  });
  els.tabBtns.forEach((btn) => {
    const active = btn.dataset.target === target;
    btn.classList.toggle('active', active);
    if (active) {
      btn.setAttribute('aria-current', 'page');
    } else {
      btn.removeAttribute('aria-current');
    }
  });
}

// ---------- 다크모드 ----------
export function initTheme() {
  const saved = getTheme();
  const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  const theme = saved ?? (prefersDark ? 'dark' : 'light');
  applyTheme(theme);

  els.themeToggle.addEventListener('click', () => {
    const current = document.documentElement.dataset.theme;
    const next = current === 'dark' ? 'light' : 'dark';
    applyTheme(next);
    saveTheme(next);
  });
}

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  els.themeIcon.textContent = theme === 'dark' ? '🌙' : '☀️';
  els.themeToggle.setAttribute('aria-pressed', String(theme === 'dark'));
}

// ---------- 타이머 표시 ----------
export function formatTime(ms) {
  const totalSeconds = Math.ceil(ms / 1000);
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

const MODE_TEXT = {
  focus: '집중 시간',
  short: '짧은 휴식',
  long: '긴 휴식',
};

export function renderTick(remainingMs, durationMs, mode) {
  els.timeDisplay.textContent = formatTime(remainingMs);
  const fraction = durationMs > 0 ? remainingMs / durationMs : 0;
  els.ringProgress.style.strokeDashoffset = `${RING_CIRCUMFERENCE * (1 - fraction)}`;
  document.title = mode === 'focus'
    ? `(${formatTime(remainingMs)}) 집중 중 — FocusPeak`
    : `(${formatTime(remainingMs)}) 휴식 중 — FocusPeak`;
}

export function renderMode(mode, sessionInCycle) {
  els.modeLabel.textContent = MODE_TEXT[mode] ?? mode;
  els.app.dataset.mode = mode;
  els.cycleLabel.textContent = mode === 'focus'
    ? `세션 ${sessionInCycle} / 4`
    : mode === 'short' ? '짧은 휴식' : '긴 휴식';
}

export function renderControls({ isRunning, isPaused }) {
  els.btnStart.classList.toggle('hidden', isRunning);
  els.btnPause.classList.toggle('hidden', !(isRunning && !isPaused));
  els.btnResume.classList.toggle('hidden', !(isRunning && isPaused));
}

export function resetDocumentTitle() {
  document.title = 'FocusPeak — 집중 뽀모도로';
}

// ---------- 알림 & 사운드 ----------
export async function requestNotificationPermission() {
  if (!('Notification' in window)) return 'unsupported';
  if (Notification.permission === 'default') {
    return Notification.requestPermission();
  }
  return Notification.permission;
}

export function notify(title, body) {
  if (!('Notification' in window)) return;
  if (Notification.permission === 'granted') {
    try {
      new Notification(title, { body, icon: undefined });
    } catch {
      // 일부 환경(예: 알림 미지원 브라우저)에서는 조용히 무시한다.
    }
  }
}

let audioCtx = null;
export function playChime() {
  try {
    audioCtx = audioCtx ?? new (window.AudioContext || window.webkitAudioContext)();
    const now = audioCtx.currentTime;
    const freqs = [880, 1108.73];
    freqs.forEach((freq, i) => {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0, now + i * 0.15);
      gain.gain.linearRampToValueAtTime(0.2, now + i * 0.15 + 0.05);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.15 + 0.6);
      osc.connect(gain).connect(audioCtx.destination);
      osc.start(now + i * 0.15);
      osc.stop(now + i * 0.15 + 0.65);
    });
  } catch {
    // Web Audio 미지원 환경에서는 조용히 무시한다.
  }
}

// ---------- 산 렌더링 ----------
// 등반가는 산 실루엣 폴리라인(0,220 -> 90,60 -> 150,140 -> 220,20 -> 300,120 -> 400,220)을 따라 이동한다.
const RIDGE_POINTS = [
  { x: 0, y: 220 },
  { x: 90, y: 60 },
  { x: 150, y: 140 },
  { x: 220, y: 20 },
  { x: 300, y: 120 },
  { x: 400, y: 220 },
];

function pointAlongRidge(fraction) {
  const totalSegments = RIDGE_POINTS.length - 1;
  const pos = Math.min(Math.max(fraction, 0), 1) * totalSegments;
  const segIndex = Math.min(Math.floor(pos), totalSegments - 1);
  const segFraction = pos - segIndex;
  const a = RIDGE_POINTS[segIndex];
  const b = RIDGE_POINTS[segIndex + 1];
  return {
    x: a.x + (b.x - a.x) * segFraction,
    y: a.y + (b.y - a.y) * segFraction,
  };
}

export function renderMountain(mountainState) {
  const mountain = MOUNTAINS[mountainState.seasonIndex] ?? MOUNTAINS[MOUNTAINS.length - 1];
  els.mountainName.textContent = mountain.name;
  els.mountainProgressText.textContent = `${mountainState.altitudeM}m / ${mountain.heightM}m`;
  els.seasonIndex.textContent = `${Math.min(mountainState.seasonIndex + 1, MOUNTAINS.length)} / ${MOUNTAINS.length} 산`;

  const fraction = mountainState.altitudeM / mountain.heightM;
  const { x, y } = pointAlongRidge(fraction);
  els.climber.setAttribute('cx', String(x));
  els.climber.setAttribute('cy', String(y));
}

// ---------- 통계 ----------
export function renderStats() {
  const stats = getStats();
  const days = getLast7Days();
  const today = days[days.length - 1];

  els.statToday.textContent = String(today.completed);
  els.statStreak.textContent = String(stats.streakCount);
  els.statTotal.textContent = String(stats.totalCompleted);

  renderWeekChart(days);
}

function renderWeekChart(days) {
  const width = 280;
  const barGap = 8;
  const barWidth = (width - barGap * (days.length - 1)) / days.length;
  const maxVal = Math.max(1, ...days.map((d) => d.completed));
  const topPadding = 16; // 값 레이블이 잘리지 않도록 위쪽 여백 확보
  const chartHeight = 74;
  const baseline = topPadding + chartHeight;

  const bars = days.map((d, i) => {
    const barHeight = (d.completed / maxVal) * chartHeight;
    const x = i * (barWidth + barGap);
    const y = baseline - barHeight;
    return `
      <rect x="${x}" y="${y}" width="${barWidth}" height="${Math.max(barHeight, 2)}" rx="3" class="week-bar"></rect>
      <text x="${x + barWidth / 2}" y="${baseline + 16}" class="week-bar-label" text-anchor="middle">${d.label}</text>
      <text x="${x + barWidth / 2}" y="${y - 4}" class="week-bar-value" text-anchor="middle">${d.completed || ''}</text>
    `;
  }).join('');

  els.weekChart.innerHTML = bars;
}

// ---------- 스티커 도감 ----------
export function renderStickerGrid(earnedStickers) {
  const earnedById = new Map(earnedStickers.map((s) => [s.id, s]));
  els.stickerGrid.innerHTML = STICKER_DEFS.map((def) => {
    const earned = earnedById.get(def.id);
    if (earned) {
      return `
        <div class="sticker earned" style="--sticker-bg:${earned.bgColor || '#7fb4a2'}" title="${earned.name}">
          <span class="sticker-emoji">${earned.emoji}</span>
          <span class="sticker-name">${earned.name}</span>
        </div>`;
    }
    return `
      <div class="sticker locked" title="${def.label}">
        <span class="sticker-emoji">🔒</span>
        <span class="sticker-name">${def.label}</span>
      </div>`;
  }).join('');
}

// ---------- 설정 폼 ----------
export function loadSettingsForm(settings) {
  els.settingFocus.value = settings.focusMin;
  els.settingShort.value = settings.shortBreakMin;
  els.settingLong.value = settings.longBreakMin;
  els.settingApiKey.value = settings.apiKey ?? '';
}

export function readSettingsForm() {
  const clamp = (v) => Math.min(90, Math.max(5, Number(v) || 5));
  return {
    focusMin: clamp(els.settingFocus.value),
    shortBreakMin: clamp(els.settingShort.value),
    longBreakMin: clamp(els.settingLong.value),
    apiKey: els.settingApiKey.value.trim(),
  };
}

// ---------- 모달 ----------
export function showModal({ title, body, emoji }) {
  els.modalRoot.innerHTML = `
    <div class="modal-backdrop">
      <div class="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title">
        <div class="modal-emoji" aria-hidden="true">${emoji ?? '🎉'}</div>
        <h2 id="modal-title" class="modal-title">${title}</h2>
        <p class="modal-body">${body}</p>
        <button class="btn btn-primary modal-close" type="button">확인</button>
      </div>
    </div>
  `;
  els.modalRoot.classList.remove('hidden');
  const closeBtn = els.modalRoot.querySelector('.modal-close');
  closeBtn.focus();
  closeBtn.addEventListener('click', closeModal);
}

export function closeModal() {
  els.modalRoot.classList.add('hidden');
  els.modalRoot.innerHTML = '';
}

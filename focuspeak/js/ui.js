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

  reviewTeaser: document.getElementById('review-teaser'),
  reviewTeaserCount: document.getElementById('review-teaser-count'),
  btnGotoReview: document.getElementById('btn-goto-review'),
  missionCard: document.getElementById('mission-card'),
  missionTitle: document.getElementById('mission-title'),
  missionGoal: document.getElementById('mission-goal'),
  missionCheckpoint: document.getElementById('mission-checkpoint'),
  btnChangeMission: document.getElementById('btn-change-mission'),

  patternText: document.getElementById('pattern-text'),
  btnRefreshPattern: document.getElementById('btn-refresh-pattern'),

  coachGoal: document.getElementById('coach-goal'),
  coachSubject: document.getElementById('coach-subject'),
  coachMinutes: document.getElementById('coach-minutes'),
  coachDifficulty: document.getElementById('coach-difficulty'),
  coachStyle: document.getElementById('coach-style'),
  btnGeneratePlan: document.getElementById('btn-generate-plan'),
  coachPlanSummary: document.getElementById('coach-plan-summary'),
  coachSessionList: document.getElementById('coach-session-list'),
  reviewTodayList: document.getElementById('review-today-list'),
  wrongnoteList: document.getElementById('wrongnote-list'),
  retroList: document.getElementById('retro-list'),
};

export { els };

// HTML 문자열에 사용자/AI 응답 텍스트를 삽입하기 전 이스케이프한다 (XSS 방지).
export function escapeHtml(str) {
  return String(str ?? '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[ch]));
}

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
        <div class="sticker earned" style="--sticker-bg:${escapeHtml(earned.bgColor || '#7fb4a2')}" title="${escapeHtml(earned.name)}">
          <span class="sticker-emoji">${escapeHtml(earned.emoji)}</span>
          <span class="sticker-name">${escapeHtml(earned.name)}</span>
        </div>`;
    }
    return `
      <div class="sticker locked" title="${escapeHtml(def.label)}">
        <span class="sticker-emoji">🔒</span>
        <span class="sticker-name">${escapeHtml(def.label)}</span>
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
        <div class="modal-emoji" aria-hidden="true">${escapeHtml(emoji ?? '🎉')}</div>
        <h2 id="modal-title" class="modal-title">${escapeHtml(title)}</h2>
        <p class="modal-body">${escapeHtml(body)}</p>
        <button class="btn btn-primary modal-close" type="button">확인</button>
      </div>
    </div>
  `;
  els.modalRoot.classList.remove('hidden');
  const closeBtn = els.modalRoot.querySelector('.modal-close');
  closeBtn.focus();
  closeBtn.addEventListener('click', closeModal);
}

// 회고/퀴즈처럼 자체 폼과 버튼을 갖는 복잡한 모달을 위한 범용 컨테이너.
// 호출자가 innerHTML을 직접 구성하고 이벤트를 바인딩한다.
export function showCustomModal(bodyHtml) {
  els.modalRoot.innerHTML = `<div class="modal-backdrop"><div class="modal modal-wide" role="dialog" aria-modal="true">${bodyHtml}</div></div>`;
  els.modalRoot.classList.remove('hidden');
}

export function closeModal() {
  els.modalRoot.classList.add('hidden');
  els.modalRoot.innerHTML = '';
}

// ---------- AI 학습 코치: 미션 / 복습 배너 ----------
export function renderReviewTeaser(dueCount) {
  els.reviewTeaser.classList.toggle('hidden', dueCount <= 0);
  els.reviewTeaserCount.textContent = String(dueCount);
}

const MISSION_TIPS = [
  '휴대폰은 눈에 안 보이는 곳에 두고 시작해보세요.',
  '시작 전 목표를 소리 내어 한 번 읽어보세요.',
  '끝나고 바로 체크포인트부터 적어보세요.',
  '집중이 흐트러지면 숨을 크게 한 번 쉬고 다시 시작하세요.',
];

export function renderMission(session) {
  if (!session) {
    els.missionCard.classList.add('hidden');
    return;
  }
  els.missionCard.classList.remove('hidden');
  els.missionTitle.textContent = session.title;
  els.missionGoal.textContent = `🎯 목표: ${session.goal}`;
  els.missionCheckpoint.textContent = `✅ 체크포인트: ${session.checkpoint}`;
}

export function pickMissionTip() {
  return MISSION_TIPS[Math.floor(Math.random() * MISSION_TIPS.length)];
}

// ---------- AI 학습 코치: 오늘의 계획 ----------
const TYPE_BADGE = {
  concept: '개념', practice: '문제풀이', memorize: '암기', review: '오답정리', mixed: '혼합',
};

export function renderCoachPlan(plan, selectedIndex) {
  if (!plan) {
    els.coachPlanSummary.textContent = '';
    els.coachSessionList.innerHTML = '';
    return;
  }
  els.coachPlanSummary.textContent = plan.summary;
  els.coachSessionList.innerHTML = plan.sessions.map((s, i) => `
    <button type="button" class="session-item ${i === selectedIndex ? 'selected' : ''} ${s.completed ? 'completed' : ''}" data-index="${i}">
      <p class="session-item-title">${s.completed ? '✅ ' : ''}${escapeHtml(s.title)}</p>
      <p class="session-item-meta">${escapeHtml(TYPE_BADGE[s.type] ?? s.type)} · ${s.focusMinutes}분 · ${escapeHtml(s.goal)}</p>
    </button>
  `).join('');
}

// ---------- 오답노트 / 복습 ----------
function reviewItemHtml(note, status, showReviewButton) {
  return `
    <div class="review-item" data-id="${note.id}">
      <div class="review-item-head">
        <span class="review-badge ${status === '예정' ? 'due' : ''}">${status === '예정' ? '복습 예정' : '복습 완료'}</span>
        <span class="review-meta">${escapeHtml(note.subject)}</span>
      </div>
      <p class="review-question">${escapeHtml(note.question)}</p>
      <p class="review-meta">정답: ${escapeHtml(note.answer)}${note.explanation ? ` · ${escapeHtml(note.explanation)}` : ''}</p>
      <p class="review-meta">틀린 날짜 ${note.wrongDate} · 복습 예정일 ${note.reviewDate}</p>
      ${showReviewButton && status === '예정' ? `<button type="button" class="btn btn-ghost btn-small btn-mark-reviewed" data-id="${note.id}">복습 완료로 표시</button>` : ''}
    </div>
  `;
}

export function renderReviewToday(items) {
  if (items.length === 0) {
    els.reviewTodayList.innerHTML = '<p class="empty-hint">오늘 복습할 항목이 없어요.</p>';
    return;
  }
  els.reviewTodayList.innerHTML = items.map(({ note, status }) => reviewItemHtml(note, status, true)).join('');
}

export function renderWrongNotes(items) {
  if (items.length === 0) {
    els.wrongnoteList.innerHTML = '<p class="empty-hint">아직 오답노트가 비어 있어요.</p>';
    return;
  }
  els.wrongnoteList.innerHTML = items.map(({ note, status }) => reviewItemHtml(note, status, true)).join('');
}

// ---------- 회고 목록 ----------
export function renderRetroList(list) {
  if (list.length === 0) {
    els.retroList.innerHTML = '<p class="empty-hint">세션을 마치면 회고가 이곳에 쌓여요.</p>';
    return;
  }
  els.retroList.innerHTML = list.slice(0, 10).map((r) => `
    <div class="retro-item">
      <p class="retro-item-title">${r.sessionTitle ? escapeHtml(r.sessionTitle) : '자유 학습'} · ${r.createdAt.slice(0, 10)}</p>
      <p class="retro-item-line">📝 ${escapeHtml(r.ai.sessionSummary)}</p>
      <p class="retro-item-line">⚠️ ${escapeHtml(r.ai.weakPoint)}</p>
      <p class="retro-item-line">➡️ ${escapeHtml(r.ai.nextAction)}</p>
      <p class="retro-item-line">💬 ${escapeHtml(r.ai.encouragement)}</p>
    </div>
  `).join('');
}

// ---------- AI 집중 분석 ----------
export function renderPatternText(text) {
  els.patternText.textContent = text;
}

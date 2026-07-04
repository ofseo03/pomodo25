// store.js — localStorage 기반 상태 저장소 (통계, 산, 스티커, 설정)
const PREFIX = 'focuspeak:';

const KEYS = {
  settings: `${PREFIX}settings`,
  stats: `${PREFIX}stats`,
  mountain: `${PREFIX}mountain`,
  stickers: `${PREFIX}stickers`,
  theme: `${PREFIX}theme`,
  coach: `${PREFIX}coach`,
  retrospectives: `${PREFIX}retrospectives`,
  reviewNotes: `${PREFIX}reviewNotes`,
};

// sessionLog에 남기는 항목 수 상한 (무한정 커지는 것을 방지)
const SESSION_LOG_LIMIT = 300;

export const DEFAULT_SETTINGS = {
  focusMin: 25,
  shortBreakMin: 5,
  longBreakMin: 15,
  apiKey: '',
};

const DEFAULT_STATS = {
  byDate: {},          // { 'YYYY-MM-DD': { completed: number, minutes: number } }
  totalCompleted: 0,
  streakCount: 0,
  lastStudyDate: null, // 'YYYY-MM-DD'
  focusSinceLongBreak: 0, // 4회마다 긴 휴식 판단용 카운터
  sessionLog: [],      // AI 집중 분석용: 완료/중도포기 이벤트 로그 (최근 SESSION_LOG_LIMIT개)
};

const DEFAULT_MOUNTAIN = {
  seasonIndex: 0,
  altitudeM: 0,
};

function readJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return structuredClone(fallback);
    return { ...structuredClone(fallback), ...JSON.parse(raw) };
  } catch {
    return structuredClone(fallback);
  }
}

function writeJSON(key, value) {
  localStorage.setItem(key, JSON.stringify(value));
}

export function todayKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

// ---------- 설정 ----------
export function getSettings() {
  return readJSON(KEYS.settings, DEFAULT_SETTINGS);
}

export function saveSettings(partial) {
  const current = getSettings();
  const next = { ...current, ...partial };
  writeJSON(KEYS.settings, next);
  return next;
}

// ---------- 테마 ----------
export function getTheme() {
  return localStorage.getItem(KEYS.theme); // 'light' | 'dark' | null(=시스템)
}

export function saveTheme(theme) {
  if (theme === null) {
    localStorage.removeItem(KEYS.theme);
  } else {
    localStorage.setItem(KEYS.theme, theme);
  }
}

// ---------- 통계 ----------
export function getStats() {
  return readJSON(KEYS.stats, DEFAULT_STATS);
}

function saveStats(stats) {
  writeJSON(KEYS.stats, stats);
}

function isYesterday(dateKeyStr, refDate) {
  const y = new Date(refDate);
  y.setDate(y.getDate() - 1);
  return dateKeyStr === todayKey(y);
}

function pushSessionLog(stats, entry) {
  stats.sessionLog.push(entry);
  if (stats.sessionLog.length > SESSION_LOG_LIMIT) {
    stats.sessionLog = stats.sessionLog.slice(-SESSION_LOG_LIMIT);
  }
}

// 집중 세션 1회 완료 기록. meta: { subject, type } (AI 코치 미션 선택 시에만 채워짐)
export function recordFocusCompletion(minutes, meta = {}, now = new Date()) {
  const stats = getStats();
  const key = todayKey(now);

  const day = stats.byDate[key] ?? { completed: 0, minutes: 0 };
  day.completed += 1;
  day.minutes += minutes;
  stats.byDate[key] = day;

  stats.totalCompleted += 1;
  stats.focusSinceLongBreak += 1;

  if (stats.lastStudyDate !== key) {
    if (stats.lastStudyDate && isYesterday(stats.lastStudyDate, now)) {
      stats.streakCount += 1;
    } else {
      stats.streakCount = 1;
    }
    stats.lastStudyDate = key;
  }

  pushSessionLog(stats, {
    date: key,
    hour: now.getHours(),
    subject: meta.subject || '일반',
    type: meta.type || null,
    outcome: 'completed',
  });

  saveStats(stats);
  return stats;
}

// 집중 세션 중도 포기(리셋/건너뛰기) 기록. AI 집중 패턴 분석에서 사용한다.
export function recordAbandonedFocus(meta = {}, now = new Date()) {
  const stats = getStats();
  pushSessionLog(stats, {
    date: todayKey(now),
    hour: now.getHours(),
    subject: meta.subject || '일반',
    type: meta.type || null,
    outcome: 'abandoned',
  });
  saveStats(stats);
  return stats;
}

// 4회 집중마다 긴 휴식이 필요한지 확인 후 카운터 리셋
export function consumeLongBreakCycle() {
  const stats = getStats();
  const needsLongBreak = stats.focusSinceLongBreak > 0 && stats.focusSinceLongBreak % 4 === 0;
  return needsLongBreak;
}

export function resetLongBreakCounter() {
  const stats = getStats();
  stats.focusSinceLongBreak = 0;
  saveStats(stats);
}

export function getLast7Days(now = new Date()) {
  const stats = getStats();
  const days = [];
  for (let i = 6; i >= 0; i -= 1) {
    const d = new Date(now);
    d.setDate(d.getDate() - i);
    const key = todayKey(d);
    days.push({
      key,
      label: `${d.getMonth() + 1}/${d.getDate()}`,
      completed: stats.byDate[key]?.completed ?? 0,
    });
  }
  return days;
}

// ---------- 산 ----------
export const MOUNTAINS = [
  { id: 'gwanak', name: '관악산', heightM: 632 },
  { id: 'seorak', name: '설악산', heightM: 1708 },
  { id: 'halla', name: '한라산', heightM: 1947 },
  { id: 'baekdu', name: '백두산', heightM: 2744 },
  { id: 'fuji', name: '후지산', heightM: 3776 },
  { id: 'everest', name: '에베레스트', heightM: 8849 },
];

export function getMountainState() {
  return readJSON(KEYS.mountain, DEFAULT_MOUNTAIN);
}

function saveMountainState(state) {
  writeJSON(KEYS.mountain, state);
}

// 100m씩 고도 상승. 정상 도달 시 다음 산으로 전환하고 summit 정보를 반환한다.
// 명세가 산 정상 초과분(오버플로우) 처리를 규정하지 않아, 가장 단순한 해석으로
// 오버플로우 고도는 이월하지 않고 다음 산은 0m부터 시작한다.
export function climb100m() {
  const state = getMountainState();
  const current = MOUNTAINS[state.seasonIndex];
  if (!current) {
    return { state, summited: null };
  }

  state.altitudeM += 100;

  let summited = null;
  if (state.altitudeM >= current.heightM) {
    state.altitudeM = current.heightM;
    summited = current;
    const isLastMountain = state.seasonIndex >= MOUNTAINS.length - 1;
    if (!isLastMountain) {
      state.seasonIndex += 1;
      state.altitudeM = 0;
    }
  }

  saveMountainState(state);
  return { state, summited };
}

// ---------- 스티커 ----------
export function getStickers() {
  return readJSON(KEYS.stickers, { earned: [] }).earned;
}

function saveStickers(list) {
  writeJSON(KEYS.stickers, { earned: list });
}

export function hasSticker(id) {
  return getStickers().some((s) => s.id === id);
}

export function addSticker(sticker) {
  const list = getStickers();
  if (list.some((s) => s.id === sticker.id)) return list;
  list.push({ ...sticker, earnedAt: new Date().toISOString() });
  saveStickers(list);
  return list;
}

// ---------- AI 학습 코치: 오늘의 계획 ----------
const DEFAULT_COACH = {
  plan: null,              // { date, goal, subject, summary, sessions: [...] }
  selectedSessionIndex: null,
};

export function getCoachState() {
  return readJSON(KEYS.coach, DEFAULT_COACH);
}

export function saveCoachState(state) {
  writeJSON(KEYS.coach, state);
  return state;
}

// ---------- AI 학습 코치: 세션 회고 ----------
export function getRetrospectives() {
  return readJSON(KEYS.retrospectives, { items: [] }).items;
}

export function addRetrospective(entry) {
  const list = getRetrospectives();
  const withId = { id: `retro-${Date.now()}`, createdAt: new Date().toISOString(), ...entry };
  list.unshift(withId);
  writeJSON(KEYS.retrospectives, { items: list });
  return withId;
}

// ---------- 오답노트 / 복습 ----------
export function getReviewNotes() {
  return readJSON(KEYS.reviewNotes, { items: [] }).items;
}

export function saveReviewNotes(items) {
  writeJSON(KEYS.reviewNotes, { items });
  return items;
}

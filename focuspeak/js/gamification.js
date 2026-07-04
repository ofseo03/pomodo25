// gamification.js — 등산 진행도 계산과 스티커 지급 규칙
import {
  MOUNTAINS,
  climb100m,
  getStats,
  todayKey,
  getStickers,
  hasSticker,
  addSticker,
  getMountainState,
} from './store.js';
import { generateSummitMessage, generateStickerConcept } from './ai.js';

// 스티커 도감에 표시할 전체 슬롯 정의 (지급 조건 명세 3.4 그대로)
export const STICKER_DEFS = [
  ...MOUNTAINS.map((m) => ({ id: `summit-${m.id}`, label: `${m.name} 정상 등정` })),
  { id: 'streak-3', label: '연속 3일 공부' },
  { id: 'streak-7', label: '연속 7일 공부' },
  { id: 'streak-14', label: '연속 14일 공부' },
  { id: 'streak-30', label: '연속 30일 공부' },
  { id: 'daily-8', label: '하루 8뽀모 달성' },
  { id: 'total-50', label: '누적 50뽀모 달성' },
  { id: 'total-100', label: '누적 100뽀모 달성' },
];

async function awardSticker(id, themeHint) {
  if (hasSticker(id)) return null;
  const concept = await generateStickerConcept(themeHint);
  const sticker = {
    id,
    name: concept.name,
    description: concept.description,
    emoji: concept.emoji,
    bgColor: concept.bgColor,
  };
  addSticker(sticker);
  return sticker;
}

async function checkThresholdStickers() {
  const stats = getStats();
  const newlyEarned = [];

  const streakTargets = [3, 7, 14, 30];
  for (const target of streakTargets) {
    if (stats.streakCount >= target) {
      const s = await awardSticker(`streak-${target}`, `연속 ${target}일 공부 달성 기념`);
      if (s) newlyEarned.push(s);
    }
  }

  const todayCompleted = stats.byDate[todayKey()]?.completed ?? 0;
  if (todayCompleted >= 8) {
    const s = await awardSticker('daily-8', '하루 8뽀모도로 달성 기념');
    if (s) newlyEarned.push(s);
  }

  const totalTargets = [50, 100];
  for (const target of totalTargets) {
    if (stats.totalCompleted >= target) {
      const s = await awardSticker(`total-${target}`, `누적 ${target}뽀모도로 달성 기념`);
      if (s) newlyEarned.push(s);
    }
  }

  return newlyEarned;
}

// 집중 세션 완료 1회 처리: 고도 상승 -> (정상 도달 시 축하 정보 생성) -> 기타 스티커 조건 확인
export async function onFocusSessionCompleted() {
  const { summited } = climb100m();

  let summit = null;
  if (summited) {
    const stats = getStats();
    const [message, sticker] = await Promise.all([
      generateSummitMessage({
        totalCompleted: stats.totalCompleted,
        streakCount: stats.streakCount,
        mountainName: summited.name,
      }),
      awardSticker(`summit-${summited.id}`, `${summited.name} 정상 등정 기념`),
    ]);
    summit = { mountain: summited, message, sticker };
  }

  const newStickers = await checkThresholdStickers();

  return { summit, newStickers };
}

export function getMountainViewData() {
  return getMountainState();
}

export function allEarnedStickers() {
  return getStickers();
}

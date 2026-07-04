// review.js — 오답노트와 망각곡선 기반 복습 일정
import { getReviewNotes, saveReviewNotes, todayKey } from './store.js';

// 명세 6번 규칙: 처음 틀림→다음날, 1회 복습 후→3일 뒤, 2회 복습 후→7일 뒤, 3회 이상→14일 뒤
const FORGETTING_CURVE_DAYS = [1, 3, 7, 14];

function addDays(date, days) {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
}

export function computeNextReviewDate(reviewCount, from = new Date()) {
  const days = FORGETTING_CURVE_DAYS[Math.min(reviewCount, FORGETTING_CURVE_DAYS.length - 1)];
  return todayKey(addDays(from, days));
}

export function getAllNotes() {
  return getReviewNotes();
}

export function getDueTodayNotes(now = new Date()) {
  const today = todayKey(now);
  return getReviewNotes().filter((n) => n.reviewDate <= today);
}

// 복습 상태는 별도 필드 대신 reviewDate와 오늘 날짜를 비교해 도출한다(가장 단순한 해석).
// reviewDate가 오늘 이전이거나 오늘이면 '예정'(복습 필요), 미래면 '완료'(다음 라운드 대기).
export function getStatus(note, now = new Date()) {
  return note.reviewDate <= todayKey(now) ? '예정' : '완료';
}

export function addWrongAnswer({ subject, question, answer, explanation }) {
  const notes = getReviewNotes();
  const note = {
    id: `review-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    subject: subject || '일반',
    question,
    answer,
    explanation: explanation || '',
    wrongDate: todayKey(),
    reviewDate: computeNextReviewDate(0),
    reviewCount: 0,
  };
  notes.unshift(note);
  saveReviewNotes(notes);
  return note;
}

export function markReviewed(id, now = new Date()) {
  const notes = getReviewNotes();
  const note = notes.find((n) => n.id === id);
  if (!note) return notes;
  note.reviewCount += 1;
  note.reviewDate = computeNextReviewDate(note.reviewCount, now);
  saveReviewNotes(notes);
  return notes;
}

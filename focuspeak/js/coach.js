// coach.js — AI 학습 계획, 세션 미션, 회고, 퀴즈, 집중 패턴 분석
import { getCoachState, saveCoachState, getStats, todayKey, addRetrospective, getRetrospectives } from './store.js';
import { generateStudyPlan, generateRetrospectiveSummary, generateQuiz, generatePatternInsight } from './ai.js';
import { showCustomModal, closeModal, escapeHtml } from './ui.js';
import { addWrongAnswer } from './review.js';

// ---------- 오늘의 학습 계획 ----------
// 계획은 "오늘의" 계획이므로 날짜가 바뀌면 만료된 것으로 취급한다(가장 단순한 해석).
export function getPlan() {
  const { plan } = getCoachState();
  if (!plan || plan.date !== todayKey()) return null;
  return plan;
}

export function getSelectedSessionIndex() {
  const { plan, selectedSessionIndex } = getCoachState();
  if (!plan || plan.date !== todayKey()) return null;
  return selectedSessionIndex;
}

export function getSelectedSession() {
  const plan = getPlan();
  const index = getSelectedSessionIndex();
  if (!plan || index === null || !plan.sessions[index]) return null;
  return plan.sessions[index];
}

// 타이머가 집중 완료/포기를 기록할 때 함께 남길 메타 정보
export function getCurrentSessionMeta() {
  const plan = getPlan();
  const session = getSelectedSession();
  if (!plan || !session) return null;
  return { subject: plan.subject, type: session.type };
}

export async function generatePlan({ goal, subject, availableMinutes, difficulty, style, focusMin }) {
  const result = await generateStudyPlan({ goal, subject, availableMinutes, difficulty, style, focusMin });
  const plan = {
    date: todayKey(),
    goal,
    subject,
    summary: result.summary,
    sessions: result.sessions.map((s) => ({ ...s, completed: false })),
  };
  saveCoachState({ plan, selectedSessionIndex: null });
  return plan;
}

export function selectSession(index) {
  const plan = getPlan();
  if (!plan) return;
  saveCoachState({ plan, selectedSessionIndex: index });
}

// 선택된 세션을 완료 처리하고, 남은 세션 중 다음 미완료 세션을 자동으로 이어서 선택한다.
export function completeSelectedSession() {
  const plan = getPlan();
  const index = getSelectedSessionIndex();
  if (!plan || index === null || !plan.sessions[index]) return;

  plan.sessions[index].completed = true;
  const nextIndex = plan.sessions.findIndex((s, i) => i !== index && !s.completed);
  saveCoachState({ plan, selectedSessionIndex: nextIndex === -1 ? null : nextIndex });
}

// ---------- 세션 회고 ----------
export async function generateRetrospective({ sessionTitle, studied, difficulty, keywords, focusScore }) {
  const ai = await generateRetrospectiveSummary({ sessionTitle, studied, difficulty, keywords, focusScore });
  return addRetrospective({ sessionTitle: sessionTitle || null, studied, difficulty, keywords, focusScore, ai });
}

export function listRetrospectives() {
  return getRetrospectives();
}

// ---------- 퀴즈 ----------
export async function generateSessionQuiz({ content, subject }) {
  const { quiz } = await generateQuiz({ content, subject });
  return quiz;
}

// ---------- AI 집중 패턴 분석 ----------
const TIME_BUCKETS = [
  { key: 'dawn', label: '새벽(0~6시)', from: 0, to: 6 },
  { key: 'morning', label: '오전(6~12시)', from: 6, to: 12 },
  { key: 'afternoon', label: '오후(12~18시)', from: 12, to: 18 },
  { key: 'evening', label: '저녁~밤(18~24시)', from: 18, to: 24 },
];

function bucketForHour(hour) {
  return TIME_BUCKETS.find((b) => hour >= b.from && hour < b.to) ?? TIME_BUCKETS[0];
}

function computeFacts() {
  const { sessionLog } = getStats();
  const completed = sessionLog.filter((e) => e.outcome === 'completed');
  const abandoned = sessionLog.filter((e) => e.outcome === 'abandoned');

  const bucketCounts = new Map();
  completed.forEach((e) => {
    const key = bucketForHour(e.hour).key;
    bucketCounts.set(key, (bucketCounts.get(key) ?? 0) + 1);
  });
  let bestBucket = null;
  bucketCounts.forEach((count, key) => {
    if (!bestBucket || count > bestBucket.count) bestBucket = { key, count };
  });
  const bestTimeLabel = bestBucket
    ? TIME_BUCKETS.find((b) => b.key === bestBucket.key).label
    : '아직 알 수 없음';

  const subjectCounts = new Map();
  completed.forEach((e) => {
    subjectCounts.set(e.subject, (subjectCounts.get(e.subject) ?? 0) + 1);
  });
  let topSubjectEntry = null;
  subjectCounts.forEach((count, subject) => {
    if (!topSubjectEntry || count > topSubjectEntry.count) topSubjectEntry = { subject, count };
  });
  const topSubject = topSubjectEntry ? topSubjectEntry.subject : '기록 없음';

  const totalCompleted = completed.length;
  const totalAbandoned = abandoned.length;
  const totalAttempts = totalCompleted + totalAbandoned;
  const abandonRatePercent = totalAttempts > 0 ? Math.round((totalAbandoned / totalAttempts) * 100) : 0;

  return {
    bestTimeLabel,
    topSubject,
    totalCompleted,
    totalAbandoned,
    abandonRatePercent,
    hasEnoughData: totalAttempts >= 3,
  };
}

export async function analyzeFocusPatterns() {
  const facts = computeFacts();
  if (!facts.hasEnoughData) {
    return {
      facts,
      insightText: '아직 데이터가 충분하지 않아요. 뽀모도로를 몇 번 더 완료하면 AI가 집중 패턴을 분석해드릴게요.',
    };
  }
  const insightText = await generatePatternInsight(facts);
  return { facts, insightText };
}

// ---------- 세션 종료 후: 회고 → 퀴즈 → 오답노트 모달 흐름 ----------
// 한 번에 하나만 열리는 모달이므로 지역 변수로 단계 간 상태를 들고 다닌다.
function normalize(str) {
  return String(str ?? '').trim().toLowerCase().replace(/\s+/g, '');
}

function renderQuizStep(quiz, subject, onDone) {
  const questionsHtml = quiz.map((q, i) => {
    if (q.type === 'multiple') {
      const options = (q.options ?? []).map((opt) => `
        <button type="button" class="quiz-option" data-qindex="${i}" data-value="${escapeHtml(opt)}">${escapeHtml(opt)}</button>
      `).join('');
      return `
        <div class="quiz-item" data-qindex="${i}">
          <p class="quiz-question">${i + 1}. ${escapeHtml(q.question)}</p>
          <div class="quiz-options">${options}</div>
          <p class="quiz-explanation hidden" data-explanation="${i}">${escapeHtml(q.explanation ?? '')}</p>
        </div>`;
    }
    if (q.type === 'ox') {
      return `
        <div class="quiz-item" data-qindex="${i}">
          <p class="quiz-question">${i + 1}. ${escapeHtml(q.question)}</p>
          <div class="quiz-options">
            <button type="button" class="quiz-option" data-qindex="${i}" data-value="O">O</button>
            <button type="button" class="quiz-option" data-qindex="${i}" data-value="X">X</button>
          </div>
          <p class="quiz-explanation hidden" data-explanation="${i}">${escapeHtml(q.explanation ?? '')}</p>
        </div>`;
    }
    return `
      <div class="quiz-item" data-qindex="${i}">
        <p class="quiz-question">${i + 1}. ${escapeHtml(q.question)}</p>
        <div class="quiz-short-row">
          <input type="text" data-short-input="${i}" placeholder="답을 입력하세요" />
          <button type="button" class="btn btn-secondary btn-small" data-short-submit="${i}">확인</button>
        </div>
        <p class="quiz-explanation hidden" data-explanation="${i}">${escapeHtml(q.explanation ?? '')}</p>
      </div>`;
  }).join('');

  showCustomModal(`
    <h2 class="modal-title">🧩 확인 퀴즈</h2>
    <div id="quiz-container">${questionsHtml}</div>
    <div class="modal-actions">
      <button type="button" class="btn btn-primary" id="btn-finish-quiz">완료</button>
    </div>
  `);

  const container = document.getElementById('quiz-container');

  function gradeAndReveal(qIndex, given, correctAnswer, isCorrect) {
    const explanationEl = container.querySelector(`[data-explanation="${qIndex}"]`);
    explanationEl?.classList.remove('hidden');
    // 정답이 없는(자유 서술형) 문제는 채점하지 않고 오답노트에도 남기지 않는다.
    if (!isCorrect && quiz[qIndex].answer) {
      addWrongAnswer({
        subject,
        question: quiz[qIndex].question,
        answer: correctAnswer,
        explanation: quiz[qIndex].explanation ?? '',
      });
    }
  }

  container.querySelectorAll('.quiz-option').forEach((btn) => {
    btn.addEventListener('click', () => {
      const qIndex = Number(btn.dataset.qindex);
      const q = quiz[qIndex];
      const isCorrect = normalize(btn.dataset.value) === normalize(q.answer);
      const optionButtons = container.querySelectorAll(`.quiz-option[data-qindex="${qIndex}"]`);
      optionButtons.forEach((opt) => {
        opt.disabled = true;
        if (normalize(opt.dataset.value) === normalize(q.answer)) opt.classList.add('correct');
        else if (opt === btn) opt.classList.add('incorrect');
      });
      gradeAndReveal(qIndex, btn.dataset.value, q.answer, isCorrect);
    });
  });

  container.querySelectorAll('[data-short-submit]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const qIndex = Number(btn.dataset.shortSubmit);
      const q = quiz[qIndex];
      const hasAnswer = Boolean(q.answer && q.answer.trim());
      const input = container.querySelector(`[data-short-input="${qIndex}"]`);
      const isCorrect = hasAnswer ? normalize(input.value) === normalize(q.answer) : true;
      input.disabled = true;
      btn.disabled = true;
      if (hasAnswer) input.classList.add('quiz-option', isCorrect ? 'correct' : 'incorrect');
      gradeAndReveal(qIndex, input.value, q.answer || '(자유 답변)', isCorrect);
    });
  });

  document.getElementById('btn-finish-quiz').addEventListener('click', () => {
    closeModal();
    onDone?.();
  });
}

function renderRetroResultStep(entry, subject, onDone) {
  showCustomModal(`
    <h2 class="modal-title">✨ AI 회고 요약</h2>
    <p class="retro-item-line">📝 ${escapeHtml(entry.ai.sessionSummary)}</p>
    <p class="retro-item-line">⚠️ ${escapeHtml(entry.ai.weakPoint)}</p>
    <p class="retro-item-line">➡️ ${escapeHtml(entry.ai.nextAction)}</p>
    <p class="retro-item-line">💬 ${escapeHtml(entry.ai.encouragement)}</p>
    <div class="modal-actions">
      <button type="button" class="btn btn-ghost" id="btn-close-retro">닫기</button>
      <button type="button" class="btn btn-primary" id="btn-make-quiz">AI 퀴즈 만들기</button>
    </div>
  `);

  document.getElementById('btn-close-retro').addEventListener('click', () => {
    closeModal();
    onDone?.();
  });

  document.getElementById('btn-make-quiz').addEventListener('click', async (e) => {
    e.target.disabled = true;
    e.target.textContent = '만드는 중...';
    const quiz = await generateSessionQuiz({ content: entry.studied, subject });
    renderQuizStep(quiz, subject, onDone);
  });
}

// 세션 완료 직후 호출: 회고 입력 → AI 요약 → (선택) 퀴즈 → 오답노트까지 이어지는 모달 흐름을 연다.
export function openRetroFlow({ sessionTitle, subject }, onDone) {
  let selectedScore = null;

  showCustomModal(`
    <h2 class="modal-title">🌿 세션 회고</h2>
    <p class="modal-body">${sessionTitle ? escapeHtml(sessionTitle) : '이번 세션'}, 짧게 기록하면 AI가 요약과 다음 계획을 만들어줘요.</p>
    <label class="field-label" for="retro-studied">오늘 공부한 내용</label>
    <textarea id="retro-studied" rows="2"></textarea>
    <label class="field-label" for="retro-difficulty">어려웠던 점</label>
    <textarea id="retro-difficulty" rows="2"></textarea>
    <label class="field-label" for="retro-keywords">기억해야 할 키워드</label>
    <input id="retro-keywords" type="text" placeholder="쉼표로 구분" />
    <label class="field-label">집중도 점수</label>
    <div class="score-row" id="retro-score-row">
      ${[1, 2, 3, 4, 5].map((n) => `<button type="button" class="score-btn" data-score="${n}">${n}</button>`).join('')}
    </div>
    <div class="modal-actions">
      <button type="button" class="btn btn-ghost" id="btn-skip-retro">건너뛰기</button>
      <button type="button" class="btn btn-primary" id="btn-gen-retro">AI 회고 생성</button>
    </div>
  `);

  document.querySelectorAll('#retro-score-row .score-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      selectedScore = Number(btn.dataset.score);
      document.querySelectorAll('#retro-score-row .score-btn').forEach((b) => b.classList.toggle('selected', b === btn));
    });
  });

  document.getElementById('btn-skip-retro').addEventListener('click', () => {
    closeModal();
    onDone?.();
  });

  document.getElementById('btn-gen-retro').addEventListener('click', async (e) => {
    e.target.disabled = true;
    e.target.textContent = '생성 중...';
    const studied = document.getElementById('retro-studied').value;
    const difficulty = document.getElementById('retro-difficulty').value;
    const keywords = document.getElementById('retro-keywords').value;
    const entry = await generateRetrospective({ sessionTitle, studied, difficulty, keywords, focusScore: selectedScore });
    renderRetroResultStep(entry, subject, onDone);
  });
}

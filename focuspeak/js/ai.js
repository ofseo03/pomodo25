// ai.js — Gemini API 연동 + 오프라인 fallback
import { getSettings } from './store.js';

const MODEL = 'gemini-3.1-flash-lite';
const ENDPOINT = (key) =>
  `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent?key=${encodeURIComponent(key)}`;
const TIMEOUT_MS = 8000;

const FALLBACK_MESSAGES = [
  '오늘도 한 걸음 더 올랐어요. 그 꾸준함이 곧 정상을 만듭니다!',
  '집중한 시간이 쌓여 산이 되었어요. 다음 봉우리도 당신 것입니다.',
  '멈추지 않는 습관이 최고의 무기예요. 벌써 여기까지 왔잖아요!',
  '오늘의 노력이 내일의 여유를 만들어요. 정말 잘하고 있어요.',
  '작은 뽀모도로가 모여 큰 산을 넘었습니다. 자랑스러워해도 좋아요.',
  '집중력도 근육처럼 단련돼요. 오늘도 한 세트 완성했네요!',
  '흔들림 없이 여기까지 온 당신, 다음 산도 문제없어요.',
  '공부의 리듬을 찾은 것 같아요. 이 페이스 그대로 가봐요!',
  '정상에서 보는 풍경은 노력한 사람만 볼 수 있어요. 축하해요!',
  '오늘의 집중이 내일의 자신감이 됩니다. 계속 나아가요!',
];

const FALLBACK_STICKERS = [
  { name: '새벽 등반가', description: '이른 시간부터 집중을 시작한 당신에게', emoji: '🌄', bgColor: '#7fb4a2' },
  { name: '고요한 산장', description: '흔들림 없는 몰입의 상징', emoji: '🏕️', bgColor: '#8fa8d9' },
  { name: '집중의 나침반', description: '방향을 잃지 않는 학습자', emoji: '🧭', bgColor: '#d9b98f' },
  { name: '끈기의 발자국', description: '꾸준함이 만든 흔적', emoji: '🥾', bgColor: '#a2b47f' },
  { name: '별빛 공부생', description: '밤에도 빛나는 집중력', emoji: '✨', bgColor: '#7f9ad9' },
  { name: '차분한 산바람', description: '침착하게 나아가는 힘', emoji: '🍃', bgColor: '#7fc4b0' },
  { name: '정상의 첫걸음', description: '도전을 시작한 용기', emoji: '🚩', bgColor: '#d98f7f' },
  { name: '두 번째 심장', description: '지치지 않는 집중 체력', emoji: '💚', bgColor: '#7fb4a2' },
  { name: '맑은 정신', description: '흐트러짐 없는 하루', emoji: '🌤️', bgColor: '#8fa8d9' },
  { name: '작은 승리', description: '오늘도 하나 해냈어요', emoji: '🏆', bgColor: '#d9c37f' },
];

function pickRandom(pool) {
  return pool[Math.floor(Math.random() * pool.length)];
}

async function fetchWithTimeout(url, options) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timeoutId);
  }
}

function stripCodeFence(text) {
  return text
    .trim()
    .replace(/^```(?:json)?/i, '')
    .replace(/```$/, '')
    .trim();
}

async function callGemini(apiKey, prompt) {
  const res = await fetchWithTimeout(ENDPOINT(apiKey), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
    }),
  });
  if (!res.ok) throw new Error(`Gemini API error: ${res.status}`);
  const data = await res.json();
  const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) throw new Error('Gemini API: empty response');
  return text;
}

// 정상 등정 축하 메시지 (2문장 이내, 한국어)
export async function generateSummitMessage({ totalCompleted, streakCount, mountainName }) {
  const { apiKey } = getSettings();
  if (!apiKey) return pickRandom(FALLBACK_MESSAGES);

  const prompt = `당신은 공부 동기부여 코치입니다. 다음 학생이 방금 "${mountainName}" 정상에 등정했습니다.
누적 완료 뽀모도로: ${totalCompleted}회, 연속 공부일: ${streakCount}일.
이 학생을 위한 개인화된 한국어 격려 메시지를 2문장 이내로 작성하세요. 이모지나 설명 없이 메시지 본문만 출력하세요.`;

  try {
    const text = await callGemini(apiKey, prompt);
    return text.trim();
  } catch {
    return pickRandom(FALLBACK_MESSAGES);
  }
}

// 스티커 콘셉트: { name, description, emoji, bgColor }
export async function generateStickerConcept(themeHint) {
  const { apiKey } = getSettings();
  if (!apiKey) return pickRandom(FALLBACK_STICKERS);

  const prompt = `공부 동기부여 앱의 수집형 스티커 배지를 하나 디자인하세요.
테마: ${themeHint}.
반드시 아래 형식의 JSON만 출력하세요. 다른 텍스트나 마크다운 코드펜스 없이 순수 JSON만 출력해야 합니다.
{"name": "스티커 이름(한국어, 10자 이내)", "description": "한 줄 설명(20자 이내)", "emoji": "이모지 1개", "bgColor": "#RRGGBB 형식의 저채도 배경색"}`;

  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const raw = await callGemini(apiKey, prompt);
      const cleaned = stripCodeFence(raw);
      const parsed = JSON.parse(cleaned);
      if (parsed.name && parsed.emoji) return parsed;
    } catch {
      // 파싱 실패 시 1회 재시도, 그 다음엔 fallback
    }
  }
  return pickRandom(FALLBACK_STICKERS);
}

// JSON 응답이 필요한 프롬프트 공용 헬퍼: 파싱 실패 시 1회 재시도 후 null 반환
async function callGeminiForJSON(apiKey, prompt, isValid) {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const raw = await callGemini(apiKey, prompt);
      const parsed = JSON.parse(stripCodeFence(raw));
      if (isValid(parsed)) return parsed;
    } catch {
      // 파싱 실패 시 재시도
    }
  }
  return null;
}

const TYPE_LABEL = {
  concept: '개념',
  practice: '문제풀이',
  memorize: '암기',
  review: '오답정리',
  mixed: '혼합',
};

// 오늘의 뽀모도로 학습 계획 로컬 fallback: AI 없이도 입력값 기반으로 합리적인 계획을 만든다.
function buildFallbackPlan({ subject, availableMinutes, style, focusMin }) {
  const unit = Math.max(15, Math.min(50, focusMin || 25));
  const sessionCount = Math.max(1, Math.min(4, Math.round((availableMinutes || unit) / unit)));
  const cycle = style === 'mixed' ? ['concept', 'practice', 'memorize', 'review'] : [style];
  const subj = subject || '오늘의 공부';

  const TEMPLATES = {
    concept: { title: `${subj} 핵심 개념 정리`, goal: '핵심 개념과 용어를 정리한다', checkpoint: '끝나면 핵심 키워드 3개를 적어보세요' },
    practice: { title: `${subj} 문제풀이`, goal: '기본 문제를 풀어본다', checkpoint: '틀린 문제 번호를 따로 적어두세요' },
    memorize: { title: `${subj} 암기 집중`, goal: '중요한 내용을 반복해서 암기한다', checkpoint: '눈을 감고 방금 외운 내용을 말해보세요' },
    review: { title: `${subj} 오답 정리`, goal: '틀렸던 문제를 다시 점검한다', checkpoint: '틀린 이유를 한 문장으로 적어보세요' },
  };

  const sessions = Array.from({ length: sessionCount }, (_, i) => {
    const type = cycle[i % cycle.length];
    const t = TEMPLATES[type] ?? TEMPLATES.concept;
    return { title: t.title, type, focusMinutes: unit, goal: t.goal, checkpoint: t.checkpoint };
  });

  return {
    summary: `오늘은 ${subj}을(를) ${TYPE_LABEL[style] ?? '균형 있게'} 방식으로 ${sessionCount}세션 공부하는 계획입니다.`,
    sessions,
  };
}

function isValidPlan(plan) {
  return plan && typeof plan.summary === 'string' && Array.isArray(plan.sessions) && plan.sessions.length > 0
    && plan.sessions.every((s) => s.title && s.type && s.focusMinutes && s.goal);
}

// 오늘의 뽀모도로 학습 계획 생성
export async function generateStudyPlan({ goal, subject, availableMinutes, difficulty, style, focusMin }) {
  const { apiKey } = getSettings();
  const fallback = buildFallbackPlan({ subject, availableMinutes, style, focusMin });
  if (!apiKey) return fallback;

  const difficultyLabel = { easy: '쉬움', normal: '보통', hard: '어려움' }[difficulty] ?? '보통';
  const prompt = `당신은 학생의 학습 코치입니다. 아래 정보를 바탕으로 오늘의 뽀모도로 학습 계획을 세우세요.
학습 목표: ${goal || '미정'}
과목/주제: ${subject || '미정'}
오늘 가능한 시간: ${availableMinutes || 50}분
현재 난이도: ${difficultyLabel}
원하는 학습 방식: ${TYPE_LABEL[style] ?? '혼합'}

반드시 아래 형식의 JSON만 출력하세요. 마크다운 코드펜스나 다른 텍스트 없이 순수 JSON만 출력해야 합니다.
{"summary": "오늘 계획 한 줄 요약", "sessions": [{"title": "세션 제목", "type": "concept|practice|memorize|review", "focusMinutes": 25, "goal": "세션 목표", "checkpoint": "끝나기 전 확인할 체크포인트"}]}
세션은 2~4개로 구성하고, focusMinutes 합이 가능한 시간에 가깝도록 하세요.`;

  const parsed = await callGeminiForJSON(apiKey, prompt, isValidPlan);
  return parsed ?? fallback;
}

const FALLBACK_NEXT_ACTIONS = [
  '다음 세션에서는 오늘 헷갈렸던 부분을 문제로 다시 풀어보세요.',
  '다음에는 오늘 정리한 키워드를 누군가에게 설명해보듯 말해보세요.',
  '다음 세션 시작 전에 오늘 내용을 1분만 훑어보고 시작해보세요.',
];

// 세션 회고 AI 요약: { sessionSummary, weakPoint, nextAction, encouragement }
export async function generateRetrospectiveSummary({ sessionTitle, studied, difficulty, keywords, focusScore }) {
  const { apiKey } = getSettings();
  const fallback = {
    sessionSummary: studied?.trim() ? studied.trim() : `${sessionTitle || '이번 세션'}을 마쳤습니다.`,
    weakPoint: difficulty?.trim() ? difficulty.trim() : '특별히 어려운 점을 기록하지 않았어요.',
    nextAction: pickRandom(FALLBACK_NEXT_ACTIONS),
    encouragement: pickRandom(FALLBACK_MESSAGES),
  };
  if (!apiKey) return fallback;

  const prompt = `당신은 학생의 학습 코치입니다. 학생이 방금 아래처럼 공부 세션을 마쳤습니다.
세션 제목: ${sessionTitle || '자유 학습'}
공부한 내용: ${studied || '(입력 없음)'}
어려웠던 점: ${difficulty || '(입력 없음)'}
기억할 키워드: ${keywords || '(입력 없음)'}
집중도 점수(1~5): ${focusScore ?? '(미입력)'}

반드시 아래 형식의 JSON만 출력하세요. 마크다운 코드펜스나 다른 텍스트 없이 순수 JSON만 출력해야 합니다.
{"sessionSummary": "이번 세션 요약 1문장", "weakPoint": "약점 1문장", "nextAction": "다음 세션에서 할 일 1문장", "encouragement": "격려 1문장"}`;

  const parsed = await callGeminiForJSON(
    apiKey,
    prompt,
    (p) => p && p.sessionSummary && p.weakPoint && p.nextAction && p.encouragement,
  );
  return parsed ?? fallback;
}

const FALLBACK_QUIZ = [
  {
    type: 'short',
    question: '이번 세션에서 배운 내용 중 가장 중요한 개념 하나를 적어보세요.',
    answer: '',
    explanation: '스스로 답을 적어보는 것만으로도 기억에 오래 남습니다.',
  },
  {
    type: 'ox',
    question: '복습 없이 하루가 지나면 기억은 급격히 줄어든다.',
    answer: 'O',
    explanation: '에빙하우스의 망각곡선에 따르면 학습 후 하루 만에 많은 정보를 잊게 됩니다. 그래서 복습이 중요해요.',
  },
  {
    type: 'multiple',
    question: '효과적인 복습 시점으로 가장 적절한 것은?',
    options: ['한 달 뒤 한 번에', '전혀 복습하지 않기', '간격을 두고 여러 번'],
    answer: '간격을 두고 여러 번',
    explanation: '간격 반복 학습(spaced repetition)이 장기 기억에 가장 효과적입니다.',
  },
];

function isValidQuiz(data) {
  return data && Array.isArray(data.quiz) && data.quiz.length > 0
    && data.quiz.every((q) => q.type && q.question && q.answer);
}

// 세션 내용 기반 미니 퀴즈 생성 (3~5문항)
export async function generateQuiz({ content, subject }) {
  const { apiKey } = getSettings();
  if (!apiKey || !content?.trim()) return { quiz: FALLBACK_QUIZ };

  const prompt = `당신은 학생의 학습 코치입니다. 학생이 아래 내용을 공부했습니다.
과목/주제: ${subject || '미정'}
공부한 내용: ${content}

이 내용을 바탕으로 확인 퀴즈 3~5개를 만드세요. 문제 유형은 "multiple"(객관식, options 배열 필수), "ox"(정답은 "O" 또는 "X"), "short"(단답형) 중에서 섞어 사용하세요.
반드시 아래 형식의 JSON만 출력하세요. 마크다운 코드펜스나 다른 텍스트 없이 순수 JSON만 출력해야 합니다.
{"quiz": [{"type": "multiple", "question": "...", "options": ["...", "...", "..."], "answer": "...", "explanation": "..."}]}`;

  const parsed = await callGeminiForJSON(apiKey, prompt, isValidQuiz);
  return parsed ?? { quiz: FALLBACK_QUIZ };
}

// AI 집중 패턴 인사이트: 로컬에서 계산된 사실(facts)을 자연스러운 한국어 문장으로 다듬는다.
export async function generatePatternInsight(facts) {
  const { apiKey } = getSettings();
  const fallbackText = `최근 기록을 보면 ${facts.bestTimeLabel}에 집중이 잘 되고, ${facts.topSubject} 공부를 가장 많이 했어요. `
    + `내일은 ${facts.topSubject !== '기록 없음' ? `${facts.topSubject}을(를) ` : ''}${facts.bestTimeLabel}에 배치해보고, `
    + '가장 집중이 잘 되는 시간대에는 문제풀이처럼 에너지가 필요한 공부를 해보세요.';
  if (!apiKey) return fallbackText;

  const prompt = `당신은 학생의 학습 코치입니다. 아래는 이 학생의 최근 공부 기록을 분석한 사실입니다.
가장 집중이 잘 된 시간대: ${facts.bestTimeLabel}
가장 많이 공부한 과목: ${facts.topSubject}
중도 포기(리셋/건너뛰기) 비율: ${facts.abandonRatePercent}%
완료한 뽀모도로 수: ${facts.totalCompleted}

이 사실을 바탕으로 학생에게 해줄 조언을 2~3문장의 자연스러운 한국어로 작성하세요. 내일 어떻게 공부하면 좋을지 구체적인 추천을 포함하세요. 다른 설명 없이 조언 본문만 출력하세요.`;

  try {
    const text = await callGemini(apiKey, prompt);
    return text.trim();
  } catch {
    return fallbackText;
  }
}

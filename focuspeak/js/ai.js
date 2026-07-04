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

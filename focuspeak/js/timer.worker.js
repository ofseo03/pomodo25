// timer.worker.js — 시간의 유일한 진실 공급원
let startedAt = null;      // Date.now() 시점
let durationMs = 0;        // 세션 전체 길이
let pausedElapsed = 0;     // 일시정지 누적 경과
let timeoutId = null;

self.onmessage = ({ data }) => {
  if (data.cmd === 'start') {
    durationMs = data.durationMs;
    startedAt = Date.now();
    pausedElapsed = 0;
    tick();
  } else if (data.cmd === 'pause') {
    if (startedAt !== null) {
      pausedElapsed += Date.now() - startedAt;
      startedAt = null;
    }
    if (timeoutId !== null) {
      clearTimeout(timeoutId);
      timeoutId = null;
    }
  } else if (data.cmd === 'resume') {
    startedAt = Date.now();
    tick();
  } else if (data.cmd === 'reset') {
    startedAt = null;
    pausedElapsed = 0;
    if (timeoutId !== null) {
      clearTimeout(timeoutId);
      timeoutId = null;
    }
  }
};

function tick() {
  if (startedAt === null) return;
  const elapsed = pausedElapsed + (Date.now() - startedAt); // 실시간 기준
  const remaining = Math.max(0, durationMs - elapsed);
  self.postMessage({ type: 'tick', remainingMs: remaining });
  if (remaining <= 0) {
    self.postMessage({ type: 'complete' });
    startedAt = null;
    pausedElapsed = 0;
    return;
  }
  timeoutId = setTimeout(tick, 200); // 틱이 밀려도 elapsed 계산이라 오차 없음
}

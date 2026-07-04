// timer.js — 타이머 컨트롤러: Web Worker와 통신하고 세션 사이클을 관리한다.
import {
  getSettings,
  getStats,
  recordFocusCompletion,
  recordAbandonedFocus,
  consumeLongBreakCycle,
  resetLongBreakCounter,
} from './store.js';

export const MODES = {
  FOCUS: 'focus',
  SHORT_BREAK: 'short',
  LONG_BREAK: 'long',
};

function minutesToMs(min) {
  return min * 60 * 1000;
}

export class TimerController {
  constructor(callbacks = {}) {
    this.callbacks = callbacks;
    this.worker = new Worker(new URL('./timer.worker.js', import.meta.url), { type: 'module' });
    this.worker.onmessage = (e) => this.handleWorkerMessage(e.data);

    this.mode = MODES.FOCUS;
    this.isRunning = false;
    this.isPaused = false;
    this.remainingMs = minutesToMs(getSettings().focusMin);
    this.durationMs = this.remainingMs;
  }

  getDurationForMode(mode) {
    const s = getSettings();
    if (mode === MODES.FOCUS) return minutesToMs(s.focusMin);
    if (mode === MODES.SHORT_BREAK) return minutesToMs(s.shortBreakMin);
    return minutesToMs(s.longBreakMin);
  }

  // 현재 4회 사이클 중 몇 번째 집중 세션인지 (1~4)
  getSessionInCycle() {
    const stats = getStats();
    return (stats.focusSinceLongBreak % 4) + 1;
  }

  start() {
    if (this.isRunning) return;
    this.durationMs = this.getDurationForMode(this.mode);
    this.remainingMs = this.durationMs;
    this.isRunning = true;
    this.isPaused = false;
    this.worker.postMessage({ cmd: 'start', durationMs: this.durationMs });
    this.callbacks.onStateChange?.(this.getState());
  }

  pause() {
    if (!this.isRunning || this.isPaused) return;
    this.isPaused = true;
    this.worker.postMessage({ cmd: 'pause' });
    this.callbacks.onStateChange?.(this.getState());
  }

  resume() {
    if (!this.isRunning || !this.isPaused) return;
    this.isPaused = false;
    this.worker.postMessage({ cmd: 'resume' });
    this.callbacks.onStateChange?.(this.getState());
  }

  // 리셋: 진행 중이던 세션은 미완료 처리된다.
  reset() {
    const wasActive = this.isRunning;
    this.worker.postMessage({ cmd: 'reset' });
    this.isRunning = false;
    this.isPaused = false;
    if (wasActive && this.mode === MODES.FOCUS) {
      recordAbandonedFocus(this.callbacks.getSessionMeta?.() ?? {});
    }
    this.durationMs = this.getDurationForMode(this.mode);
    this.remainingMs = this.durationMs;
    this.callbacks.onTick?.(this.remainingMs, this.durationMs, this.mode);
    this.callbacks.onStateChange?.(this.getState());
  }

  // 건너뛰기: 완료로 집계하지 않고 다음 모드로 즉시 전환한다.
  skip() {
    const wasActive = this.isRunning;
    this.worker.postMessage({ cmd: 'reset' });
    this.isRunning = false;
    this.isPaused = false;
    if (wasActive && this.mode === MODES.FOCUS) {
      recordAbandonedFocus(this.callbacks.getSessionMeta?.() ?? {});
    }
    this.advanceMode(false);
  }

  handleWorkerMessage(data) {
    if (data.type === 'tick') {
      this.remainingMs = data.remainingMs;
      this.callbacks.onTick?.(this.remainingMs, this.durationMs, this.mode);
    } else if (data.type === 'complete') {
      this.isRunning = false;
      this.isPaused = false;
      const completedMode = this.mode;
      if (completedMode === MODES.FOCUS) {
        const minutes = this.durationMs / 60000;
        recordFocusCompletion(minutes, this.callbacks.getSessionMeta?.() ?? {});
        this.callbacks.onFocusCompleted?.();
      }
      this.callbacks.onSessionComplete?.(completedMode);
      this.advanceMode(true);
    }
  }

  // wasCompleted: true면 완료로 인한 전환(사이클 카운터 반영), false면 건너뛰기
  advanceMode(wasCompleted) {
    if (this.mode === MODES.FOCUS) {
      const needsLongBreak = wasCompleted
        ? consumeLongBreakCycle()
        : (getStats().focusSinceLongBreak % 4) === 0 && getStats().focusSinceLongBreak > 0;
      if (needsLongBreak) {
        resetLongBreakCounter();
        this.mode = MODES.LONG_BREAK;
      } else {
        this.mode = MODES.SHORT_BREAK;
      }
    } else {
      this.mode = MODES.FOCUS;
    }
    this.durationMs = this.getDurationForMode(this.mode);
    this.remainingMs = this.durationMs;
    this.callbacks.onModeChange?.(this.mode);
    this.callbacks.onTick?.(this.remainingMs, this.durationMs, this.mode);
    this.callbacks.onStateChange?.(this.getState());
  }

  getState() {
    return {
      mode: this.mode,
      isRunning: this.isRunning,
      isPaused: this.isPaused,
      remainingMs: this.remainingMs,
      durationMs: this.durationMs,
    };
  }
}

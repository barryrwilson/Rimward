/** One timestamp per completed main scene render during active play. */
export function createFpsCounter(element) {
  let startMs = null;
  let frames = 0;

  function reset() {
    startMs = null;
    frames = 0;
    element.hidden = true;
  }

  function recordFrame(nowMs) {
    // The first completion starts the clock. Count only the intervals after it.
    if (startMs === null) {
      startMs = nowMs;
      return;
    }
    frames++;
    const elapsedMs = nowMs - startMs;
    if (elapsedMs < 500) return;

    element.textContent = Math.round(frames * 1000 / elapsedMs) + ' FPS';
    element.hidden = false;
    startMs = nowMs;
    frames = 0;
  }

  reset();
  return { reset, recordFrame };
}

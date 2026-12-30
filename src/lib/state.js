/* Shared mutable app state (single source of truth across modules). */
export const state = {
  view: "path",
  sub: null,
  settingsFrom: "path",
  track: null,
  step: "listen",
  audio: null,
  flat: [], segEls: [], wordEls: [], curSeg: -1, curWord: -1, loopSeg: -1,
  speedIdx: 0, speeds: [1, 1.25, 1.5, 0.75], lastSaveT: 0,
  stepInit: {}, lessonXP: 0,
  /* Pause & Try mode: pause before each student answer, hide upcoming text */
  tryMode: true, tryHandled: {}, trySeg: -1, lastTryT: 0, revealed: {}, segStart: [],
  pop: null,
};

// ===== 큰 원 찾기 게임 (SuRT 기반 운전 부하 과제) =====

const CONFIG = {
  // Google Apps Script 웹앱 배포 URL을 여기에 넣으세요 (예: https://script.google.com/macros/s/AKfycb.../exec)
  UPLOAD_URL: "https://script.google.com/macros/s/AKfycbxxG98btXngtybuUjcP87thslwj3Bj1B4FtBgD2fq3euzxYE8oxZLF2PX1fFrHl5o16/exec",
};

const GAME_DURATION_MS = 3 * 60 * 1000; // 3 minutes
const TRIAL_TIMEOUT_MS = 10 * 1000; // 10 seconds per trial
const GRID_TOTAL = 50; // 1 target + 49 distractors

// Adaptive staircase: target/distractor diameter ratio per level (easy -> hard).
// Hardest level keeps a clearly visible size gap (1.30) so the target never shrinks
// down to the same size as the distractors.
const RATIOS = [2.20, 2.08, 1.96, 1.85, 1.74, 1.64, 1.55, 1.46, 1.38, 1.30];
const START_LEVEL_INDEX = 0;

const SUMMARY_KEY = "surt_summaries_v1";
const TRIALS_KEY = "surt_trials_v1";

const $ = (id) => document.getElementById(id);

// Date#toISOString() always converts to UTC, which is 9 hours behind Korean local time.
// CSV timestamps should reflect the device's actual local clock, so format manually instead.
function formatLocalTimestamp(date) {
  const pad = (n, len = 2) => String(n).padStart(len, "0");
  const yyyy = date.getFullYear();
  const mm = pad(date.getMonth() + 1);
  const dd = pad(date.getDate());
  const hh = pad(date.getHours());
  const mi = pad(date.getMinutes());
  const ss = pad(date.getSeconds());
  const ms = pad(date.getMilliseconds(), 3);
  return `${yyyy}-${mm}-${dd} ${hh}:${mi}:${ss}.${ms}`;
}

let state = {};

function showScreen(id) {
  document.querySelectorAll(".screen").forEach((s) => s.classList.add("hidden"));
  $(id).classList.remove("hidden");
}

// ---------- Setup ----------

function validateAndStart() {
  const name = $("input-name").value.trim();
  const participantId = $("input-id").value.trim();
  if (!name || !participantId) {
    alert("이름과 회차번호를 모두 입력해주세요.");
    return;
  }
  state.name = name;
  state.participantId = participantId;
  startGame();
}

// ---------- Game ----------

function startGame() {
  state.sessionId = "S" + Date.now();
  state.trials = [];
  state.trialIndex = 0;
  state.correctCount = 0;
  state.incorrectCount = 0;
  state.timeoutCount = 0;
  state.levelIndex = START_LEVEL_INDEX;
  state.gameEnded = false;
  state.awaitingResponse = false;
  state.sessionStartISO = formatLocalTimestamp(new Date());

  $("time-left").textContent = "3:00";

  showScreen("screen-game");

  state.gameStartTime = performance.now();
  state.timerInterval = setInterval(tickTimer, 200);
  generateTrial();
}

function tickTimer() {
  const elapsed = performance.now() - state.gameStartTime;
  const remaining = Math.max(0, GAME_DURATION_MS - elapsed);
  const remSec = Math.ceil(remaining / 1000);
  const mm = Math.floor(remSec / 60);
  const ss = remSec % 60;
  $("time-left").textContent = `${mm}:${ss.toString().padStart(2, "0")}`;

  if (elapsed >= GAME_DURATION_MS && !state.gameEnded) {
    endGame();
  }
}

// Randomly scatter `count` non-overlapping circles (given diameters) inside a width x height area.
// Larger circles are placed first to keep packing reliable. Falls back to a best-effort
// position (ignoring overlap) if no free spot is found after enough attempts.
function scatterCircles(width, height, diameters) {
  const placed = [];
  const positions = new Array(diameters.length);
  const order = diameters.map((_, i) => i).sort((a, b) => diameters[b] - diameters[a]);
  const padding = 3;

  for (const i of order) {
    const r = diameters[i] / 2;
    let found = false;
    for (let attempt = 0; attempt < 400 && !found; attempt++) {
      const x = r + Math.random() * Math.max(0, width - 2 * r);
      const y = r + Math.random() * Math.max(0, height - 2 * r);
      let ok = true;
      for (const p of placed) {
        const dx = x - p.x;
        const dy = y - p.y;
        const minDist = r + p.r + padding;
        if (dx * dx + dy * dy < minDist * minDist) {
          ok = false;
          break;
        }
      }
      if (ok) {
        positions[i] = { x, y };
        placed.push({ x, y, r });
        found = true;
      }
    }
    if (!found) {
      const x = r + Math.random() * Math.max(0, width - 2 * r);
      const y = r + Math.random() * Math.max(0, height - 2 * r);
      positions[i] = { x, y };
      placed.push({ x, y, r });
    }
  }
  return positions;
}

function generateTrial() {
  const playArea = $("play-area");
  playArea.innerHTML = "";

  const rect = playArea.getBoundingClientRect();
  const width = rect.width;
  const height = rect.height;

  // Base distractor size derived from available area so 50 circles scatter comfortably.
  const baseUnit = Math.sqrt((width * height) / GRID_TOTAL);
  const distractorD = baseUnit * 0.5;
  const ratio = RATIOS[state.levelIndex];
  const targetD = Math.min(distractorD * ratio, Math.min(width, height) * 0.35);

  const targetIndex = Math.floor(Math.random() * GRID_TOTAL);
  const diameters = new Array(GRID_TOTAL).fill(distractorD);
  diameters[targetIndex] = targetD;

  const positions = scatterCircles(width, height, diameters);

  for (let i = 0; i < GRID_TOTAL; i++) {
    const circle = document.createElement("div");
    circle.className = "circle";
    const d = diameters[i];
    const pos = positions[i];
    circle.style.width = d + "px";
    circle.style.height = d + "px";
    circle.style.left = pos.x - d / 2 + "px";
    circle.style.top = pos.y - d / 2 + "px";
    const isTarget = i === targetIndex;
    circle.addEventListener("pointerdown", () => onCircleTap(isTarget), { once: true });
    playArea.appendChild(circle);
  }

  state.trialStartTime = performance.now();
  state.trialStartISO = formatLocalTimestamp(new Date());
  state.currentLevelForTrial = state.levelIndex;
  state.awaitingResponse = true;

  clearTimeout(state.trialTimeoutHandle);
  state.trialTimeoutHandle = setTimeout(() => {
    if (state.awaitingResponse) onCircleTap(null);
  }, TRIAL_TIMEOUT_MS);
}

function onCircleTap(isTarget) {
  if (!state.awaitingResponse || state.gameEnded) return;
  state.awaitingResponse = false;
  clearTimeout(state.trialTimeoutHandle);

  const reactionTimeMs = Math.round(performance.now() - state.trialStartTime);
  let resultType;
  if (isTarget === null) resultType = "timeout";
  else if (isTarget === true) resultType = "correct";
  else resultType = "incorrect";

  recordTrial(resultType, resultType === "timeout" ? null : reactionTimeMs);
  updateLevel(resultType);

  if (state.gameEnded) return;

  if (performance.now() - state.gameStartTime >= GAME_DURATION_MS) {
    endGame();
  } else {
    generateTrial();
  }
}

function recordTrial(resultType, reactionTimeMs) {
  state.trialIndex += 1;
  const rec = {
    session_id: state.sessionId,
    name: state.name,
    round_no: state.participantId,
    trial_index: state.trialIndex,
    level: state.currentLevelForTrial + 1,
    result: resultType,
    reaction_time_ms: reactionTimeMs,
    trial_start_time: state.trialStartISO,
    response_time: formatLocalTimestamp(new Date()),
    elapsed_ms_since_start: Math.round(performance.now() - state.gameStartTime),
  };
  state.trials.push(rec);

  if (resultType === "correct") {
    state.correctCount += 1;
  } else if (resultType === "incorrect") {
    state.incorrectCount += 1;
  } else {
    state.timeoutCount += 1;
  }
}

function updateLevel(resultType) {
  if (resultType === "correct") {
    state.levelIndex = Math.min(state.levelIndex + 1, RATIOS.length - 1);
  } else {
    state.levelIndex = Math.max(state.levelIndex - 1, 0);
  }
}

function endGame() {
  state.gameEnded = true;
  state.awaitingResponse = false;
  clearInterval(state.timerInterval);
  clearTimeout(state.trialTimeoutHandle);
  state.sessionEndISO = formatLocalTimestamp(new Date());

  const summary = buildSummary();
  saveSessionData(summary, state.trials);
  uploadTrialsCSV(state.trials);
  renderResults(summary);
  showScreen("screen-results");
}

function buildSummary() {
  const total = state.trials.length;
  const rtList = state.trials
    .filter((t) => t.result === "correct" && t.reaction_time_ms != null)
    .map((t) => t.reaction_time_ms);
  const avgRT = rtList.length ? Math.round(rtList.reduce((a, b) => a + b, 0) / rtList.length) : null;

  return {
    session_id: state.sessionId,
    name: state.name,
    round_no: state.participantId,
    session_start: state.sessionStartISO,
    session_end: state.sessionEndISO,
    total_trials: total,
    correct_count: state.correctCount,
    incorrect_count: state.incorrectCount,
    timeout_count: state.timeoutCount,
    accuracy_pct: total ? Math.round((state.correctCount / total) * 1000) / 10 : 0,
    avg_reaction_time_ms_correct: avgRT,
    final_level: state.levelIndex + 1,
  };
}

function renderResults(summary) {
  const rows = [
    ["이름", summary.name],
    ["회차번호", summary.round_no],
    ["총 시행 수", summary.total_trials],
    ["정답 수", summary.correct_count],
    ["오답 수", summary.incorrect_count],
    ["시간초과(10초) 수", summary.timeout_count],
    ["정답률", summary.accuracy_pct + "%"],
    ["평균 반응시간(정답 기준)", summary.avg_reaction_time_ms_correct != null ? summary.avg_reaction_time_ms_correct + " ms" : "-"],
    ["최종 난이도 단계", summary.final_level + " / " + RATIOS.length],
  ];
  $("result-table").innerHTML = rows
    .map(([k, v]) => `<tr><td>${k}</td><td>${v}</td></tr>`)
    .join("");
}

// ---------- Persistence ----------

function loadJSON(key) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : [];
  } catch (e) {
    return [];
  }
}

function saveJSON(key, arr) {
  try {
    localStorage.setItem(key, JSON.stringify(arr));
  } catch (e) {
    console.error("localStorage save failed", e);
  }
}

function saveSessionData(summary, trials) {
  const summaries = loadJSON(SUMMARY_KEY);
  summaries.push(summary);
  saveJSON(SUMMARY_KEY, summaries);

  const allTrials = loadJSON(TRIALS_KEY);
  allTrials.push(...trials);
  saveJSON(TRIALS_KEY, allTrials);
}

// ---------- CSV export ----------

function csvEscape(v) {
  if (v === null || v === undefined) return "";
  const s = String(v);
  if (/[",\n]/.test(s)) return '"' + s.replace(/"/g, '""') + '"';
  return s;
}

function toCSV(rows) {
  if (!rows.length) return "";
  const headers = Object.keys(rows[0]);
  const lines = [headers.join(",")];
  for (const r of rows) lines.push(headers.map((h) => csvEscape(r[h])).join(","));
  return lines.join("\n");
}

function downloadCSV(filename, csvStr) {
  if (!csvStr) {
    alert("다운로드할 데이터가 없습니다.");
    return;
  }
  const blob = new Blob(["﻿" + csvStr], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

// 파일명 형식: 날짜_이름_시간.csv (예: 20260706_홍길동_143512.csv)
function buildUploadFilename(name) {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  const datePart = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`;
  const timePart = `${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
  return `${datePart}_${name}_${timePart}.csv`;
}

// Google Apps Script 웹앱으로 이번 세션의 상세 로그 CSV를 자동 업로드.
// 실패해도 게임 진행에는 영향 없음(콘솔에만 기록). 결과 화면의 수동 다운로드가 백업 역할.
function uploadTrialsCSV(trials) {
  if (!CONFIG.UPLOAD_URL) return;
  const csvStr = toCSV(trials);
  if (!csvStr) return;
  const filename = buildUploadFilename(state.name);
  fetch(CONFIG.UPLOAD_URL, {
    method: "POST",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify({ filename, content: csvStr }),
  }).catch((e) => console.error("CSV upload failed", e));
}

// ---------- Init ----------

function init() {
  $("btn-start-game").addEventListener("click", validateAndStart);

  $("btn-download-session").addEventListener("click", () => {
    downloadCSV(buildUploadFilename(state.name), toCSV(state.trials));
  });
  $("btn-restart").addEventListener("click", () => {
    $("input-name").value = "";
    $("input-id").value = "";
    showScreen("screen-setup");
  });

  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("sw.js").catch(() => {});
  }
}

document.addEventListener("DOMContentLoaded", init);

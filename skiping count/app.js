import {
  PoseLandmarker,
  FilesetResolver,
  DrawingUtils,
} from "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/+esm";
import { Counter } from "./Counter.js";
import { loadSessions, saveSession } from "./storage.js";

// ---------- HTML elements ----------
const video = document.getElementById("video");
const canvas = document.getElementById("canvas");
const ctx = canvas.getContext("2d");
const startBtn = document.getElementById("startBtn");
const pauseBtn = document.getElementById("pauseBtn");
const resetBtn = document.getElementById("resetBtn");
const statusText = document.getElementById("status");
const countEl = document.getElementById("count");
const timeEl = document.getElementById("time");
const jpmEl = document.getElementById("jpm");
const calEl = document.getElementById("cal");
const sensInput = document.getElementById("sens");
const sensVal = document.getElementById("sensVal");
const goalInput = document.getElementById("goal");
const beepToggle = document.getElementById("beepToggle");
const historyEl = document.getElementById("history");

// ---------- State ----------
const counter = new Counter({
  sensitivity: 0.03,
  minGapMs: 150,
  alpha: 0.4,
  calibrationMs: 2000,
});

const CAL_PER_JUMP = 0.1; // rough estimate, exact illa

let poseLandmarker = null;
let running = false;
let paused = false;
let lastVideoTime = -1;
let elapsedMs = 0;
let lastTick = null;
let jumpTimes = [];
let goalReached = false;
let audioCtx = null;

// ---------- Helpers ----------
function formatTime(ms) {
  const total = Math.floor(ms / 1000);
  const m = String(Math.floor(total / 60)).padStart(2, "0");
  const s = String(total % 60).padStart(2, "0");
  return `${m}:${s}`;
}

function beep(freq = 880, duration = 120) {
  if (!audioCtx) return;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.frequency.value = freq;
  gain.gain.value = 0.15;
  osc.connect(gain);
  gain.connect(audioCtx.destination);
  osc.start();
  osc.stop(audioCtx.currentTime + duration / 1000);
}

function updateStats(now) {
  countEl.textContent = counter.count;
  timeEl.textContent = formatTime(elapsedMs);
  calEl.textContent = (counter.count * CAL_PER_JUMP).toFixed(1);

  // Jumps per minute: last 10 second window
  jumpTimes = jumpTimes.filter((t) => now - t <= 10000);
  const windowMs = Math.min(10000, elapsedMs);
  const jpm = windowMs > 2000 ? (jumpTimes.length / windowMs) * 60000 : 0;
  jpmEl.textContent = Math.round(jpm);
}

function renderHistory() {
  const sessions = loadSessions();
  historyEl.innerHTML = "";
  if (sessions.length === 0) {
    historyEl.innerHTML = "<li>Innum session illa</li>";
    return;
  }
  const best = Math.max(...sessions.map((s) => s.count));
  sessions.forEach((s) => {
    const li = document.createElement("li");
    if (s.count === best) li.classList.add("best");
    li.textContent = `${s.date} | ${s.count} jumps | ${formatTime(s.durationMs)}`;
    historyEl.appendChild(li);
  });
}

function onJump(now) {
  jumpTimes.push(now);

  if (beepToggle.checked && counter.count % 10 === 0) beep();

  const goal = Number(goalInput.value);
  if (!goalReached && goal > 0 && counter.count >= goal) {
    goalReached = true;
    statusText.textContent = `Goal ${goal} mudinjidhu! Super!`;
    beep(1200, 300);
  }
}

// ---------- 1) Model load ----------
async function loadModel() {
  statusText.textContent = "Model load aaguthu...";
  const vision = await FilesetResolver.forVisionTasks(
    "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm"
  );
  poseLandmarker = await PoseLandmarker.createFromOptions(vision, {
    baseOptions: {
      modelAssetPath:
        "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task",
    },
    runningMode: "VIDEO",
    numPoses: 1,
  });
}

// ---------- 2) Camera start ----------
async function startCamera() {
  const stream = await navigator.mediaDevices.getUserMedia({
    video: { width: 640, height: 480 },
  });
  video.srcObject = stream;
  await video.play();
  if (video.readyState < 2) {
    await new Promise((resolve) => (video.onloadeddata = resolve));
  }
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
}

// ---------- 3) Ovvoru frame process ----------
function loop() {
  if (!running) return;

  if (video.currentTime !== lastVideoTime) {
    lastVideoTime = video.currentTime;
    const now = performance.now();
    const result = poseLandmarker.detectForVideo(video, now);

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    if (result.landmarks.length > 0) {
      const lm = result.landmarks[0];

      const drawing = new DrawingUtils(ctx);
      drawing.drawLandmarks(lm, { radius: 4, color: "#00e676" });
      drawing.drawConnectors(lm, PoseLandmarker.POSE_CONNECTIONS, {
        color: "#ffffff",
        lineWidth: 2,
      });

      const keyPoints = [0, 23, 24, 27, 28];
      const allVisible = keyPoints.every((i) => lm[i].visibility > 0.5);

      if (paused) {
        statusText.textContent = "Paused";
        lastTick = null;
      } else if (!allVisible) {
        statusText.textContent = "Full body theriyala, konjam pinnadi nillu";
        lastTick = null;
      } else {
        const hipY = (lm[23].y + lm[24].y) / 2;
        const ankleY = (lm[27].y + lm[28].y) / 2;
        const bodyH = ankleY - lm[0].y;

        const r = counter.update(hipY, bodyH, now);

        if (r.state === "calibrating") {
          statusText.textContent = "Calibrating... straight-a nillu, asaiyaadhe";
          lastTick = null;
        } else {
          if (!goalReached) statusText.textContent = "Ready! Skip pannu";
          // Timer: calibration mudinjadhum than odum
          if (lastTick !== null) elapsedMs += now - lastTick;
          lastTick = now;
          if (r.counted) onJump(now);
        }
      }
    } else {
      statusText.textContent = "Yaarum theriyala, camera munnaadi nillu";
      lastTick = null;
    }

    updateStats(now);
  }

  requestAnimationFrame(loop);
}

// ---------- 4) Button events ----------
startBtn.addEventListener("click", async () => {
  try {
    startBtn.disabled = true;
    // Audio user click-la dhaan start aaganum (browser rule)
    audioCtx = audioCtx || new AudioContext();
    if (!poseLandmarker) await loadModel();
    await startCamera();
    running = true;
    pauseBtn.disabled = false;
    loop();
  } catch (err) {
    statusText.textContent = "Error: " + err.message;
    startBtn.disabled = false;
  }
});

pauseBtn.addEventListener("click", () => {
  paused = !paused;
  pauseBtn.textContent = paused ? "Resume" : "Pause";
  lastTick = null;
});

resetBtn.addEventListener("click", () => {
  // Jump irundha session-a save pannu
  if (counter.count > 0) {
    saveSession({
      date: new Date().toLocaleString(),
      count: counter.count,
      durationMs: elapsedMs,
    });
    renderHistory();
  }

  counter.reset();
  elapsedMs = 0;
  lastTick = null;
  jumpTimes = [];
  goalReached = false;
  paused = false;
  pauseBtn.textContent = "Pause";
  updateStats(performance.now());
  statusText.textContent = "Reset aachu. Thirumba straight-a nillu (calibration)";
});

// Slider: 1 = kammi sensitive, 10 = romba sensitive
function applySensitivity() {
  const v = Number(sensInput.value);
  sensVal.textContent = v;
  counter.sensitivity = 0.05 - v * 0.004; // 5 -> 0.03, 10 -> 0.01
}
sensInput.addEventListener("input", applySensitivity);
applySensitivity();

renderHistory();
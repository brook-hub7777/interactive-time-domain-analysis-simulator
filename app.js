"use strict";

const LANDING_COPY = Object.freeze({
  brand: "POLELAB",
  headline: Object.freeze(["INTERACTIVE TIME-DOMAIN", "ANALYSIS SIMULATOR"]),
  watermark: "LTI SIMULATOR",
  navigation: Object.freeze(["Simulator", "Theory", "Poles", "About", "Contact"])
});

// Time-domain simulator: controllable-canonical realization + fixed-step RK4.
// Sanity check: for 0 < ζ < 1, a normalized 2nd-order unit-step response has
// Mp = exp(-πζ / sqrt(1-ζ²)); responseMetrics() estimates the same peak from data.
// Sanity check: K/(τs+1) has unit-step final value K and 10–90% rise time τ ln(9).

const $ = (selector) => document.querySelector(selector);
const state = {
  order: 2, input: "step", showInput: true, compare: false, theme: "dark",
  thirdMode: "pole", poleType: "pair", lastResult: null, dragging: null,
  hoverIndex: null, simulationFrame: 0,
  forms: {
    1: { gain: "2", tau: "1" },
    2: { gain: "1", wn: "3", zeta: "0.35" },
    3: { gain: "1", p1: "-4", sigma: "-1", wd: "3", p2: "-1", p3: "-2", a3: "1", a2: "3", a1: "3", a0: "1", b0: "1" }
  }
};
const parameterFields = $("#parameter-fields");
const equation = $("#equation");
const validationMessage = $("#validation-message");
const COLORS = { output: "#b8ff1f", first: "#9aa1aa", second: "#e2e5e9", third: "#68707b", reference: "#f2f4f5", stable: "#b8ff1f" };
const metricNumberTargets = new Map();
const metricNumberFrames = new Map();

function val(id, fallback = "") { return state.forms[state.order][id] ?? fallback; }
function setVal(id, value) { state.forms[state.order][id] = String(value); }
function fmt(value, digits = 4) {
  if (value === Infinity || value === -Infinity) return "∞";
  if (!Number.isFinite(value)) return "N/A";
  if (Math.abs(value) > 1e6 || (Math.abs(value) < 1e-5 && value !== 0)) return value.toExponential(2);
  return Number(value.toPrecision(digits)).toString();
}
function signedTerm(value, variable) { return Math.abs(value) < 1e-14 ? "" : `${value < 0 ? " − " : " + "}${fmt(Math.abs(value))}${variable}`; }

const RANGE = {
  gain: [-10, 10, .1], tau: [-10, 10, .05], wn: [.1, 12, .1], zeta: [-2, 3, .01],
  p1: [-12, 12, .1], p2: [-12, 12, .1], p3: [-12, 12, .1], sigma: [-12, 12, .1], wd: [.05, 12, .05],
  a3: [.01, 20, .05], a2: [-30, 30, .1], a1: [-30, 30, .1], a0: [-30, 30, .1], b0: [-100, 100, .1]
};
const LABELS = { gain: "DC gain, K", tau: "Time constant, τ", wn: "Natural frequency, ωₙ", zeta: "Damping ratio, ζ", p1: "Real pole, p₁ (rad/s)", sigma: "Pair real part, σ (rad/s)", wd: "Pair imaginary part, ωd (rad/s)", p2: "Real pole, p₂ (rad/s)", p3: "Real pole, p₃ (rad/s)", a3: "Coefficient, a₃", a2: "Coefficient, a₂", a1: "Coefficient, a₁", a0: "Coefficient, a₀", b0: "Numerator, b₀" };
const HINTS = { gain: "unitless", tau: "seconds · τ ≠ 0", wn: "rad/s · ωₙ > 0", zeta: "ζ < 0 is unstable", p1: "real pole location", sigma: "complex pair real part", wd: "positive imaginary part", p2: "real pole location", p3: "real pole location", a3: "nonzero leading coefficient", a2: "s² term", a1: "s term", a0: "constant term", b0: "constant numerator" };

function field(id) {
  const [min, max, step] = RANGE[id];
  const safe = Number.isFinite(Number(val(id))) ? Number(val(id)) : 0;
  const slider = Math.min(max, Math.max(min, safe));
  return `<label class="field" for="${id}"><span>${LABELS[id]}</span><span class="field-control"><input id="${id}" class="number-control" type="number" step="any" value="${val(id)}" inputmode="decimal" aria-label="${LABELS[id]}"><input class="range-control" type="range" min="${min}" max="${max}" step="${step}" value="${slider}" data-for="${id}" aria-label="Adjust ${LABELS[id]}"></span><small>${HINTS[id]}</small></label>`;
}

function renderParameters() {
  document.querySelectorAll("[data-order]").forEach((button) => button.setAttribute("aria-pressed", String(Number(button.dataset.order) === state.order)));
  const thirdControl = $("#third-mode-control");
  if (state.order !== 3) thirdControl.innerHTML = "";
  else thirdControl.innerHTML = `<div class="mode-row" role="group" aria-label="Third-order model mode"><button type="button" data-third-mode="pole" aria-pressed="${state.thirdMode === "pole"}">Pole mode</button><button type="button" data-third-mode="poly" aria-pressed="${state.thirdMode === "poly"}">Polynomial</button></div>${state.thirdMode === "pole" ? `<div class="mode-row pole-type-row" role="group" aria-label="Pole layout"><button type="button" data-pole-type="pair" aria-pressed="${state.poleType === "pair"}">Real + pair</button><button type="button" data-pole-type="real" aria-pressed="${state.poleType === "real"}">Three real</button></div>` : ""}`;
  let ids;
  if (state.order === 1) ids = ["gain", "tau"];
  else if (state.order === 2) ids = ["gain", "wn", "zeta"];
  else if (state.thirdMode === "poly") ids = ["a3", "a2", "a1", "a0", "b0"];
  else if (state.poleType === "pair") ids = ["gain", "p1", "sigma", "wd"];
  else ids = ["gain", "p1", "p2", "p3"];
  parameterFields.innerHTML = ids.map(field).join("");
  bindFieldEvents();
  equation.textContent = state.order === 1 ? "G(s) = K / (τs + 1)" : state.order === 2 ? "G(s) = Kωₙ² / (s² + 2ζωₙs + ωₙ²)" : state.thirdMode === "poly" ? "G(s) = b₀ / (a₃s³ + a₂s² + a₁s + a₀)" : state.poleType === "pair" ? "G(s) = K·D(0) / [(s − p₁)((s − σ)² + ωd²)]" : "G(s) = K·D(0) / [(s − p₁)(s − p₂)(s − p₃)]";
  renderPresets();
}

function bindFieldEvents() {
  parameterFields.querySelectorAll(".number-control").forEach((input) => input.addEventListener("input", () => {
    setVal(input.id, input.value);
    const range = parameterFields.querySelector(`[data-for="${input.id}"]`);
    if (range && Number.isFinite(Number(input.value))) range.value = String(Math.min(Number(range.max), Math.max(Number(range.min), Number(input.value))));
    clearPresetSelection();
    scheduleSimulation();
  }));
  parameterFields.querySelectorAll(".range-control").forEach((slider) => slider.addEventListener("input", () => {
    const input = document.getElementById(slider.dataset.for);
    input.value = slider.value; setVal(input.id, slider.value); clearPresetSelection(); scheduleSimulation();
  }));
}

const PRESET_SCENARIOS = [
  { action: "overdamped", chip: "Overdamped", title: "Overdamped 2nd order", detail: "ζ = 1.40 · ωₙ = 3", status: "Stable", value: "0% overshoot", icon: "↘" },
  { action: "critical", chip: "Critical", title: "Critical damping", detail: "ζ = 1.00 · ωₙ = 3", status: "Stable", value: "0% overshoot", icon: "—" },
  { action: "underdamped", chip: "Underdamped", title: "Underdamped 2nd order", detail: "ζ = 0.35 · ωₙ = 3", status: "Stable", value: "30.9% overshoot", icon: "∿" },
  { action: "marginal", chip: "Marginal", title: "Marginal oscillation", detail: "ζ = 0.00 · ωₙ = 3", status: "Marginal", value: "Sustained response", icon: "≈" },
  { action: "unstable", chip: "Unstable", title: "Negative damping", detail: "ζ = −0.20 · ωₙ = 3", status: "Unstable", value: "Growing response", icon: "↗" },
  { action: "dominant", chip: "3rd · dominant pair", title: "3rd-order dominant pair", detail: "p₁ = −5 · σ = −0.5 · ωd = 2.8", status: "Stable", value: "Slow mode visible", icon: "◌" }
];

function selectedPresetAction() {
  if (state.order === 2 && Math.abs(Number(state.forms[2].wn) - 3) < 1e-8) {
    const zeta = Number(state.forms[2].zeta);
    return [[1.4, "overdamped"], [1, "critical"], [.35, "underdamped"], [0, "marginal"], [-.2, "unstable"]]
      .find(([value]) => Math.abs(zeta - value) < 1e-8)?.[1] ?? "";
  }
  if (state.order === 3 && state.thirdMode === "pole" && state.poleType === "pair" && Number(state.forms[3].p1) === -5 && Number(state.forms[3].sigma) === -.5 && Number(state.forms[3].wd) === 2.8) return "dominant";
  return "";
}

function clearPresetSelection() {
  document.querySelectorAll("[data-preset]").forEach((button) => button.classList.remove("active"));
}

function renderPresets() {
  const selected = selectedPresetAction();
  $("#presets").innerHTML = PRESET_SCENARIOS.map((item) => `<button type="button" class="preset-button${selected === item.action ? " active" : ""}" data-preset="${item.action}">${item.chip}</button>`).join("");
  $("#scenario-list").innerHTML = PRESET_SCENARIOS.map((item) => {
    const tone = item.status === "Unstable" ? "unstable" : item.status === "Marginal" ? "marginal" : "stable";
    return `<button type="button" class="scenario-row${selected === item.action ? " active" : ""}" data-preset="${item.action}"><span class="scenario-icon" aria-hidden="true">${item.icon}</span><span class="scenario-copy"><b>${item.title}</b><small>${item.detail}</small></span><span class="status-chip ${tone}">${item.status}</span><span class="scenario-value">${item.value}</span></button>`;
  }).join("");
  document.querySelectorAll("[data-preset]").forEach((button) => button.addEventListener("click", () => applyPreset(button.dataset.preset)));
}

function applyPreset(name) {
  const put = (order, values) => { state.order = order; Object.assign(state.forms[order], Object.fromEntries(Object.entries(values).map(([k, v]) => [k, String(v)]))); };
  if (name === "dominant") { state.thirdMode = "pole"; state.poleType = "pair"; put(3, { gain: 1, p1: -5, sigma: -.5, wd: 2.8 }); }
  else {
    const zeta = { overdamped: 1.4, critical: 1, underdamped: .35, marginal: 0, unstable: -.2 }[name];
    put(2, { gain: 1, wn: 3, zeta });
  }
  renderParameters(); runSimulation();
}

function readNumber(id, label) {
  const raw = val(id);
  if (String(raw).trim() === "") throw new Error(`${label} is required.`);
  const number = Number(raw);
  if (!Number.isFinite(number)) throw new Error(`${label} must be a finite number.`);
  if (Math.abs(number) > 1e6) throw new Error(`${label} is outside the supported range (±1,000,000).`);
  return number;
}

function readModel() {
  if (state.order === 1) {
    const gain = readNumber("gain", "Gain K"), tau = readNumber("tau", "Time constant τ");
    if (Math.abs(tau) < 1e-12) throw new Error("Time constant τ must not be zero. A negative τ places the pole in the right half-plane.");
    return { order: 1, gain, coeffDesc: [1 / tau], numerator: gain / tau, formula: `G(s) = ${fmt(gain)} / (${fmt(tau)}s + 1)`, zeros: [] };
  }
  if (state.order === 2) {
    const gain = readNumber("gain", "Gain K"), wn = readNumber("wn", "Natural frequency ωₙ"), zeta = readNumber("zeta", "Damping ratio ζ");
    if (wn <= 0) throw new Error("Natural frequency ωₙ must be greater than zero.");
    return { order: 2, gain, wn, zeta, coeffDesc: [2 * zeta * wn, wn * wn], numerator: gain * wn * wn, formula: `G(s) = ${fmt(gain * wn * wn)} / (s²${signedTerm(2 * zeta * wn, "s")}${signedTerm(wn * wn, "")})`, zeros: [] };
  }
  if (state.thirdMode === "pole") {
    const gain = readNumber("gain", "Gain K");
    const roots = state.poleType === "pair" ? [
      { re: readNumber("p1", "Real pole p₁"), im: 0 },
      { re: readNumber("sigma", "Pair real part σ"), im: readNumber("wd", "Pair imaginary part ωd") },
      { re: readNumber("sigma", "Pair real part σ"), im: -readNumber("wd", "Pair imaginary part ωd") }
    ] : ["p1", "p2", "p3"].map((id, i) => ({ re: readNumber(id, `Real pole p${i + 1}`), im: 0 }));
    if (state.poleType === "pair" && Math.abs(roots[1].im) <= 0) throw new Error("The complex-pair imaginary part must be greater than zero.");
    const coeffDesc = polynomialFromRoots(roots);
    const d0 = coeffDesc[2], numerator = gain * (Math.abs(d0) < 1e-12 ? 1 : d0);
    return { order: 3, gain, coeffDesc, numerator, roots, formula: `G(s) = ${fmt(numerator)} / (s³${signedTerm(coeffDesc[0], "s²")}${signedTerm(coeffDesc[1], "s")}${signedTerm(coeffDesc[2], "")})`, zeros: [] };
  }
  const a3 = readNumber("a3", "Coefficient a₃"), a2 = readNumber("a2", "Coefficient a₂"), a1 = readNumber("a1", "Coefficient a₁"), a0 = readNumber("a0", "Coefficient a₀"), b0 = readNumber("b0", "Numerator b₀");
  if (Math.abs(a3) < 1e-10) throw new Error("Leading coefficient a₃ must not be zero.");
  const coeffDesc = [a2 / a3, a1 / a3, a0 / a3], numerator = b0 / a3;
  return { order: 3, coeffDesc, numerator, raw: { a3, a2, a1, a0, b0 }, formula: `G(s) = ${fmt(b0)} / (${fmt(a3)}s³${signedTerm(a2, "s²")}${signedTerm(a1, "s")}${signedTerm(a0, "")})`, zeros: [] };
}

function polynomialFromRoots(roots) {
  const [r1, r2, r3] = roots;
  const productReal = (a, b, c) => (a.re * b.re - a.im * b.im) * c.re - (a.re * b.im + a.im * b.re) * c.im;
  const pairReal = (a, b) => a.re * b.re - a.im * b.im;
  return [
    -(r1.re + r2.re + r3.re),
    pairReal(r1, r2) + pairReal(r1, r3) + pairReal(r2, r3),
    -productReal(r1, r2, r3)
  ];
}

// Cardano's real-coefficient cubic solution, with a scaled discriminant tolerance
// so repeated and nearly repeated roots remain real and symmetric.
function realRoots(coeffDesc) {
  if (coeffDesc.length === 1) return [{ re: -coeffDesc[0], im: 0 }];
  if (coeffDesc.length === 2) {
    const [b, c] = coeffDesc, d = b * b - 4 * c;
    if (d >= 0) { const q = Math.sqrt(d); return [{ re: (-b + q) / 2, im: 0 }, { re: (-b - q) / 2, im: 0 }]; }
    const im = Math.sqrt(-d) / 2; return [{ re: -b / 2, im }, { re: -b / 2, im: -im }];
  }
  const [a, b, c] = coeffDesc, p = b - a * a / 3, q = 2 * a * a * a / 27 - a * b / 3 + c;
  const halfQ = q / 2, thirdP = p / 3, d = halfQ * halfQ + thirdP * thirdP * thirdP;
  const tol = 1e-13 * Math.max(1, Math.abs(halfQ * halfQ), Math.abs(thirdP * thirdP * thirdP));
  if (d > tol) {
    const root = Math.sqrt(d), u = Math.cbrt(-halfQ + root), v = Math.cbrt(-halfQ - root), real = u + v - a / 3;
    const pairRe = -(u + v) / 2 - a / 3, pairIm = Math.sqrt(3) * (u - v) / 2;
    return [{ re: real, im: 0 }, { re: pairRe, im: pairIm }, { re: pairRe, im: -pairIm }];
  }
  if (d >= -tol) {
    if (Math.abs(p) < 1e-12 && Math.abs(q) < 1e-12) return Array(3).fill({ re: -a / 3, im: 0 });
    const u = Math.cbrt(-halfQ); return [{ re: 2 * u - a / 3, im: 0 }, { re: -u - a / 3, im: 0 }, { re: -u - a / 3, im: 0 }];
  }
  const radius = 2 * Math.sqrt(-thirdP), cosine = Math.max(-1, Math.min(1, -halfQ / Math.sqrt(-(thirdP ** 3)))), theta = Math.acos(cosine);
  return [0, 1, 2].map((k) => ({ re: radius * Math.cos((theta - 2 * Math.PI * k) / 3) - a / 3, im: 0 }));
}

function modelMatrices(model) {
  const n = model.order, ascending = [...model.coeffDesc].reverse(), A = Array.from({ length: n }, () => Array(n).fill(0));
  for (let i = 0; i < n - 1; i++) A[i][i + 1] = 1;
  A[n - 1] = ascending.map((coefficient) => -coefficient);
  const B = Array(n).fill(0); B[n - 1] = 1;
  const C = Array(n).fill(0); C[0] = model.numerator;
  return { A, B, C };
}

function excitation(name, t) { return name === "step" ? 1 : name === "ramp" ? t : name === "parabolic" ? .5 * t * t : 0; }
function matVec(A, x) { return A.map((row) => row.reduce((sum, value, i) => sum + value * x[i], 0)); }
function plusScaled(x, k, scale) { return x.map((value, i) => value + k[i] * scale); }
function deriv(A, B, x, t, input) { return matVec(A, x).map((v, i) => v + B[i] * excitation(input, t)); }
function output(C, x) { return C.reduce((sum, value, i) => sum + value * x[i], 0); }
function automaticDuration(poles) {
  const maxRe = Math.max(...poles.map((p) => p.re));
  if (maxRe > 1e-8) return Math.max(2, Math.min(12, 4 / maxRe));
  if (Math.abs(maxRe) <= 1e-8) {
    const frequencies = poles.map((p) => Math.abs(p.im)).filter((f) => f > 1e-8);
    return Math.max(2, Math.min(40, frequencies.length ? 8 * 2 * Math.PI / Math.min(...frequencies) : 10));
  }
  const slowRate = Math.min(...poles.filter((p) => p.re < -1e-8).map((p) => -p.re));
  return Math.max(.2, Math.min(60, 6 / slowRate));
}

function simulate(model, poles, input, requestedDuration, chosenDuration) {
  const { A, B, C } = modelMatrices(model);
  const duration = chosenDuration || (requestedDuration > 0 ? requestedDuration : automaticDuration(poles));
  const rate = Math.max(1, ...poles.map((p) => Math.hypot(p.re, p.im)));
  const steps = Math.max(600, Math.min(18000, Math.ceil(duration * Math.max(100, rate * 32))));
  const dt = duration / steps, points = [];
  let x = Array(model.order).fill(0);
  if (input === "impulse") x = [...B];
  for (let i = 0; i <= steps; i++) {
    const t = i * dt, y = output(C, x);
    points.push({ t, y: Number.isFinite(y) ? Math.max(-1e100, Math.min(1e100, y)) : Math.sign(y || 1) * 1e100, r: excitation(input, t) });
    if (i === steps) continue;
    const k1 = deriv(A, B, x, t, input);
    const k2 = deriv(A, B, plusScaled(x, k1, dt / 2), t + dt / 2, input);
    const k3 = deriv(A, B, plusScaled(x, k2, dt / 2), t + dt / 2, input);
    const k4 = deriv(A, B, plusScaled(x, k3, dt), t + dt, input);
    x = x.map((value, j) => value + dt * (k1[j] + 2 * k2[j] + 2 * k3[j] + k4[j]) / 6);
    if (x.some((v) => !Number.isFinite(v) || Math.abs(v) > 1e100)) x = x.map((v) => Math.sign(v || 1) * 1e100);
  }
  return { points, duration };
}

function systemStatus(poles) {
  const eps = 1e-7;
  if (poles.some((p) => p.re > eps)) return "Unstable";
  const axis = poles.filter((p) => Math.abs(p.re) <= eps);
  if (axis.some((p, i) => axis.some((q, j) => i !== j && Math.hypot(p.re - q.re, p.im - q.im) <= eps))) return "Unstable";
  if (poles.some((p) => Math.abs(p.re) <= eps)) return "Marginally stable";
  return "Stable";
}

function dcTerms(model) {
  const n = model.order, desc = model.coeffDesc, d0 = desc[n - 1], d1 = n > 1 ? desc[n - 2] : 1, d2 = n > 2 ? desc[n - 3] : 0;
  if (Math.abs(d0) < 1e-12) return { g0: null, g1: null, g2: null };
  const N = model.numerator;
  return { g0: N / d0, g1: -N * d1 / (d0 * d0), g2: N * (d1 * d1 / (d0 ** 3) - d2 / (d0 * d0)) };
}
function crossingTime(points, fraction, finalValue) {
  if (!Number.isFinite(finalValue) || Math.abs(finalValue) < 1e-10) return null;
  const direction = Math.sign(finalValue), target = fraction * Math.abs(finalValue);
  for (let i = 1; i < points.length; i++) {
    const a = direction * points[i - 1].y, b = direction * points[i].y;
    if (a < target && b >= target) {
      const ratio = b === a ? 0 : (target - a) / (b - a);
      return points[i - 1].t + ratio * (points[i].t - points[i - 1].t);
    }
  }
  return null;
}
function responseMetrics(points, model, poles, input) {
  const status = systemStatus(poles), dc = dcTerms(model), stable = status === "Stable";
  const finiteTarget = stable && Number.isFinite(dc.g0) && input === "step";
  const finalValue = input === "impulse" && stable ? 0 : finiteTarget ? dc.g0 : null;
  let riseTime = null, peakTime = null, peakValue = null, overshoot = null, settlingTime = null;
  if (finiteTarget && Math.abs(finalValue) > 1e-10) {
    const t10 = crossingTime(points, .1, finalValue), t90 = crossingTime(points, .9, finalValue);
    riseTime = t10 !== null && t90 !== null ? t90 - t10 : null;
    const direction = Math.sign(finalValue);
    let best = -Infinity, bestI = 0;
    points.forEach((p, i) => { if (direction * p.y > best) { best = direction * p.y; bestI = i; } });
    overshoot = Math.max(0, (best - Math.abs(finalValue)) / Math.abs(finalValue) * 100);
    if (best > Math.abs(finalValue) + 1e-6 * Math.max(1, Math.abs(finalValue))) {
      peakTime = points[bestI].t; peakValue = points[bestI].y;
    }
  }
  const settleTarget = input === "impulse" && stable ? 0 : finiteTarget ? finalValue : null;
  if (stable && (settleTarget !== null)) {
    const maxAmp = Math.max(1e-8, ...points.map((p) => Math.abs(p.y)));
    const band = .02 * Math.max(Math.abs(settleTarget), input === "impulse" ? maxAmp : 1e-8);
    let lastOutside = -1;
    points.forEach((p, i) => { if (Math.abs(p.y - settleTarget) > band) lastOutside = i; });
    settlingTime = lastOutside < 0 ? 0 : lastOutside >= points.length - 1 ? Infinity : points[lastOutside + 1].t;
  }
  let steadyState = stable ? (input === "step" ? (dc.g0 === null ? "∞" : fmt(dc.g0)) : input === "impulse" || model.numerator === 0 ? "0" : "Grows") : "∞";
  let error;
  if (!stable) error = "∞";
  else if (input === "impulse") error = "0";
  else if (input === "step") error = dc.g0 === null ? "∞" : fmt(1 - dc.g0);
  else if (input === "ramp") error = dc.g0 === null || Math.abs(dc.g0 - 1) > 1e-8 ? "∞" : fmt(-dc.g1);
  else error = dc.g0 === null || Math.abs(dc.g0 - 1) > 1e-8 || Math.abs(dc.g1) > 1e-8 ? "∞" : fmt(-dc.g2);
  return { status, dc: dc.g0, finalValue, riseTime, peakTime, peakValue, overshoot, settlingTime, steadyState, error, dcTerms: dc };
}

function renderMetrics(metrics, model, poles, input) {
  const settling = metrics.settlingTime === null ? (metrics.status === "Stable" ? null : Infinity) : metrics.settlingTime;
  const errorNumber = Number(metrics.error);
  const cards = [
    { id: "overshoot", label: "Overshoot", numeric: Number.isFinite(metrics.overshoot) ? metrics.overshoot : null, display: metrics.overshoot === null ? "N/A" : Number.isFinite(metrics.overshoot) ? "" : "∞", unit: Number.isFinite(metrics.overshoot) ? "%" : "", note: input === "step" ? "Step response" : "Step metric", bar: metrics.overshoot === null ? 0 : Math.abs(metrics.overshoot) },
    { id: "settling", label: "Settling time (2%)", numeric: settling, display: settling === null ? "N/A" : Number.isFinite(settling) ? "" : "∞", unit: Number.isFinite(settling) ? "s" : "", note: "2% band", bar: Number.isFinite(settling) ? Math.abs(settling) / 12 * 100 : 100 },
    { id: "rise", label: "Rise time", numeric: metrics.riseTime, display: metrics.riseTime === null ? "N/A" : "", unit: metrics.riseTime === null ? "" : "s", note: "10–90%", bar: Number.isFinite(metrics.riseTime) ? Math.abs(metrics.riseTime) / 6 * 100 : 0 },
    { id: "peak", label: "Peak time", numeric: metrics.peakTime, display: metrics.peakTime === null ? "N/A" : "", unit: metrics.peakTime === null ? "" : "s", note: "First peak", bar: Number.isFinite(metrics.peakTime) ? Math.abs(metrics.peakTime) / 6 * 100 : 0 },
    { id: "error", label: "Steady-state error", numeric: Number.isFinite(errorNumber) ? errorNumber : null, display: Number.isFinite(errorNumber) ? "" : String(metrics.error), unit: "eₛₛ", note: input === "step" ? "Final tracking error" : "Input-dependent", bar: Number.isFinite(errorNumber) ? Math.abs(errorNumber) * 50 : 0 }
  ];
  $("#metrics").innerHTML = cards.map((card) => `<article class="metric-card metric-${card.id}"><div class="metric-caption"><span class="metric-label">${card.label}</span><span class="metric-sub">${card.note}</span></div><div class="metric-figure"><b id="metric-${card.id}">${card.display}</b><i>${card.unit}</i></div><div class="metric-meter" aria-hidden="true"><span style="width:${Math.max(0, Math.min(100, Number(card.bar) || 0))}%"></span></div></article>`).join("");
  cards.forEach((card) => {
    const element = $(`#metric-${card.id}`);
    if (Number.isFinite(card.numeric)) animateMetricNumber(element, card.numeric);
  });

  $("#pole-values").innerHTML = poles.map((pole, i) => `<span class="pole-chip"><i class="pole-dot ${pole.re > 1e-7 ? "unstable" : ""}"></i>s${i + 1} = ${formatPole(pole)}</span>`).join("");
  const dominant = [...poles].sort((a, b) => b.re - a.re)[0];
  const complex = [...poles].filter((p) => Math.abs(p.im) > 1e-7).sort((a, b) => b.re - a.re)[0];
  const wn = model.order === 2 ? model.wn : complex ? Math.hypot(complex.re, complex.im) : null;
  const zeta = model.order === 2 ? model.zeta : wn && complex ? -complex.re / wn : null;
  const theta = zeta === null || Math.abs(zeta) > 1 ? "N/A" : `${fmt(Math.acos(Math.max(-1, Math.min(1, zeta))) * 180 / Math.PI, 3)}°`;
  $("#pole-details").innerHTML = `${wn !== null ? `ωₙ = ${fmt(wn, 4)} rad/s · ζ = ${fmt(zeta, 4)} · θ = ${theta} · ` : ""}${poles.map((p, i) => `τ${i + 1} = ${Math.abs(p.re) < 1e-10 ? "∞" : `${fmt(1 / Math.abs(p.re), 3)} s`}`).join(" · ")}`;
  const statusTone = metrics.status === "Stable" ? "stable" : metrics.status === "Unstable" ? "unstable" : "marginal";
  const statusLabel = metrics.status === "Marginally stable" ? "Marginal" : metrics.status;
  ["#stability-chip", "#detail-status"].forEach((selector) => {
    const chip = $(selector);
    chip.className = `status-chip ${statusTone}`;
    chip.textContent = statusLabel;
  });
  $("#damping-value").textContent = zeta === null ? "N/A" : fmt(zeta, 2);
  const dampingPercent = zeta === null ? 0 : Math.max(0, Math.min(100, zeta / 1.5 * 100));
  $("#damping-fill").style.width = `${dampingPercent}%`;
  $("#damping-gauge").setAttribute("aria-valuenow", zeta === null ? "0" : String(Math.max(0, Math.min(1.5, zeta))));
  $("#damping-gauge").setAttribute("aria-valuetext", zeta === null ? "Not available for this model" : `${fmt(zeta, 3)} damping ratio`);
  $("#final-value").textContent = String(metrics.steadyState);
  $("#error-value").textContent = String(metrics.error);
  $("#dominant-tau").textContent = Math.abs(dominant.re) < 1e-10 ? "∞" : `${fmt(1 / Math.abs(dominant.re), 3)} s`;
  let explanation;
  if (metrics.status === "Unstable") explanation = `At least one pole is in the right half-plane. Its positive real part creates a mode that grows without bound, so the response cannot settle.`;
  else if (metrics.status === "Marginally stable") explanation = `A pole lies on the imaginary axis, so its mode does not decay. A pole at the origin can also make step, ramp, or parabolic responses grow; a nonzero imaginary part causes sustained oscillation.`;
  else {
    explanation = `All poles are in the left half-plane. The dominant pole is ${formatPole(dominant)}; its time scale is ${fmt(1 / Math.max(1e-12, -dominant.re), 3)} s.`;
    if (complex) {
      const wn = Math.hypot(complex.re, complex.im), zeta = -complex.re / wn, theta = Math.acos(Math.max(-1, Math.min(1, zeta))) * 180 / Math.PI;
      explanation += ` The dominant pair rings at ωd = ${fmt(Math.abs(complex.im), 3)} rad/s, with ζ ≈ ${fmt(zeta, 3)} and damping angle θ ≈ ${fmt(theta, 1)}°. Lower damping generally means more overshoot.`;
    } else explanation += " The poles are real, so the free response is a sum of non-oscillating exponential modes.";
    if (model.order === 3) explanation += " In this third-order model, the slowest pole dominates the late-time response.";
  }
  if (input === "step" && metrics.dc !== null && metrics.status === "Stable") explanation += ` The step output approaches ${fmt(metrics.dc)}.`;
  if (input === "impulse" && metrics.status === "Stable") explanation += " The unit impulse causes an immediate state jump; its response decays to zero.";
  if (input === "ramp" || input === "parabolic") explanation += ` The selected ${input} input keeps growing, so a bounded steady output is not expected.`;
  $("#insight").innerHTML = `<span class="insight-label">RESPONSE NOTE</span><strong>${model.order}${model.order === 1 ? "st" : model.order === 2 ? "nd" : "rd"}-order system · ${input} input</strong><span>${explanation}</span>`;
  const warning = $("#stability-warning");
  warning.hidden = metrics.status !== "Unstable";
  warning.textContent = "System is unstable: output grows without bound. The response plot clips extreme values to keep the transient readable.";
}

function animateMetricNumber(element, value) {
  if (!element) return;
  if (reducedMotion) { element.textContent = fmt(value, 3); metricNumberTargets.set(element.id, value); return; }
  const priorFrame = metricNumberFrames.get(element.id);
  if (priorFrame) cancelAnimationFrame(priorFrame);
  const startValue = metricNumberTargets.get(element.id) ?? 0;
  const startTime = performance.now(), duration = 320;
  metricNumberTargets.set(element.id, value);
  const update = (now) => {
    const progress = Math.min(1, (now - startTime) / duration);
    const eased = 1 - (1 - progress) ** 3;
    element.textContent = fmt(startValue + (value - startValue) * eased, 3);
    if (progress < 1) metricNumberFrames.set(element.id, requestAnimationFrame(update));
    else metricNumberFrames.delete(element.id);
  };
  metricNumberFrames.set(element.id, requestAnimationFrame(update));
}

function formatPole(pole) {
  const re = Math.abs(pole.re) < 1e-10 ? 0 : pole.re, im = Math.abs(pole.im) < 1e-10 ? 0 : pole.im;
  return im === 0 ? `${re < 0 ? "−" : ""}${fmt(Math.abs(re), 5)}` : `${re < 0 ? "−" : ""}${fmt(Math.abs(re), 5)} ${im < 0 ? "−" : "+"} j${fmt(Math.abs(im), 5)}`;
}
function setupCanvas(canvas) {
  const rect = canvas.getBoundingClientRect(), dpr = Math.max(1, window.devicePixelRatio || 1);
  canvas.width = Math.max(1, Math.round(rect.width * dpr)); canvas.height = Math.max(1, Math.round(rect.height * dpr));
  const ctx = canvas.getContext("2d"); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { ctx, width: rect.width, height: rect.height };
}
function plotColor(name) { return getComputedStyle(document.body).getPropertyValue(name).trim(); }

function drawPoleChart(poles) {
  const canvas = $("#pole-chart"), { ctx, width, height } = setupCanvas(canvas);
  if (!width || !height) return;
  const pad = { left: 44, right: 18, top: 15, bottom: 28 }, plotW = width - pad.left - pad.right, plotH = height - pad.top - pad.bottom;
  const pair = poles.find((p) => Math.abs(p.im) > 1e-7);
  const poleScale = Math.max(1, ...poles.map((p) => Math.abs(p.re)), ...poles.map((p) => Math.abs(p.im)), ...(pair ? [Math.hypot(pair.re, pair.im)] : [])) * 1.32;
  const maxRe = state.dragging?.domain?.maxRe || poleScale;
  const maxIm = state.dragging?.domain?.maxIm || poleScale;
  const x = (re) => pad.left + (re + maxRe) / (2 * maxRe) * plotW, y = (im) => pad.top + (maxIm - im) / (2 * maxIm) * plotH;
  state.poleMap = { x, y, pad, plotW, plotH, maxRe, maxIm };
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = plotColor("--plot-lhp"); ctx.fillRect(pad.left, pad.top, Math.max(0, x(0) - pad.left), plotH);
  ctx.fillStyle = plotColor("--plot-rhp"); ctx.fillRect(x(0), pad.top, Math.max(0, pad.left + plotW - x(0)), plotH);
  ctx.strokeStyle = plotColor("--plot-grid"); ctx.lineWidth = 1;
  for (let i = 0; i <= 6; i++) { const gx = pad.left + i * plotW / 6, gy = pad.top + i * plotH / 4; ctx.beginPath(); ctx.moveTo(gx, pad.top); ctx.lineTo(gx, pad.top + plotH); ctx.stroke(); ctx.beginPath(); ctx.moveTo(pad.left, gy); ctx.lineTo(pad.left + plotW, gy); ctx.stroke(); }
  ctx.strokeStyle = plotColor("--plot-axis"); ctx.beginPath(); ctx.moveTo(x(0), pad.top); ctx.lineTo(x(0), pad.top + plotH); ctx.stroke(); ctx.beginPath(); ctx.moveTo(pad.left, y(0)); ctx.lineTo(pad.left + plotW, y(0)); ctx.stroke();
  ctx.fillStyle = plotColor("--plot-text"); ctx.font = "11px DM Sans, system-ui, sans-serif"; ctx.textAlign = "center"; ctx.fillText("real part, σ (rad/s)", pad.left + plotW / 2, height - 4);
  ctx.save(); ctx.translate(11, pad.top + plotH / 2); ctx.rotate(-Math.PI / 2); ctx.fillText("imaginary part, jω", 0, 0); ctx.restore();
  const complex = poles.find((p) => p.im > 1e-7);
  if (complex) {
    const wn = Math.hypot(complex.re, complex.im);
    if (wn < maxRe * 1.4 && wn < maxIm * 1.4) {
      ctx.strokeStyle = plotColor("--plot-guide"); ctx.setLineDash([4, 4]); ctx.beginPath();
      for (let i = 0; i <= 120; i++) { const a = i / 120 * 2 * Math.PI, px = x(wn * Math.cos(a)), py = y(wn * Math.sin(a)); if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py); }
      ctx.closePath(); ctx.stroke(); ctx.setLineDash([]);
    }
    ctx.strokeStyle = plotColor("--plot-guide"); ctx.setLineDash([4, 4]); ctx.beginPath(); ctx.moveTo(x(0), y(0)); ctx.lineTo(x(complex.re), y(complex.im)); ctx.moveTo(x(0), y(0)); ctx.lineTo(x(complex.re), y(-complex.im)); ctx.stroke(); ctx.setLineDash([]);
  }
  poles.forEach((pole, i) => {
    const px = x(pole.re), py = y(pole.im), color = COLORS.output;
    ctx.save(); ctx.shadowColor = color; ctx.shadowBlur = 10; ctx.strokeStyle = color; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(px - 5, py - 5); ctx.lineTo(px + 5, py + 5); ctx.moveTo(px - 5, py + 5); ctx.lineTo(px + 5, py - 5); ctx.stroke(); ctx.restore();
    ctx.fillStyle = plotColor("--plot-text"); ctx.font = "9px DM Mono, monospace"; ctx.textAlign = px > width - 55 ? "right" : "left"; ctx.fillText(`p${i + 1}`, px + (px > width - 55 ? -8 : 8), py - 7);
  });
}

function timeMetricsForPlot(metrics) {
  if (state.input !== "step" || metrics.finalValue === null || !Number.isFinite(metrics.finalValue)) return null;
  return metrics;
}
function drawPlotPill(ctx, label, pointX, pointY, bounds) {
  ctx.save();
  ctx.font = "10px DM Sans, system-ui, sans-serif";
  const width = ctx.measureText(label).width + 12, height = 18;
  const left = Math.max(bounds.left + 2, Math.min(bounds.right - width - 2, pointX - width / 2));
  const top = Math.max(bounds.top + 2, Math.min(bounds.bottom - height - 2, pointY - height - 5));
  ctx.beginPath(); ctx.roundRect(left, top, width, height, 8);
  ctx.fillStyle = "#25292e"; ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,.13)"; ctx.lineWidth = 1; ctx.stroke();
  ctx.fillStyle = "#e6eaec"; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(label, left + width / 2, top + height / 2 + .5);
  ctx.restore();
}
function quantile(values, q) { const a = values.filter(Number.isFinite).map(Math.abs).sort((x, y) => x - y); return a.length ? a[Math.min(a.length - 1, Math.floor(q * (a.length - 1)))] : 1; }
function drawResponse(points, options = {}) {
  const { ctx, width, height } = setupCanvas($("#response-chart"));
  if (!width || !height || !points?.length) return;
  const pad = { left: 50, right: 15, top: 14, bottom: 26 }, plotW = width - pad.left - pad.right, plotH = height - pad.top - pad.bottom;
  const traces = options.traces || [{ points, color: COLORS.output, name: "y(t)" }];
  let raw = traces.flatMap((trace) => trace.points.map((p) => p.y));
  if (state.showInput && state.input !== "impulse") raw = raw.concat(points.map((p) => p.r));
  const clip = Math.max(1, quantile(raw, options.unstable ? .94 : .995));
  const visible = raw.map((v) => Math.max(-clip, Math.min(clip, v))).filter(Number.isFinite);
  let minY = Math.min(0, ...visible), maxY = Math.max(0, ...visible);
  if (Math.abs(maxY - minY) < 1e-12) { maxY += 1; minY -= 1; }
  const margin = (maxY - minY) * .12; minY -= margin; maxY += margin;
  const duration = points[points.length - 1].t || 1, x = (t) => pad.left + t / duration * plotW;
  const y = (v) => pad.top + (maxY - Math.max(minY, Math.min(maxY, v))) / (maxY - minY) * plotH;
  ctx.clearRect(0, 0, width, height);
  ctx.strokeStyle = plotColor("--plot-grid"); ctx.lineWidth = 1;
  const yStep = niceStep(maxY - minY), yStart = Math.ceil(minY / yStep) * yStep;
  ctx.font = "11px DM Sans, system-ui, sans-serif"; ctx.textAlign = "right"; ctx.fillStyle = plotColor("--plot-text");
  for (let v = yStart; v <= maxY; v += yStep) { const gy = y(v); ctx.beginPath(); ctx.moveTo(pad.left, gy); ctx.lineTo(pad.left + plotW, gy); ctx.stroke(); ctx.fillText(fmt(v, 3), pad.left - 7, gy + 3); }
  for (let i = 0; i <= 5; i++) { const t = duration * i / 5, gx = x(t); ctx.beginPath(); ctx.moveTo(gx, pad.top); ctx.lineTo(gx, pad.top + plotH); ctx.stroke(); ctx.textAlign = "center"; ctx.fillText(fmt(t, 3), gx, height - 7); }
  if (minY <= 0 && maxY >= 0) { ctx.strokeStyle = plotColor("--plot-axis"); ctx.beginPath(); ctx.moveTo(pad.left, y(0)); ctx.lineTo(pad.left + plotW, y(0)); ctx.stroke(); }
  if (!options.traces && timeMetricsForPlot(options.metrics || {})) {
    const m = options.metrics, target = m.finalValue, band = .02 * Math.max(Math.abs(target), 1e-8);
    ctx.save(); ctx.setLineDash([5, 4]); ctx.strokeStyle = plotColor("--plot-annotation"); ctx.lineWidth = 1;
    [target, target + band, target - band].forEach((v) => { ctx.beginPath(); ctx.moveTo(pad.left, y(v)); ctx.lineTo(pad.left + plotW, y(v)); ctx.stroke(); });
    ctx.restore();
    if (m.peakTime !== null) {
      ctx.fillStyle = COLORS.output; ctx.beginPath(); ctx.arc(x(m.peakTime), y(m.peakValue), 4, 0, 2 * Math.PI); ctx.fill();
      drawPlotPill(ctx, "Peak", x(m.peakTime), y(m.peakValue), { left: pad.left, right: pad.left + plotW, top: pad.top, bottom: pad.top + plotH });
    }
    if (Number.isFinite(m.settlingTime)) {
      ctx.save(); ctx.strokeStyle = COLORS.stable; ctx.setLineDash([3, 4]); ctx.beginPath(); ctx.moveTo(x(m.settlingTime), pad.top); ctx.lineTo(x(m.settlingTime), pad.top + plotH); ctx.stroke(); ctx.restore();
      drawPlotPill(ctx, "2% settle", x(m.settlingTime), pad.top + 24, { left: pad.left, right: pad.left + plotW, top: pad.top, bottom: pad.top + plotH });
    }
    ctx.fillStyle = COLORS.output; ctx.beginPath(); ctx.arc(x(duration), y(target), 3.5, 0, 2 * Math.PI); ctx.fill();
    drawPlotPill(ctx, "Final", x(duration), y(target), { left: pad.left, right: pad.left + plotW, top: pad.top, bottom: pad.top + plotH });
  }
  if (state.showInput && state.input === "impulse") {
    const zeroY = y(0), topY = pad.top + 9; ctx.strokeStyle = COLORS.reference; ctx.fillStyle = COLORS.reference; ctx.beginPath(); ctx.moveTo(x(0), zeroY); ctx.lineTo(x(0), topY); ctx.stroke(); ctx.beginPath(); ctx.moveTo(x(0), topY - 4); ctx.lineTo(x(0) - 4, topY + 2); ctx.lineTo(x(0) + 4, topY + 2); ctx.closePath(); ctx.fill();
  } else if (state.showInput) {
    ctx.save(); ctx.strokeStyle = COLORS.reference; ctx.lineWidth = 1.4; ctx.setLineDash([5, 4]); ctx.beginPath(); points.forEach((p, i) => i ? ctx.lineTo(x(p.t), y(p.r)) : ctx.moveTo(x(p.t), y(p.r))); ctx.stroke(); ctx.restore();
  }
  traces.forEach((trace) => {
    ctx.save(); ctx.strokeStyle = trace.color; ctx.lineWidth = trace.width || 2.1; ctx.shadowColor = trace.color; ctx.shadowBlur = 6; ctx.beginPath();
    trace.points.forEach((p, i) => i ? ctx.lineTo(x(p.t), y(p.y)) : ctx.moveTo(x(p.t), y(p.y)));
    ctx.stroke(); ctx.restore();
  });
  if (state.hoverIndex !== null && !options.traces) {
    const p = points[state.hoverIndex]; if (p) {
      ctx.save(); ctx.strokeStyle = plotColor("--plot-annotation"); ctx.setLineDash([3, 4]); ctx.beginPath(); ctx.moveTo(x(p.t), pad.top); ctx.lineTo(x(p.t), pad.top + plotH); ctx.stroke(); ctx.setLineDash([]); ctx.fillStyle = COLORS.output; ctx.beginPath(); ctx.arc(x(p.t), y(p.y), 4, 0, Math.PI * 2); ctx.fill(); ctx.restore();
      const tip = $("#chart-tooltip"); tip.hidden = false; tip.innerHTML = `<b>t = ${fmt(p.t, 4)} s</b><br>y(t) = ${fmt(p.y, 5)}${state.showInput ? `<br>r(t) = ${state.input === "impulse" ? "δ(t)" : fmt(p.r, 5)}` : ""}`;
      tip.style.left = `${Math.min(width - 125, Math.max(8, x(p.t) + 12))}px`; tip.style.top = `${Math.max(2, y(p.y) - 54)}px`;
    }
  } else $("#chart-tooltip").hidden = true;
}
let responseMorphFrame = 0;
function cancelResponseMorph() {
  if (responseMorphFrame) cancelAnimationFrame(responseMorphFrame);
  responseMorphFrame = 0;
}
function morphResponseCurve(fromPoints, toPoints, options) {
  cancelResponseMorph();
  if (reducedMotion || !fromPoints?.length || fromPoints.length === toPoints.length && fromPoints.every((point, index) => point.y === toPoints[index].y && point.r === toPoints[index].r)) {
    drawResponse(toPoints, options);
    return;
  }
  const start = performance.now(), duration = 260;
  const paint = (now) => {
    const progress = Math.min(1, (now - start) / duration), eased = 1 - (1 - progress) ** 3;
    const lastIndex = Math.max(0, fromPoints.length - 1);
    const blended = toPoints.map((point, index) => {
      const oldIndex = Math.round(index / Math.max(1, toPoints.length - 1) * lastIndex), previous = fromPoints[oldIndex];
      return { ...point, y: previous.y + (point.y - previous.y) * eased, r: previous.r + (point.r - previous.r) * eased };
    });
    drawResponse(blended, options);
    if (progress < 1) responseMorphFrame = requestAnimationFrame(paint);
    else responseMorphFrame = 0;
  };
  responseMorphFrame = requestAnimationFrame(paint);
}
function niceStep(span) { if (!(span > 0) || !Number.isFinite(span)) return 1; const raw = span / 5, power = 10 ** Math.floor(Math.log10(raw)), f = raw / power; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * power; }

function compareModels() {
  return [
    { model: { order: 1, gain: 1, coeffDesc: [1], numerator: 1 }, label: "1st order", color: COLORS.first },
    { model: { order: 2, gain: 1, coeffDesc: [1.2, 9], numerator: 9 }, label: "2nd order", color: COLORS.second },
    { model: { order: 3, gain: 1, coeffDesc: [6, 16.85, 39.2], numerator: 39.2 }, label: "3rd order", color: COLORS.third }
  ];
}
function setLegend(compare) {
  const legend = $(".response-heading .legend");
  if (compare) legend.innerHTML = compareModels().map((m) => `<span><i class="legend-line" style="background:${m.color}"></i>${m.label}</span>`).join("") + (state.showInput ? `<span><i class="legend-line ref-line"></i>r(t)</span>` : "");
  else legend.innerHTML = `<span><i class="legend-line output-line"></i> y(t)</span>${state.showInput ? `<span><i class="legend-line ref-line"></i>${state.input === "impulse" ? "δ(t) marker" : "r(t)"}</span>` : ""}`;
}
function runSimulation() {
  validationMessage.hidden = true;
  try {
    const previousPoints = state.lastResult?.result.points;
    const model = readModel(), poles = model.roots || realRoots(model.coeffDesc), requested = Number($("#duration").value || 0);
    if (!Number.isFinite(requested) || requested < 0) throw new Error("Time window must be 0 (automatic) or a positive number of seconds.");
    if (requested > 300) throw new Error("Time window must be 300 seconds or less.");
    const result = simulate(model, poles, state.input, requested), metrics = responseMetrics(result.points, model, poles, state.input);
    state.lastResult = { model, poles, result, metrics };
    equation.textContent = model.formula;
    renderMetrics(metrics, model, poles, state.input);
    drawPoleChart(poles);
    if (state.compare) {
      const traces = compareModels().map((item) => ({ ...item, points: simulate(item.model, realRoots(item.model.coeffDesc), state.input, result.duration, result.duration).points }));
      cancelResponseMorph();
      drawResponse(result.points, { traces, unstable: metrics.status === "Unstable" });
    } else morphResponseCurve(previousPoints, result.points, { metrics, unstable: metrics.status === "Unstable" });
    setLegend(state.compare);
    $("#window-caption").textContent = `${fmt(result.duration, 4)} s window${state.compare ? " · sample models" : ""}`;
  } catch (error) {
    validationMessage.textContent = error.message || "Check the model parameters and try again.";
    validationMessage.hidden = false;
  }
}
function scheduleSimulation() {
  if (state.simulationFrame) cancelAnimationFrame(state.simulationFrame);
  state.simulationFrame = requestAnimationFrame(() => { state.simulationFrame = 0; runSimulation(); });
}

function applyDraggedPoles(nextPoles) {
  if (state.order === 1) {
    const re = nextPoles[0].re; if (Math.abs(re) < 1e-4) return false;
    setVal("tau", -1 / re); return true;
  }
  if (state.order === 2) {
    const complex = nextPoles.some((p) => Math.abs(p.im) > 1e-5);
    if (complex) {
      const p = nextPoles.find((item) => item.im > 0) || nextPoles[0], wn = Math.hypot(p.re, p.im);
      setVal("wn", wn); setVal("zeta", -p.re / wn);
    } else {
      const product = nextPoles[0].re * nextPoles[1].re; if (product <= 1e-8) return false;
      const wn = Math.sqrt(product); setVal("wn", wn); setVal("zeta", -(nextPoles[0].re + nextPoles[1].re) / (2 * wn));
    }
    return true;
  }
  if (state.thirdMode === "pole") {
    if (state.poleType === "pair") {
      const real = nextPoles.find((p) => Math.abs(p.im) < 1e-6), complex = nextPoles.find((p) => p.im > 1e-6) || nextPoles.find((p) => Math.abs(p.im) >= 1e-6);
      if (real) setVal("p1", real.re); if (complex) { setVal("sigma", complex.re); setVal("wd", Math.abs(complex.im)); }
    } else nextPoles.forEach((p, i) => setVal(`p${i + 1}`, p.re));
  } else {
    const scale = readNumber("a3", "Coefficient a₃"), coeff = polynomialFromRoots(nextPoles);
    setVal("a2", coeff[0] * scale); setVal("a1", coeff[1] * scale); setVal("a0", coeff[2] * scale);
  }
  return true;
}

function pointToCanvas(event, canvas) { const rect = canvas.getBoundingClientRect(); return { x: event.clientX - rect.left, y: event.clientY - rect.top }; }
const poleCanvas = $("#pole-chart");
poleCanvas.addEventListener("pointerdown", (event) => {
  const result = state.lastResult, map = state.poleMap; if (!result || !map) return;
  const point = pointToCanvas(event, poleCanvas); let nearest = -1, best = 14;
  result.poles.forEach((p, i) => { const d = Math.hypot(map.x(p.re) - point.x, map.y(p.im) - point.y); if (d < best) { best = d; nearest = i; } });
  if (nearest >= 0) { state.dragging = { index: nearest, domain: { maxRe: map.maxRe, maxIm: map.maxIm }, initialMap: map }; poleCanvas.setPointerCapture(event.pointerId); poleCanvas.classList.add("dragging"); }
});
poleCanvas.addEventListener("pointermove", (event) => {
  if (state.dragging) {
    const point = pointToCanvas(event, poleCanvas), map = state.dragging.initialMap;
    const re = ((point.x - map.pad.left) / map.plotW * 2 - 1) * map.maxRe, im = (1 - (point.y - map.pad.top) / map.plotH * 2) * map.maxIm;
    const roots = state.lastResult.poles.map((p) => ({ ...p })), selected = roots[state.dragging.index];
    if (Math.abs(selected.im) > 1e-6) {
      const absIm = Math.max(.01, Math.abs(im)); roots.forEach((p) => { if (Math.abs(p.im) > 1e-6) { p.re = re; p.im = Math.sign(p.im) * absIm; } });
    } else selected.re = re;
    if (applyDraggedPoles(roots)) { clearPresetSelection(); renderFieldValues(); scheduleSimulation(); }
  } else if (state.lastResult) {
    const map = state.poleMap, p = pointToCanvas(event, poleCanvas);
    const overPole = state.lastResult.poles.some((item) => Math.hypot(map.x(item.re) - p.x, map.y(item.im) - p.y) < 12);
    poleCanvas.style.cursor = overPole ? "grab" : "crosshair";
  }
});
function releasePoleDrag() { state.dragging = null; poleCanvas.classList.remove("dragging"); if (state.lastResult) drawPoleChart(state.lastResult.poles); }
poleCanvas.addEventListener("pointerup", releasePoleDrag); poleCanvas.addEventListener("pointercancel", releasePoleDrag);
function renderFieldValues() {
  parameterFields.querySelectorAll(".number-control").forEach((input) => {
    input.value = val(input.id); const range = parameterFields.querySelector(`[data-for="${input.id}"]`);
    if (range) range.value = String(Math.max(Number(range.min), Math.min(Number(range.max), Number(val(input.id)))));
  });
}

const responseCanvas = $("#response-chart");
responseCanvas.addEventListener("pointermove", (event) => {
  if (!state.lastResult || state.compare) return;
  cancelResponseMorph();
  const rect = responseCanvas.getBoundingClientRect(), x = event.clientX - rect.left, padLeft = 50, padRight = 15, plotW = rect.width - padLeft - padRight;
  const t = Math.max(0, Math.min(1, (x - padLeft) / plotW)) * state.lastResult.result.duration;
  state.hoverIndex = Math.round(t / state.lastResult.result.duration * (state.lastResult.result.points.length - 1));
  drawResponse(state.lastResult.result.points, { metrics: state.lastResult.metrics, unstable: state.lastResult.metrics.status === "Unstable" });
});
responseCanvas.addEventListener("pointerleave", () => { cancelResponseMorph(); state.hoverIndex = null; if (state.lastResult) drawResponse(state.lastResult.result.points, { metrics: state.lastResult.metrics, unstable: state.lastResult.metrics.status === "Unstable" }); });

function downloadBlob(blob, filename) { const link = document.createElement("a"), url = URL.createObjectURL(blob); link.href = url; link.download = filename; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); }
$("#export-json").addEventListener("click", () => {
  if (!state.lastResult) return;
  const { model, poles, result, metrics } = state.lastResult;
  const exportData = { exportedAt: new Date().toISOString(), order: model.order, model, input: state.input, poles, durationSeconds: result.duration, metrics, response: result.points, comparedOrders: state.compare };
  downloadBlob(new Blob([JSON.stringify(exportData, null, 2)], { type: "application/json" }), "time-domain-simulation.json");
});
$("#export-csv").addEventListener("click", () => {
  if (!state.lastResult) return;
  const { model, poles, result, metrics } = state.lastResult;
  const quote = (value) => `"${String(value).replaceAll('"', '""')}"`;
  const parameterEntries = Object.entries(state.forms[state.order]).filter(([key]) => document.getElementById(key));
  const lines = [
    `# system_order,${model.order}`, `# input,${state.input}`,
    ...parameterEntries.map(([key, value]) => `# parameter_${key},${quote(value)}`),
    `# stability,${quote(metrics.status)}`, `# steady_state,${quote(metrics.steadyState)}`, `# steady_state_error,${quote(metrics.error)}`,
    `# rise_time_s,${metrics.riseTime === null ? "N/A" : metrics.riseTime}`, `# peak_time_s,${metrics.peakTime === null ? "N/A" : metrics.peakTime}`,
    `# overshoot_percent,${metrics.overshoot === null ? "N/A" : metrics.overshoot}`, `# settling_time_s,${metrics.settlingTime === null ? "N/A" : metrics.settlingTime}`,
    `# poles,${quote(poles.map(formatPole).join("; "))}`, "", "time_s,output_y,reference_r",
    ...result.points.map((p) => `${p.t},${p.y},${p.r}`)
  ];
  downloadBlob(new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8" }), "time-domain-response.csv");
});
$("#export-png").addEventListener("click", () => $("#response-chart").toBlob((blob) => blob && downloadBlob(blob, "time-domain-response.png")));

document.querySelectorAll("[data-order]").forEach((button) => button.addEventListener("click", () => { state.order = Number(button.dataset.order); renderParameters(); runSimulation(); }));
$("#third-mode-control").addEventListener("click", (event) => {
  const mode = event.target.closest("[data-third-mode]"), type = event.target.closest("[data-pole-type]");
  if (mode) { state.thirdMode = mode.dataset.thirdMode; renderParameters(); runSimulation(); }
  if (type) { state.poleType = type.dataset.poleType; renderParameters(); runSimulation(); }
});
document.querySelectorAll("[data-input]").forEach((button) => button.addEventListener("click", () => {
  state.input = button.dataset.input; document.querySelectorAll("[data-input]").forEach((item) => item.classList.toggle("selected", item === button)); runSimulation();
}));
$("#duration").addEventListener("input", scheduleSimulation);
$("#simulate").addEventListener("click", runSimulation);
$("#show-input").addEventListener("change", (event) => { state.showInput = event.target.checked; if (state.lastResult) runSimulation(); });
$("#compare-orders").addEventListener("change", (event) => { state.compare = event.target.checked; if (state.lastResult) runSimulation(); });
$("#theme-toggle").addEventListener("click", () => {
  state.theme = state.theme === "dark" ? "light" : "dark"; document.body.dataset.theme = state.theme;
  $("#theme-toggle .theme-icon").textContent = state.theme === "dark" ? "☼" : "☾";
  $("#theme-toggle").setAttribute("aria-label", `Switch to ${state.theme === "dark" ? "light" : "dark"} theme`);
  if (state.lastResult) runSimulation();
});
window.addEventListener("resize", () => { if (state.lastResult) runSimulation(); });

// Landing-page branding and in-page scrolling navigation.
document.querySelectorAll("[data-brand-name]").forEach((element) => { element.textContent = LANDING_COPY.brand; });
document.querySelectorAll("[data-headline-line]").forEach((element) => { element.textContent = LANDING_COPY.headline[Number(element.dataset.headlineLine)] ?? ""; });
document.querySelector("[data-watermark]")?.replaceChildren(LANDING_COPY.watermark);
document.querySelector(".landing-headline")?.setAttribute("aria-label", LANDING_COPY.headline.join(" "));
document.querySelectorAll(".landing-links a").forEach((element, index) => { element.textContent = LANDING_COPY.navigation[index] ?? element.textContent; });
document.querySelector(".landing-logo")?.setAttribute("aria-label", `${LANDING_COPY.brand} home`);
document.title = `${LANDING_COPY.brand} | Time-Domain Analysis Simulator`;
const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
const landingArm3D = window.createPolelabArm3D?.($("#robot-stage")) ?? { setPose() {}, resize() {}, dispose() {} };
window.addEventListener("resize", () => landingArm3D.resize());

function showSimulator(event, targetSelector = "#simulator") {
  event?.preventDefault();
  document.querySelector(targetSelector)?.scrollIntoView({ behavior: reducedMotion ? "auto" : "smooth", block: "start" });
}

function showLanding(event) {
  event?.preventDefault();
  window.scrollTo({ top: 0, behavior: reducedMotion ? "auto" : "smooth" });
}

document.querySelectorAll("[data-enter-simulator]").forEach((link) => link.addEventListener("click", (event) => showSimulator(event, "#simulator")));
document.querySelectorAll("[data-enter-target]").forEach((link) => link.addEventListener("click", (event) => showSimulator(event, link.dataset.enterTarget)));
document.querySelectorAll("[data-return-home]").forEach((link) => link.addEventListener("click", showLanding));

document.querySelectorAll("[data-step]").forEach((button) => {
  button.setAttribute("aria-pressed", String(button.classList.contains("active")));
  button.addEventListener("click", () => {
    document.querySelectorAll("[data-step]").forEach((item) => {
      const active = item === button;
      item.classList.toggle("active", active);
      item.setAttribute("aria-pressed", String(active));
    });
  });
});

// Each arm axis follows θ̈ + 2ζωₙθ̇ + ωₙ²(θ − θref) = 0.
const ARM_ZETA = .45, ARM_WN = 4, ARM_DT = 1 / 120;
const armAxes = [
  { theta: 0, velocity: 0, target: .04 },
  { theta: 0, velocity: 0, target: .18 },
  { theta: 0, velocity: 0, target: -.13 },
  { theta: 0, velocity: 0, target: .10 },
  { theta: 0, velocity: 0, target: .05 },
  { theta: 0, velocity: 0, target: .08 }
];
const armHistory = [];
let armAnimationId = 0, armLastTime = 0, armAccumulator = 0;

function armAcceleration(theta, velocity, target) { return ARM_WN * ARM_WN * (target - theta) - 2 * ARM_ZETA * ARM_WN * velocity; }
function integrateArmAxis(axis, dt) {
  const f = (theta, velocity) => [velocity, armAcceleration(theta, velocity, axis.target)];
  const k1 = f(axis.theta, axis.velocity);
  const k2 = f(axis.theta + k1[0] * dt / 2, axis.velocity + k1[1] * dt / 2);
  const k3 = f(axis.theta + k2[0] * dt / 2, axis.velocity + k2[1] * dt / 2);
  const k4 = f(axis.theta + k3[0] * dt, axis.velocity + k3[1] * dt);
  axis.theta += dt * (k1[0] + 2 * k2[0] + 2 * k3[0] + k4[0]) / 6;
  axis.velocity += dt * (k1[1] + 2 * k2[1] + 2 * k3[1] + k4[1]) / 6;
}
function renderArmTelemetry() {
  landingArm3D.setPose(armAxes.map((axis) => axis.theta), armAxes.map((axis) => axis.velocity));
  $("#theta-reference").textContent = `${armAxes[1].target.toFixed(3)} rad`;
  $("#theta-live").textContent = `${armAxes[1].theta.toFixed(3)} rad`;
  armHistory.push(armAxes[1].theta); if (armHistory.length > 88) armHistory.shift();
  const spark = $("#arm-sparkline");
  if (spark && armHistory.length > 1) {
    const min = Math.min(0, ...armHistory), max = Math.max(armAxes[1].target, ...armHistory, .01), span = Math.max(.01, max - min);
    const path = armHistory.map((theta, i) => `${i ? "L" : "M"}${(i / (armHistory.length - 1) * 220).toFixed(1)} ${(31 - (theta - min) / span * 25).toFixed(1)}`).join(" ");
    spark.setAttribute("d", path);
  }
}
function animateArm(now) {
  if (reducedMotion || !landingArmVisible) { armAnimationId = 0; return; }
  if (!armLastTime) armLastTime = now;
  armAccumulator += Math.min(.05, Math.max(0, (now - armLastTime) / 1000)); armLastTime = now;
  while (armAccumulator >= ARM_DT) { armAxes.forEach((axis) => integrateArmAxis(axis, ARM_DT)); armAccumulator -= ARM_DT; }
  renderArmTelemetry();
  armAnimationId = requestAnimationFrame(animateArm);
}
function startArmAnimation() {
  if (!reducedMotion && !armAnimationId) { armLastTime = 0; armAnimationId = requestAnimationFrame(animateArm); }
}
let landingArmVisible = true;
if ("IntersectionObserver" in window) {
  const armVisibilityObserver = new IntersectionObserver(([entry]) => {
    landingArmVisible = entry.isIntersecting;
    if (landingArmVisible) startArmAnimation();
  }, { threshold: 0.02 });
  armVisibilityObserver.observe($("#robot-stage"));
}
const landingHero = $(".landing-hero");
landingHero.addEventListener("pointermove", (event) => {
  if (reducedMotion) return;
  const rect = landingHero.getBoundingClientRect();
  const mx = Math.max(-1, Math.min(1, (event.clientX - rect.left - rect.width * .58) / (rect.width * .42)));
  const my = Math.max(-1, Math.min(1, (event.clientY - rect.top - rect.height * .48) / (rect.height * .5)));
  armAxes[1].target = .18 + mx * .28;
  armAxes[2].target = -.13 - mx * .2 + my * .12;
  armAxes[3].target = .10 + mx * .18 - my * .08;
});
landingHero.addEventListener("pointerleave", () => {
  if (reducedMotion) return;
  armAxes[1].target = .18; armAxes[2].target = -.13; armAxes[3].target = .10;
});
if (reducedMotion) { armAxes.forEach((axis) => { axis.theta = axis.target; }); renderArmTelemetry(); }
else startArmAnimation();

renderParameters();
runSimulation();

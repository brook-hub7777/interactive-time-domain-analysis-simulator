# Time-Domain Analysis Simulator

A browser-only POLELAB experience with a full-screen laboratory landing page followed by the first-, second-, and third-order continuous-time LTI simulator. It uses plain HTML, CSS, JavaScript, and a locally bundled Three.js robot arm, so it can be opened directly without a package install or backend.

## Run it

Open `index.html` in a current desktop or tablet browser. For a local web-server preview, run `python -m http.server 8000` from this folder and visit `http://localhost:8000`. The simulator calculations work offline; Google Fonts are an optional online enhancement.

## Use the simulator

1. From the landing page, choose **Launch Simulator** or a simulator navigation link. The transition happens in-page without reloading. Use **Home** in the simulator header to return.
2. The landing robot starts with an underdamped second-order joint response (`ζ = 0.45`, `ωₙ = 4 rad/s`). Pointer movement changes three joint references; all six axes are integrated with RK4. Its live readout and sparkline show the reference and joint angle. The `LANDING_COPY` constant in `app.js` controls the landing brand, headline, navigation labels, and watermark.
3. Select the system order and edit the numeric fields or their synchronized sliders.
4. For order 3, choose pole mode or polynomial mode. Pole mode supports a real pole plus a complex pair, or three real poles.
5. Select impulse, step, ramp, or parabolic input. The dashed input reference is visible by default and can be hidden with its checkbox.
6. Drag a pole on the s-plane. Complex poles move as a symmetric conjugate pair; model controls update as the pole moves.
7. Set the time window to `0` for the automatic pole-based window or enter a custom duration. Select **Compare all 3 orders** to overlay representative models.
8. Use the preset buttons to load common second-order boundary cases or a third-order dominant-pair example. Presets remain editable.
9. Export the response plot as PNG, or the active system, poles, metrics, and response samples as JSON or CSV.

## Model forms

- **First order:** `G(s) = K / (τs + 1)`, where `τ ≠ 0`. Negative `τ` places its pole in the right half-plane.
- **Second order:** `G(s) = Kωₙ² / (s² + 2ζωₙs + ωₙ²)`, where `ωₙ > 0`. Any real `ζ` is supported, including negative damping and `ζ = 0`.
- **Third-order pole mode:** choose a real pole `p₁` and conjugate pair `σ ± jωd`, or three real poles. `K` is the DC gain when the denominator has a nonzero constant term.
- **Third-order polynomial mode:** `G(s) = b₀ / (a₃s³ + a₂s² + a₁s + a₀)`, with `a₃ ≠ 0`.

Transfer functions in this simulator have a constant numerator, so they are strictly proper and have no finite zeros. The pole chart therefore displays poles without zero markers.

## Numerical method

The denominator is normalized to a monic polynomial, then represented in controllable canonical form. With state `x`, input `u`, and output `y`, the simulation uses `ẋ = Ax + Bu` and `y = Cx`. A fixed-step fourth-order Runge–Kutta method integrates the actual step, ramp, or parabolic input. For an impulse, it applies the state jump `x(0+) = B` and then integrates the zero-input free response. The step size adapts to the selected time window and the largest pole frequency, with a sample limit to keep interaction responsive.

First- and second-order poles use their closed-form roots. Third-order polynomials use a real-coefficient cubic solution with a repeated-root tolerance; pole mode retains the user-entered roots directly. The s-plane labels decay time constants as `1/|Re(p)|`; a pole on the imaginary axis has an infinite decay time constant.

Rise time is measured between the 10% and 90% crossings of a finite step final value. Peak and overshoot come from the sampled step response. Settling time is the last exit from the ±2% band in the simulated window, so a custom window that ends too early can limit that estimate. For stable systems, steady-state values and errors use the DC gain and low-frequency transfer-function expansion; unstable or marginal systems report an unbounded steady-state error where the limit does not exist.

## Project files

- `index.html` — app structure and accessible controls.
- `styles.css` — responsive light and dark themes.
- `app.js` — system models, roots, RK4 simulation, metrics, canvas plots, dragging, comparison, and export.
- `arm3d.source.js` and `arm3d.bundle.js` — Three.js arm source and its standalone browser bundle.
- `THREE-LICENSE.txt` — MIT license for the vendored Three.js runtime.
- `OBSERVATIONS.md` — measured example responses and control-systems observations.

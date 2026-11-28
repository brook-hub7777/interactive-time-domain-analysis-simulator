# Observations from sample runs

The values below use unit step or the indicated input and the simulator's RK4 time grid. Small differences in the last digit can occur because peak, rise, and settling metrics are estimated from sampled points. Pole values and the steady-state calculations are analytic.

## First order: one real mode

For `G(s) = 2/(s + 1)` (`K = 2`, `τ = 1 s`), the pole is `−1 rad/s` and the response is `y(t) = 2(1 − e⁻ᵗ)`. The unit-step output rises monotonically to `2`, reaches 10–90% rise time `2.197 s`, has `0%` overshoot, and enters the ±2% band at about `3.92 s` (the exact value is `−ln(0.02) = 3.912 s`). It does not oscillate because it has only one real pole. For the same input, `eₛₛ = 1 − 2 = −1`. A unit ramp does not have a finite tracking error here because its DC gain is `2`, not `1`.

## Second order: damping controls ringing

For `K = 1`, `ωₙ = 3 rad/s`, and `ζ = 0.35`, the poles are `−1.05 ± j2.810 rad/s`. The unit-step response settles to `1`. Its sampled 10–90% rise time is about `0.463 s`, peak occurs at about `1.114 s`, and peak overshoot is about `30.9%`. The standard formula

`Mₚ = exp(−πζ / √(1 − ζ²))`

predicts `30.92%`. The response enters its 2% band at about `3.67 s`; the familiar envelope estimate `4/(ζωₙ)` is `3.81 s`. This model has zero step steady-state error. Its unit-ramp steady-state error is finite, about `2ζ/ωₙ = 0.233 s`, while parabolic tracking error grows without bound.

Increasing `ζ` to `1` gives a repeated pole at `−3 rad/s` and no overshoot. With `ζ = 1.4`, both poles are real and negative, giving an overdamped, non-oscillatory response. Setting `ζ = 0` moves the pair to `±j3 rad/s`: the unit-step output oscillates between `0` and `2` indefinitely and has no settling time. With `ζ = −0.2`, the poles move to `+0.6 ± j2.939 rad/s`, so the oscillations grow exponentially and the system is unstable.

## Third order: the slow mode dominates late time

In pole mode, use `K = 1`, `p₁ = −5`, and `σ ± jωd = −0.5 ± j2.8 rad/s`. The denominator becomes `s³ + 6s² + 13.09s + 40.45`, and the numerator is `40.45` so the DC gain is one. The complex pair creates ringing while the pole at `−5` decays quickly. In the sampled unit-step response the peak is about `1.487` at `1.319 s` (`48.7%` overshoot), rise time is about `0.488 s`, and settling time is about `7.238 s`. Although the real pole is farther left, the pair at real part `−0.5` controls the slow tail. The unit-step error tends to zero; the unit-ramp steady-state error is about `13.09/40.45 = 0.324 s`.

## Order, poles, and input shape

First-order systems have one exponential time scale and no oscillation. Second-order systems can oscillate when their poles are complex; the damping ratio predicts step overshoot. Third-order responses combine three modes, and a sufficiently slow pole often makes the other modes negligible late in time. Moving a stable dominant pole farther left speeds up decay; moving it toward the imaginary axis slows it. The imaginary part sets oscillation frequency.

The steady-state error depends on both the transfer function and the input. For a stable unit step it is `1 − G(0)` when the DC gain exists. A stable impulse response decays to zero, so its limiting error is zero. Ramp and parabolic inputs keep increasing; their tracking errors are finite only when the low-frequency gain and derivatives have the required matching values. At a marginal boundary, imaginary-axis modes do not decay; at an unstable boundary, a right-half-plane mode grows without bound.

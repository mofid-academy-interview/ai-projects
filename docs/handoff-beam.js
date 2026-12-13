/*
Handoff Beam by Isaiah Bjork, adapted for the text composer.
https://ui.isaiahbjork.com/handoff-beam.json

MIT License

Copyright (c) 2026 Isaiah Bjork

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
*/

const phases = ['idle', 'listening', 'thinking', 'speaking'];
const spans = [.18, .62, .34, .54];
const colors = [
  [[241, 130, 58], [255, 190, 113]],
  [[73, 113, 236], [151, 89, 226]],
  [[234, 117, 41], [242, 170, 64]],
  [[31, 170, 132], [46, 187, 205]],
];
const points = 64;

function bump(cycle) {
  return (1 + Math.cos(cycle * Math.PI * 2)) / 2;
}

function blend(weights, edge) {
  return [0, 1, 2].map((channel) => Math.round(weights.reduce(
    (value, weight, index) => value + weight * colors[index][edge][channel], 0,
  )));
}

function paint(context, width, height, weights, clock) {
  const [idle, listening, thinking, speaking] = weights;
  const span = width * weights.reduce((sum, weight, index) => sum + weight * spans[index], 0);
  const start = (width - span) / 2;
  const baseline = height - 2;
  const shimmer = -1.4 + 2.8 * ((clock / 1.5) % 1);
  const core = blend(weights, 0).join(',');
  const edge = blend(weights, 1).join(',');
  const gradient = context.createLinearGradient(start, 0, start + span, 0);
  gradient.addColorStop(0, `rgba(${edge},0)`);
  gradient.addColorStop(.24, `rgba(${edge},.65)`);
  gradient.addColorStop(.5, `rgba(${core},1)`);
  gradient.addColorStop(.76, `rgba(${edge},.65)`);
  gradient.addColorStop(1, `rgba(${edge},0)`);
  context.clearRect(0, 0, width, height);
  context.beginPath();
  for (let point = 0; point <= points; point++) {
    const fraction = point / points;
    const u = fraction * 2 - 1;
    const distance = Math.sqrt(u * u + .004);
    const taper = (1 - u * u) ** 2;
    const pulse = (u - shimmer) / .32;
    const drift = idle * .03 * bump(clock * .2)
      + listening * (.1 + .26 * bump(1.1 * distance + .55 * clock) + .1 * bump(2.4 * distance + .95 * clock))
      + thinking * (.08 + .34 * Math.exp(-pulse * pulse))
      + speaking * (.17 + .35 * bump(1.25 * distance - .62 * clock));
    const y = baseline - height * taper * drift;
    const x = start + fraction * span;
    if (point === 0) context.moveTo(x, y);
    else context.lineTo(x, y);
  }
  context.strokeStyle = gradient;
  context.lineCap = 'round';
  context.lineJoin = 'round';
  for (const [thickness, opacity] of [[12, .09], [5, .2], [1.65, .76 + .2 * thinking]]) {
    context.globalAlpha = opacity;
    context.lineWidth = thickness;
    context.stroke();
  }
  context.globalAlpha = 1;
}

export function mountHandoffBeam(form) {
  const canvas = form.querySelector('.handoff-beam');
  const context = canvas?.getContext('2d');
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const weights = [1, 0, 0, 0];
  let phase = 'idle';
  let width = 0;
  let height = 0;
  let onScreen = false;
  let frame = 0;
  let previousTime = 0;
  let clock = 0;
  let settleTimer;

  function draw(now) {
    frame = 0;
    if (!onScreen || document.hidden || !width || !height) {
      previousTime = 0;
      return;
    }
    const elapsed = previousTime ? Math.min((now - previousTime) / 1000, .05) : .016;
    previousTime = now;
    const motion = !reducedMotion.matches;
    const mix = motion ? 1 - Math.exp(-elapsed / .16) : 1;
    const target = phases.indexOf(phase);
    for (let index = 0; index < weights.length; index++) {
      weights[index] += (Number(index === target) - weights[index]) * mix;
    }
    if (motion) clock += elapsed;
    paint(context, width, height, weights, motion ? clock : .8);
    if (motion) wake();
  }

  function wake() {
    if (context && !frame && onScreen && !document.hidden && width && height) {
      frame = requestAnimationFrame(draw);
    }
  }

  function setPhase(nextPhase) {
    clearTimeout(settleTimer);
    if (phase !== nextPhase && nextPhase === 'thinking') clock = 0;
    phase = nextPhase;
    form.dataset.beamPhase = nextPhase;
    wake();
    if (nextPhase === 'speaking') {
      settleTimer = setTimeout(() => setPhase(form.contains(document.activeElement) ? 'listening' : 'idle'), 1100);
    }
  }

  form.addEventListener('focusin', () => {
    if (phase !== 'thinking') setPhase('listening');
  });
  form.addEventListener('focusout', (event) => {
    if (phase === 'listening' && !form.contains(event.relatedTarget)) setPhase('idle');
  });
  form.addEventListener('input', () => {
    if (phase !== 'thinking') setPhase('listening');
  });

  if (context && typeof ResizeObserver === 'function' && typeof IntersectionObserver === 'function') {
    canvas.dataset.ready = 'true';
    new ResizeObserver(([entry]) => {
      ({ width, height } = entry.contentRect);
      if (!width || !height) return;
      const ratio = Math.min(devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.round(width * ratio));
      canvas.height = Math.max(1, Math.round(height * ratio));
      context.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
      wake();
    }).observe(canvas);
    new IntersectionObserver(([entry]) => {
      onScreen = entry.isIntersecting;
      if (!onScreen) previousTime = 0;
      wake();
    }).observe(canvas);
    reducedMotion.addEventListener('change', wake);
    document.addEventListener('visibilitychange', wake);
  }
  return setPhase;
}

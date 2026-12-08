/* /Tirzepatide-LP Phase 1 only. No network, storage, analytics, or clinical decisions.
 * SURMOUNT-1: https://pubmed.ncbi.nlm.nih.gov/35658024/
 * 72-week mean loss: 15.0/19.5/20.9% at 5/10/15 mg; placebo + lifestyle 3.1%.
 * Intermediate points below are an explicitly labelled LINEAR ILLUSTRATION,
 * not observed trial timepoints, a forecast, a dosing guide, or a goal recommendation.
 */
(function (window, document) {
  "use strict";
  if (window.MmdTirzepatideLpPhase1Graphics) return;
  var body = document.getElementById("fnBody");
  if (!body) return;
  function $(id) { return document.getElementById(id); }
  var motion = window.matchMedia("(prefers-reduced-motion: reduce)");
  var panels = [$('fnBmiGraphic'), $('fnProjectionGraphic'), $('fnComparisonGraphic')];
  var visible = new WeakSet(), jobs = new WeakMap(), frames = new WeakMap();
  var screen = "", range = 26, shownBmi = 0;
  var MASK = ' data-hj-suppress data-cs-mask';
  function input(id) {
    var value = $(id).value.trim();
    if (!value) return null;
    var number = Number(value);
    return Number.isFinite(number) ? number : null;
  }
  function format(value, digits) {
    return Number(value).toLocaleString("en-US", { minimumFractionDigits: digits || 0, maximumFractionDigits: digits || 0 });
  }
  function measurements() {
    var ft = input("fFt"), inch = input("fIn"), weight = input("fWt");
    if (ft === null || ft < 3 || ft > 8 || inch === null || inch < 0 || inch > 11 || weight === null || weight < 50 || weight > 900) return null;
    var height = ft * 12 + inch;
    return { weight: weight, bmi: 703 * weight / (height * height) };
  }
  function projection(current, goal, weeks) {
    var lost = Math.min(Math.max(0, current - goal), current * 0.20 * Math.max(0, Math.min(72, weeks)) / 72);
    return { weight: current - lost, lost: lost, rate: weeks > 0 ? lost / weeks : 0 };
  }
  function stop(panel) {
    (jobs.get(panel) || []).forEach(function (job) { job.cancel(); });
    jobs.delete(panel);
    var frame = frames.get(panel);
    if (frame !== undefined) window.cancelAnimationFrame(frame);
    frames.delete(panel);
  }
  function animate(panel, el, keyframes) {
    if (motion.matches || !visible.has(panel) || !el || !el.animate) return;
    var job = el.animate(keyframes, { duration: 280, easing: "cubic-bezier(0.23, 1, 0.32, 1)" });
    var active = jobs.get(panel) || []; active.push(job); jobs.set(panel, active);
  }
  function count(panel, from, to, draw) {
    if (motion.matches || !visible.has(panel)) { draw(to); return; }
    var start = null;
    function step(now) {
      if (start === null) start = now;
      var progress = Math.min(1, (now - start) / 280), eased = 1 - Math.pow(1 - progress, 3);
      draw(from + (to - from) * eased);
      if (progress < 1) frames.set(panel, window.requestAnimationFrame(step));
      else frames.delete(panel);
    }
    frames.set(panel, window.requestAnimationFrame(step));
  }
  function renderBmi() {
    var panel = $('fnBmiGraphic'), data = measurements();
    stop(panel);
    $('fnBmiEmpty').hidden = !!data;
    $('fnBmiScale').hidden = !data;
    $('fnBmiNumber').hidden = !data;
    $('fnBmiResult').hidden = !data;
    $('fnBmiResultValue').textContent = data ? format(data.bmi, 1) : '';
    if (!data) {
      shownBmi = 0; $('fnBmiNumber').textContent = '';
      $('fnBmiArc').style.strokeDashoffset = '100';
      return;
    }
    var target = data.bmi, from = shownBmi;
    count(panel, from, target, function (number) {
      shownBmi = number;
      $('fnBmiNumber').textContent = format(number, 1);
      $('fnBmiArc').style.strokeDashoffset = String(100 * (1 - Math.min(number / 50, 1)));
    });
  }
  function renderComparison() {
    var panel = $('fnComparisonGraphic');
    stop(panel);
    panel.querySelectorAll('.fn-g-compare-fill').forEach(function (bar) {
      animate(panel, bar, [{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }]);
    });
  }
  function renderProjection() {
    var panel = $('fnProjectionGraphic'), data = measurements(), goal = input('fGoalWt');
    stop(panel);
    if (!data || goal === null || goal < 50 || goal > 900) {
      $('fnProjectionTitle').textContent = "Your goal, illustrated.";
      $('fnProjectionSummary').textContent = "Enter your current and goal weights on the previous screens to see the illustration.";
      $('fnProjectionSvg').innerHTML = '';
      ['fnLbsToGoal', 'fnPctToGoal', 'fnWeekly'].forEach(function (id) { $(id).textContent = '—'; });
      return;
    }
    var current = data.weight, distance = Math.max(0, current - goal), point = projection(current, goal, range);
    $('fnProjectionTitle').textContent = "Your goal: about " + format(goal, Number.isInteger(goal) ? 0 : 1) + " lbs. Let's see if a doctor-guided GLP-1 plan fits you.";
    $('fnProjectionContext').textContent = distance > 0 ? "A possible direction, not a promised result." : "Your goal is at or above your current weight. Your doctor can help you discuss an appropriate goal.";
    var label = range === 0 ? 'Today' : range === 13 ? '3 Months' : '6 Months';
    $('fnProjectionSummary').textContent = label + ' · ' + format(point.weight, 1) + ' lbs' + (range ? ' in this illustration' : ' starting weight');
    document.querySelectorAll('[data-projection-weeks]').forEach(function (button) {
      button.setAttribute('aria-pressed', Number(button.getAttribute('data-projection-weeks')) === range ? 'true' : 'false');
    });
    var graph = $('fnProjectionSvg'), left = 40, right = 302, top = 22, bottom = 126;
    var lower = Math.min(current * 0.8, goal < current ? goal : current * 0.8), span = Math.max(1, current - lower);
    function x(week) { return left + week / 26 * (right - left); }
    function y(weight) { return top + (current - weight) / span * (bottom - top); }
    var points = [];
    for (var week = 0; week <= 26; week++) points.push(x(week).toFixed(2) + ',' + y(projection(current, goal, week).weight).toFixed(2));
    var path = 'M' + points.join(' L'), activeX = x(range), activeY = y(point.weight);
    var svg = '';
    [current, current - span / 2, lower].forEach(function (weight) {
      svg += '<line' + MASK + ' x1="40" x2="302" y1="' + y(weight).toFixed(2) + '" y2="' + y(weight).toFixed(2) + '" class="fn-g-grid"/>';
      svg += '<text' + MASK + ' x="32" y="' + (y(weight) + 4).toFixed(2) + '" text-anchor="end" class="fn-g-axis">' + format(weight) + '</text>';
    });
    svg += '<text' + MASK + ' x="40" y="10" class="fn-g-axis">Weight (lbs)</text>';
    if (goal < current) {
      svg += '<line' + MASK + ' x1="40" x2="302" y1="' + y(goal).toFixed(2) + '" y2="' + y(goal).toFixed(2) + '" class="fn-g-goal"/>';
      svg += '<text' + MASK + ' x="302" y="' + (y(goal) - 7).toFixed(2) + '" text-anchor="end" class="fn-g-axis">Goal ' + format(goal, Number.isInteger(goal) ? 0 : 1) + '</text>';
    }
    svg += '<path' + MASK + ' d="' + path + ' L302,' + bottom + ' L40,' + bottom + ' Z" class="fn-g-area"/>';
    svg += '<path' + MASK + ' d="' + path + '" class="fn-g-line"/>';
    svg += '<line' + MASK + ' x1="' + activeX + '" x2="' + activeX + '" y1="22" y2="126" class="fn-g-guide"/>';
    svg += '<circle' + MASK + ' cx="' + activeX + '" cy="' + activeY.toFixed(2) + '" r="5" class="fn-g-point"/>';
    [[0, 'Today'], [13, '3 Months'], [26, '6 Months']].forEach(function (tick) {
      svg += '<text' + MASK + ' x="' + x(tick[0]) + '" y="151" text-anchor="' + (tick[0] === 0 ? 'start' : tick[0] === 26 ? 'end' : 'middle') + '" class="fn-g-axis">' + tick[1] + '</text>';
    });
    graph.innerHTML = svg;
    var line = graph.querySelector('.fn-g-line');
    if (!motion.matches && visible.has(panel) && line && line.getTotalLength) {
      var length = line.getTotalLength();
      // Masked SVG viewport reveal preserves the dashed "illustration" stroke.
      animate(panel, graph.querySelector('.fn-g-area'), [{ opacity: 0 }, { opacity: 1 }]);
      animate(panel, line, [{ strokeDasharray: String(length), strokeDashoffset: length }, { strokeDasharray: String(length), strokeDashoffset: 0 }]);
    }
    count(panel, 0, 1, function (progress) {
      $('fnLbsToGoal').textContent = format(distance * progress, 1);
      $('fnPctToGoal').textContent = format(distance / current * 100 * progress, 1) + '%';
      $('fnWeekly').textContent = range ? format(point.rate * progress, 2) : '—';
    });
  }
  function show(id) {
    screen = id;
    panels.forEach(stop);
    if (id === 'q-bmi') renderBmi();
    if (id === 'q-projection') renderProjection();
    if (id === 'q-goal') renderComparison();
  }
  if (window.IntersectionObserver) {
    var observer = new window.IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) { visible.delete(entry.target); stop(entry.target); return; }
        visible.add(entry.target);
        if (entry.target === $('fnBmiGraphic') && screen === 'q-bmi') renderBmi();
        if (entry.target === $('fnProjectionGraphic') && screen === 'q-projection') renderProjection();
        if (entry.target === $('fnComparisonGraphic') && screen === 'q-goal') renderComparison();
      });
    }, { root: body, threshold: 0.12 });
    panels.forEach(function (panel) { observer.observe(panel); });
  } else {
    panels.forEach(function (panel) { visible.add(panel); });
  }
  ['fFt', 'fIn', 'fWt'].forEach(function (id) { $(id).addEventListener('input', function () { if (screen === 'q-bmi') renderBmi(); }); });
  document.querySelectorAll('[data-projection-weeks]').forEach(function (button) {
    button.addEventListener('click', function () {
      if (screen !== 'q-projection' || $('funnel').hidden || $('funnel').hasAttribute('data-phase1-transition')) return;
      range = Number(button.getAttribute('data-projection-weeks')); renderProjection();
    });
  });
  function motionChanged() { show(screen); }
  if (motion.addEventListener) motion.addEventListener('change', motionChanged);
  Object.defineProperty(window, 'MmdTirzepatideLpPhase1Graphics', { value: Object.freeze({ show: show }), writable: false, configurable: false });
})(window, document);

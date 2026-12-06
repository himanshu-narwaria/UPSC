(function () {
  // the paper's own facts come in a data block (never run as code), so this script is the same file for every paper
  var DATA = JSON.parse(document.getElementById('paper-data').textContent);
  var PAPER = DATA.paper, SUBJECT = DATA.subject, FORMAT = DATA.format;
  var STORE = 'mock-paper-' + PAPER.id + '-v1';
  var LIMIT = PAPER.minutes * 60 * 1000;
  var $ = function (s, r) { return (r || document).querySelector(s) };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)) };
  var arts = $$('.q');
  var state = { answers: {}, marked: {}, startedAt: null, finishedAt: null, untimed: false, study: false };
  var mem = null;
  function load() {
    try { var s = JSON.parse(localStorage.getItem(STORE) || 'null'); if (s && typeof s === 'object') return s } catch (e) {}
    return mem;
  }
  function save() {
    mem = state;
    try { localStorage.setItem(STORE, JSON.stringify(state)) } catch (e) {}
  }
  var saved = load();
  if (saved) for (var k in state) if (saved[k] !== undefined) state[k] = saved[k];

  // The page asks its own questions before it clears or ends a sitting. The browser's confirm box is not
  // shown by every viewer (a phone's file viewer, a page shown inside another page), and there it answers no.
  var dlg = $('#ask'), onYes = null;
  function ask(text, yes, then) {
    if (!dlg.showModal) { if (window.confirm(text)) then(); return }
    $('#askText').textContent = text;
    $('#askYes').textContent = yes;
    onYes = then;
    dlg.showModal();
  }
  $('#askYes').addEventListener('click', function () { var f = onYes; onYes = null; dlg.close(); if (f) f() });
  $('#askNo').addEventListener('click', function () { onYes = null; dlg.close() });
  dlg.addEventListener('cancel', function () { onYes = null });
  // printing is refused when the page is shown inside another page, so the print buttons are not offered there
  var framed = false;
  try { framed = window.self !== window.top } catch (e) { framed = true }

  // palette
  var pal = $('#palette');
  arts.forEach(function (a) {
    var n = a.dataset.n, l = document.createElement('a');
    l.href = '#q' + n; l.textContent = n; l.id = 'p' + n; l.setAttribute('aria-label', 'Question ' + n);
    pal.appendChild(l);
  });
  pal.addEventListener('click', function () { setPalette(false) });
  function setPalette(open) {
    pal.hidden = !open;
    $('#togglePalette').setAttribute('aria-expanded', String(open));
  }
  $('#togglePalette').addEventListener('click', function () { setPalette(pal.hidden) });

  function paint() {
    var done = 0;
    arts.forEach(function (a) {
      var n = a.dataset.n, ans = state.answers[n];
      $$('input[type=radio]', a).forEach(function (i) { i.checked = i.value === ans });
      $('.markbox', a).checked = !!state.marked[n];
      var p = $('#p' + n);
      p.className = (ans ? 'done ' : '') + (state.marked[n] ? 'marked' : '');
      p.setAttribute('aria-label', 'Question ' + n + (ans ? ', answered' : ', not answered') + (state.marked[n] ? ', marked for review' : ''));
      if (ans) done++;
    });
    $('#count').textContent = done + ' of ' + PAPER.n + ' answered';
  }

  $('#questions').addEventListener('change', function (e) {
    if (state.finishedAt) return;
    var a = e.target.closest('.q'); if (!a) return;
    var n = a.dataset.n;
    if (e.target.type === 'radio') state.answers[n] = e.target.value;
    if (e.target.classList.contains('markbox')) { if (e.target.checked) state.marked[n] = 1; else delete state.marked[n] }
    save(); paint();
  });
  $('#questions').addEventListener('click', function (e) {
    if (!e.target.classList.contains('clear') || state.finishedAt) return;
    delete state.answers[e.target.closest('.q').dataset.n];
    save(); paint();
  });

  // clock
  var tick = null;
  function left() { return state.untimed ? Infinity : LIMIT - (Date.now() - state.startedAt) }
  function fmt(ms) {
    var s = Math.max(0, Math.ceil(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60;
    return h + ':' + (m < 10 ? '0' : '') + m + ':' + (x < 10 ? '0' : '') + x;
  }
  function clock() {
    var c = $('#clock');
    if (state.untimed) { c.textContent = 'No clock'; return }
    var l = left();
    c.textContent = fmt(l);
    c.classList.toggle('low', l < 10 * 60 * 1000);
    if (l <= 0) finish(state.startedAt + LIMIT);
  }
  function view(v) { document.body.dataset.view = v; window.scrollTo(0, 0) }

  function begin(untimed) {
    state = { answers: {}, marked: {}, startedAt: Date.now(), finishedAt: null, untimed: untimed, study: false };
    save(); sit();
  }
  function sit() {
    reset(); paint(); view('paper'); clock();
    clearInterval(tick); tick = setInterval(clock, 1000);
  }
  var passages = $$('.passage');
  function passagesFollow() {
    passages.forEach(function (p) {
      p.hidden = p.dataset.qs.split(' ').every(function (n) { var a = $('#q' + n); return !a || a.hidden });
    });
  }
  function reset() {
    passages.forEach(function (p) { p.hidden = false });
    arts.forEach(function (a) {
      a.className = 'q'; a.hidden = false;
      $('.after', a).hidden = true;
      $$('.opt', a).forEach(function (o) { o.classList.remove('key', 'miss') });
      $$('input', a).forEach(function (i) { i.disabled = false });
    });
  }

  function finish(at) {
    if (state.finishedAt) return;
    state.finishedAt = at || Date.now();
    save(); show();
  }
  function show() {
    clearInterval(tick);
    if (dlg.open) { onYes = null; dlg.close() }
    var right = 0, wrong = 0, blank = 0, bySub = {}, byFmt = {};
    arts.forEach(function (a) {
      var n = a.dataset.n, key = a.dataset.key, ans = state.answers[n];
      var r = ans === key ? 'right' : ans ? 'wrong' : 'blank';
      if (r === 'right') right++; else if (r === 'wrong') wrong++; else blank++;
      [[bySub, a.dataset.subject], [byFmt, a.dataset.format]].forEach(function (p) {
        var t = p[0][p[1]] || (p[0][p[1]] = { n: 0, right: 0, wrong: 0, blank: 0 });
        t.n++; t[r]++;
      });
      a.classList.add('is-' + r);
      $$('.opt', a).forEach(function (o) {
        if (o.dataset.k === key) o.classList.add('key');
        else if (o.dataset.k === ans) o.classList.add('miss');
      });
      $$('input', a).forEach(function (i) { i.disabled = true });
      $('.after', a).hidden = false;
      $('.verdict', a).textContent = state.study ? 'Answer: (' + key + ')'
        : r === 'right' ? 'Right: (' + key + ')'
        : r === 'wrong' ? 'Wrong. You marked (' + ans + '); the answer is (' + key + ')'
        : 'Left blank. The answer is (' + key + ')';
      var p = $('#p' + n); p.className = r === 'blank' ? '' : r;
    });
    var M = PAPER.mark || 2;
    var marks = right * M - wrong * M / 3;
    var rows = function (obj, names) {
      return Object.keys(obj).sort(function (x, y) { return obj[y].n - obj[x].n }).map(function (k) {
        var t = obj[k];
        return '<tr><td>' + (names[k] || k) + '</td><td>' + t.n + '</td><td>' + t.right + '</td><td>' + t.wrong + '</td><td>' + t.blank + '</td><td>' + (t.right * M - t.wrong * M / 3).toFixed(2) + '</td></tr>';
      }).join('');
    };
    var head = '<tr><th></th><th>Questions</th><th>Right</th><th>Wrong</th><th>Blank</th><th>Marks</th></tr>';
    var used = state.untimed || !state.startedAt ? '' : ' Time used: ' + fmt(Math.min(LIMIT, state.finishedAt - state.startedAt)) + '.';
    $('#result').innerHTML = state.study
      ? '<div class="result"><h2 class="flush">Reading with answers</h2><p>Nothing is scored. To sit the paper, start again.</p><div class="btns"><button type="button" id="again">Start again</button><button type="button" id="printKey">Print the key and explanations</button></div></div>'
      : '<div class="result"><h2 class="flush">Your result</h2>' +
        '<p class="score">' + marks.toFixed(2) + ' <small>out of ' + PAPER.n * M + '</small></p>' +
        '<p>' + right + ' right, ' + wrong + ' wrong, ' + blank + ' blank.' + used + ' Wrong answers cost you ' + (wrong * M / 3).toFixed(2) + ' marks.</p>' +
        '<p>' + PAPER.scale + '</p>' +
        '<div class="table-wrap"><table class="facts">' + head + rows(bySub, SUBJECT) + '</table></div>' +
        '<div class="table-wrap"><table class="facts">' + head + rows(byFmt, FORMAT) + '</table></div>' +
        '<div class="btns"><button type="button" id="again">Start again</button><button type="button" id="printKey">Print the key and explanations</button></div></div>';
    $('#again').addEventListener('click', function () {
      ask('Start again? Your answers to this paper will be cleared.', 'Start again', function () {
        state = { answers: {}, marked: {}, startedAt: null, finishedAt: null, untimed: false, study: false };
        save(); reset(); paint(); filter('all'); view('cover'); cover();
      });
    });
    $('#printKey').hidden = framed;
    $('#printKey').addEventListener('click', function () { printAs('print-key') });
    view('result');
    $('#result').focus({ preventScroll: true });
  }

  function filter(f) {
    $$('.filters button').forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.f === f)) });
    arts.forEach(function (a) {
      var n = a.dataset.n;
      a.hidden = !(f === 'all' || (f === 'wrong' && a.classList.contains('is-wrong')) || (f === 'blank' && a.classList.contains('is-blank')) || (f === 'marked' && state.marked[n]));
    });
    passagesFollow();
  }
  $$('.filters button').forEach(function (b) { b.addEventListener('click', function () { filter(b.dataset.f) }) });

  function printAs(cls) {
    document.body.classList.add(cls);
    var done = function () { document.body.classList.remove(cls); window.removeEventListener('afterprint', done) };
    window.addEventListener('afterprint', done);
    window.print();
  }

  function cover() {
    var going = state.startedAt && !state.finishedAt;
    $('#resume').hidden = !going;
  }
  // starting anything new while a sitting is under way asks first
  function fresh(text, yes, then) {
    if (state.startedAt && !state.finishedAt) ask(text, yes, then); else then();
  }
  var under = 'A sitting is already under way. Start a new one and clear its answers?';
  $('#start').addEventListener('click', function () { fresh(under, 'Start a new one', function () { begin(false) }) });
  $('#startUntimed').addEventListener('click', function () { fresh(under, 'Start a new one', function () { begin(true) }) });
  $('#resume').addEventListener('click', sit);
  $('#printPaper').hidden = framed;
  $('#printPaper').addEventListener('click', function () { printAs('print-paper') });
  $('#study').addEventListener('click', function () {
    fresh('A sitting is under way. Reading with answers will end it without a score. Go on?', 'Read with answers', function () {
      state = { answers: {}, marked: {}, startedAt: null, finishedAt: Date.now(), untimed: true, study: true };
      save(); show();
    });
  });
  $('#finish').addEventListener('click', function () {
    var n = Object.keys(state.answers).length;
    ask('Finish the paper? You have answered ' + n + ' of ' + PAPER.n + '. You cannot change answers afterwards.', 'Finish the paper', function () { finish() });
  });
  document.addEventListener('visibilitychange', function () { if (!document.hidden && state.startedAt && !state.finishedAt) clock() });

  // open where the student left off; a sitting whose time ran out while the page was closed is scored
  // as of the moment its time ran out
  if (state.finishedAt) { paint(); show() }
  else if (state.startedAt && !state.untimed && left() <= 0) { paint(); finish(state.startedAt + LIMIT) }
  else cover();
})();

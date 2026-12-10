// Build the mock papers a student opens. Each paper is written twice:
//
// - "Mock papers/<label> - GS Paper 1.html": one file holding its questions, key, explanations, fonts and
//   script. It opens by double-click, needs no server and no internet, and can be sent to someone as it is.
// - public/mock-papers/mock-<year>.html: the copy the app links to (Mocks, GS). The same page, but its script,
//   styles and fonts are files beside it (paper.js, paper.css, fonts/), so it runs under the hosted site's
//   Content-Security-Policy, which refuses inline scripts and styles. `npm run build` copies it into dist/.
//
//   node scripts/mock-build.mjs            every paper in data/mock-papers/
//   node scripts/mock-build.mjs mock-2027  one paper
//
// Both print as a question paper or as a key. Nothing here touches the app's own data or progress: a paper
// keeps its answers under its own name in the browser. Run `npm run build` afterwards for the app's copy.
import { readFileSync, writeFileSync, mkdirSync, readdirSync, copyFileSync, existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Marked } from 'marked'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const DATA = join(ROOT, 'data', 'mock-papers')
// MOCK_PAPERS_IN / MOCK_PAPERS_OUT / MOCK_PAPERS_SITE_OUT: build from and to other folders (used by the
// browser check). Given MOCK_PAPERS_OUT alone, the site copy is not written.
const IN = process.env.MOCK_PAPERS_IN || DATA
const OUT = process.env.MOCK_PAPERS_OUT || join(ROOT, 'Mock papers')
const SITE_OUT = process.env.MOCK_PAPERS_SITE_OUT || (process.env.MOCK_PAPERS_OUT ? null : join(ROOT, 'public', 'mock-papers'))
// the app's list of papers (Mocks, GS), so the app shows exactly the papers that were built
const LIST_OUT = SITE_OUT && !process.env.MOCK_PAPERS_SITE_OUT ? join(ROOT, 'src', 'data', 'mock-papers.json') : null
const FONTS = ['lexend.woff2', 'atkinson-hyperlegible-next.woff2']

const read = (p) => JSON.parse(readFileSync(p, 'utf8'))
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

const md = new Marked({
  gfm: true,
  breaks: false,
  renderer: {
    table(token) {
      const head = token.header.map((c) => `<th>${this.parser.parseInline(c.tokens)}</th>`).join('')
      const blankHead = token.header.every((c) => !c.text.trim())
      const rows = token.rows
        .map((r) => '<tr>' + r.map((c) => `<td>${this.parser.parseInline(c.tokens)}</td>`).join('') + '</tr>')
        .join('')
      return `<div class="table-wrap"><table>${blankHead ? '' : `<thead><tr>${head}</tr></thead>`}<tbody>${rows}</tbody></table></div>`
    },
    link({ href, tokens }) {
      const text = this.parser.parseInline(tokens)
      return /^https?:/.test(href) ? `<a href="${esc(href)}" target="_blank" rel="noopener noreferrer">${text}</a>` : text
    },
    html({ text }) {
      // powers and subscripts (7<sup>2027</sup>, CO<sub>2</sub>) are part of a question: without them
      // "7 to the power 2027" reads as 72027. Any other tag is left out, and the build stops and says so.
      const tag = String(text).trim()
      if (/^<\/?(sup|sub)>$/.test(tag)) return tag
      dropped.add(tag.slice(0, 40))
      return ''
    },
  },
})
/** tags the renderer left out of the paper being built: any at all stops the build */
const dropped = new Set()
const block = (t) => md.parse(String(t ?? ''), { async: false })
const inline = (t) => md.parseInline(String(t ?? ''), { async: false })

const bank = read(join(ROOT, 'public', 'data', 'bank.json'))
const pattern = read(join(DATA, 'pattern.json'))
const SUBJECT = Object.fromEntries(bank.taxonomy.subjects.map((s) => [s.id, s.name]))
const FORMAT = Object.fromEntries(bank.taxonomy.formats.map((f) => [f.id, f.short]))
// Quick solve cards (pipeline/QUICK-SOLVE-SPEC.md, "Mock papers"): data/mock-papers/quick-solve/<mock>.json, by
// question number, checked cards only; shown with the explanation, so never while the paper is being sat
const MOVES = Object.fromEntries(read(join(ROOT, 'data', 'solve-moves.json')).moves.map((m) => [m.id, m]))
const quickCards = (paper) => {
  const f = join(IN, 'quick-solve', `${paper.mock}.json`)
  return existsSync(f) ? read(f).items ?? {} : {}
}
const CONCEPT = {}
for (const theme of bank.concepts) for (const c of theme.concepts ?? []) CONCEPT[c.id] = c

const font = (name) => readFileSync(join(ROOT, 'src', 'fonts', name)).toString('base64')
const inlineFont = (name) => `data:font/woff2;base64,${font(name)}`
const fileFont = (name) => `fonts/${name}`

// what the backtest measured, said the same way on every paper
function measured() {
  const b = pattern.backtest
  const best = (level) => Math.round(Math.max(...Object.values(b.levels[level]).map((m) => m.mean)))
  const cm = Object.values(b.conceptModel)
  const range = (k) => `${Math.min(...cm.map((r) => r[k]))} to ${Math.max(...cm.map((r) => r[k]))}`
  return {
    span: `${b.firstYear} to ${pattern.years.at(-1)}`,
    subject: best('subject'),
    topic: best('topic'),
    sameFact: range('sameFact'),
    newFact: range('sameConceptNewFact'),
    fresh: range('newToTheBank'),
    top300: range('300'),
  }
}

function sourceLinks(facts) {
  const out = []
  for (const f of facts ?? []) {
    const basis = String(f.basis ?? '')
    const linked = esc(basis).replace(/https?:\/\/[^\s;,)]+/g, (u) => {
      let host = u
      try { host = new URL(u.replace(/&amp;/g, '&')).hostname.replace(/^www\./, '') } catch { /* keep the text */ }
      return `<a href="${u}" target="_blank" rel="noopener noreferrer">${esc(host)}</a>`
    })
    out.push(`<li><span class="claim">${inline(f.claim)}</span> <span class="basis">${linked}</span></li>`)
  }
  return out.join('')
}

const isCsat = (paper) => paper.paper === 'csat'
// what each kind of paper is: its name, marking and the line a score is read against
const KIND = {
  gs: {
    name: 'General Studies Paper I', short: 'GS Paper I', file: 'GS Paper 1', mark: 2,
    scale: 'For scale: the General-category qualifying score in the real paper was between 75 and 98 out of 200 in every year from 2018 to 2025. A mock score is not a forecast of your real score.',
  },
  csat: {
    name: 'General Studies Paper II (CSAT)', short: 'CSAT', file: 'CSAT', mark: 2.5,
    scale: 'CSAT is qualifying: in the real exam you need 66.67 out of 200 (33%), and below that your GS Paper I is not marked at all. Aim well above the line, because one bad day costs the whole year. A mock score is not a forecast of your real score.',
  },
}
const kindOf = (paper) => KIND[isCsat(paper) ? 'csat' : 'gs']

// a passage is printed once, before its first question; it hides only when all its questions are hidden
function passageHtml(p, numbers) {
  return `<section class="passage" id="${esc(p.id)}" data-qs="${numbers.join(' ')}">
<div class="md dirs">${block(p.directions)}</div>
<div class="md ptext">${block(p.text)}</div>
</section>`
}

/** "45 s", "1 min 20 s" */
const secs = (n) => (n < 60 ? `${n} s` : `${Math.floor(n / 60)} min${n % 60 ? ` ${n % 60} s` : ''}`)

function quickHtml(card) {
  if (!card || card.status !== 'checked') return ''
  const line = (label, t) => (t ? `<p><strong>${label}</strong> ${inline(t)}</p>` : '')
  const time = card.time === undefined ? ''
    : `<p><strong>Time:</strong> ${card.time === 'second-round' ? 'leave it for a second round, once the rest of the paper is done.' : `about ${secs(card.time)} with this method.`}</p>`
  const moves = (card.moves ?? []).map((id) => MOVES[id]).filter(Boolean)
    .map((m) => `<details class="qs-move"><summary><span class="muted">Move:</span> ${esc(m.name)}</summary><p>${esc(m.how)}</p><p class="muted">When it fails: ${esc(m.fails)}</p></details>`)
    .join('')
  return `<section class="qs">
<h3>Quick solve <span class="tag">AI-written, checked by a second AI. Not an official method.</span></h3>
${line('Start with:', card.start)}
<ul class="qs-steps">${card.steps.map((x) => `<li>${inline(x)}</li>`).join('')}</ul>
${line('You need to know:', card.needs)}${line('Watch for:', card.watch)}${line('If you are not sure:', card.unsure)}${time}
<div class="qs-moves">${moves}</div>
</section>
`
}

function questionHtml(q, card) {
  const opts = ['a', 'b', 'c', 'd']
    .map(
      (k) => `<label class="opt" data-k="${k}"><input type="radio" name="q${q.number}" value="${k}">` +
        `<span class="letter">(${k})</span><span class="otext">${inline(q.options[k])}</span></label>`,
    )
    .join('')
  const concept = q.concept && CONCEPT[q.concept]
  const asked = concept
    ? [...new Set(concept.questions.filter((id) => /-gs-/.test(id)).map((id) => id.slice(0, 4)))].join(', ')
    : ''
  const tags = [
    `<span class="tag subj">${esc(SUBJECT[q.subject] ?? q.subject)}</span>`,
    `<span class="tag">${esc(FORMAT[q.format] ?? q.format)}</span>`,
    q.difficulty ? `<span class="tag">${esc(q.difficulty[0].toUpperCase() + q.difficulty.slice(1))}</span>` : '',
    q.status === 'checked-web' ? `<span class="tag ok">Checked on the web${q.asOf ? ', ' + esc(q.asOf) : ''}</span>` : `<span class="tag ok">Checked</span>`,
  ].join('')
  return `<article class="q" id="q${q.number}" data-n="${q.number}" data-key="${q.answer}" data-subject="${esc(q.subject)}" data-format="${esc(q.format)}">
<h2 class="qn"><span class="num">${q.number}.</span><span class="sr"> Question ${q.number}</span></h2>
<div class="stem md">${block(q.stem)}</div>
<fieldset class="opts"><legend class="sr">Options for question ${q.number}</legend>${opts}</fieldset>
<div class="qtools"><button type="button" class="link clear">Clear</button><label class="mark"><input type="checkbox" class="markbox"> Mark for review</label></div>
<div class="after" hidden>
<p class="verdict"></p>
<div class="tags">${tags}</div>
${quickHtml(card)}<div class="expl md">${block(q.explanation)}</div>
${q.whyLikely ? `<p class="why"><strong>Why this is here:</strong> ${inline(q.whyLikely)}${asked ? ` <span class="asked">UPSC asked this concept in ${esc(asked)}.</span>` : ''}</p>` : ''}
${q.facts?.length ? `<details class="src"><summary>Sources for this question</summary><ul>${sourceLinks(q.facts)}</ul></details>` : ''}
</div>
</article>`
}

const css = (fontUrl) => `@font-face{font-family:'Lexend';font-weight:100 900;font-display:swap;src:url(${fontUrl('lexend.woff2')}) format('woff2')}
@font-face{font-family:'Atkinson Hyperlegible Next';font-weight:200 800;font-display:swap;src:url(${fontUrl('atkinson-hyperlegible-next.woff2')}) format('woff2')}
:root{--ink:#1d1d1b;--ink-2:#45443f;--muted:#6b6a64;--line:#e6e5e0;--line-strong:#cfcdc5;--soft:#f5f5f3;--accent:#1b6b4a;--accent-soft:#e4f1ea;--good:#17713f;--good-soft:#e3f3e8;--bad:#b3261e;--bad-soft:#fbe9e7;--warn:#8a5300;--warn-soft:#fff3d6;--focus:#2a78d6}
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%}
body{margin:0;background:#fff;color:var(--ink);font:400 1.0625rem/1.6 'Atkinson Hyperlegible Next',system-ui,sans-serif}
h1,h2,h3,button,.bar,.num,.tag,th{font-family:'Lexend',system-ui,sans-serif}
h1{font-size:1.7rem;line-height:1.25;margin:.2em 0 .3em;font-weight:600}
h2{font-size:1.15rem;margin:1.6em 0 .5em;font-weight:600}
a{color:var(--accent)}
.wrap{max-width:46rem;margin:0 auto;padding:1.25rem 1rem 6rem}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.notice{border:1px solid var(--line-strong);border-left:.3rem solid var(--warn);background:var(--warn-soft);padding:.8rem 1rem;border-radius:.5rem;margin:1rem 0}
.notice strong{font-family:'Lexend',sans-serif;font-weight:600}
.facts{width:100%;border-collapse:collapse;margin:.6rem 0 1rem;font-size:.98rem}
.facts td,.facts th{border-bottom:1px solid var(--line);padding:.45rem .5rem .45rem 0;text-align:left;vertical-align:top}
.facts td:last-child,.facts th:last-child{text-align:right;white-space:nowrap;padding-right:0;font-variant-numeric:tabular-nums}
ul.plain{padding-left:1.15rem;margin:.4rem 0}
ul.plain li{margin:.3rem 0}
.btns{display:flex;flex-wrap:wrap;gap:.6rem;margin:1.2rem 0}
button{font-size:1rem;font-weight:500;border-radius:.55rem;border:1px solid var(--line-strong);background:#fff;color:var(--ink);padding:.65rem 1rem;cursor:pointer;min-height:2.75rem}
button.primary{background:var(--accent);border-color:var(--accent);color:#fff}
button.link{border:0;background:none;padding:.3rem .2rem;min-height:0;color:var(--accent);text-decoration:underline;font-family:inherit;font-size:.95rem}
button:focus-visible,input:focus-visible,summary:focus-visible,a:focus-visible{outline:3px solid var(--focus);outline-offset:2px}
.bar{position:sticky;top:0;z-index:5;background:#fff;border-bottom:1px solid var(--line-strong);display:flex;align-items:center;gap:.6rem;flex-wrap:wrap;padding:.5rem 1rem;font-size:.95rem}
.bar .clock{font-weight:600;font-variant-numeric:tabular-nums;font-size:1.1rem}
.bar .clock.low{color:var(--bad)}
.bar .grow{flex:1}
.bar button{padding:.45rem .8rem;min-height:2.4rem}
.palette{display:grid;grid-template-columns:repeat(10,1fr);gap:.3rem;padding:.75rem 1rem;border-bottom:1px solid var(--line-strong);background:var(--soft);position:sticky;top:3.3rem;z-index:4;max-height:60vh;overflow:auto}
.palette a{display:block;text-align:center;padding:.35rem 0;border:1px solid var(--line-strong);border-radius:.35rem;background:#fff;color:var(--ink);text-decoration:none;font:500 .85rem 'Lexend',sans-serif}
.palette a.done{background:var(--accent-soft);border-color:var(--accent)}
.palette a.marked{border-style:dashed;border-width:2px;border-color:var(--warn)}
.palette a.right{background:var(--good-soft);border-color:var(--good)}
.palette a.wrong{background:var(--bad-soft);border-color:var(--bad)}
.q{border-top:1px solid var(--line);padding:1.3rem 0 1rem;scroll-margin-top:4.5rem}
.qn{margin:0;float:left;font-size:1.0625rem;line-height:1.6;font-weight:600;min-width:2.4rem}
.stem{overflow:hidden}
.md p{margin:0 0 .6rem}
.md ol,.md ul{margin:0 0 .6rem;padding-left:1.4rem}
.md li{margin:.25rem 0}
sup,sub{font-size:.75em;line-height:0;position:relative;vertical-align:baseline}
sup{top:-.5em}
sub{bottom:-.25em}
.table-wrap{overflow-x:auto;margin:.3rem 0 .7rem}
table{border-collapse:collapse}
.md td,.md th{border:1px solid var(--line-strong);padding:.35rem .6rem;text-align:left;vertical-align:top}
.md th{background:var(--soft);font-weight:500;font-size:.95rem}
.opts{border:0;margin:.3rem 0 0;padding:0;clear:both}
.opt{display:flex;gap:.55rem;align-items:flex-start;padding:.5rem .6rem;border:1px solid transparent;border-radius:.5rem;cursor:pointer;margin:.15rem 0}
.opt:hover{background:var(--soft)}
.opt input{margin:.38rem 0 0;width:1.05rem;height:1.05rem;accent-color:var(--accent);flex:none}
.opt .letter{font-weight:600;flex:none}
.opt:has(input:checked){border-color:var(--accent);background:var(--accent-soft)}
.qtools{display:flex;gap:1.2rem;align-items:center;margin:.3rem 0 0 .6rem;font-size:.95rem;color:var(--ink-2)}
.mark{display:flex;gap:.4rem;align-items:center;cursor:pointer}
.after{margin:.8rem 0 0;padding:.8rem 1rem;background:var(--soft);border-radius:.6rem}
.verdict{font-family:'Lexend',sans-serif;font-weight:600;margin:0 0 .5rem}
.is-right .verdict{color:var(--good)}
.is-wrong .verdict{color:var(--bad)}
.opt.key{border-color:var(--good);background:var(--good-soft)}
.opt.key .letter::after{content:' \\2713'}
.opt.miss{border-color:var(--bad);background:var(--bad-soft)}
.opt.miss .letter::after{content:' \\2717'}
.tags{display:flex;flex-wrap:wrap;gap:.35rem;margin:0 0 .6rem}
.tag{font-size:.78rem;font-weight:500;padding:.15rem .5rem;border-radius:1rem;background:#fff;border:1px solid var(--line-strong);color:var(--ink-2)}
.tag.ok{border-color:var(--good);color:var(--good)}
.passage{border-top:1px solid var(--line);padding:1.3rem 0 .2rem}
.passage .dirs{font-style:italic;color:var(--ink-2);font-size:.98rem}
.passage .ptext{border-left:.25rem solid var(--line-strong);padding:.2rem 0 .2rem 1rem;margin:.4rem 0 0}
.passage + .q{border-top:0}
.why{margin:.6rem 0;font-size:.98rem}
.asked{color:var(--muted)}
.qs{margin:0 0 .8rem;padding:.7rem .9rem;background:#fff;border:1px solid var(--line-strong);border-radius:.55rem}
.qs h3{font-size:.95rem;font-weight:600;margin:0 0 .4rem;display:flex;flex-wrap:wrap;align-items:center;gap:.35rem}
.qs p{margin:.4rem 0}
.qs-steps{margin:.4rem 0;padding-left:1.3rem}
.qs-steps li{margin:.25rem 0}
.qs-move summary{cursor:pointer;font:600 .92rem 'Lexend',sans-serif;min-height:2.75rem;display:flex;align-items:center;gap:.35rem}
.qs-move p{font-size:.92rem;margin:.1rem 0 .5rem}
.muted{color:var(--muted)}
.src{font-size:.92rem;color:var(--ink-2)}
.src summary{cursor:pointer;color:var(--accent)}
.src li{margin:.35rem 0}
.src .basis{color:var(--muted);overflow-wrap:anywhere}
.result{border:1px solid var(--line-strong);border-radius:.8rem;padding:1rem 1.1rem;margin:1rem 0}
.score{font:600 2.4rem/1.1 'Lexend',sans-serif}
.score small{font-size:1rem;font-weight:400;color:var(--muted)}
.filters{display:flex;flex-wrap:wrap;gap:.4rem;margin:1rem 0 .2rem}
.filters button[aria-pressed=true]{background:var(--ink);border-color:var(--ink);color:#fff}
.keytable{display:grid;grid-template-columns:repeat(auto-fill,minmax(3.6rem,1fr));gap:.2rem .6rem;font-variant-numeric:tabular-nums;margin:.6rem 0}
.keytable b{font-family:'Lexend',sans-serif;font-weight:500;color:var(--muted);display:inline-block;min-width:1.9rem}
.badge{display:inline-block}
.note{color:var(--muted);font-size:.95rem}
.flush{margin-top:0}
.home{margin:0 0 .6rem;font-size:.95rem}
.home a{font-family:'Lexend',system-ui,sans-serif;font-weight:500}
.foot{color:var(--muted);font-size:.9rem;margin-top:2.5rem;border-top:1px solid var(--line);padding-top:1rem}
dialog{border:1px solid var(--line-strong);border-radius:.8rem;padding:1.1rem 1.2rem;width:min(26rem,calc(100vw - 2rem));color:var(--ink);background:#fff}
dialog::backdrop{background:rgba(20,20,20,.5)}
dialog p{margin:0}
dialog .btns{margin:1rem 0 0}
body[data-view=cover] .only-paper,body[data-view=cover] .only-result,body[data-view=paper] .only-cover,body[data-view=paper] .only-result,body[data-view=result] .only-cover,body[data-view=result] .only-sitting{display:none!important}
body[data-view=cover] #questions{display:none}
body[data-view=result] .qtools{display:none}
.palette[hidden]{display:none}
@media (max-width:30rem){.wrap{padding:1rem .8rem 5rem}h1{font-size:1.4rem}.palette{grid-template-columns:repeat(8,1fr)}}
@media print{
 .bar,.palette,.btns,.filters,.qtools,.no-print,details.src,.qs-moves,dialog{display:none!important}
 body{font-size:10.5pt;line-height:1.4}
 .wrap{max-width:none;padding:0}
 .q{break-inside:avoid;padding:.6rem 0}
 .passage{padding:.6rem 0 0}
 body.print-key .passage{display:none!important}
 .opt{padding:.1rem .3rem;border:0!important;background:none!important}
 .opt input{display:none}
 #questions{display:block!important}
 body.print-paper .after,body.print-paper .only-result,body.print-paper .only-cover .how{display:none!important}
 body.print-paper .opt .letter::after{content:''!important}
 body.print-key .only-cover,body.print-key .opts{display:none!important}
 body.print-key .after{display:block!important;background:none;padding:0 0 0 2.4rem}
 body.print-key .keysheet{display:block!important}
 a{color:inherit;text-decoration:none}
}
`

// the page's script: the same text in both copies (inline in the single file, paper.js on the site)
const SCRIPT = `(function () {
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
})();`

const isEarly = (paper) => paper.examYear > pattern.years.at(-1) + 1

// the questions, with each passage printed once before its first question
function questionsHtml(paper) {
  const byId = Object.fromEntries((paper.passages ?? []).map((p) => [p.id, p]))
  const done = new Set()
  const cards = quickCards(paper)
  return paper.questions
    .map((q) => {
      let pre = ''
      if (q.passageId && byId[q.passageId] && !done.has(q.passageId)) {
        done.add(q.passageId)
        pre = passageHtml(byId[q.passageId], paper.questions.filter((x) => x.passageId === q.passageId).map((x) => x.number)) + '\n'
      }
      return pre + questionHtml(q, cards[String(q.number)])
    })
    .join('\n')
}

const quickLine = (paper) => Object.keys(quickCards(paper)).length
  ? ` Most questions also get a <strong>Quick solve</strong>: the fastest sound route to the answer, and what a partial guess is worth.`
  : ''

function gsCover(paper, m, early) {
  return ` <div class="notice"><strong>This is not a UPSC paper and it does not predict UPSC's questions.</strong> Nobody can: in ${pattern.years.length} years UPSC repeated one question out of ${Number(pattern.madeFrom.match(/(\\d+) questions/)?.[1] ?? 1100).toLocaleString('en-IN')}. It is built to match what can be measured in the real papers, and to cover the concepts UPSC returns to.${early ? ` <strong>Early edition:</strong> this paper is for an exam more than a year away. Its questions on new developments rest only on what was already scheduled in December 2026 and will be replaced with that year's news before the exam.` : ''}</div>

 <div class="how">
 <h2>How it was built</h2>
 <ul class="plain">
  <li>${esc(paper.reading)}</li>
  <li>About three questions in four sit on a concept UPSC has asked before and ask a fact it has <em>not</em> asked yet. The rest are new ground, mostly the background of things in the news, as in every real paper.</li>
  <li>Each question was written by one AI, answered blind and fact-checked by another, and kept only when the two agreed. Facts that can change were checked on the web on ${esc(paper.factsCheckedOn)}. It is still AI-written: if a fact looks wrong, check it and tell your mentor.</li>
 </ul>
 <h2>What the real papers show (${esc(m.span)})</h2>
 <table class="facts">
  <tr><th>Forecasting a paper from the papers before it</th><th>Right, out of 100</th></tr>
  <tr><td>The subject of each question</td><td>${m.subject}</td></tr>
  <tr><td>The topic</td><td>${m.topic}</td></tr>
  <tr><td>A concept asked before, same fact asked again</td><td>${esc(m.sameFact)}</td></tr>
  <tr><td>A concept asked before, a new fact about it</td><td>${esc(m.newFact)}</td></tr>
  <tr><td>Nothing like it in any earlier paper</td><td>${esc(m.fresh)}</td></tr>
 </table>
 <p>So learn the concept, not the question. After you finish, every explanation ends with <strong>Also learn</strong>: more facts on the same concept that UPSC has not asked yet. That line matters more than your score.${quickLine(paper)}</p>
 </div>
`
}

function csatCover(paper) {
  return ` <div class="notice"><strong>This is not a UPSC paper.</strong> It is built to match what can be measured in the real CSAT papers: the parts, the question types, their wording and their level. CSAT does not repeat questions, so the point is the methods, not the content.</div>

 <div class="how">
 <h2>How it was built</h2>
 <ul class="plain">
  <li>${esc(paper.reading)}</li>
  <li>Every passage was written for this paper. Every question was written by one AI and solved blind by another; every numeracy and reasoning answer was also checked by a program that tries every case. A question was kept only when the two agreed.</li>
  <li>CSAT is qualifying: 66.67 marks out of 200 (33%). Below that line your GS Paper I is not even marked, so know where you stand.</li>
 </ul>
 <p>After you finish, every solution ends with <strong>Method</strong>: the technique to reuse on the next question of that kind.${quickLine(paper)}</p>
 </div>
`
}

/** `site`: the app's copy, whose script, styles and fonts are files beside it (see the top of this file) */
function page(paper, site) {
  const m = measured()
  const qs = paper.questions
  const early = isEarly(paper)
  const keyTable = qs.map((q) => `<span class="k"><b>${q.number}</b> ${q.answer}</span>`).join('')
  const kind = kindOf(paper)
  const csat = isCsat(paper)
  const meta = { id: paper.mock, label: paper.label, n: qs.length, minutes: 120, mark: kind.mark, scale: kind.scale }
  // a data block, not a script: "<" is written as \u003c so no text in it can close the tag
  const data = JSON.stringify({ paper: meta, subject: SUBJECT, format: FORMAT }).replace(/</g, '\\u003c')
  const head = site ? '<link rel="stylesheet" href="paper.css">' : `<style>\n${css(inlineFont)}</style>`
  const tail = `<script type="application/json" id="paper-data">${data}</script>\n` + (site ? '<script src="paper.js"></script>' : `<script>\n${SCRIPT}\n</script>`)
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${esc(paper.label)}: ${kind.short} (AI-written mock)</title>
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='7' fill='%231b6b4a'/%3E%3Cpath d='M9 16.5l5 5 9-11' fill='none' stroke='%23fff' stroke-width='3.2' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E">
${head}
</head>
<body data-view="cover">
<div class="bar only-paper only-sitting" role="region" aria-label="Paper controls">
 <span class="clock" id="clock" aria-live="off">2:00:00</span>
 <span id="count">0 of ${qs.length} answered</span>
 <span class="grow"></span>
 <button type="button" id="togglePalette" aria-expanded="false" aria-controls="palette">Questions</button>
 <button type="button" class="primary" id="finish">Finish</button>
</div>
<nav class="palette only-paper only-sitting" id="palette" aria-label="Jump to a question" hidden></nav>
<main class="wrap">
<header>
${site ? ` <p class="home no-print"><a href="../index.html#/mock${csat ? '?paper=csat' : ''}">&larr; Back to Prelims PYQ</a></p>\n` : ''} <p class="tag badge">AI-written mock paper</p>
 <h1>${esc(paper.label)}: ${kind.name}</h1>
 <p class="only-cover">${qs.length} questions, 2 hours, ${qs.length * kind.mark} marks. ${kind.mark} marks for a right answer, one third of that (${csat ? '0.83' : '0.66'}) taken off for a wrong one, nothing for a blank.${csat ? ' Qualifying: you need 66.67 marks (33%).' : ''}</p>
</header>

<section class="only-cover">
${csat ? csatCover(paper) : gsCover(paper, m, early)}
 <div class="btns">
  <button type="button" class="primary" id="start">Start the 2-hour clock</button>
  <button type="button" id="startUntimed">Sit it without a clock</button>
  <button type="button" id="resume" hidden>Continue where you stopped</button>
  <button type="button" id="printPaper">Print the question paper</button>
  <button type="button" id="study">Read it with answers</button>
 </div>
 <p class="no-print note">Your answers are kept in this browser on this device only. They are not part of the Prelims PYQ app's progress.</p>
</section>

<section class="only-result" id="result" tabindex="-1" aria-label="Result"></section>
<section class="only-result keysheet"><h2>Answer key</h2><div class="keytable">${keyTable}</div></section>
<div class="only-result filters no-print" role="group" aria-label="Show questions">
 <button type="button" data-f="all" aria-pressed="true">All</button>
 <button type="button" data-f="wrong" aria-pressed="false">Wrong</button>
 <button type="button" data-f="blank" aria-pressed="false">Left blank</button>
 <button type="button" data-f="marked" aria-pressed="false">Marked for review</button>
</div>

<div id="questions">
${questionsHtml(paper)}
</div>

<p class="foot">${esc(paper.label)}, ${kind.short}. AI-written mock, not a UPSC paper. Pattern measured from ${esc(csat ? paper.builtFrom : pattern.madeFrom)}.${csat ? '' : ` Facts checked ${esc(paper.factsCheckedOn)}.`}</p>
</main>
<dialog id="ask" aria-labelledby="askText">
 <p id="askText"></p>
 <div class="btns"><button type="button" class="primary" id="askYes">Yes</button><button type="button" id="askNo">Go back</button></div>
</dialog>
${tail}
</body>
</html>
`
}

const only = process.argv[2]
// mock-2027.json, mock-2027-2.json (a second paper for the same exam), mock-2027-csat.json, mock-2027-csat-2.json
const files = readdirSync(IN).filter((f) => /^mock-\d{4}(-[a-z0-9]+)*\.json$/.test(f) && (!only || f === only + '.json'))
if (!files.length) {
  console.error('no accepted papers in data/mock-papers/ yet: run pipeline/mock_papers.py accept first')
  process.exit(1)
}
mkdirSync(OUT, { recursive: true })
const papers = files.map((f) => read(join(IN, f)))
// build every page before writing any, so a paper with text that would be left out stops the build
const lost = []
for (const paper of papers) {
  dropped.clear()
  page(paper, false)
  if (dropped.size) lost.push(`${paper.mock}: ${[...dropped].join(' ')}`)
}
if (lost.length) {
  console.error('These papers use HTML the page does not show (only <sup> and <sub> are kept). Write it as Markdown:\n  ' + lost.join('\n  '))
  process.exit(1)
}
for (const paper of papers) {
  const name = `${paper.label} - ${kindOf(paper).file}.html`
  const html = page(paper, false)
  writeFileSync(join(OUT, name), html, 'utf8')
  console.log(`${name}: ${paper.questions.length} questions, ${Math.round(Buffer.byteLength(html) / 1024)} KB`)
}
console.log('written to', OUT)

if (SITE_OUT) {
  mkdirSync(join(SITE_OUT, 'fonts'), { recursive: true })
  for (const paper of papers) writeFileSync(join(SITE_OUT, `${paper.mock}.html`), page(paper, true), 'utf8')
  writeFileSync(join(SITE_OUT, 'paper.css'), css(fileFont), 'utf8')
  writeFileSync(join(SITE_OUT, 'paper.js'), SCRIPT + '\n', 'utf8')
  for (const f of FONTS) copyFileSync(join(ROOT, 'src', 'fonts', f), join(SITE_OUT, 'fonts', f))
  console.log(`the app's copy: ${papers.map((p) => p.mock + '.html').join(', ')}, paper.js, paper.css, fonts -> ${SITE_OUT}`)
  if (LIST_OUT && !only) {
    const list = papers
      // "early" is about questions on the news, which only a GS paper has
      .map((p) => ({ id: p.mock, paper: isCsat(p) ? 'csat' : 'gs', year: p.examYear, label: p.label, questions: p.questions.length, early: !isCsat(p) && isEarly(p), factsCheckedOn: p.factsCheckedOn }))
      .sort((a, b) => a.year - b.year || a.id.localeCompare(b.id))
    mkdirSync(dirname(LIST_OUT), { recursive: true })
    writeFileSync(LIST_OUT, JSON.stringify(list, null, 2) + '\n', 'utf8')
    console.log('the app lists them from', LIST_OUT, '- run npm run build next')
  }
}

export type PaperKind = 'gs' | 'csat'
export type Choice = 'a' | 'b' | 'c' | 'd'
export const CHOICES: Choice[] = ['a', 'b', 'c', 'd']

/** How well an answer is verified. `dropped` = UPSC cancelled the question. */
export type AnswerStatus =
  | 'official'
  | 'provisional'
  | 'cross-checked'
  | 'single-source'
  | 'unverified'
  | 'dropped'
  | 'missing'

export interface Question {
  id: string
  year: number
  paper: PaperKind
  number: number
  page: number
  passageId: string | null
  stem: string
  options: Record<Choice, string>
  answer: Choice | null
  /** other options the official key also accepts (rare) */
  alsoAccepted?: Choice[]
  answerStatus: AnswerStatus
  answerNote?: string
  subject: string
  topic: string
  format: string
  explanation?: string
  /** the Quick solve card: the fastest sound route to the answer (arrives with the explanation, in bank-more.js) */
  quick?: QuickSolve
  /** the question split into single statements (GS statement and pair questions only) */
  statements?: StatementSet
  needsReview?: boolean
  reviewNote?: string
}

export interface Passage {
  id: string
  directions: string
  label: string
  text: string
}

export interface PaperInfo {
  key: string
  year: number
  paper: PaperKind
  series: string
  bookletCode: string
  questionCount: number
  answerSources: { name: string; url?: string; kind: string }[]
}

export interface Topic {
  id: string
  name: string
}
export interface Subject {
  id: string
  name: string
  short: string
  paper: PaperKind
  topics: Topic[]
}
export interface Format {
  id: string
  name: string
  short: string
}

/** An idea UPSC has tested in two or more years, usually reworded each time. */
export interface Concept {
  id: string
  name: string
  /** what keeps being tested, stated so it can be learnt */
  core: string
  /** how UPSC changed the question from year to year */
  twist: string
  strength: 'same-fact' | 'same-concept' | 'same-method'
  /** question ids, oldest first */
  questions: string[]
}

/** A recurring area inside a subject, holding its repeated concepts. */
export interface Theme {
  id: string
  subject: string
  name: string
  summary: string
  concepts: Concept[]
}

export interface Bank {
  builtAt: string
  taxonomy: { subjects: Subject[]; formats: Format[] }
  papers: PaperInfo[]
  passages: Record<string, Passage>
  questions: Question[]
  /** repeated concepts, grouped by theme (absent in banks built before concepts existed) */
  concepts?: Theme[]
  /** the named solving moves a Quick solve card points to (data/solve-moves.json) */
  solveMoves?: SolveMove[]
  /**
   * Set in data/bank.js, the first download: it leaves out explanations, statement reasons and concept
   * notes, which arrive afterwards in data/bank-more.js (see lib/bankMore.ts). bank.json has everything.
   */
  lean?: boolean
}

/** A Quick solve card (pipeline/QUICK-SOLVE-SPEC.md): AI-written, checked by a second AI. */
export interface QuickSolve {
  kind: 'route' | 'recall'
  start: string
  steps: string[]
  needs: string
  watch?: string
  unsure?: string
  moves: string[]
  /** CSAT maths, reasoning and data: a target in seconds, or best left for a second round */
  time?: number | 'second-round'
}

export interface SolveMove {
  id: string
  paper: 'gs' | 'csat' | 'both'
  name: string
  how: string
  fails: string
}

export type Confidence = 'sure' | 'fair' | 'guess'
export type Mode = 'practice' | 'mock' | 'revision'

export interface Attempt {
  qid: string
  /** epoch ms */
  t: number
  choice: Choice | null
  /** null when the question was dropped by UPSC or has no answer */
  correct: boolean | null
  confidence: Confidence | null
  mode: Mode
  mockId?: string
  /** how the student judged each statement before choosing (statement questions, optional) */
  marks?: Record<string, Mark>
  /** the student chose to skip instead of answering (choice is null) */
  skipped?: boolean
  /** why the student thinks they got it wrong, tagged after seeing the answer */
  why?: WhyWrong
  /** when the reason was last set or cleared, so the newer choice wins when two tabs are merged */
  wu?: number
  /** this answer was to a fresh problem standing in for this revision question (CSAT) */
  forQid?: string
}

/** Reasons a student can give for a wrong answer. */
export type WhyWrong = 'unknown' | 'confused' | 'misread' | 'overthought' | 'slip'

export interface Srs {
  /** 0-based index into the interval ladder */
  box: number
  /** local day number (days since epoch, local time) when it is next due */
  due: number
  /** last miss was answered as "Sure": a misconception, so it is revised first */
  hot?: boolean
}

export interface QState {
  note?: string
  /** when the note was last written or cleared (sync needs it apart from `u`, which every answer moves) */
  nu?: number
  bookmarked?: boolean
  flag?: { text: string; t: number }
  srs?: Srs
  /** set when a question has climbed the whole ladder */
  mastered?: boolean
  /** epoch ms of the last change to this record; the newer record wins when two tabs or devices merge */
  u?: number
}

export interface MockSession {
  id: string
  /** the paper ("2024-gs"); for a timed test, "section-gs" or "section-csat" */
  paperKey: string
  /** a timed test: its questions, in order (a full paper has none and uses the paper's) */
  ids?: string[]
  /** a timed test: which kind, and its title */
  section?: import('./lib/sections').SectionKind
  title?: string
  startedAt: number
  /** total allowed time */
  durationMs: number
  answers: Record<string, Choice>
  confidence: Record<string, Confidence>
  review: Record<string, boolean>
  /** last question index viewed */
  cursor: number
  /** statement marks per question, as a student ticks statements on the paper */
  marks?: Record<string, Record<string, Mark>>
  /** milliseconds spent on each question */
  timeOn?: Record<string, number>
  /** when this copy last changed, so the newer copy wins when two tabs are merged */
  u?: number
  submittedAt?: number
}

export interface Progress {
  version: 1
  attempts: Attempt[]
  q: Record<string, QState>
  mocks: MockSession[]
  /** epoch ms of the last change */
  savedAt?: number
  settings?: Settings
  /** when settings last changed; the newer settings win in a merge */
  settingsAt?: number
  /**
   * Set when progress is reset or replaced by an import. Copies from different epochs are never merged:
   * the later epoch wins outright, so a reset or import is not undone by another open tab.
   */
  epoch?: number
  /** ids of deleted mocks, so a merge does not bring them back */
  deletedMocks?: string[]
  /** results of judging single statements, keyed by statementId() */
  drill?: Record<string, DrillState>
}

/** One statement, pair or row of a GS statement question, with whether it is itself correct. */
export interface StatementItem {
  label: string
  text: string
  truth: boolean
  /** the explanation's reason for this item, or empty */
  why: string
}

export interface StatementSet {
  kind: 'statements' | 'pairs' | 'sr'
  /** negative: the question asked which items are NOT correct */
  polarity: 'positive' | 'negative'
  /** the sentence that introduces the items; some items only make sense after it */
  lead: string
  /** the question sentence ("Which of the above are members of the G20?"), without the answer-code line */
  ask?: string
  items: StatementItem[]
  source: string
  disputed?: boolean
  /** match-the-pair questions: the table's two column headings ("Community", "In the affairs of") */
  columns?: string[]
  /** what each option says: {label: truth} for coded and Statement-I/II options, {count} for "how many" */
  implies: Partial<Record<Choice, Record<string, boolean | number>>>
}

/** t = the student says the item is correct, f = incorrect */
export type Mark = 't' | 'f'

export interface DrillState {
  /** times judged right and wrong */
  r: number
  w: number
  /** epoch ms of the last judgement; the newer record wins when copies merge */
  t: number
  /** whether the last judgement was right */
  ok: boolean
}

export interface Settings {
  /** epoch ms of the last export, for the backup reminder */
  lastBackup?: number
  /** questions to answer per day */
  dailyGoal?: number
  /** yyyy-mm-dd of the exam the user is preparing for */
  examDate?: string
  /** hide the options until asked for, to force recall first */
  recall?: boolean
  /**
   * Keep the three newest years' papers out of automatic practice (today's set, quick sets) until they
   * have been sat as mocks, so a mock on them measures readiness. On unless turned off.
   */
  reserveNewest?: boolean
  /** how many of the newest years to keep for mocks (0 = none); replaces reserveNewest when set */
  reserveYears?: number
  /** revision questions hide their options until you have recalled the answer; on unless turned off */
  recallRevision?: boolean
  /** letter and number shortcut keys (A–D, 1–3, T, F) while answering; on unless turned off */
  shortcuts?: boolean
}

export type QStatus = 'unattempted' | 'correct' | 'wrong'

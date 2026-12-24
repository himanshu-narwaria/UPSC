# 2020: questions that need a second blind answer before accept

A question goes here when the checker missed the key blind and then resolved it for the key, when the checker
fixed the stem, or when the critic rebuilt the question so far that the first checker is in effect its author's
only reader. One second checker answers them all blind once the six groups are checked; results go into
overrides.json with a reason.

## economy (checker finished 24 Dec 2026: accept 74, fix 4, reject 1; blind 78 of 79)
- op-2020-gs-067-2-1: blind miss. Checker answered (d), key (b). Resolved for the key on the Economic Adviser's
  FAQs for the 2022-23 WPI series (crude petroleum and natural gas moved to Fuel and Power). Question unchanged.
- op-2020-gs-061-2-1: stem fix, one word ("Union Cabinet" -> "Union Government"). Key (d) unchanged.

## polity (checker finished 24 Dec 2026: accept 51, fix 2, reject 1; blind 54 of 54)
- none. Reject kept: op-2020-gs-008-3-1 (Swaran Singh Committee list: only India Today 1976 and an IGNOU text
  could be opened, no official record).

## current-ir (checker finished 24 Dec 2026: accept 11, fix 6, reject 0; blind 17 of 17)
- op-2020-gs-003-3-1: option (c) trimmed by one word by the checker ("from the same constituency" -> "from that
  constituency"). Key unchanged. Option-level fix, so a second blind answer.
- op-2020-gs-010-2-1: not required by the rule (the critic's re-angle was answered blind by the checker, (b) =
  key), but "India has not acceded" turns out to be true of all four options, so only the description picks the
  key. Second blind answer as a test of whether the stem misleads.

## history-culture (checker finished 24 Dec 2026: accept 26, fix 28, reject 1; blind 55 of 55; leaks 2 outright, 5 partial)
- op-2020-gs-035-b-1: the checker changed a judged statement by three words (statement 4: "The arrest of the
  religious leader Ali Musaliar set off large-scale riots" -> "The attempt to arrest ..."), key (d) unchanged.
  Books: Spectrum says his arrest sparked the riots; Bipan Chandra says the raid of 20 Aug 1921 to arrest him
  found only three volunteers; Sumit Sarkar says the raid was "in search of arms". Second blind answer, and the
  second checker must also decide whether the statement is true on all three accounts: if a judged statement
  turns on a point where the books differ, reject.
- Reject kept: op-2020-gs-029-a-1 (Malwa's land measure could not be sourced either way, so one wrong option is
  wrong only by silence).

## Named in a checker's launch prompt (all groups)
The launch prompts of the checkers listed specific questions, some with their keys, before the blind pass, so
those blind answers were not fully blind. prompt-named.json lists them (taken from the prompts by id). Each gets
a fresh blind answer (work/tmp/second_blind.py make / compare); an answer that differs from the key is a reject.

## env-geo (checker finished 24 Dec 2026: accept 82, fix 3, reject 0; blind 85 of 85)
- No checker fix touches a stem or option (095-2-1, 095-3-1, 100-c-1: explanation or sources only), and no blind miss.
- All 45 questions the checker lists as named in its launch prompt are in prompt-named.json (46 there: 081-a-1 too).
  Key given outright in the prompt: 076-1-1, 086-2-1, 095-2-1, 093-1-1. Those four matter most in the second pass.
- To reject in overrides.json as drift ("Stay on the item"), main session's decision on the checker's notes:
  - op-2020-gs-086-2-1: item is green gram's share of pulse production; the question is a pulses scheme's dates
    and procurement, and never names green gram.
  - op-2020-gs-072-3-1: item is the elephant's calving age; the question is which State an Elephant Reserve is in.
- Kept though thin: 095-2-1 (rights in a National Park, the legal side of "no habitation"), 080-2-1 (the item's
  nitrogen-fixing microbes are the subject), 076-3-1 (slag in cement).
- Leaks: 1 outright (085-a-1), 8 partial.
- op-2020-gs-096-d-1 accepted, so the reject of op-2019-gs-022-2-1 stands.

## sci-tech (checker finished 24 Dec 2026: accept 37, fix 5, reject 0; blind 42 of 42)
- none required by the rule: four fixes change facts only, 042-3-1 also one paragraph of the explanation.
- Keys given in the launch prompt: 037-d-1, 041-1-1, 042-1-1, 088-2-1, all in prompt-named.json.
- Rejected in overrides.json as drift: op-2020-gs-039-4-1 (electrostatic shielding for a VLC item).
- Kept though thin: 042-2-1 (volcanic gases; the item is volcano craters), 038-2-1, 041-1-1.
- Leaks: 0 outright, 5 partial.

## Second blind pass
- Part 1 (five groups): second-blind-part1.json -> second-blind-answers-part1.json. Part 2 (sci-tech):
  second-blind-part2.json -> second-blind-answers-part2.json. Join both into second-blind-answers.json, then
  second_blind.py compare 2020. A miss is a reject.
- Part 2 done 24 Dec 2026: 22 of 22 equal to the key, none unsure. The reader's eight doubts were read against
  each question's sources and all eight stay: 042-1-1 statement 2 is the Government's own wording (PIB, 26 Aug
  2021), 037-d-1 statement II is MedlinePlus's own sentence, 041-1-1 statement 3 is nano.gov's own sentence,
  046-d-1 statement 3 is false on the PIB backgrounder of 12 Oct 2026, 044-3-1 statement 3 is section 8.2.6.2 of
  the 2017 guidelines.
- Part 1 done 24 Dec 2026: 113 of 114 equal to the key; joined, 135 of 136. The miss, 067-2-1, was missed by the
  first checker too: rejected. 035-b-1: matched, but rejected because the three books differ on statement 4.
- 003-2-1: the reader's doubt (Scheduled Tribe money goes first to tribal areas elsewhere in the State) was read
  against para 5.4.2 of the 2026 and 2023 Guidelines: it may be used in Scheduled Caste areas "and vice-versa".
  Key (b) stands.

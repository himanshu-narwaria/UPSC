# 2018: questions that need a second blind answer before accept

Same rule as 2020: a checker's stem or option fix, or a blind miss the checker resolved for the key (listed in
second-blind-required.json), plus every question named in the checker's launch prompt (prompt-named.json).

## history-culture (checker finished 24 Dec 2026: accept 54, fix 18, reject 1; blind 73 of 73)
- op-2018-gs-054-1-1: stem fix, one word ("a white cotton shawl" -> "a white shawl"; no source says cotton).
- Reject kept: op-2018-gs-068-d-1 (its whole answer, saltpetre for gunpowder, is stated in the stem of accepted
  op-2025-gs-085-c-1).

## economy (blind pass saved 24 Dec 2026: 63 of 64; facts pass running)
- Blind miss: op-2018-gs-006-b-1 (checker a, key c). If the checker resolves it for the key, add it to
  second-blind-required.json; if the checker rejects it, it stays out.
- Checker started with the brief alone, points sent only after the blind answers were saved (copy of them in
  work/tmp/blind-snapshots/). No prompt-named questions for this group. Same for sci-tech (43 of 43).

## polity (checker finished 24 Dec 2026: accept 28, fix 11, reject 0; blind 39 of 39)
- none required by the rule (ten fixes change facts only, 021-2-1 four words of the explanation). 19 questions
  are in prompt-named.json. Leaks: 0 outright, 5 partial (020-b-1 the nearest to outright).
- 107th Amendment: no question in this group touches what it changed.

## current-ir (checker finished 24 Dec 2026: accept 28, fix 2, reject 0; blind 30 of 30; no leaks)
- none required by the rule. 19 questions are in prompt-named.json.
- op-2018-gs-030-d-1 (ILO conventions India has ratified): the ILO's live record refuses automated access. Kept,
  asOf November 2026: all 58 ratifications of C190 to 25 Nov 2026 are named without India; C183's list of 7 Nov
  2026 is without India; the ILO's own news on India to 23 Dec 2026 reports none and speaks of trainings on C183.
  Look again when the owner or anyone can open NORMLEX by hand.

## Second blind pass
- Part 1 (history-culture, polity, current-ir; 62 questions): second-blind-part1.json ->
  second-blind-answers-part1.json. Economy, sci-tech and env-geo had no notes before their blind pass; only what
  their checkers change or miss needs a second reader (part 2).
- Part 1 done 24 Dec 2026: 62 of 62 equal to the key, none unsure, including 054-1-1 (required). The doubts were
  read against the sources for 072-1-1, 068-b-1, 021-2-1, 052-d-1, 074-b-1 and 011-c-1; all stay. Before accept,
  join part 1 (and part 2, if any) into second-blind-answers.json.
- economy facts pass finished 24 Dec 2026: accept 57, fix 7, reject 0; blind 63 of 64; leaks 0 outright, 7 partial.
  No stem or option reworded. The one blind miss, 006-b-1, is rejected in overrides.json (drift as well), so this
  group needs no second reader.
- sci-tech facts pass finished 24 Dec 2026: accept 29, fix 14, reject 0; blind 43 of 43; leaks 1 outright
  (064-3-1), 5 partial. REQUIRED second reader: 066-b-1 (four words cut from the stem because they gave away Q66):
  second-blind-part2.json -> second-blind-answers-part2.json. Rejected as drift: 099-2-1 (soil solarisation for a
  dust-blowing item).
- Part 2 done: 066-b-1 answered (d), equal to the key, sure. Joined: 63 of 63.

## env-geo (checker finished 24 Dec 2026: accept 69, fix 5, reject 1; blind 75 of 75)
- No stem, option or key changed and no blind miss, so no second reader is needed. Leaks: 0 outright, 2 partial.
- Reject kept: 027-2-1 (true only on a few kilograms of gold from one new mine).
- Opened only in an archive copy: 077-b-1 (Ramsar page) and 100-2-1 (APEDA, copy of 17 Nov 2026). Both stay.

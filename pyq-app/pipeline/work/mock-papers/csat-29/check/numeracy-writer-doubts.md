# numeracy writer's doubts (mock for Prelims 2029, CSAT)

Read this only after the blind pass. One line a slot; slots not listed carry no doubt. No key is in doubt: every key was confirmed by a program that lists the cases (in `working`). The doubts are about difficulty, closeness to a UPSC question, and readings a strict checker might question.

- `cs29-numeracy-02` (hard, key a): three plain steps (stock left after 6 days, new daily use of 360 persons at four-fifths of a ration, divide). It may be nearer medium than hard. "At the end of 6 days ... from the next day" is meant to fix that the newcomers eat nothing on day 6 and the cut starts on day 7.
- `cs29-numeracy-06` (hard, key c): same family as UPSC 2024-csat-028 (pass and fail in two subjects), but the data differ and the question asks a percentage on another base (of those who passed Paper II). "30% failed in Paper I" is the whole group that failed Paper I, including those who failed both; the next sentence ("of those who failed in Paper I, exactly half failed in Paper II also") only makes sense on that reading.
- `cs29-numeracy-09` (medium, key b): negative marking is also in UPSC 2021-csat-058 and 2026-csat-038. This one uses CSAT's own scheme (2.5 marks, one-third deducted) and has questions left unanswered; the deduction (2.5 ÷ 3 marks) is spelt out in the stem.
- `cs29-numeracy-15` (medium, key d): turns of a wheel are treated as a continuous count ("exactly 100 turns more"), with "the wheels do not slip" stated. At 1,500 m both counts are whole numbers (600 and 500), so a reader who thinks only of complete turns reaches the same answer.
- `cs29-numeracy-19` (easy, key a): the intervals are given as decimals (1.5, 2.5 and 3.75 seconds), not as fractions as the angle says; the explanation uses the LCM of 3/2, 5/2 and 15/4. Options 15, 30 and 60 are also times when all three flash together, but the stem asks for the next time.
- `cs29-numeracy-22` (hard, key a): hard only for its two traps (8 bacteria is a head start of three doublings; a quarter is two doublings before full); the arithmetic is light, so it may be rated medium. Assumes the count doubles exactly every 20 minutes; the answer falls on a whole number of doublings, so stepwise and continuous growth give the same time.
- `cs29-numeracy-24` (easy, key c): asked in reverse (the correct reading from the corrected average) to keep clear of UPSC 2019-csat-040; two steps, so it sits at the upper end of easy.
- `cs29-numeracy-28` (medium, key b): the marked price of ₹6,000 is not needed for the answer (0.8 × (1 − d) = 0.68 fixes it). Kept because the angle asks for a marked price and it lets a candidate work in rupees.

Departures and choices, not doubts about a key:

- Format: all 32 questions are direct; no numeracy slot of this paper carries a `format`.
- `cs29-numeracy-04`: the roots are related as "one is four times the other" (the angle's examples are "twice" and "differ by"), with a leading coefficient 2 as the trap.
- `cs29-numeracy-11`: the angle's "product of two factors" is set with both factors even, to keep clear of the first mock's count of co-prime pairs (HCF 12, LCM 360).
- `cs29-numeracy-12`: asks the remainder on division by 120, which is the same for every number that fits, in place of "the least such number".
- `cs29-numeracy-18`: set on natural numbers in groups (the sum of the group that contains 100), to keep clear of UPSC 2024-csat-046 (a sum of the first 28 terms of a grouped sequence).
- `cs29-numeracy-20`: "heads more often than tails" needs 4, 5 or 6 heads, one step beyond the angle's "exactly k" or "at least one".
- `cs29-numeracy-s1` (spare): the options are in descending order (90, 80, 79, 75) so that the key letters balance at 8 each.
- `cs29-numeracy-s3` (spare): a circle is used so that one measurement (the radius) fixes the area; paper 27b has a slot on a length and a breadth that both change.
- Programs and their printed output are in the writer's scratch folder: `verify_a.py` (slots 01-16), `verify_b.py` (slots 17-28 and the spares), `verify_a.out.txt`, `verify_b.out.txt`.

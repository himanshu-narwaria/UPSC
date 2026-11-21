# Classification spec: subject, topic and format for every question

You are tagging UPSC Prelims questions for a study app. Students use the tags to practise one topic at
a time and to see which topics UPSC asks about most, year by year. Consistency matters more than
cleverness: the same kind of question must get the same tag in every year, or the year-by-year
trends become noise.

All paths are relative to `c:\Users\ROG\Himanshu Design\websites\Shreshtha\UPSC\pyq-app\`.

## The fixed lists

`data/taxonomy.json` holds every allowed subject, topic and format. Use only its ids. Never invent
a subject, topic or format, and never change the taxonomy file. GS questions take GS subjects
(`"paper": "gs"`), CSAT questions take CSAT subjects.

## How to choose

**Subject and topic: what knowledge does the question test?** Tag by the knowledge needed to answer,
not by surface words. One subject and one topic per question.

Tie-breaks for GS, decided once so every year agrees:

- A question about a place, river, mountain or region is Geography (India or World places), even when
  it is "in the news". A question about a species, protected area, wetland or environmental treaty is
  Environment. A question about a country's politics, an international organisation or a grouping is
  Current Affairs and IR.
- Government schemes: Economy if the scheme is about credit, banking, insurance, MSMEs, agriculture
  markets or other economic policy; otherwise Current Affairs > Government schemes and programmes.
- Laws: the Constitution and constitutional bodies are Polity. Environmental laws are Environment >
  Indian environmental laws. Other statutes (RTI, consumer protection, and so on) are
  Polity > Governance, laws, rights issues and policies.
- Indices and reports: Current Affairs > Reports and indices, unless the index is about the economy
  in a way that needs economic understanding (for example how CPI is calculated), then Economy.
- Science applied to health is Science > Biology, health and diseases. Science applied to energy is
  Science > Energy and nuclear technology, unless it is about renewable energy policy (Economy >
  Industry, infrastructure, energy) or climate (Environment > Climate change).
- Art and culture covers architecture, painting, music, dance, literature, philosophy, festivals and
  crafts of any period. History topics cover political, economic and social history.
- A question mixing two areas: pick the one the hardest statement depends on.

CSAT:

- Every question linked to a passage is Reading Comprehension; choose the topic by what is asked
  (inference, assumption, central idea, which statement is correct, or other).
- Data Interpretation only when a table or chart of data must be read; a word problem with numbers is
  Numeracy.
- "Question / Statement-1 / Statement-2, which is sufficient" is Reasoning > Data sufficiency.

**Format: how the question is built.** This is independent of subject:

- `direct`: one correct option to pick, no numbered statements (includes "which one of the
  following", sequences, and all CSAT maths with a single answer).
- `statements-code`: numbered statements or items, options are codes such as "1 and 2 only".
- `statements-how-many`: numbered statements or items, options are "Only one / Only two / All three /
  None".
- `pairs-code`: pairs or matching lists, options are codes ("1 and 3 only", "A-2, B-3, …").
- `pairs-how-many`: pairs, options are "Only one pair / Only two pairs / …".
- `statement-reason`: Statement-I / Statement-II with the "explains" options.

## Output

For each paper, write `data/classification/<key>.json`:

```json
{
  "key": "2024-gs",
  "items": {
    "1": {"subject": "geography", "topic": "climatology", "format": "statement-reason"},
    "2": {"subject": "geography", "topic": "climatology", "format": "statement-reason"}
  }
}
```

Every question number appears once, as a string. Read the question text and options from
`data/papers/<key>.json` (and for CSAT, the passage when needed).

Then run from the `pipeline/` folder: `.venv/Scripts/python check_class.py <key> ...`. It must
print `OK` for each paper. It also prints a subject count per paper: look at it and ask yourself
whether it looks like a UPSC paper (GS papers usually spread across all subjects; a paper with 40
Current Affairs questions means the tie-break rules were not applied).

## Report back

Briefly: subject counts per paper, any questions you found hard to place and what you decided, and
any topic in the taxonomy you think is missing (do not add it; just say so).

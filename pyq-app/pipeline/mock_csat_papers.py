"""The CSAT mock papers after the first one: what each paper is and the slots its writers fill.

mock_csat.py reads this (`--paper 27b|28|29`). The first paper (`mock-2027-csat`) is defined in mock_csat.py
itself and stays as it was built.

Each paper follows a shape UPSC has actually set, measured from the 2022-2026 papers in public/data/bank.json:

    27b  Second mock for Prelims 2027: the 2026 paper, the newest. Comprehension mostly as statements with an
         answer code, communication and decision making (6 in 2026), numeracy led by algebra, speed and ratios.
    28   Mock for Prelims 2028: the number-heavy papers of 2023 and 2025. Number system 16 of 34 numeracy
         questions, series and coding, comprehension as central idea and assumptions on short passages.
    29   Mock for Prelims 2029: the reasoning-heavy paper of 2024. Data sufficiency 9, clocks and calendars,
         comprehension led by assumptions, many passages with a single question.

A student may sit all four papers, so no passage theme is used twice and every numeracy and reasoning slot
carries an `angle`: the kind of question to set. Angles differ between the papers and from the first paper's
questions. An angle is a steer for the writer, not a stem.

`reading` is the line on a paper's cover. Its {names} are filled in by `mock_csat.py accept` with what the
accepted paper really holds (parts and topics by id, and `passages`), because a rejected question can change them.
"""

# comprehension question kinds: topic, format, and how the question is asked when it is not the plain form
KIND = {
    "central-idea": ("central-idea", "direct", None),
    "assumption": ("assumption", "statements-code", None),
    "inference": ("inference", "direct", None),
    "statement-check": ("statement-check", "statements-code", None),
    "inference-code": ("inference", "statements-code",
                       "As 2024 and 2026 ask it: two to four numbered inferences or conclusions and an answer code "
                       "(see 'inference-code' in the spec)."),
}

CODE_2 = "statements-code"   # two statements I and II: I only / II only / Both I and II / Neither I nor II


def n(topic, angle, fmt=None):
    return ("numeracy", topic, angle, fmt)


def r(topic, angle, fmt=None, subject="reasoning"):
    return (subject, topic, angle, fmt)


def dm(topic, angle, fmt="pairs-code"):
    return ("decision-making", topic, angle, fmt)


def di(angle):
    return ("data-interpretation", "tables", angle, None)


PAPER_27B = {
    "mock": "mock-2027-csat-2", "paper": "csat", "label": "Second mock for Prelims 2027", "examYear": 2027,
    "idPart": "2027b", "work": "csat-27b", "prefix": "cs27b", "seed": 20261209, "checkedOn": "9 December 2026",
    "reading": "The shape of the 2026 paper, the newest: {comprehension} comprehension questions on {passages} "
               "passages, most of them statements to judge with an answer code, {numeracy} basic numeracy, "
               "{reasoning} reasoning, {decision-making} on communication and decision making, and "
               "{data-interpretation} on a table of data.",
    "parts": {"comprehension": 24, "numeracy": 31, "reasoning": 19, "decision-making": 5, "data-interpretation": 1},
    "passageWords": "90-160 words, as in 2026",
    "comp": {
        "compA": {
            "passages": [
                ("Why small firms stay small", ["inference-code", "statement-check"]),
                ("Plastic waste and the limits of recycling", ["statement-check", "assumption"]),
                ("Delay in courts and what it does to the law", ["central-idea", "inference-code"]),
                ("Machines that decide: artificial intelligence and human judgement", ["inference-code", "statement-check"]),
                ("Women's unpaid work at home", ["statement-check", "inference"]),
                ("Means and ends in public life", ["assumption", "inference-code"]),
            ],
            "spare": ("Heat in cities and how they are built", ["statement-check", "inference-code"]),
        },
        "compB": {
            "passages": [
                ("Rising prices and who bears them", ["statement-check", "inference-code"]),
                ("Power to local governments: funds, functions and staff", ["central-idea", "statement-check"]),
                ("Basic research and the demand for quick results", ["inference-code", "assumption"]),
                ("Hidden hunger: enough food but poor nutrition", ["statement-check", "inference"]),
                ("Disasters: natural hazards and human choices", ["inference-code", "statement-check"]),
                ("Examinations and what they measure", ["central-idea", "assumption"]),
            ],
            "spare": ("Tourism and the places it changes", ["inference-code", "statement-check"]),
        },
    },
    "numeracy": [
        n("number-system", "the unit digit of a sum or product of large powers"),
        n("number-system", "a number with two missing digits that must pass two divisibility tests at once (divisible by 72 or by 88)"),
        n("number-system", "the smallest number that leaves given remainders with three divisors"),
        n("number-system", "the number of zeros at the end of a product that is not a plain factorial (a product of chosen numbers, or of the terms of a progression)"),
        n("number-system", "a two-digit number and the number made by reversing its digits: what their sum or difference forces"),
        n("number-system", "how many numbers in a range are divisible by none of three given numbers"),
        n("number-system", "HCF or LCM in a setting: bells or lights that repeat, tiles, or lengths cut without waste"),
        n("number-system", "which of two expressions in an integer n is always even, or always divisible by a given number", CODE_2),
        n("number-system", "the smallest number to multiply or divide by to make a perfect square or a perfect cube"),
        n("algebra", "two statements about real numbers in a given range: which is always correct, as 2026-csat-021 asks", CODE_2),
        n("algebra", "two unknowns from a word problem (coins of two kinds, heads and legs, tickets at two prices)"),
        n("algebra", "the sum and the product of two numbers are given: find a symmetric expression such as the sum of their cubes or of their reciprocals"),
        n("algebra", "the number of ways to pay an exact amount with two kinds of item (positive whole-number solutions of ax + by = c)"),
        n("algebra", "the greatest or least value of an expression under a condition (two positive numbers with a fixed sum, or a quadratic)"),
        n("time-speed-distance", "the average speed of a journey made in unequal parts"),
        n("time-speed-distance", "two trains passing each other, once in the same direction and once in opposite directions"),
        n("time-speed-distance", "a boat upstream and downstream"),
        n("time-speed-distance", "arriving late or early: how a change of speed changes the time taken"),
        n("ratio-mixtures", "two varieties at different prices mixed to reach a target price"),
        n("ratio-mixtures", "incomes, spending and savings of two persons given as ratios"),
        n("ratio-mixtures", "two vessels holding the same two liquids in different ratios, poured together"),
        n("ratio-mixtures", "a sum shared among three persons through a chain of ratios (A to B, and B to C)"),
        n("counting-probability", "numbers formed from given digits under a restriction (even, above a value, no digit repeated)"),
        n("counting-probability", "the probability of an outcome when two things are drawn from a bag without putting the first back"),
        n("counting-probability", "seating around a round table with two particular persons together, or apart"),
        n("percentage-profit", "the net effect of two successive percentage changes (a price rises and use is cut; a length and a breadth change)"),
        n("averages-ages", "the average of a group when one member is replaced by another"),
        n("sequences", "the number of terms, or a far term, of an arithmetic progression set in words"),
        n("geometry-mensuration", "a path of even width around or across a rectangular plot"),
        n("time-work", "pipes filling a tank while an outlet or a leak empties it"),
        n("interest", "the difference between compound and simple interest for two years, or the time in which a sum doubles at simple interest"),
    ],
    "numeracySpare": [
        n("number-system", "the number of digits written in numbering the pages of a book"),
        n("algebra", "an equation in powers: find the exponent"),
        n("time-speed-distance", "two runners on a circular track: when and where they meet"),
        n("ratio-mixtures", "men, days and hours of work a day (direct and inverse proportion together)"),
    ],
    "reasoning": [
        r("data-sufficiency", "a property of a whole number: is it even, positive, or a prime?"),
        r("data-sufficiency", "the ages of two or three persons"),
        r("data-sufficiency", "the order of five persons by height or weight: who is tallest, or who is in the middle?"),
        r("data-sufficiency", "the area or perimeter of a rectangle or a right-angled triangle, stated in words"),
        r("data-sufficiency", "the cost price of an article, or the percentage of profit made on it"),
        r("arrangements-ranking", "ranks or places given through 'is not' conditions, with two 'if ... then' statements to judge, as 2026-csat-033 asks", CODE_2),
        r("arrangements-ranking", "eight persons around a table facing the centre: which of two statements is possible", CODE_2),
        r("arrangements-ranking", "a place counted from the top and from the bottom of a row or class, before and after two persons change places"),
        r("series-coding", "a number series in which two rules run in turn: the next term, or the wrong term"),
        r("series-coding", "a code in which each word of a sentence has a code word: three coded sentences, and the code for one word"),
        r("puzzles", "persons divided among cars, rooms or teams under conditions, with three statements to judge, as 2026-csat-035 asks", "statements-code"),
        r("puzzles", "three persons, three occupations and three cities: who does what"),
        r("syllogism-statements", "three 'Every ... is ...' statements and three conclusions P, Q and R, as 2026-csat-048 asks", "statements-code"),
        r("syllogism-statements", "statements with 'Some' and 'No': which of two conclusions necessarily follows", CODE_2),
        r("logical-deduction", "'if ... then' links among four statements or events: which of two conclusions is correct, as 2026-csat-036 asks", CODE_2),
        r("blood-relations", "relations written with symbols (A + B means A is the mother of B, and so on): what a given expression says"),
        r("directions", "a walk with several turns that ends off the grid: how far, and in which direction, from the start"),
        r("clocks-calendars", "the angle between the two hands of a clock at a given time, or a time at which they make a given angle"),
        r("sets-venn", "three overlapping groups, with the count of each pair and of all three: how many belong to exactly one, or to none"),
        dm("communication", "the direction of a message in an organisation (downward, upward, horizontal, diagonal) matched with an example of each"),
        dm("communication", "parts of the communication process (for example encoding, channel, decoding, feedback) matched with what happens in a described exchange"),
        dm("communication", "four office documents matched with their purpose (for example notice, agenda, office order, press release; not the memorandum, flyer, Bcc or minutes of 2026-csat-073)"),
        dm("communication", "three or four statements about one tool of official communication (for example the agenda of a meeting, or the executive summary of a report): which is/are correct, as 2026-csat-077 asks", "statements-code"),
        dm("decision-making", "an office situation with three numbered actions: which would be the most appropriate, as 2026-csat-074 asks; use it only where accepted practice settles every action", "statements-code"),
        di("a small table of marks in tests with different maximum marks, or of output and sales: a question needing two or three steps (not a weighted cut-off as in 2026-csat-070)"),
    ],
    "reasoningSpare": [
        r("data-sufficiency", "the time a journey takes, from facts about speed and distance"),
        r("puzzles", "one of three persons always tells the truth and one always lies: who did it"),
        dm("communication", "four kinds of listening matched with a situation each"),
        r("series-coding", "letters coded by their place in the alphabet with an arithmetic rule"),
    ],
}

PAPER_28 = {
    "mock": "mock-2028-csat", "paper": "csat", "label": "Mock for Prelims 2028", "examYear": 2028,
    "idPart": "2028", "work": "csat-28", "prefix": "cs28", "seed": 20261210, "checkedOn": "9 December 2026",
    "reading": "The number-heavy shape of the 2023 and 2025 papers: {numeracy} basic numeracy questions, "
               "{number-system} of them on the number system, {comprehension} comprehension questions on "
               "{passages} short passages, chiefly central idea and assumptions, {reasoning} reasoning, and "
               "{decision-making} on communication and decision making.",
    "parts": {"comprehension": 26, "numeracy": 34, "reasoning": 18, "decision-making": 2},
    "passageWords": "80-130 words, as in 2023 and 2025; a passage with one question may be 70-100",
    "comp": {
        "compA": {
            "passages": [
                ("Trade that helps a country and hurts some of its workers", ["central-idea", "assumption"]),
                ("Rivers as living systems, not only as supplies of water", ["central-idea", "assumption"]),
                ("Welfare for the poor or for everyone", ["central-idea", "assumption"]),
                ("Automation and the skills that last", ["central-idea", "assumption"]),
                ("Freedom of speech and the harm words can do", ["central-idea", "assumption"]),
                ("Learning in the mother tongue", ["inference", "central-idea"]),
                ("Why the loss of species goes unnoticed", ["inference"]),
            ],
            "spare": ("Care close to home: clinics before hospitals", ["central-idea", "assumption"]),
        },
        "compB": {
            "passages": [
                ("Borrowing by governments: for what, not only how much", ["central-idea", "assumption"]),
                ("Rules that protect and rules that hold back new ideas", ["central-idea", "assumption"]),
                ("Gig work and what a job used to mean", ["central-idea", "assumption"]),
                ("What we owe to people not yet born", ["central-idea", "assumption"]),
                ("Many crops or a few: diversity on the farm and food security", ["central-idea", "assumption"]),
                ("False news and the speed of social media", ["inference", "central-idea"]),
                ("Old buildings in living cities", ["inference"]),
            ],
            "spare": ("Experts, citizens and public decisions", ["central-idea", "assumption"]),
        },
    },
    "numeracy": [
        n("number-system", "the remainder when a large power is divided by a small number (the remainders repeat in a cycle)"),
        n("number-system", "the last two digits of a power or of a product"),
        n("number-system", "the highest power of a prime, or of a number such as 12, that divides a factorial"),
        n("number-system", "the number of divisors of a number, or how many of them are even, or perfect squares"),
        n("number-system", "how many times a given digit is written in numbering from 1 to N"),
        n("number-system", "the sum of the digits of a number such as a power of 10 less a small number"),
        n("number-system", "numbers with exactly three divisors in a range, or a count of primes of a given form"),
        n("number-system", "in how many ways a number can be written as the difference of two squares"),
        n("number-system", "the digit at a far place after the decimal point of a recurring decimal"),
        n("number-system", "which of several large powers or roots is the greatest"),
        n("number-system", "n leaves a known remainder with one divisor: what does 2n, n squared or n + k leave with that divisor or a factor of it"),
        n("number-system", "the greatest number that divides three given numbers leaving the same remainder each time"),
        n("number-system", "how many three-digit numbers meet a condition on their digits (digits in arithmetic progression, the middle digit the largest, a fixed digit sum)"),
        n("number-system", "what always divides a product of consecutive whole numbers"),
        n("number-system", "palindromic numbers: how many lie in a range, or are divisible by a given number"),
        n("number-system", "letters standing for digits in a short addition or multiplication written in one line"),
        n("counting-probability", "arranging the letters of a word that has a repeated letter, with a condition on its vowels (not the word NATION)"),
        n("counting-probability", "choosing a team when two particular members cannot both be chosen, or one comes only with another"),
        n("counting-probability", "the number of shortest routes on a grid of streets described in words"),
        n("counting-probability", "sharing identical things among persons so that each gets at least one"),
        n("counting-probability", "the probability that a number picked from 1 to N has a given property (divisible by one number or another, or a property of its digits)"),
        n("counting-probability", "the number of matches in a tournament (every team plays every other, or a knock-out), or of handshakes"),
        n("algebra", "an operation defined by a rule (a * b = ...): work out a value, or solve for an unknown"),
        n("algebra", "the whole-number solutions of an inequality, or of an equation with two absolute values"),
        n("algebra", "three unknowns where only a combination, not each one, can be found from the equations"),
        n("time-speed-distance", "a chase with a head start (relative speed)"),
        n("time-speed-distance", "a race in which one runner beats another by a distance or by a time"),
        n("percentage-profit", "a dealer who gives short weight, or goods sold partly at a profit and partly at a loss"),
        n("percentage-profit", "working back to the first value after successive percentage rises or falls"),
        n("time-work", "two workers who work on alternate days"),
        n("time-work", "men and women, or two kinds of machine, of different efficiency doing one job together"),
        n("ratio-mixtures", "coins of three denominations in a given ratio that make up a sum"),
        n("averages-ages", "the average of two groups put together, or of one group found from the whole"),
        n("geometry-mensuration", "a painted cube cut into small cubes: how many have paint on exactly two faces, or on none"),
    ],
    "numeracySpare": [
        n("number-system", "pairs of numbers with a given sum and a given HCF: how many pairs"),
        n("counting-probability", "the least number of draws that makes a pair or a set certain (the worst case)"),
        n("algebra", "ages now and some years ago or hence, set as equations"),
        n("number-system", "the number of digits in a product such as a power of 2 times a power of 5"),
    ],
    "reasoning": [
        r("series-coding", "a number series built on squares, cubes, or differences of differences"),
        r("series-coding", "a series of letter groups with a skipping pattern: the missing group"),
        r("series-coding", "a word coded by shifting its letters under a rule that changes with the letter's place (not a plain +1, +2, +3)"),
        r("series-coding", "arithmetic signs that change places (if + means x, and so on): the value of an expression"),
        r("series-coding", "a 3 by 3 table of numbers with one entry missing, the same rule in every row"),
        r("series-coding", "words put in dictionary order, or the place of a word when all arrangements of its letters are listed in dictionary order"),
        r("data-sufficiency", "the day of the week, or the date, of an event"),
        r("data-sufficiency", "how two persons are related"),
        r("data-sufficiency", "which of two numbers is the greater, where a sign or a fraction can mislead"),
        r("data-sufficiency", "the average, or the total, of a small group"),
        r("data-sufficiency", "how many persons stand in a row or a queue, from places counted from both ends"),
        r("arrangements-ranking", "persons living on different floors of a building"),
        r("arrangements-ranking", "an order built from 'heavier than' or 'older than' comparisons, with one comparison left open: who is certainly in a given place"),
        r("logical-deduction", "conditions on who may be chosen (if A then B; not both C and D): which team is possible"),
        r("logical-deduction", "a conditional statement: which statement says the same thing, or what must then be true"),
        r("clocks-calendars", "the day of the week of a date several years away, counting leap years (not a date in 2027 or 2028)"),
        r("puzzles", "several statements of which exactly one is true: who owns what"),
        r("blood-relations", "a family of six over three generations: how one member is related to another"),
        dm("communication", "qualities of good communication (for example clarity, conciseness, courtesy, completeness) matched with the fault each one cures"),
        dm("decision-making", "ways of taking a decision in a team (for example by the head alone, after consultation, by consensus, by delegation) matched with the situation each suits; use it only if no row could fit two entries"),
    ],
    "reasoningSpare": [
        r("data-sufficiency", "the speed of a boat in still water, or the length of a train"),
        r("series-coding", "the term that does not belong in a number series"),
        dm("communication", "kinds of meeting or of report matched with their purpose"),
    ],
}

PAPER_29 = {
    "mock": "mock-2029-csat", "paper": "csat", "label": "Mock for Prelims 2029", "examYear": 2029,
    "idPart": "2029", "work": "csat-29", "prefix": "cs29", "seed": 20261211, "checkedOn": "9 December 2026",
    "reading": "The reasoning-heavy shape of the 2024 paper: {reasoning} reasoning questions, {data-sufficiency} "
               "of them data sufficiency, {numeracy} basic numeracy, {comprehension} comprehension questions on "
               "{passages} short passages, led by central idea and assumptions, {decision-making} on communication "
               "and {data-interpretation} on a table of data.",
    "parts": {"comprehension": 26, "numeracy": 28, "reasoning": 24, "decision-making": 1, "data-interpretation": 1},
    "passageWords": "90-140 words for a passage with two questions and 60-100 for a passage with one, as in 2024",
    "comp": {
        "compA": {
            "passages": [
                ("Measuring a nation's well-being beyond its income", ["central-idea", "assumption"]),
                ("Dirty air as a year-round problem", ["inference-code", "assumption"]),
                ("Judging public programmes by results, not by money spent", ["central-idea", "assumption"]),
                ("Editing genes and the consent of future generations", ["statement-check", "assumption"]),
                ("Skilled hands and the low standing of manual work", ["central-idea", "assumption"]),
                ("Loneliness in a connected world", ["central-idea"]),
                ("Minerals for green technology and the cost of mining them", ["inference"]),
                ("Tradition and reform", ["assumption"]),
            ],
            "spare": ("Play and childhood", ["central-idea", "assumption"]),
        },
        "compB": {
            "passages": [
                ("Household savings and the understanding of risk", ["central-idea", "assumption"]),
                ("Mangroves, sea walls and the coast", ["central-idea", "assumption"]),
                ("Openness in government and the quality of decisions", ["inference-code", "assumption"]),
                ("Mental illness and the silence around it", ["statement-check", "central-idea"]),
                ("New technology on small farms", ["assumption", "statement-check"]),
                ("Fairness and sympathy in an official's work", ["central-idea"]),
                ("Space programmes: pride and use", ["inference"]),
                ("The habit of reading and the span of attention", ["central-idea"]),
            ],
            "spare": ("Newcomers to a city and the sense of belonging", ["assumption", "central-idea"]),
        },
    },
    "numeracy": [
        n("number-system", "the unit digit of a long sum (powers, or factorials) with a pattern"),
        n("number-system", "the remainder when a long number built from a repeating block of digits is divided by 9, 11 or 37"),
        n("number-system", "the number of ways to write a number as a product of two factors, or of two factors with no common factor"),
        n("number-system", "the sum of all the divisors, or of the odd divisors, of a number"),
        n("number-system", "for how many positive whole numbers n is a given fraction in n a whole number"),
        n("number-system", "a number divided by three divisors one after another (each quotient divided next) leaves given remainders"),
        n("number-system", "the LCM or HCF of fractions, set as events that repeat at fractional intervals"),
        n("number-system", "perfect squares: how many lie between two numbers with a given property, or which digits a square can end in"),
        n("number-system", "a three-digit number that changes by a fixed amount when its first and last digits change places"),
        n("number-system", "in how many ways a number can be written as a sum of two or more consecutive positive whole numbers"),
        n("number-system", "a number equal to a fixed multiple of the sum of its digits: how many, or the largest"),
        n("number-system", "a sum whose terms cancel in pairs or collapse (for example 1/(1x2) + 1/(2x3) + ..., or 1 - 2 + 3 - 4 ...)"),
        n("ratio-mixtures", "a ratio that changes when the same quantity is added to, or taken from, both terms (not boys and girls in a class)"),
        n("ratio-mixtures", "an alloy or a solution: how much of one part must be added to reach a new strength"),
        n("ratio-mixtures", "a quantity that rises with one thing and falls with another (compound proportion in a setting)"),
        n("percentage-profit", "two successive discounts against one equal single discount, with a marked price"),
        n("percentage-profit", "candidates who pass or fail in two subjects, as percentages that overlap"),
        n("percentage-profit", "a salary spent in stages, each a percentage of what is left"),
        n("time-work", "a job begun by a team, some of whom leave after a few days"),
        n("time-work", "wages shared in proportion to the work each person did"),
        n("sequences", "a geometric progression in a setting (doubling or halving)"),
        n("sequences", "the sum of a series with a pattern (odd numbers, or terms that fall into groups)"),
        n("algebra", "marks with negative marking, or a result spoiled by a misread sign or digit, set as an equation"),
        n("algebra", "a quadratic equation whose roots are related (one is twice the other, or they differ by a given number): find the constant"),
        n("averages-ages", "an average that came out wrong because one value was misread, and its correction"),
        n("geometry-mensuration", "a solid melted and recast into another shape, or the turns a wheel makes over a distance"),
        n("counting-probability", "the probability of at least one success, or of exactly k, in repeated throws of a coin or a die"),
        n("time-speed-distance", "speed with and without stoppages, or a journey with a breakdown part of the way"),
    ],
    "numeracySpare": [
        n("number-system", "the number of digits in a large product, or the first whole number whose factorial ends in a given number of zeros"),
        n("ratio-mixtures", "a simple partnership with unequal times (nobody withdraws part of the way)"),
        n("percentage-profit", "an error in a measurement and the percentage error it causes in an area"),
        n("algebra", "a fixed charge plus a charge per unit, found from two bills"),
    ],
    "reasoning": [
        r("data-sufficiency", "a two-digit number, from facts about its digits"),
        r("data-sufficiency", "the direction, or the distance, of one place from another"),
        r("data-sufficiency", "how many in a group like both of two things"),
        r("data-sufficiency", "the time two workers, or two pipes, take together"),
        r("data-sufficiency", "the value of an expression in x and y, where x and y themselves may not be fixed"),
        r("data-sufficiency", "what a word or a sign stands for in a code"),
        r("data-sufficiency", "the rank of a student in a class"),
        r("data-sufficiency", "the amount of one ingredient in a mixture"),
        r("data-sufficiency", "how many items of each of two kinds were bought, where only whole numbers are possible"),
        r("series-coding", "a series of fractions, or of pairs, in which two sequences run together"),
        r("series-coding", "a word turned into a number by a rule on the places of its letters in the alphabet"),
        r("series-coding", "the group of numbers that does not follow the rule the others follow"),
        r("series-coding", "a series in which letters and numbers move together"),
        r("series-coding", "a pair of numbers related by a rule: which other pair follows the same rule"),
        r("clocks-calendars", "how many times in a day, or the first time after a given hour, the hands of a clock are together, opposite or at right angles"),
        r("clocks-calendars", "a month that has five of one weekday: the weekday of a given date"),
        r("clocks-calendars", "the next year that has the same calendar as a given year"),
        r("directions", "which way a person faces after a series of turns given in degrees, clockwise and anticlockwise"),
        r("directions", "a shadow at sunrise or sunset used to fix a direction, or four houses placed by clues"),
        r("sets-venn", "the least possible number who have all three of three things, from the numbers who have each"),
        r("syllogism-statements", "statements and two conclusions, one of which is only possible and not certain", CODE_2),
        r("logical-deduction", "three persons, one of whom always lies, or three statements of which exactly one is false: what follows"),
        r("arrangements-ranking", "six persons at a round table facing the centre, placed by clues about their neighbours"),
        r("blood-relations", "a relation stated in a roundabout way ('the only son of my father's sister'): how the two are related"),
        dm("communication", "four kinds of listening (for example appreciative, empathetic, critical, comprehensive) matched with a situation each"),
        di("a small table with rows and columns of counts (for example departments by year): a question on a share or a rate of growth needing two or three steps"),
    ],
    "reasoningSpare": [
        r("data-sufficiency", "the speed of a train, or the length of a platform"),
        r("series-coding", "a letter series in which the gap between letters grows"),
        r("clocks-calendars", "the weekday of a date in another month of the same year"),
    ],
}

MORE = {"27b": PAPER_27B, "28": PAPER_28, "29": PAPER_29}

"""The third-review repair round (r3, December 2026), written out as code so every change is on record.

Each entry rewrites one accepted question: the review's content corrections, and the four-row "how many"
questions whose answer was "Only three" too often (targets from `option_revise_plan.py <year> --round r3`).
A change is a list of exact text replacements (each must match once), plus new facts.

Writes  revise/<year>/r3/<group>.json, the reviser output that option_revise_accept.py reads.
Usage:  python work/option-questions/revise/r3_make.py      (from pipeline/, before the r3 round is accepted)
"""
import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
PIPE = HERE.parents[2]
sys.path.insert(0, str(PIPE))
from option_items import GROUPS  # noqa: E402

DATA = PIPE.parent / "data" / "option-questions"
NOW = "December 2026"

MNRE = ("MNRE, Guidelines for PM-Surya Ghar: Muft Bijli Yojana, Central Financial Assistance to Residential "
        "Consumers (7 June 2024), paragraphs on benchmark cost and effective CFA; copy at "
        "https://jbvnl.co.in/SOLAR/Operational%20Guidelines%20to%20PM%20Suryaghar%207%20June%2024.pdf ; rates "
        "unchanged as reported on 1 September 2026, "
        "https://solarquarter.com/2026/09/01/pm-surya-ghar-scheme-mnre-details-rooftop-solar-subsidy-guidelines-for-residential-consumers/")

R = {}

# ---------------------------------------------------------------- content corrections (review item 1)

R["op-2025-gs-070-3-1"] = {
    "why": "Review: 'maximum subsidy is ₹78,000' ignored the higher special-category rate (₹85,800). Statement 1 now "
           "tests that rate; statement 4 is now a true eligibility rule. Also a rebalance target (All four).",
    "stem": [
        ("1. At the benchmark prices fixed when the scheme was approved, the maximum subsidy a household can get is ₹78,000.",
         "1. The subsidy per kW is higher in special category States and Union Territories, such as those of the North-East, than in the rest of the country."),
        ("4. The subsidy is given only to households that are below the poverty line.",
         "4. A household that has already availed any other subsidy for solar panels is not eligible for it."),
    ],
    "answer": "d",
    "explanation": [
        ("The central financial assistance is 60 per cent of the system cost for capacity up to 2 kW and 40 per cent of the additional cost between 2 kW and 3 kW.",
         "The central financial assistance is 60 per cent of the benchmark cost for the first 2 kW and 40 per cent for the third kW."),
        ("- **1 is correct.** At the benchmark prices this works out to ₹30,000 for 1 kW, ₹60,000 for 2 kW and ₹78,000 for 3 kW or more.",
         "- **1 is correct.** In most States it is ₹30,000 per kW for the first 2 kW and ₹18,000 for the third, so at most ₹78,000. In special category States and Union Territories (the North-East including Sikkim, Uttarakhand, Himachal Pradesh, Jammu and Kashmir, Ladakh, Andaman and Nicobar, Lakshadweep) it is ₹33,000 and ₹19,800, so at most ₹85,800."),
        ("- **2 is correct.** The assistance is capped at 3 kW, so a larger system gets the same ₹78,000.",
         "- **2 is correct.** The assistance stops at 3 kW; a larger system gets no more."),
        ("- **4 is incorrect.** There is no income test; any household with a suitable roof and a valid electricity connection can apply.",
         "- **4 is correct.** The household must own a house with a suitable roof, have a valid electricity connection and not have availed any other solar subsidy. There is no income test."),
        ("So only three.", "So all four."),
    ],
    "addFacts": [{
        "claim": "CFA is ₹30,000 per kWp for the first 2 kWp and ₹18,000 for the additional kWp (maximum ₹78,000); in "
                 "special category States/UTs (Uttarakhand, Himachal Pradesh, J&K, Ladakh, the North-East including "
                 "Sikkim, Andaman and Nicobar, Lakshadweep) it is ₹33,000 and ₹19,800 (maximum ₹85,800); no "
                 "additional CFA beyond 3 kWp.",
        "basis": MNRE}],
    "asOf": NOW,
}

R["op-2025-gs-007-I-1"] = {
    "why": "Review: whether Statement II explains Statement I was debatable. NCERT states the two together and gives "
           "no causal link, so the 'explains' judgement is gone: Statement II is now plainly false (key c).",
    "stem": [
        ("Interest on borrowed funds is a charge against the profits of a company, whereas dividend is an appropriation of its profits.",
         "Interest on debentures, like dividend on shares, is an appropriation of the profits of a company and not a charge against them."),
    ],
    "answer": "c",
    "explanation": [
        ("- **Statement II is correct.** Interest is an expense deducted before profit is arrived at. Dividend is a distribution out of the profit that remains after all expenses and taxes.\n\nBecause interest is a charge and not a share in profit, it must be paid regardless of profit. Statement II explains Statement I. Hence (a).",
         "- **Statement II is not correct.** Interest is a **charge** against profits: an expense deducted before profit is arrived at. Only dividend is an **appropriation**, a distribution out of the profit that remains after all expenses and taxes.\n\nHence (c)."),
    ],
    "addFacts": [{
        "claim": "The payment of dividend is an appropriation of profits, whereas the payment of interest on debentures "
                 "is a charge on profits and is to be paid even if there is no profit.",
        "basis": "NCERT Class 12 Accountancy, Company Accounts and Analysis of Financial Statements, chapter 2 'Issue "
                 "and Redemption of Debentures' (distinction between shares and debentures; interest on debentures), "
                 "https://ncert.nic.in/textbook/pdf/leac202.pdf"}],
}

R["op-2025-gs-001-II-1"] = {
    "why": "Review: the explanation called angel funds a sub-category of venture capital funds; SEBI's circular of "
           "10 September 2025 made them 'Category I AIF – Angel Funds'. Key unchanged; explanation, source and date fixed.",
    "explanation": [
        ("- **Pair 3 is correctly matched.** Angel funds are a sub-category of venture capital funds, which belong to Category I along with SME, social and infrastructure funds.",
         "- **Pair 3 is correctly matched.** Angel funds are Category I AIFs, the category that also has venture capital, SME, social and infrastructure funds. They were earlier registered as a sub-category of venture capital funds; since SEBI's revised framework of September 2025 they are a class of their own, 'Category I AIF – Angel Funds'."),
    ],
    "dropFacts": ["Angel funds are registered as a sub-category of venture capital funds under Category I"],
    "addFacts": [{
        "claim": "All existing angel funds are treated as registered as 'Category I AIF – Angel Funds' instead of being "
                 "a sub-category under 'Category I AIF – Venture Capital Funds'.",
        "basis": "SEBI circular SEBI/HO/AFD/AFD-POD-1/P/CIR/2025/128 of 10 September 2025, 'Revised regulatory "
                 "framework for Angel Funds under AIF Regulations', paragraph 10, "
                 "https://www.sebi.gov.in/legal/circulars/sep-2025/revised-regulatory-framework-for-angel-funds-under-aif-regulations_96553.html"}],
    "asOf": NOW,
}

R["op-2026-gs-066-3-2"] = {
    "why": "Review: the explanation called Agartala–Akhaura the first rail link between Bangladesh and the North-East; "
           "a pre-Partition line crossed at Mahisasan in Assam. Key unchanged; the sentence is corrected.",
    "explanation": [
        ("It is, however, the first rail link between Bangladesh and India's North-East.",
         "Nor is it the first line between Bangladesh and India's North-East: a pre-Partition line crossed at Mahisasan in southern Assam, and has been out of use for decades."),
    ],
    "addFacts": [{
        "claim": "The rail link through Mahisasan (Assam) to Shahbazpur in Bangladesh dates from before Partition and "
                 "has been non-operational since the 1960s; the railways have planned to revive it.",
        "basis": "ANI report in ThePrint, 26 February 2022, "
                 "https://theprint.in/india/railway-plans-to-revive-defunct-mahisashan-transit-point-by-december/848909/"}],
    "asOf": NOW,
}

R["op-2026-gs-063-1-2"] = {
    "why": "Review: the explanation said drug law enforcement 'sits in the Home Ministry', but its own third point puts "
           "the Central Bureau of Narcotics under Finance. Key unchanged; the opening line is corrected.",
    "explanation": [
        ("Economic intelligence agencies sit in the **Ministry of Finance**; drug law enforcement sits in the Home Ministry. Each pair here is wrong.",
         "Economic intelligence agencies sit in the **Ministry of Finance**. Drug control is split between the Home and Finance Ministries, which is the trap in pair 3. Each pair here is wrong."),
    ],
}

# ---------------------------------------------------------------- answer pattern: 2026, four rows

R["op-2026-gs-001-c-1"] = {
    "why": "Rebalance: Only three -> Only two. Pair 4 now pairs Mayamalavagowla with Todi (it matches Bhairav).",
    "stem": [("| 4. | Mayamalavagowla | Bhairav |", "| 4. | Mayamalavagowla | Todi |")],
    "answer": "b",
    "explanation": [
        ("- **1 is correct.** Hanumatodi has komal *re*, *ga*, *dha*, *ni*, the notes of Bhairavi thaat.",
         "- **1 is correct.** Hanumatodi has komal *re*, *ga*, *dha*, *ni*, the notes of Bhairavi thaat. Despite its name it is not the Hindustani Todi."),
        ("- **4 is correct.** Mayamalavagowla, the raga beginners learn first in Carnatic music, matches Bhairav: komal *re* and *dha*.",
         "- **4 is incorrect.** Mayamalavagowla, the raga beginners learn first in Carnatic music, matches **Bhairav**: komal *re* and *dha*."),
        ("So three pairs are correctly matched.", "So two pairs are correctly matched."),
    ],
    "addFacts": [{
        "claim": "The Carnatic Todi (Hanumatodi) is different from the Hindustani Todi thaat, whose Carnatic equivalent "
                 "is Shubhapantuvarali.",
        "basis": "https://en.wikipedia.org/wiki/Hanumatodi ; https://en.wikipedia.org/wiki/Todi_(thaat)"}],
}

R["op-2026-gs-008-I-2"] = {
    "why": "Rebalance: Only three -> Only two. Statement 1 now gives spindle whorls a wrong use.",
    "stem": [
        ("1. Spindle whorls, used to spin thread, have been found made of terracotta and faience.",
         "1. Spindle whorls were used by the Harappans as weights for weighing precious stones."),
    ],
    "answer": "b",
    "explanation": [
        ("- **1 is correct.** Spindle whorls of terracotta and faience have been found; they were used to spin thread.",
         "- **1 is incorrect.** Spindle whorls, made of terracotta and faience, were used to **spin thread**. Harappan weights were cubes, usually of chert."),
        ("So three statements are correct.", "So two statements are correct."),
    ],
    "addFacts": [{
        "claim": "Harappan weights were usually made of a stone called chert and were generally cubical.",
        "basis": "NCERT Class 12, Themes in Indian History Part I, chapter 'Bricks, Beads and Bones' (weights)"}],
}

R["op-2026-gs-018-1-1"] = {
    "why": "Rebalance: Only three -> Only one. Statements 2 (ten years, not five) and 4 (the Council of India went "
           "in 1935) are now false.",
    "stem": [
        ("2. It provided for a statutory commission to report on its working after ten years.",
         "2. It provided for a statutory commission to report on its working after five years."),
        ("4. It created the office of a High Commissioner for India in London.",
         "4. It abolished the Council of India, which had been set up under the Government of India Act, 1858."),
    ],
    "answer": "a",
    "explanation": [
        ("- **2 is correct.** It provided for a statutory commission after ten years; this became the Simon Commission (appointed 1927).",
         "- **2 is incorrect.** The statutory commission was due after **ten** years; this became the Simon Commission (appointed 1927)."),
        ("- **4 is correct.** It created a High Commissioner for India in London and transferred to him some functions of the Secretary of State.",
         "- **4 is incorrect.** The Council of India was abolished by the **1935** Act. What the 1919 Act created was a High Commissioner for India in London, who took over some functions of the Secretary of State."),
        ("So three statements are correct.", "So only one statement is correct."),
    ],
    "addFacts": [{
        "claim": "The Government of India Act, 1935 abolished the Council of India, which had been established by the "
                 "Government of India Act, 1858.",
        "basis": "M. Laxmikanth, Indian Polity, ch. 1 'Historical Background' (Government of India Act of 1935)"}],
}

R["op-2026-gs-022-2-1"] = {
    "why": "Rebalance: Only three -> Only two. Statement 1 now gives gibbons a tail.",
    "stem": [
        ("1. Like other apes, they have no tail.",
         "1. Like monkeys, they have a long tail, which helps them balance in the trees."),
    ],
    "answer": "b",
    "explanation": [
        ("- **1 is correct.** Apes, including gibbons, have no tail; this is one way to tell them from monkeys.",
         "- **1 is not correct.** Gibbons are apes, and apes have **no tail**; this is one way to tell them from monkeys."),
        ("So three statements are correct.", "So two statements are correct."),
    ],
}

R["op-2026-gs-026-2-2"] = {
    "why": "Rebalance: Only three -> Only one. West Bengal (also Bhutan) and Arunachal Pradesh (also Myanmar) are now "
           "wrong, like Sikkim.",
    "stem": [
        ("| 2. | West Bengal | Bangladesh, Nepal and Bhutan |", "| 2. | West Bengal | Bangladesh and Nepal only |"),
        ("| 4. | Arunachal Pradesh | Bhutan, China and Myanmar |", "| 4. | Arunachal Pradesh | Bhutan and China only |"),
    ],
    "answer": "a",
    "explanation": [
        ("- **2 is correct.** West Bengal borders **Bangladesh**, **Nepal** and **Bhutan**.",
         "- **2 is not correct.** West Bengal borders **Bangladesh** and **Nepal** and also **Bhutan**."),
        ("- **3 is not correct.** Sikkim borders Nepal and Bhutan **and also China** (Tibet) to the north, so \"only\" makes it wrong.",
         "- **3 is not correct.** Sikkim borders Nepal and Bhutan **and also China** (Tibet) to the north."),
        ("- **4 is correct.** Arunachal Pradesh borders **Bhutan**, **China** and **Myanmar**.",
         "- **4 is not correct.** Arunachal Pradesh borders Bhutan and China **and also Myanmar** to the east."),
        ("So three pairs are correct.", "So only one pair is correct."),
    ],
}

R["op-2026-gs-030-2-1"] = {
    "why": "Rebalance: Only three -> Only two. Lebanon (a neighbour) is replaced by Iran (not a neighbour).",
    "stem": [("4. Lebanon", "4. Iran")],
    "answer": "b",
    "explanation": [
        ("- **Lebanon: yes.** To the west, along with the Mediterranean coast.",
         "- **Iran: no.** Iraq lies between Syria and Iran."),
        ("So three of the four border Syria. Its fifth neighbours are **Jordan** (south) and **Israel** (south-west, across the Golan Heights).",
         "So two of the four border Syria. Its other neighbours are **Lebanon** (west), **Jordan** (south) and **Israel** (south-west, across the Golan Heights)."),
    ],
}

R["op-2026-gs-048-1-1"] = {
    "why": "Rebalance: Only three -> Only one. Statements 2 (3 billion, not 3 million) and 3 (under 2 per cent, not "
           "over half) are now false.",
    "stem": [
        ("2. It found that the human genome contains about 3 billion base pairs.",
         "2. It found that the human genome contains about 3 million base pairs."),
        ("3. It found that less than 2 per cent of the human genome codes for proteins.",
         "3. It found that more than half of the human genome codes for proteins."),
    ],
    "answer": "a",
    "explanation": [
        ("- **2 is correct.** The genome has about 3164.7 million base pairs.",
         "- **2 is not correct.** The genome has about 3164.7 million base pairs, that is, about **3 billion**."),
        ("- **3 is correct.** Less than 2 per cent codes for proteins; much of the rest is repeated sequences.",
         "- **3 is not correct.** **Less than 2 per cent** codes for proteins; much of the rest is repeated sequences."),
        ("so differences are only about 0.1 per cent.", "so differences are only about 0.1 per cent.\n\nSo only one statement is correct."),
    ],
}

R["op-2026-gs-059-2-1"] = {
    "why": "Rebalance: Only three -> Only two. The Committee on Public Undertakings is now given 30 members (it has 22).",
    "stem": [
        ("| 4. | Committee on Public Undertakings | 22 members: 15 from the Lok Sabha and 7 from the Rajya Sabha |",
         "| 4. | Committee on Public Undertakings | 30 members: 20 from the Lok Sabha and 10 from the Rajya Sabha |"),
    ],
    "answer": "b",
    "explanation": [
        ("- **4 is correctly matched.** The Committee on Public Undertakings has 22 members (15 + 7) since 1974.",
         "- **4 is not.** The Committee on Public Undertakings has **22** members (15 + 7) since 1974, the same as the PAC.\n\nSo two pairs are correctly matched."),
    ],
}

R["op-2026-gs-066-1-1"] = {
    "why": "Rebalance: Only three -> Only one. Statements 2 (Kaladan river, not Irrawaddy) and 3 (Zorinpui in Mizoram, "
           "not Moreh in Manipur) are now false.",
    "stem": [
        ("2. From Sittwe, cargo is to move by inland waterway along the Kaladan river to Paletwa.",
         "2. From Sittwe, cargo is to move by inland waterway along the Irrawaddy river to Paletwa."),
        ("3. The road link from Paletwa reaches the Indian border at Zorinpui in Mizoram.",
         "3. The road link from Paletwa reaches the Indian border at Moreh in Manipur."),
    ],
    "answer": "a",
    "explanation": [
        ("- **2 is correct.** An inland waterway runs up the **Kaladan river** to **Paletwa**.",
         "- **2 is not correct.** The inland waterway runs up the **Kaladan river** to **Paletwa**, not along the Irrawaddy."),
        ("- **3 is correct.** A road from Paletwa reaches **Zorinpui** on the Mizoram border; this road is the last section still being built.",
         "- **3 is not correct.** The road from Paletwa reaches **Zorinpui** on the **Mizoram** border; this road is the last section still being built. Moreh in Manipur is a different crossing, opposite Tamu."),
        ("BBIN covers Bangladesh, Bhutan, India and Nepal, not Myanmar.",
         "BBIN covers Bangladesh, Bhutan, India and Nepal, not Myanmar.\n\nSo only one statement is correct."),
    ],
    "addFacts": [{
        "claim": "Moreh in Manipur is a land border crossing with an Integrated Check Post, opposite Tamu in Myanmar.",
        "basis": "Land Ports Authority of India, https://lpai.gov.in/"}],
    "asOf": NOW,
}

R["op-2026-gs-076-A-1"] = {
    "why": "Rebalance: Only three -> Only two. Statement 4 now says the first Silver Notice was at India's request "
           "(it was Italy's).",
    "stem": [
        ("4. Its first Silver Notice was published in January 2025 at the request of Italy.",
         "4. Its first Silver Notice was published in January 2025 at the request of India."),
    ],
    "answer": "b",
    "explanation": [
        ("- **4 is correct.** The first **Silver Notice**, a pilot tool to trace criminal assets, was published in **January 2025** at Italy's request, about the assets of a senior mafia member.",
         "- **4 is not correct.** The first **Silver Notice**, a pilot tool to trace criminal assets, was published in **January 2025** at the request of **Italy**, about the assets of a senior mafia member.\n\nSo two statements are correct."),
    ],
    "asOf": NOW,
}

R["op-2026-gs-088-c-1"] = {
    "why": "Rebalance: Only three -> All four. Statement 2 now names 'Usage', which does carry the highest weight.",
    "stem": [
        ("2. Of its three sub-indices, 'Access' carries the highest weight.",
         "2. Of its three sub-indices, 'Usage' carries the highest weight."),
    ],
    "answer": "d",
    "explanation": [
        ("- **2 is incorrect.** The weights are Access 35%, **Usage 45%** and Quality 20%, so Usage carries the highest weight.",
         "- **2 is correct.** The weights are Access 35%, **Usage 45%** and Quality 20%."),
        ("It stood at 53.9 for March 2021 and 67.0 for March 2025.",
         "It stood at 53.9 for March 2021 and 67.0 for March 2025.\n\nSo all four statements are correct."),
    ],
    "asOf": NOW,
}

# ---------------------------------------------------------------- answer pattern: 2025, four rows

R["op-2025-gs-010-2-1"] = {
    "why": "Rebalance: Only two -> Only one. Recoveries of loans (non-debt) is replaced by loans from abroad (debt).",
    "stem": [
        ("3. Recoveries of loans and advances",
         "3. Loans received from foreign governments and international organisations"),
    ],
    "answer": "a",
    "explanation": [
        ("- **3 is non-debt creating.** A loan given earlier is an asset, and its recovery reduces that asset.",
         "- **3 is debt creating.** A loan from a foreign government or an international organisation has to be repaid."),
        ("So only two. This matters because",
         "So only one. The other non-debt creating capital receipt is the recovery of loans that the Government gave earlier. This matters because"),
    ],
    "addFacts": [{
        "claim": "Capital receipts include market borrowings, loans received from foreign governments and international "
                 "organisations, recoveries of loans, small savings and receipts from the sale of shares in PSUs; "
                 "borrowings create debt, while recoveries of loans and disinvestment do not.",
        "basis": "NCERT Class 12, Introductory Macroeconomics, Chapter 5 (Government Budget and the Economy), "
                 "'Capital Receipts'"}],
}

R["op-2025-gs-016-c-1"] = {
    "why": "Rebalance: Only three -> Only one. Statements 1 (that was Vijayalaya) and 4 (he raided overseas) are now false.",
    "stem": [
        ("1. He was the son of Rajaraja I.",
         "1. He founded the Chola kingdom by capturing the Kaveri delta from the Muttaraiyar."),
        ("4. His forces raided Sri Lanka.",
         "4. His military campaigns were confined to the Indian mainland."),
    ],
    "answer": "a",
    "explanation": [
        ("Rajendra I continued the expansion begun by his father and is best known",
         "Rajendra I continued the expansion begun by his father, Rajaraja I, and is best known"),
        ("- **1 is correct.** He was the son and successor of Rajaraja I.",
         "- **1 is incorrect.** It was **Vijayalaya** who captured the Kaveri delta from the Muttaraiyar in the middle of the ninth century and built Thanjavur. Rajendra I came much later, as the son and successor of Rajaraja I."),
        ("- **4 is correct.** He raided the Ganga valley, Sri Lanka and countries of South-East Asia, developing a navy for these expeditions.",
         "- **4 is incorrect.** He raided Sri Lanka and countries of South-East Asia as well as the Ganga valley, developing a navy for these expeditions."),
        ("So only three statements are correct.", "So only one statement is correct."),
    ],
    "addFacts": [{
        "claim": "Vijayalaya, of the ancient chiefly family of the Cholas from Uraiyur, captured the Kaveri delta from "
                 "the Muttaraiyar in the middle of the ninth century and built the town of Thanjavur.",
        "basis": "NCERT Class 7, Our Pasts II, chapter 'New Kings and Kingdoms' (section on the Cholas)"}],
}

R["op-2025-gs-021-I-2"] = {
    "why": "Rebalance: Only three -> All four. Serbia (a candidate) is replaced by Finland (a member since 1995).",
    "stem": [("3. Serbia", "3. Finland")],
    "answer": "d",
    "explanation": [
        ("- **3. Serbia: not a member.** It has been a candidate country since March 2012, and accession talks opened in January 2014. It is outside NATO too.",
         "- **3. Finland: member.** It joined the EU in 1995, and NATO only in April 2023."),
        ("So three of the four are EU members. The EU has 27 member states.",
         "So all four are EU members. The EU has 27 member states. Serbia, by contrast, is still only a candidate country (since March 2012)."),
    ],
    "addFacts": [{
        "claim": "Finland joined the EU in 1995 and NATO on 4 April 2023.",
        "basis": "European Union, EU countries, https://european-union.europa.eu/principles-countries-history/eu-countries_en ; "
                 "NATO, NATO member countries, https://www.nato.int/cps/en/natohq/topics_52044.htm"}],
    "asOf": NOW,
}

R["op-2025-gs-037-1-1"] = {
    "why": "Rebalance: Only three -> Only one. Ticks and mites (arachnids) are replaced by crabs (crustaceans) and "
           "centipedes (myriapods).",
    "stem": [("2. Ticks", "2. Crabs"), ("3. Mites", "3. Centipedes")],
    "answer": "a",
    "explanation": [
        ("- **Scorpions** are arachnids.\n- **Ticks** are arachnids.\n- **Mites** are arachnids.\n- **Prawns** are crustaceans, like crabs, lobsters and shrimps.",
         "- **Scorpions** are arachnids, like spiders, ticks and mites.\n- **Crabs** are crustaceans.\n- **Centipedes** are neither: they are myriapods, with one pair of legs on each of their many body segments.\n- **Prawns** are crustaceans, like lobsters and shrimps."),
        ("So three of the four are arachnids.", "So only one of the four is an arachnid."),
    ],
    "addFacts": [{
        "claim": "Centipedes belong to class Chilopoda (subphylum Myriapoda) and have one pair of legs on each body "
                 "segment; crabs are crustaceans.",
        "basis": "Standard zoology classification; Britannica, 'centipede', https://www.britannica.com/animal/centipede"}],
}

# planned by option_revise_plan.py but left as they are: nothing; every r3 target above was reached.


def sub(text, pairs, qid, field):
    for old, new in pairs:
        if text.count(old) != 1:
            sys.exit(f"{qid}: {field}: expected one match, found {text.count(old)}: {old[:70]!r}")
        text = text.replace(old, new)
    return text


def write(changes, rnd):
    """Apply `changes` ({id: change}) to the accepted questions and write revise/<year>/<rnd>/<group>.json."""
    group_of = {s: g for g, subs in GROUPS.items() for s in subs}
    done = set()
    for year in (2026, 2025):
        qs = {q["id"]: q for q in json.loads((DATA / f"{year}-gs.json").read_text(encoding="utf-8"))["questions"]}
        out = {g: [] for g in GROUPS}
        for qid, ch in changes.items():
            if qid not in qs:
                continue
            q = dict(qs[qid])
            q["stem"] = sub(q["stem"], ch.get("stem", []), qid, "stem")
            q["explanation"] = sub(q["explanation"], ch.get("explanation", []), qid, "explanation")
            if "answer" in ch:
                q["answer"] = ch["answer"]
            facts = [f for f in q.get("facts", []) if not any(f["claim"].startswith(d) for d in ch.get("dropFacts", []))]
            if len(facts) != len(q.get("facts", [])) - len(ch.get("dropFacts", [])):
                sys.exit(f"{qid}: dropFacts did not match")
            if ch.get("factSubs"):  # exact replacements inside the facts' claims and sources
                facts = json.loads(sub(json.dumps(facts, ensure_ascii=False), ch["factSubs"], qid, "facts"))
            q["facts"] = facts + ch.get("addFacts", [])
            if "asOf" in ch:
                q["asOf"] = ch["asOf"]
            q["revisionNote"] = ch["why"]
            out[group_of[q["subject"]]].append(q)
            done.add(qid)
        dest = HERE / str(year) / rnd
        for g, revised in out.items():
            if revised:
                dest.mkdir(parents=True, exist_ok=True)
                (dest / f"{g}.json").write_text(json.dumps(
                    {"year": year, "group": g, "round": rnd, "revised": revised, "unchanged": [], "drift": []},
                    ensure_ascii=False, indent=1), encoding="utf-8")
                print(f"{year} {g:16} {len(revised)} revised")
    missing = set(changes) - done
    if missing:
        sys.exit(f"not found in the accepted data (already replaced?): {sorted(missing)}")


if __name__ == "__main__":
    write(R, "r3")

"""Round r3b (December 2026): explanations and sources that the staleness scan found out of date.

The scan (work/option-questions/asof/2026-12.json) web-checked every question with a time-bound fact and no
"as of" date. In the twelve questions below the key still stands but a line of the explanation, or a source note,
had been overtaken. Stems, options and keys are untouched, so each question keeps its id.

Writes  revise/<year>/r3b/<group>.json     Usage:  python work/option-questions/revise/r3b_make.py  (from pipeline/)
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from r3_make import NOW, write  # noqa: E402

SEBI_ANGEL = {
    "claim": "All existing angel funds are treated as registered as 'Category I AIF – Angel Funds' instead of being "
             "a sub-category under 'Category I AIF – Venture Capital Funds'.",
    "basis": "SEBI circular SEBI/HO/AFD/AFD-POD-1/P/CIR/2025/128 of 10 September 2025, 'Revised regulatory "
             "framework for Angel Funds under AIF Regulations', paragraph 10, "
             "https://www.sebi.gov.in/legal/circulars/sep-2025/revised-regulatory-framework-for-angel-funds-under-aif-regulations_96553.html"}
NDC_2035 = {
    "claim": "India's NDC for 2031-35, submitted to the UNFCCC on 24 April 2026, commits to cutting the emissions "
             "intensity of GDP by at least 47 per cent by 2035 from the 2005 level and to about 60 per cent of "
             "installed electric power capacity from non-fossil sources by 2035.",
    "basis": "Cabinet release on India's NDC 2031-2035, "
             "https://www.pmindia.gov.in/en/news_updates/cabinet-approves-indias-nationally-determined-contribution-2031-2035-to-be-communicated-to-the-united-nations-framework-convention-on-climate-change/ ; "
             "UNFCCC NDC registry, https://unfccc.int/node/656817"}

R = {}

R["op-2025-gs-001-IV-1"] = {
    "why": "Scan: 'venture capital funds (including angel funds)' is out of date since SEBI's circular of 10 September 2025.",
    "explanation": [
        ("They include venture capital funds (including angel funds), SME funds, social funds and **infrastructure funds**.",
         "They include venture capital funds, angel funds (a class of their own since September 2025, earlier a sub-category of venture capital funds), SME funds, social funds and **infrastructure funds**."),
    ],
    "addFacts": [SEBI_ANGEL],
    "asOf": NOW,
}

R["op-2025-gs-006-3-1"] = {
    "why": "Scan: 'the 24 minerals in Part D' was the count when the 2023 amendment was made; the list has since been "
           "added to. The line now says so without fixing a current count.",
    "explanation": [
        ("The Centre conducts the auction for the 24 minerals in Part D of the First Schedule, but",
         "The Centre conducts the auction for the critical minerals listed in Part D of the First Schedule (24 when the amendment was made), but"),
    ],
    "asOf": NOW,
}

R["op-2026-gs-034-2-2"] = {
    "why": "Scan: Andhra Pradesh redrew its districts on 31 December 2025 (Markapuram carved out of Prakasam), so the "
           "district names given for the Veliconda range are stale. They are dropped; the State is what is asked.",
    "explanation": [
        ("runs north-south in southern **Andhra Pradesh** (Nellore and Prakasam districts).",
         "runs north-south in southern **Andhra Pradesh**."),
    ],
    "factSubs": [("Veliconda hills are in Nellore/Prakasam, Andhra Pradesh", "Veliconda hills are in southern Andhra Pradesh")],
}

R["op-2025-gs-081-2-1"] = {
    "why": "Scan: 'no substitute for it is known' comes from a 2002 USGS fact sheet; newer screens also get their red "
           "from other phosphors. The phrase is dropped; statement 1 and the key stand.",
    "explanation": [
        ("Colour cathode-ray tubes and liquid-crystal displays use europium as the red phosphor, and no substitute for it is known.",
         "Colour cathode-ray tubes and liquid-crystal displays have used europium as the red phosphor."),
    ],
    "factSubs": [("employ europium as the red phosphor; no substitute is known.", "employ europium as the red phosphor.")],
}

R["op-2025-gs-094-2-1"] = {
    "why": "Scan: MSAS is no longer broadcast from Japan's MTSAT satellites (it moved to the QZSS satellites in 2020). "
           "The satellite detail is dropped; the pair and the key stand.",
    "explanation": [
        ("MSAS is Japan's system, based on its MTSAT satellites.", "MSAS is Japan's system."),
    ],
    "factSubs": [("Japan's MSAS (MTSAT)", "Japan's MSAS")],
}

R["op-2025-gs-094-3-1"] = {
    "why": "Review asked to check GSAT-8 / GAGAN. PIB (2019 and July 2026) and AAI name GSAT-8, GSAT-10 and GSAT-15, "
           "but ISRO's satellite list of 10 April 2025 marks GSAT-8 'Not Operational'. The explanation no longer names "
           "the satellites; the key stands.",
    "explanation": [
        ("GEMINI receives messages sent through the GAGAN satellites (GSAT-8, GSAT-10 and GSAT-15) and passes",
         "GEMINI receives messages sent through the GAGAN satellites and passes"),
    ],
    "addFacts": [{
        "claim": "ISRO's list of satellites launched so far (10 April 2025) shows GSAT-8 as not operational and GSAT-10 "
                 "and GSAT-15 as operational, so the three GAGAN satellites named in 2019 are not all in service.",
        "basis": "ISRO, https://www.isro.gov.in/media_isro/pdf/Satellites_launched_so_far_10th_April_2025.pdf"}],
    "asOf": NOW,
}

R["op-2026-gs-061-1-1"] = {
    "why": "Scan: the explanation read as if Maitri Setu already gives the North-east a route to the sea; it was "
           "inaugurated in 2021 but is not yet open to regular traffic.",
    "explanation": [
        ("giving landlocked North-east India a short route to the sea.",
         "so the bridge is meant to give landlocked North-east India a short route to the sea. As of late 2026 it was still not open to regular traffic."),
    ],
    "addFacts": [{
        "claim": "Maitri Setu, inaugurated in March 2021, was 'yet to be operationalised' in May 2025, and the "
                 "Sabroom-Ramgarh corridor was still described as pre-operational in September 2026.",
        "basis": "PTI report in ThePrint, 21 May 2025, "
                 "https://theprint.in/india/hope-india-bangladesh-maitri-setu-would-be-operationalised-tripura-lop/2632757/ ; "
                 "MP-IDSA issue brief, 17 September 2026, "
                 "https://idsa.in/publisher/issuebrief/india-bangladesh-land-trade-non-tariff-barriers"}],
    "asOf": NOW,
}

R["op-2026-gs-021-I-1"] = {
    "why": "Scan: the 2022 NDC is no longer India's latest; the NDC for 2031-35 was filed in April 2026. Statement 3 "
           "is about the 2022 update and stays false; a line is added so 45 per cent is not read as the current pledge.",
    "explanation": [
        ("along with about 50 per cent of installed electric power capacity from non-fossil sources by 2030.",
         "along with about 50 per cent of installed electric power capacity from non-fossil sources by 2030.\n\nIndia's next NDC, for 2031-35 (submitted in April 2026), goes further: at least 47 per cent by 2035, and about 60 per cent non-fossil capacity."),
    ],
    "addFacts": [NDC_2035],
    "asOf": NOW,
}

R["op-2026-gs-021-II-1"] = {
    "why": "Scan: the distractor notes describe the 2022 NDC as 'the NDC'; the NDC for 2031-35 (April 2026) now sets "
           "47 per cent and about 60 per cent by 2035. The key (36 per cent, BUR-4) is a dated fact and stands.",
    "explanation": [
        ("- **50 per cent** is the NDC goal for the share of non-fossil sources in installed electric power capacity by 2030.",
         "- **50 per cent** is the 2022 NDC's goal for the share of non-fossil sources in installed electric power capacity by 2030. (The NDC for 2031-35, filed in April 2026, raises the two targets to 47 per cent and about 60 per cent by 2035.)"),
    ],
    "addFacts": [NDC_2035],
    "asOf": NOW,
}

R["op-2025-gs-066-2-2"] = {
    "why": "Scan: the Fifteenth Finance Commission's award ended on 31 March 2026. Statement I is still true of it; a "
           "line now says the Sixteenth Commission kept the same share.",
    "explanation": [
        ("Statement II explains Statement I. Hence (a).",
         "Statement II explains Statement I. Hence (a).\n\nThe Sixteenth Finance Commission (2026-31) has kept the States' share at 41 per cent of the divisible pool."),
    ],
    "addFacts": [{
        "claim": "The Sixteenth Finance Commission (award period 2026-27 to 2030-31; report tabled on 1 February 2026) "
                 "kept the States' share in the divisible pool at 41 per cent.",
        "basis": "Explanatory Memorandum on the action taken on the recommendations of the Sixteenth Finance Commission, "
                 "https://www.indiabudget.gov.in/doc/16fc.pdf ; PRS Legislative Research summary (non-official), "
                 "https://prsindia.org/policy/report-summaries/report-of-the-16th-finance-commission-for-2026-31"}],
    "asOf": NOW,
}

R["op-2026-gs-043-3-1"] = {
    "why": "Scan: 'No known material is superconducting at room temperature' is too flat while unconfirmed claims keep "
           "appearing; it now says none has been confirmed at room temperature and ordinary pressure.",
    "explanation": [
        ("- **(c)** No known material is superconducting at room temperature.",
         "- **(c)** No material has been confirmed to be superconducting at room temperature and ordinary pressure."),
    ],
    "asOf": NOW,
}

R["op-2026-gs-031-c-1"] = {
    "why": "Scan: the source note said Bolivia, Argentina and Chile 'have the largest identified lithium resources'; "
           "the USGS now lists the United States above each of them. The explanation ('a large share') already had it right.",
    "factSubs": [
        ("Bolivia, Argentina and Chile have the largest identified lithium resources (brines), the 'lithium triangle'.",
         "Bolivia, Argentina and Chile together hold a large share of the world's identified lithium resources (brines), the 'lithium triangle'."),
    ],
    "asOf": NOW,
}

if __name__ == "__main__":
    write(R, "r3b")

# Smart date reading: accuracy evaluation (Phase 6)

> Outcome: Enhanced was dropped after this evaluation (decision D12 in the v1.2 plan, 2026-12-03). Standard is the only model; the **Both models** mode described below was removed in Phase 6.5.

Pixel 11 (Android 17, 12 GB), 2026-12-03. Each photo was taken once with the
Labs "Date reader" in **Both models** mode, so Standard and Enhanced read the
exact same photo through the app's own reader: `readExpiryDate` with the
"copy lines" prompt, the parser, the scan screen's frame (0.75 wide, 3:1), and
a fresh session per read. One photo per item, no retakes, so "first try" and
"final" are the same here.

## Summary

| Model           | Items | Final right | First try right | Wrong date (final) | Median reply | Median total |
| --------------- | ----- | ----------- | --------------- | ------------------ | ------------ | ------------ |
| Standard (450M) | 23    | 17 (74%)    | 17 (74%)        | 2                  | 3.5 s        | 5.8 s        |
| Enhanced (1.6B) | 23    | 8 (35%)     | 8 (35%)         | 0                  | 9.9 s        | 15.2 s       |

- **Right** means the app offered the correct date. For a month-only label it
  offers the last day of that month, and that counts.
- **Wrong date** means a date the user could save by mistake. Both of
  Standard's were one digit off from the printed date (1 JUN for 19 JUN,
  10 May for 19 May), so **Adjust** on the confirm screen fixes them in one
  step.
- **Reply** is the model's answer alone. **Total** adds loading the model
  (median 1.6 s for Standard, 4.4 s for Enhanced) and preparing the photo.
- The upside-down photo (row 4) was a deliberate extra test and is left out
  of the summary.

## Results

| #   | Item                                        | Package  | Correct date | Standard (450M)                              | Enhanced (1.6B)                               |
| --- | ------------------------------------------- | -------- | ------------ | -------------------------------------------- | --------------------------------------------- |
| 1   | Lipton red box                              | box      | 2026-10-11   | ✓, 3.0 s                                     | none "NONE", 10.5 s                           |
| 2   | Lipton blue box                             | box      | 2026-08-22   | ✓, 2.8 s                                     | none "NONE", 8.6 s                            |
| 3   | Mio Energy                                  | bottle   | 2026-05-28   | ✓, 3.3 s                                     | ✓, 9.9 s                                      |
| 4   | Crystal Light, upside down (not in summary) | canister | 2027-06-19   | none "3M 17 7 7 2 2 0 8 9 8 9 8 9 8 ", 5.8 s | ✓, 8.7 s                                      |
| 5   | Crystal Light                               | canister | 2027-06-19   | ✗ "BEST BY 1JUN2027 CLSL 14:31 W2", 4.0 s    | ✓, 11.9 s                                     |
| 6   | McCormick paprika                           | jar      | 2028-09-07   | ✓, 3.5 s                                     | none "BB", 10.4 s                             |
| 7   | Tajin                                       | bottle   | 2027-06      | ✓, 3.2 s                                     | none "08:53LA01164", 9.5 s                    |
| 8   | Liquid smoke                                | bottle   | 2029-09-30   | ✓, 3.2 s                                     | ✓, 10.0 s                                     |
| 9   | Apple cider vinegar                         | bottle   | 2029-10-05   | none "BEST IF USED BY OCTF252029MUR ", 3.8 s | none "BEST IF USED BY OCTA52029MORU ", 10.5 s |
| 10  | Dentyne Ice                                 | pack     | 2028-01      | ✓, 3.5 s                                     | ✓, 10.2 s                                     |
| 11  | Badia seasoning                             | jar      | 2031-09      | none "9/30/2011 US 8/20/2011 3500", 3.7 s    | none "08/05/01", 9.9 s                        |
| 12  | Sloppy Joe sauce                            | can      | 2028-11-28   | none "855T 28 2026", 3.0 s                   | ✓, 10.5 s                                     |
| 13  | Pasta                                       | box      | 2026-08-19   | ✓, 3.3 s                                     | none "BEST BEFORE:", 9.5 s                    |
| 14  | Beans                                       | can      | 2028-12-23   | ✓, 3.7 s                                     | none "M3572025L03", 7.6 s                     |
| 15  | Quinoa                                      | bag      | 2027-11      | ✓, 4.3 s                                     | none "BEST IF USED BY:", 9.6 s                |
| 16  | Brown basmati rice                          | bag      | 2027-05      | ✓, 4.0 s                                     | ✓, 11.8 s                                     |
| 17  | Liquid IV                                   | box      | 2027-05-19   | ✗ "LOT A3139-05 Exp If Used By 10", 3.7 s    | ✓, 10.9 s                                     |
| 18  | Sardines                                    | can      | 2030-06-13   | none "NK 164 XIMA 5589 JUN 13.2020", 3.6 s   | none "NK 164 X/MA 5589", 8.3 s                |
| 19  | Gillette                                    | stick    | 2027-08      | ✓, 3.6 s                                     | none "52461707G4", 9.7 s                      |
| 20  | Vicks VapoRub                               | jar      | 2027-05      | ✓, 3.4 s                                     | none "EXP:", 8.5 s                            |
| 21  | Kirkland popcorn                            | box      | 2027-07-25   | ✓, 3.1 s                                     | none "BEST BY:", 8.9 s                        |
| 22  | Ginkgo biloba                               | bottle   | 2028-12      | ✓, 2.2 s                                     | none "POTENCY GUARANTEED THROUGH.", 9.3 s     |
| 23  | Aller-tec                                   | box      | 2027-07      | ✓, 3.3 s                                     | none "NONE", 8.3 s                            |
| 24  | Fish oil                                    | bottle   | 2029-05      | ✓, 3.7 s                                     | ✓, 10.0 s                                     |

Package types are from the item names and memory, not checked against the
photos. "none" means no date was offered (the user picks it manually); the quoted text
is what the model copied.

## Findings

1. **Standard is the better model on this phone: 74% right against 35%, and
   about 3 times faster** (3.5 s reply against 9.9 s). This confirms the
   Phase 0 choice (D1).
2. **Enhanced mostly fails by stopping early.** It copies the label line
   ("BEST BY:", "EXP:", "BB") and ends before the date, or replies NONE, on
   labels Standard reads easily. It never gave a wrong date.
3. **Enhanced reads some labels Standard cannot:** Sloppy Joe sauce, Crystal
   Light (Standard misread the day), Liquid IV (likewise), and the upside-down
   Crystal Light. Together the two models would have read 20 of 23.
4. **Both fail on the same hard labels:** apple cider vinegar (the date is
   garbled, "OCTF252029"), Badia (2031 not seen), sardines (read as 2020,
   which the parser's window rejects, so no wrong date is offered).
5. **Standard's wrong dates are always plausible ones,** so the confirm step
   matters: nothing is saved without a tap, and Adjust opens the picker on
   the date that was read.
6. Compared with the Phase 0 Pixel run (same items, older raw lab path,
   larger box, retakes allowed): Standard 78% final then, 74% first try now;
   Enhanced 61% final and 48% first try then, 35% now.

**Gap:** no label in this set has a numeric date with both day and month 12
or under (such as 05/12/27), so the two-way "Which is it?" step (D10) was not
exercised on the phone. It is covered by the parser and screen tests.

## Thresholds in code, checked against these numbers

| Setting                       | Value           | Finding                                           | Change                                                                                                                 |
| ----------------------------- | --------------- | ------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Load timeout (D5)             | 30 s            | Longest load 2.6 s (Standard), 7.7 s (Enhanced)   | None: slower phones load from slower storage, and the margin costs nothing when loads are fast                         |
| Read timeout (D5)             | 20 s            | Longest reply 5.8 s (Standard), 11.9 s (Enhanced) | None: Enhanced on a flagship already uses 60% of it                                                                    |
| "Slow" in the Settings test   | 10 s reply      | Enhanced's median reply is 9.9 s                  | None: on this phone the test sits right at the line, which matches the finding that Enhanced is not worth recommending |
| Memory minimums (`models.ts`) | 3.5 GB / 5.5 GB | Only a 12 GB phone was tested                     | None: needs the low-memory emulator test (Phase 4, item 4), not done yet                                               |
| Prompt                        | "copy lines"    | See below                                         | None in this phase                                                                                                     |

**Prompt:** unchanged. Standard, the default, reads 74% with no wrong date
that Adjust cannot fix in one step. Enhanced's main failure (stopping after
the label line) is a possible target for a prompt change, but any change must
be re-checked on Standard too, with another pass over these items.

## Reproducing

```bash
adb exec-out run-as solutions.kendurance.pantryscannative \
  tar c -C files date-reader | tar x -C /tmp/eval
node scripts/smart-date-eval.mjs /tmp/eval/date-reader/runs.jsonl \
  --since 2026-12-03T20:00Z \
  --rename 1796331504861=Mio \
  --rename "1796331583707=Crystal Light, upside down|2027-06-19" \
  --exclude 1796331583707 \
  --rename 1796332506205=Quinoa \
  --rename 1796332645897=Sardines \
  --rename 1796332400276=Pasta
```

The renames fix item names typed under the wrong photo. Correct dates come
from `scripts/smart-date-eval-key.json`. The photos stay on the phone, out of
git.

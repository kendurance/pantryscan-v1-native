# Date reader evaluation (Phase 0)

Scoring: does the model copy the date text so that Phase 1's parser could turn
it into the right date? Extra text around the date (BEST BY, lot codes) is
fine if the date itself is intact. NONE on an illegible date counts as a safe
miss: the user falls back to picking manually.

Collect runs from the emulator or phone:

```bash
adb exec-out run-as solutions.kendurance.pantryscannative tar c -C files date-reader | tar x
```

## Answer key: emulator set (cropped, chosen as files)

| #   | Label                 | Printed    | Correct date           |
| --- | --------------------- | ---------- | ---------------------- |
| 1   | Can lid (stock photo) | EXP:040917 | 2017-04-09             |
| 2   | ACV bottle            | OCT052029  | 2029-10-05             |
| 3   | Mio Energy            | 28MAY2026  | 2026-05-28             |
| 4   | Tajin jar             | BB JUN2027 | 2027-06 (end of month) |
| 5   | Lipton box            | AUG2226    | 2026-08-22             |
| 6   | Crystal Light         | 19JUN2027  | 2027-06-19             |
| 7   | Sanitizer (very worn) | 03/06/2025 | 2025-03-06             |

## Passes (450M, CPU / XNNPACK, emulator)

| #   | Pass 1: whole photos, YYYY-MM-DD prompt | Pass 2: cropped, copy prompt with example | Pass 3: cropped, copy prompt without examples |
| --- | --------------------------------------- | ----------------------------------------- | --------------------------------------------- |
| 1   | 2020-09-17                              | 19JUN2027 (copied the example)            | Latex                                         |
| 2   | 2023-10-05                              | 05/05/2029/01                             | 10/05/2023/4                                  |
| 3   | 2026-12-16                              | 26MAY2026                                 | **28MAY2026**                                 |
| 4   | 2027                                    | BGN2027                                   | B&CUN2027                                     |
| 5   | 2028                                    | 50228 (lot code)                          | **AUG2226** (whole line)                      |
| 6   | 2027                                    | 19JUN2027 (same as the example)           | **19JUN2027**                                 |
| 7   | 2025-10-01                              | 19/06/2025 (example)                      | NONE (safe miss)                              |

Pass 3: 3 of 7 usable, plus 1 safe miss. Reads take about 1 s each.

## Passes (1.6B, CPU / XNNPACK, emulator, pass 3 prompt)

| #   | Pass 4: whole photos    | Pass 5: cropped                               |
| --- | ----------------------- | --------------------------------------------- |
| 1   | **040917**              | 040914 (the MFG date)                         |
| 2   | 11:57:16 (time)         | **BEST IF USED BY OCT 05 2029** MORU 11:57:18 |
| 3   | **BEST BY 28MAY2026**   | **BEST BY 28MAY2026**                         |
| 4   | 2027                    | 08:53:17:64 (time line)                       |
| 5   | AUG2266 (one digit off) | 15:22 L14 50228 (lot code)                    |
| 6   | **19JUN2027**           | **BEST BY 19JUN2027**                         |
| 7   | **03/06/2025**          | 2015                                          |

Pass 4: 4 of 7. Pass 5: 3 of 7. Together, 5 of 7 labels were read correctly
at least once. Reads take about 3.2 s of prefill, 3.5 to 5 s in all.

Lessons:

- The 1.6B reads characters well (OCT 05 2029, 03/06/2025 on the worn
  bottle) but often copies the wrong line: a time, a lot code, or the MFG date.
- It does not follow "ignore lot codes, times" reliably. The parser has to
  reject those.
- Cropping helped the 450M and did not help the 1.6B.

## Passes 6 to 9: "copy lines" prompt, both models (emulator)

Scored as: the correct date appears anywhere in the reply, intact, so the
parser can find it. ✓ correct, ✗ wrong, NONE safe miss.

| #   | 1.6B whole      | 1.6B cropped         | 450M whole      | 450M cropped                       |
| --- | --------------- | -------------------- | --------------- | ---------------------------------- |
| 1   | ✓ EXP:040917    | ✓ EXP:040917         | ✓ EXP:040917    | ✗ 09/09/14, repeated until cut off |
| 2   | ✓ OCT052029     | ✓ OCT 05 2029        | ✗ OCT05/02/2021 | ✓ OCT 05 2029                      |
| 3   | ✓ 28MAY2026     | ✓ 28MAY2026          | ✗ 26MAY2026     | ✓ 28MAY2026                        |
| 4   | ✗ 08:51:311768  | ✓ BBJUN2027          | NONE            | ✗ B:6 JUN 2027 (reads as June 6)   |
| 5   | ✗ AUG2266       | ✓ AUG2226            | ✓ AUG22/26      | ✓ AUG2226                          |
| 6   | ✓ 19 JUN 2027   | ✓ 19JUN2027          | ✗ 18 JUN 2027   | ✓ 19JUN2027                        |
| 7   | NONE            | NONE                 | ✗ 4.11.16       | ✗ 4-10-2015                        |
|     | **4 ✓, 1 NONE** | **6 ✓, 1 NONE, 0 ✗** | 2 ✓             | 4 ✓                                |

1.6B cropped: 6 of 7 (86%) with no wrong answers. Reads about 3.3 s on the
emulator CPU; the 450M about 1.1 s.

Caveat: the prompt was tuned on these same 7 photos, so this overstates
accuracy on new labels. Needs a held-out set.

## Held-out set (never used for prompt tuning), whole photos, "copy lines" prompt

| #   | Label          | Printed                              | Correct date | 1.6B                | 450M                        |
| --- | -------------- | ------------------------------------ | ------------ | ------------------- | --------------------------- |
| 1   | Goldfish bag   | BEST IF USED BY JUL182027            | 2027-07-18   | ✓                   | ✓                           |
| 2   | Ginkgo biloba  | EXP 12/28                            | 2028-12      | NONE                | ✓ "NONE EXP 12/28"          |
| 3   | Gillette stick | embossed, faint                      | 2027-08      | NONE                | none ("NOBUTWA BREAK")      |
| 4   | Liquid IV box  | Best If Used By 19May2027            | 2027-05-19   | NONE                | none (2007, outside window) |
| 5   | Aller-tec      | EXP 2027/JUL                         | 2027-07      | NONE                | ✓ "2027 JUL"                |
| 6   | Fish oil       | MFG 05/2026, BEST IF USED BY 05/2029 | 2029-05      | ✓                   | ✓                           |
| 7   | Dentyne Ice    | BEST BEFORE BB 01/2028               | 2028-01      | ✗ 6/1/2028          | ✓ (then looped)             |
| 8   | Vicks VapoRub  | EXP MAY 27                           | 2027-05      | NONE                | ✓                           |
| 9   | Tuna can       | BEST BY JUL 12 2026                  | 2026-07-12   | none ("NUNK LIGHT") | ✓                           |
| 10  | Sardines       | JUN.13.2030                          | 2030-06-13   | ✓                   | ✓                           |
| 11  | Beans          | BEST BY DEC 23 / 23 DIC 2028         | 2028-12-23   | none                | none (2005, outside window) |
| 12  | Gimme seaweed  | BEST BEFORE Jun.29.2027              | 2027-06-29   | ✓                   | ✓                           |
| 13  | Quinoa bag     | 11/2027                              | 2027-11      | NONE                | ✓                           |
|     |                |                                      |              | **4 ✓, 1 ✗** (31%)  | **10 ✓, 0 ✗** (77%)         |

The 450M passed the 70% bar on labels it was never tuned on, with no wrong
date surviving the parser's window. The 1.6B said NONE on most whole photos,
including clearly legible ones (Vicks, quinoa): it is too cautious when the
date is a small part of the picture. Reads: 1.6B about 3.3 s, 450M about 1.1 s.

### Same held-out set, cropped

| #   | Label          | 1.6B                 | 450M                           |
| --- | -------------- | -------------------- | ------------------------------ |
| 1   | Goldfish bag   | ✓                    | ✓                              |
| 2   | Ginkgo biloba  | none ("EXP")         | ✓ EXP 12/28                    |
| 3   | Gillette stick | NONE                 | none ("ELECTRICITY")           |
| 4   | Liquid IV box  | none (lot code)      | none (2007, outside window)    |
| 5   | Aller-tec      | none ("SKE2082")     | ✓ 2027/JUL                     |
| 6   | Fish oil       | ✓                    | ✓                              |
| 7   | Dentyne Ice    | none ("BEST BEFORE") | none (01/2022, outside window) |
| 8   | Vicks VapoRub  | ✓                    | ✓                              |
| 9   | Tuna can       | ✓                    | ✓                              |
| 10  | Sardines       | none (lot code)      | ✓                              |
| 11  | Beans          | none                 | none (2012, outside window)    |
| 12  | Gimme seaweed  | ✓                    | ✓                              |
| 13  | Quinoa bag     | ✓                    | ✓                              |
|     |                | **6 ✓, 0 ✗** (46%)   | **9 ✓, 0 ✗** (69%)             |

Held-out totals (26 reads each): 450M 19 ✓ (73%), 1.6B 10 ✓ (38%), 1 ✗.
Cropping did not help the 450M on this set. Every wrong 450M date was
outside the window, so the window rule is doing real work: a misread into a
plausible year would get through.

Parser notes from these replies: times (11:57:16) must never parse as dates;
dates far in the past (2014, 2015) fall outside the window and become none;
the 450M sometimes adds a preamble ("The text printed near... is:") and can
loop until the token limit. A reply can contain NONE and a date ("NONE EXP
12/28"): the date wins. Formats seen: 2027/JUL, MAY 27 (month and two-digit
year), EXP 12/28 (MM/YY), 05/2029, Jun.29.2027, JUL182027.

Lessons:

- Ask the model to copy the date text, not to convert it. The parser converts.
- No example dates in the prompt: the 450M model copies them into its answers.
- Crop tightly around the date; whole photos leave the text too small.

Pass 3 prompt:

```
Copy the expiry or best-by date exactly as it is printed on this package, letters and digits as shown.
Reply with only that text, or NONE if no date is legible.
Ignore lot codes, times, and packed or manufactured dates.
```

## Pixel 11 (Android 17, 12 GB), in-app camera, "copy lines" prompt (2026-12-03)

Photos taken through the lab's camera box; no manual cropping. "Final" is the
last attempt per item (retakes are part of the real flow), "first" the first.

| #   | Item               | Correct date | 450M CPU                           | 1.6B CPU                    |
| --- | ------------------ | ------------ | ---------------------------------- | --------------------------- |
| 1   | McCormick paprika  | 2028-09-07   | ✓ SEP 07 28                        | none ("BB", twice)          |
| 2   | Mio Energy         | 2026-05-28   | ✓                                  | ✓                           |
| 3   | Crystal Light      | 2027-06-19   | ✓                                  | ✓                           |
| 4   | Tajin              | 2027-06      | retake ✓ BJUN2027                  | none (lot line)             |
| 5   | Liquid smoke       | 2029-09-30   | retake ✓ 09/30/29 (label covered)  | ✓                           |
| 6   | Brown basmati rice | 2027-05      | retake ✓ BEST BEFORE:MAY/2027      | ✓                           |
| 7   | Quinoa             | 2027-11      | ✓                                  | ✓                           |
| 8   | Pasta              | 2026-08-19   | ✓ AUG 19 26                        | retake ✓                    |
| 9   | Beans              | 2028-12-23   | ✓                                  | ✓                           |
| 10  | Sloppy Joe sauce   | 2028-11-28   | none ("REBFT 2028")                | ✓ NOV 28 2028               |
| 11  | Badia seasoning    | 2031-09      | none (2009, outside window)        | none (2020, outside window) |
| 12  | ACV                | 2029-10-05   | retake ✗ OCT05/02/29 (garbled)     | ✓                           |
| 13  | Dentyne Ice        | 2028-01      | ✓                                  | ✓                           |
| 14  | Lipton red box     | 2026-10-11   | ✗ OCT11226                         | ✓ OCT1126                   |
| 15  | Lipton blue box    | 2026-08-22   | ✓                                  | NONE                        |
| 16  | Liquid IV          | 2027-05-19   | **✗ 10May2027 (plausible, wrong)** | retake ✓                    |
| 17  | Sardines           | 2030-06-13   | ✓                                  | ✓                           |
| 18  | Gillette           | 2027-08      | ✓ EXP08/2027                       | none (lot, twice)           |
| 19  | Vicks VapoRub      | 2027-05      | ✓                                  | none ("EXP:", twice)        |
| 20  | Kirkland popcorn   | 2027-07-25   | ✓ JUL2527                          | none ("BEST BY:", twice)    |
| 21  | Aller-tec          | 2027-07      | ✓                                  | NONE (twice)                |
| 22  | Ginkgo biloba      | 2028-12      | ✓                                  | NONE                        |
| 23  | Fish oil           | 2029-05      | ✓                                  | ✓                           |
|     | **Final**          |              | **18 of 23 (78%)**, 1 to 3 wrong   | **14 of 23 (61%)**, 0 wrong |
|     | **First attempt**  |              | 15 of 23 (65%)                     | 11 of 23 (48%)              |

Speed (total per read, Pixel CPU): 450M 2.6 to 3.9 s (prefill about 2.4 s);
1.6B 8.5 to 11.6 s. The Mac emulator was faster than the phone.

GPU (450M, auto, which resolves to Vulkan): gibberish on the Pixel too, so the
Vulkan build is unusable, not just an emulator problem. Phase 1 must ask for
`XNNPACK_8DA4W` explicitly, never `DEFAULT`.

Notes:

- The 1.6B often stops right after the label ("BB", "EXP:", "BEST BY:") when
  the date follows on its own line or after a gap. Every read uses a fresh
  session, so this is not the model degrading over time; it did it on the
  first photo too.
- Dense labels pull the model onto nearby text (liquid smoke, pasta); covering
  the rest of the label fixed it. A tighter camera box may help.
- The plausible wrong reads (Liquid IV as May 10, Lipton red as OCT11226)
  pass the date window, so the confirm screen is essential.

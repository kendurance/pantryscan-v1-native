import { parseResponse } from "./parse-response";
import type { DateOrder, ParsedDate } from "./types";

// The day of the Pixel evaluation run, so the sane window (one year back to
// ten years ahead) is the one those replies were scored against.
const today = new Date(2026, 11, 3);

function parse(raw: string, order: DateOrder = "mdy"): ParsedDate {
  return parseResponse(raw, { order, today });
}

const found = (date: string): ParsedDate => ({ kind: "found", date });
const none: ParsedDate = { kind: "none" };

/*
 * Real replies from Phase 0 (.claude/date-reader-eval.md), with the date the
 * label actually shows. A few replies were misread by the model; for those
 * the expectation is what the text says, not the true date, and the comment
 * says so.
 */
describe("parseResponse: real model replies", () => {
  it.each<[string, string, ParsedDate]>([
    // Day, month name, year.
    ["Mio Energy", "BEST BY 28MAY2026 GT 13:16W1", found("2026-05-28")],
    ["Crystal Light", "BEST BY 19JUN2027", found("2027-06-19")],
    ["Crystal Light, spaced", "BEST BY 19 JUN 2027", found("2027-06-19")],
    [
      "Liquid IV",
      "LOT: A3439-25\nBest If Used By: 19May2027",
      found("2027-05-19"),
    ],
    // The model misread 19 as 10; the parser cannot know.
    [
      "Liquid IV misread",
      "LOT:A439-36\nBRL If Used By:10May2027",
      found("2027-05-10"),
    ],
    // Month name, day, year.
    [
      "ACV, packed",
      "BEST IF USED BY OCT052029MURU 11:57:16",
      found("2029-10-05"),
    ],
    [
      "ACV, spaced",
      "BEST IF USED BY: OCT 05 2029 MORU 11:57:18",
      found("2029-10-05"),
    ],
    [
      "Goldfish",
      "BEST IF USED BY\nJUL182027\nWO42856\n6B\n07:41",
      found("2027-07-18"),
    ],
    ["Sardines", "NK 164 X/MA 5589\nJUN.13 2030", found("2030-06-13")],
    [
      "Sardines, dots",
      "BEST IF USED BY: NK 164 XMA 5589 JUN.13.2030",
      found("2030-06-13"),
    ],
    ["Seaweed", "BEST BEFORE\nJun.29.2027\n10:41AM.Y5", found("2027-06-29")],
    ["Sloppy Joe", "BEST IF USED BY\nNOV 28 2028", found("2028-11-28")],
    ["Tuna", "BEST BY: JUL 12 2026", found("2026-07-12")],
    [
      "Paprika, stray number first",
      "88\nSEP 07 28\nH 21:59",
      found("2028-09-07"),
    ],
    ["Pasta", "AUG 19 26 WB 10", found("2026-08-19")],
    // Pixel, through the app reader (Phase 1 check).
    ["Paprika, label first", "BB SEP 07 28 H 2159", found("2028-09-07")],
    ["Pasta, with a time", "AUG 19 26 WB 10 17:57", found("2026-08-19")],
    // Month name, day, two-digit year, run together.
    [
      "Lipton blue",
      "BEST IF USED BY AUG2226 MUP 15:22 L14 50228",
      found("2026-08-22"),
    ],
    [
      "Lipton blue, slash",
      "BEST IF USED BY AUG22/26 NUP 15 22 L 14 50228",
      found("2026-08-22"),
    ],
    ["Lipton red", "USED BY OCT1126MUL 06:08 L", found("2026-10-11")],
    [
      "Popcorn",
      "BEST BY: JUL2527 LOT: 80393526066 21.514A",
      found("2027-07-25"),
    ],
    // Month and year only: the last day of the month.
    ["Tajin", "BJUN2027", found("2027-06-30")],
    ["Tajin, label touching", "U8:53:01.164\nBBJUN2027", found("2027-06-30")],
    ["Aller-tec", "EXP LOT 5KE2082 2027/JUL 4H288 5N F12", found("2027-07-31")],
    ["Vicks", "EXP: 51914354M1 MAY 27", found("2027-05-31")],
    [
      "Basmati, packing date first",
      "LOT NO:RS24173 PACKING DT:JUN/2024 BEST BEFORE:MAY/2027",
      found("2027-05-31"),
    ],
    ["Quinoa", "11/2027 633EMGRW162L00:30", found("2027-11-30")],
    ["Ginkgo", "EXP 12/28", found("2028-12-31")],
    ["Gillette", "52461707G4\nEXP08/2027", found("2027-08-31")],
    ["Dentyne", "BB 01/2028 USF26204 7", found("2028-01-31")],
    [
      "Fish oil, MFG first",
      "LOT S26C230\nMFG 05/2026\nBEST IF USED BY 05/2029",
      found("2029-05-31"),
    ],
    [
      "Fish oil, MFG misread",
      "LOT 6C231\nIFG 05/2026\nBEST IF 15 J BY 05/2029",
      found("2029-05-31"),
    ],
    // Numeric day and month.
    ["Liquid smoke", "Best by 09/30/29", found("2029-09-30")],
    // Bilingual: the dated reading is more precise than the month-only one.
    ["Beans", "ST. BY. DEC 2028 23 DIC 2028", found("2028-12-23")],
    ["Beans, two lines", "BEST BY: DEC 2028\n23 DIC 2028", found("2028-12-23")],
  ])("%s", (_name, raw, expected) => {
    expect(parse(raw)).toEqual(expected);
  });
});

describe("parseResponse: replies that must not become a date", () => {
  it.each<[string, string]>([
    ["NONE", "NONE"],
    ["empty", ""],
    ["a word", "Latex"],
    ["a label alone", "BEST BEFORE"],
    ["a year alone", "REBFT 2028"],
    ["a time", "11:57:16"],
    ["times run together", "08:53:17:64"],
    ["a lot code", "15:22 L14 50228"],
    ["a garbled month", "B&CUN2027"],
    ["a misread over ten years ahead", "AUG2266"],
    ["a run of five digits after the month", "IF USED BY OCT11226MUL 06:08 L"],
    ["a garbled numeric date", "BEST IF USED BY\nOCT05/02/29MORU\n11:57:16"],
    ["far in the past", "Best by Dec 23 2005"],
    ["far in the past, numeric", "MET 10/10/16 HANDLE 11/10/16"],
    ["an old date after EXP", "MFG:040914\nEXP:040917"],
    ["six digits with no label", "08:51:311768"],
    ["a repeating loop", "1. 09/09/14\n2. 09/09/14\n3. 09/09/14"],
    [
      "a preamble",
      'The text printed near the expiry or best-by date is:\n\n"4.11.16"',
    ],
    ["two different expiry dates", "BEST BY 19JUN2027 BEST BY 28MAY2026"],
    // Badia on the Pixel: the time 09:30 above the date, copied as "09/30",
    // must not become Sept 2030.
    ["a time copied with a slash", "09/30 ET FUS 03/23 LOT 38000"],
    ["an unlabelled MM/YY", "LOT 12/28"],
    [
      "a preamble and a lot year",
      "The text printed near the expiry or best-by date is:\n\nFOOD BY 03 LOT 2005",
    ],
  ])("%s", (_name, raw) => {
    expect(parse(raw)).toEqual(none);
  });
});

describe("parseResponse: rules", () => {
  it("prefers the date over NONE when the reply has both", () => {
    expect(parse("NONE EXP 12/28")).toEqual(found("2028-12-31"));
  });

  it("reads a digit O as zero without breaking month names", () => {
    expect(parse("BEST BY 19OCT2O27")).toEqual(found("2027-10-19"));
  });

  it("reads the MY misread as May", () => {
    expect(parse("BEST BY 26MY2026")).toEqual(found("2026-05-26"));
  });

  it("allows a date in the recent past (D11)", () => {
    expect(parse("BEST BY 28MAY2026")).toEqual(found("2026-05-28"));
  });

  it("reads YYYY-MM-DD", () => {
    expect(parse("EXP 2027-03-14")).toEqual(found("2027-03-14"));
  });

  it("ignores a time printed next to a month name", () => {
    expect(parse("EXP MAR 14 2027 13:16")).toEqual(found("2027-03-14"));
  });
});

describe("parseResponse: day and month order (D10)", () => {
  it("reads a numeric date that works both ways as ambiguous, locale first", () => {
    expect(parse("BEST BEFORE 6/1/2028 USF26264 7", "mdy")).toEqual({
      kind: "ambiguous",
      options: ["2028-06-01", "2028-01-06"],
    });
    expect(parse("BEST BEFORE 6/1/2028 USF26264 7", "dmy")).toEqual({
      kind: "ambiguous",
      options: ["2028-01-06", "2028-06-01"],
    });
  });

  it("uses the only valid order when one reading is impossible", () => {
    expect(parse("Best by 09/30/29", "dmy")).toEqual(found("2029-09-30"));
    expect(parse("BEST BY 30/09/29", "mdy")).toEqual(found("2029-09-30"));
  });

  it("is not ambiguous when day and month are the same", () => {
    expect(parse("EXP 05/05/2027", "dmy")).toEqual(found("2027-05-05"));
  });

  it("reads six digits after EXP in either order", () => {
    expect(parse("EXP:120527", "mdy")).toEqual({
      kind: "ambiguous",
      options: ["2027-12-05", "2027-05-12"],
    });
  });

  it("drops a reading that falls outside the window", () => {
    // Month first, 11/12/2025 is November 12, 2025: more than a year ago.
    // Day first, it is December 11, 2025: inside the window.
    expect(parse("EXP 11/12/2025", "mdy")).toEqual(found("2025-12-11"));
  });
});

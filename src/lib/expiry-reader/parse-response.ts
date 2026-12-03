import { toIsoDate } from "@/lib/iso-date";

import type { DateOrder, ParsedDate } from "./types";

/*
 * Turns the model's reply into a date (D4). The model copies the printed text
 * near the date ("BEST BY 28MAY2026 GT 13:16 W1"); this file finds the expiry
 * date in it and converts it to YYYY-MM-DD.
 *
 * Every rule here comes from a real reply in Phase 0
 * (.claude/date-reader-eval.md), and the tests replay those replies.
 *
 * The approach: find every date-like piece of text (a candidate), note which
 * label comes before it (EXP, BEST BY, MFG...), read it in each plausible way,
 * and keep the readings that are real dates inside a sane window. Then prefer
 * dates labelled as expiry dates and drop production dates. One date left
 * means `found`; a numeric date that works both ways round means `ambiguous`;
 * anything else means `none`, and the user picks the date by hand.
 */

export type ParseOptions = {
  /** Day/month order for numeric dates such as 05/12/27 (D10). */
  order: DateOrder;
  /** "Today", for the sane window. Injected so tests are stable. */
  today: Date;
};

/** A calendar date before validation. `day: null` means month only. */
type Reading = { year: number; month: number; day: number | null };

type Candidate = {
  start: number;
  /**
   * The ways this text can be read, best first. Named-month dates have an
   * order fixed by the label's layout, so the first valid one wins. Numeric
   * dates depend on day/month order (see `numeric`).
   */
  readings: Reading[];
  /** Set for numeric dates whose day/month order is unknown (05/12/27). */
  numeric?: { first: number; second: number; year: number };
};

type LabelKind = "expiry" | "production";

const Months: Record<string, number> = {
  JAN: 1,
  JANUARY: 1,
  FEB: 2,
  FEBRUARY: 2,
  MAR: 3,
  MARCH: 3,
  APR: 4,
  APRIL: 4,
  MAY: 5,
  JUN: 6,
  JUNE: 6,
  JUL: 7,
  JULY: 7,
  AUG: 8,
  AUGUST: 8,
  SEP: 9,
  SEPT: 9,
  SEPTEMBER: 9,
  OCT: 10,
  OCTOBER: 10,
  NOV: 11,
  NOVEMBER: 11,
  DEC: 12,
  DECEMBER: 12,
  // Spanish, printed beside the English on bilingual labels ("23 DIC 2028").
  ENE: 1,
  ABR: 4,
  AGO: 8,
  DIC: 12,
  // A misread seen on the Pixel: "26MY2026".
  MY: 5,
};

/** Labels that mark an expiry date. "BY" alone catches misreads like "ST. BY.". */
const ExpiryLabel = /EXP|BEST|USE\s*BY|USED\s*BY|USE\s*BEFORE|BB|\bBY\b/g;
/** Labels that mark the date a product was made or packed, never the expiry. */
const ProductionLabel = /MFG|MFD|MANUF|PKD|PACK|PROD/g;
/** A preamble the 450M model sometimes adds; it contains "expiry" and "best". */
const Preamble = /THE TEXT PRINTED[^:\n]*:/g;

export function parseResponse(raw: string, options: ParseOptions): ParsedDate {
  const text = normalize(raw);
  const labels = findLabels(text);
  const candidates = findCandidates(text, labels);
  return choose(candidates, labels, options);
}

/**
 * Uppercases, removes the preamble, and fixes the letter O where a digit was
 * meant ("2O27"). An O stays an O inside words, so "19OCT2027" keeps its month.
 */
function normalize(raw: string): string {
  const upper = raw
    .toUpperCase()
    .replace(Preamble, (match) => " ".repeat(match.length));
  let result = "";
  for (let i = 0; i < upper.length; i++) {
    const char = upper[i];
    if (char === "O") {
      const before = upper[i - 1] ?? "";
      const after = upper[i + 1] ?? "";
      const digitNext =
        (isDigit(before) && !isLetter(after)) ||
        (!isLetter(before) && isDigit(after));
      result += digitNext ? "0" : char;
    } else {
      result += char;
    }
  }
  return result;
}

type Label = { end: number; kind: LabelKind };

function findLabels(text: string): Label[] {
  const labels: Label[] = [];
  for (const [pattern, kind] of [
    [ExpiryLabel, "expiry"],
    [ProductionLabel, "production"],
  ] as const) {
    for (const match of text.matchAll(pattern)) {
      labels.push({ end: (match.index ?? 0) + match[0].length, kind });
    }
  }
  return labels.sort((a, b) => a.end - b.end);
}

/** The label nearest before a position, if any. */
function lastLabelBefore(labels: Label[], position: number): Label | null {
  let found: Label | null = null;
  for (const label of labels) {
    if (label.end > position) break;
    found = label;
  }
  return found;
}

/**
 * True when an expiry label ends at most two characters before `position`
 * ("EXP:040917", "EXP 12/28"). Used for formats that look like codes or
 * times unless a label vouches for them.
 */
function directlyAfterExpiryLabel(labels: Label[], position: number): boolean {
  const label = lastLabelBefore(labels, position);
  return label?.kind === "expiry" && position - label.end <= 2;
}

function labelBefore(labels: Label[], position: number): LabelKind | null {
  return lastLabelBefore(labels, position)?.kind ?? null;
}

function findCandidates(text: string, labels: Label[]): Candidate[] {
  const candidates: Candidate[] = [];
  // Each match is blanked out, so later patterns cannot reuse its digits:
  // "OCT05/02/29" must not also be read as the numeric date 05/02/29.
  let rest = text;
  const blank = (start: number, end: number) => {
    rest = rest.slice(0, start) + " ".repeat(end - start) + rest.slice(end);
  };

  // Dates with a month name: 28MAY2026, OCT052029, JUN 13.2030, 2027/JUL.
  for (const match of text.matchAll(/[A-Z]+/g)) {
    const month = monthFromWord(match[0]);
    if (!month) continue;
    const start = match.index ?? 0;
    const found = namedMonthCandidate(
      text,
      start,
      start + match[0].length,
      month,
    );
    candidates.push(found.candidate);
    blank(found.spanStart, found.spanEnd);
  }

  // YYYY-MM-DD, as printed on some imports.
  scan(rest, /(\d{4})[.\-/](\d{1,2})[.\-/](\d{1,2})/g, (m, start, end) => {
    candidates.push({
      start,
      readings: [{ year: +m[1], month: +m[2], day: +m[3] }],
    });
    blank(start, end);
  });

  // 09/30/29, 03/06/2025, 6.1.2028: day and month order depends on locale.
  scan(
    rest,
    /(\d{1,2})[.\-/](\d{1,2})[.\-/](\d{4}|\d{2})/g,
    (m, start, end) => {
      candidates.push({
        start,
        readings: [],
        numeric: { first: +m[1], second: +m[2], year: +m[3] },
      });
      blank(start, end);
    },
  );

  // 11/2027, 05/2029, EXP 12/28: month and year only. A two-digit year only
  // counts right after an expiry label: on the Pixel the model copied a
  // printed time 09:30 as "09/30", which would otherwise read as Sept 2030.
  scan(rest, /(\d{1,2})[.\-/](\d{4}|\d{2})/g, (m, start, end) => {
    if (m[2].length === 2 && !directlyAfterExpiryLabel(labels, start)) return;
    candidates.push({
      start,
      readings: [{ year: +m[2], month: +m[1], day: null }],
    });
    blank(start, end);
  });

  // 040917: six bare digits are usually a lot code, so only directly after an
  // expiry label ("EXP:040917"). The colon in "EXP:" is allowed, so these skip
  // `scan`'s time check.
  for (const m of rest.matchAll(/\d{6}/g)) {
    const start = m.index ?? 0;
    if (isDigit(rest[start - 1] ?? "") || isDigit(rest[start + 6] ?? "")) {
      continue;
    }
    if (!directlyAfterExpiryLabel(labels, start)) continue;
    candidates.push({
      start,
      readings: [],
      numeric: {
        first: +m[0].slice(0, 2),
        second: +m[0].slice(2, 4),
        year: +m[0].slice(4),
      },
    });
  }

  return candidates;
}

/**
 * Finds each match whose digits stand alone: not part of a longer number and
 * not part of a time like 15:22 or 11:57:16.
 */
function scan(
  text: string,
  pattern: RegExp,
  onMatch: (match: RegExpMatchArray, start: number, end: number) => void,
) {
  for (const match of text.matchAll(pattern)) {
    const start = match.index ?? 0;
    const end = start + match[0].length;
    const before = text[start - 1] ?? "";
    const after = text[end] ?? "";
    const afterNext = text[end + 1] ?? "";
    if (isDigit(before) || /[.\-/:]/.test(before)) continue;
    if (isDigit(after) || after === ":") continue;
    if (/[.\-/]/.test(after) && isDigit(afterNext)) continue;
    onMatch(match, start, end);
  }
}

/**
 * A month name: a whole word ("MAY", "SEPT", "DIC"), or a short run that ends
 * in one ("BJUN", "BBJUN" when the label touches the date). "MY" only alone.
 */
function monthFromWord(word: string): number | null {
  if (word in Months) return Months[word];
  if (word.length <= 5) {
    const suffix = word.slice(-3);
    if (suffix in Months && suffix !== "MY") return Months[suffix];
  }
  return null;
}

/**
 * Reads the digits around a month name. Readings are tried in order and the
 * first real date wins, so a stray number before the month ("88\nSEP 07 28")
 * falls through to the next reading.
 */
function namedMonthCandidate(
  text: string,
  monthStart: number,
  monthEnd: number,
  month: number,
): { candidate: Candidate; spanStart: number; spanEnd: number } {
  const readings: Reading[] = [];
  let spanStart = monthStart;
  let spanEnd = monthEnd;

  // Digits before the month: a day (28MAY2026, "By:10May2027") or a year
  // (2027/JUL). Digits stuck to letters belong to a code ("51914354M1 MAY 27").
  const left = /(?:^|[^\dA-Z])(\d+)[\s.\-/]*$/.exec(text.slice(0, monthStart));
  const leftDigits = left?.[1] ?? "";
  const leftStart = left
    ? monthStart - left[0].length + left[0].indexOf(leftDigits)
    : monthStart;

  // Digits after it: OCT052029, JUL2527, JUN2027, or JUN 13.2030, MAY 27.
  const right = /^[\s.\-/,]*(\d+)(?:[\s.\-/,]+(\d+))?/.exec(
    text.slice(monthEnd),
  );
  let first = right?.[1] ?? "";
  let second = right?.[2] ?? "";
  // A number followed by ":" is a time (13:16), never part of the date.
  if (right) {
    const afterFirst = monthEnd + right[0].indexOf(first) + first.length;
    if (text[afterFirst] === ":") first = second = "";
    const afterAll = monthEnd + right[0].length;
    if (second && text[afterAll] === ":") second = "";
  }

  if (
    leftDigits.length >= 1 &&
    leftDigits.length <= 2 &&
    (first.length === 4 || first.length === 2)
  ) {
    readings.push({ year: +first, month, day: +leftDigits });
  }
  if (first.length === 6) {
    readings.push({ year: +first.slice(2), month, day: +first.slice(0, 2) });
  } else if (first.length === 4) {
    const split = { year: +first.slice(2), month, day: +first.slice(0, 2) };
    const whole = { year: +first, month, day: null };
    // JUN2027 is a year; JUL2527 and AUG2226 are a day and a two-digit year.
    readings.push(
      ...(first.startsWith("20") ? [whole, split] : [split, whole]),
    );
  } else if (first.length >= 1 && first.length <= 2) {
    if (second.length === 4 || second.length === 2) {
      readings.push({ year: +second, month, day: +first });
    }
    if (first.length === 2) readings.push({ year: +first, month, day: null });
  }
  if (leftDigits.length === 4) {
    readings.push({ year: +leftDigits, month, day: null });
  }

  if (leftDigits) spanStart = leftStart;
  if (right && first) {
    const lastDigits = second || first;
    spanEnd = monthEnd + right[0].lastIndexOf(lastDigits) + lastDigits.length;
  }
  return { candidate: { start: spanStart, readings }, spanStart, spanEnd };
}

function choose(
  candidates: Candidate[],
  labels: Label[],
  { order, today }: ParseOptions,
): ParsedDate {
  const window = saneWindow(today);
  const valid: {
    options: string[];
    label: LabelKind | null;
    monthOnly: boolean;
  }[] = [];

  for (const candidate of candidates) {
    const label = labelBefore(labels, candidate.start);
    if (candidate.numeric) {
      const { first, second, year } = candidate.numeric;
      const localeFirst =
        order === "mdy"
          ? [
              toDate({ year, month: first, day: second }, window),
              toDate({ year, month: second, day: first }, window),
            ]
          : [
              toDate({ year, month: second, day: first }, window),
              toDate({ year, month: first, day: second }, window),
            ];
      const options = [...new Set(localeFirst.filter((d): d is string => !!d))];
      if (options.length > 0) valid.push({ options, label, monthOnly: false });
      continue;
    }
    for (const reading of candidate.readings) {
      const date = toDate(reading, window);
      if (date) {
        valid.push({ options: [date], label, monthOnly: reading.day === null });
        break;
      }
    }
  }

  let kept = valid.filter((v) => v.label !== "production");
  if (kept.some((v) => v.label === "expiry")) {
    kept = kept.filter((v) => v.label === "expiry");
  }
  // "DEC 2028 ... 23 DIC 2028": the month-only reading agrees with the
  // dated one, so keep the more precise date.
  const precise = kept.filter((v) => !v.monthOnly && v.options.length === 1);
  kept = kept.filter(
    (v) =>
      !v.monthOnly ||
      !precise.some(
        (p) => p.options[0].slice(0, 7) === v.options[0].slice(0, 7),
      ),
  );

  const distinct = [
    ...new Map(kept.map((v) => [v.options.join("|"), v])).values(),
  ];
  if (distinct.length !== 1) return { kind: "none" };
  const [only] = distinct;
  return only.options.length === 2
    ? { kind: "ambiguous", options: [only.options[0], only.options[1]] }
    : { kind: "found", date: only.options[0] };
}

/** One year back (D11 allows recent past dates) to ten years ahead. */
function saneWindow(today: Date): { min: string; max: string } {
  const min = new Date(today);
  min.setFullYear(min.getFullYear() - 1);
  const max = new Date(today);
  max.setFullYear(max.getFullYear() + 10);
  return { min: toIsoDate(min), max: toIsoDate(max) };
}

/**
 * A real calendar date inside the window, or null. Two-digit years are 20YY;
 * month-only dates mean the last day of that month.
 */
function toDate(
  reading: Reading,
  window: { min: string; max: string },
): string | null {
  const year = reading.year < 100 ? 2000 + reading.year : reading.year;
  const { month } = reading;
  if (month < 1 || month > 12) return null;
  const lastDay = new Date(year, month, 0).getDate();
  const day = reading.day ?? lastDay;
  if (day < 1 || day > lastDay) return null;
  const iso = toIsoDate(new Date(year, month - 1, day));
  return iso >= window.min && iso <= window.max ? iso : null;
}

function isDigit(char: string): boolean {
  return char >= "0" && char <= "9";
}

function isLetter(char: string): boolean {
  return char >= "A" && char <= "Z";
}

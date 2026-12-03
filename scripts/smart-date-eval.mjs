#!/usr/bin/env node
/**
 * Scores the Labs "Date reader" runs for Phase 6 and prints the tables for
 * docs/smart-date-eval.md.
 *
 * Collect the runs from the phone first:
 *
 *   adb exec-out run-as solutions.kendurance.pantryscannative \
 *     tar c -C files date-reader | tar x -C /some/folder
 *
 * Then:
 *
 *   node scripts/smart-date-eval.mjs /some/folder/date-reader/runs.jsonl \
 *     [--since 2026-12-03T00:00Z] [--rename <run or group id>=<item> ...] \
 *     [--exclude <run or group id> ...]
 *
 * `--rename` fixes a mistyped item name after the fact; a compare group id
 * renames both models' runs of that photo. `<id>=<name>|<date>` keeps the
 * name as a row of its own with that correct date, instead of matching it
 * against the key (for a deliberate variation, such as an upside-down photo).
 * `--exclude` keeps such a row in the table but out of the summary.
 *
 * Only app reader runs (Standard, Enhanced, or both side by side) that have
 * an item name are scored. A run without a correct date takes it from
 * smart-date-eval-key.json, matched on the item name; names that match
 * nothing are listed at the end. An item's attempts are in time order:
 * "first" is the first attempt, "final" the last (retakes are part of the
 * real flow).
 */
import { readFileSync } from "node:fs";

const Key = JSON.parse(
  readFileSync(new URL("./smart-date-eval-key.json", import.meta.url), "utf8"),
).items;

/** The key entry whose alias words all appear in the typed name. */
function lookUp(typed) {
  const words = typed.toLowerCase().replace(/[^a-z0-9.]+/g, " ");
  const matches = Key.filter((entry) =>
    entry.aliases.some((alias) =>
      alias.split(" ").every((word) => words.includes(word)),
    ),
  );
  return matches.length === 1 ? matches[0] : null;
}

const [file, ...rest] = process.argv.slice(2);
if (!file) {
  console.error(
    "Usage: node scripts/smart-date-eval.mjs runs.jsonl [--since ISO]",
  );
  process.exit(1);
}
const sinceIndex = rest.indexOf("--since");
const since = sinceIndex >= 0 ? new Date(rest[sinceIndex + 1]) : null;
const valuesOf = (flag) =>
  rest.flatMap((arg, i) => (rest[i - 1] === flag ? [arg] : []));
/** Runs or compare groups left out of the summary, but still listed. */
const excluded = new Set(valuesOf("--exclude").map(Number));
const renames = new Map(
  valuesOf("--rename").map((arg) => {
    const at = arg.indexOf("=");
    return [Number(arg.slice(0, at)), arg.slice(at + 1)];
  }),
);

const unmatched = new Set();
const runs = readFileSync(file, "utf8")
  .split("\n")
  .filter(Boolean)
  .map((line) => JSON.parse(line))
  .map((run) => {
    const renamed = renames.get(run.id) ?? renames.get(run.group);
    if (!renamed) return run;
    // "Name|YYYY-MM-DD" keeps the name as its own row, with that date.
    const [item, date] = renamed.split("|");
    return { ...run, item, expected: date };
  })
  .filter((run) => run.modelId && run.item)
  .filter((run) => !since || new Date(run.at) >= since)
  .map((run) => {
    if (run.expected) return run;
    const entry = lookUp(run.item);
    if (!entry) {
      unmatched.add(run.item);
      return null;
    }
    // Same item, same row, however the name was typed.
    return { ...run, item: entry.name, expected: entry.date };
  })
  .filter(Boolean)
  .sort((a, b) => a.id - b.id);

const Models = ["standard", "enhanced"];
const Names = { standard: "Standard (450M)", enhanced: "Enhanced (1.6B)" };

/** ✓ right date, ask (ambiguous, right one offered), ✗ wrong date, none. */
function score(run) {
  const matches = (date) =>
    run.expected.length === 7
      ? date.startsWith(run.expected)
      : date === run.expected;
  const { parsed, finish } = run;
  if (finish.startsWith("error")) return finish.replace("error: ", "");
  if (parsed.kind === "found") return matches(parsed.date) ? "✓" : "✗";
  if (parsed.kind === "ambiguous") {
    return parsed.options.some(matches) ? "ask" : "✗";
  }
  return "none";
}

/** Right for the user: a correct date, or a choice that includes it. */
const isRight = (mark) => mark === "✓" || mark === "ask";

function describe(run) {
  const mark = score(run);
  if (mark === "✓" || mark === "ask") return mark;
  const shown = run.output.trim().replace(/\s+/g, " ").slice(0, 30);
  return shown ? `${mark} "${shown.replace(/\|/g, "/")}"` : mark;
}

// Item key: name and date, in the order first seen.
const items = new Map();
for (const run of runs) {
  const key = `${run.item}|${run.expected}`;
  if (!items.has(key)) {
    items.set(key, {
      item: run.item,
      expected: run.expected,
      attempts: {},
      excluded: false,
    });
  }
  if (excluded.has(run.id) || excluded.has(run.group)) {
    items.get(key).excluded = true;
  }
  (items.get(key).attempts[run.modelId] ??= []).push(run);
}

const median = (values) => {
  const sorted = values
    .filter((v) => typeof v === "number")
    .sort((a, b) => a - b);
  if (sorted.length === 0) return null;
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};
const seconds = (ms) => (ms === null ? "n/a" : `${(ms / 1000).toFixed(1)} s`);
const percent = (n, d) => (d === 0 ? "n/a" : `${Math.round((n / d) * 100)}%`);

// Summary.
console.log(
  "| Model | Items | Final right | First try right | Wrong date (final) | Median reply | Median total |",
);
console.log("| --- | --- | --- | --- | --- | --- | --- |");
for (const model of Models) {
  const tried = [...items.values()].filter(
    (it) => it.attempts[model] && !it.excluded,
  );
  if (tried.length === 0) continue;
  const final = tried.map((it) => score(it.attempts[model].at(-1)));
  const first = tried.map((it) => score(it.attempts[model][0]));
  const all = tried.flatMap((it) => it.attempts[model]);
  const right = final.filter(isRight).length;
  const firstRight = first.filter(isRight).length;
  console.log(
    `| ${Names[model]} | ${tried.length} | ${right} (${percent(right, tried.length)}) | ` +
      `${firstRight} (${percent(firstRight, tried.length)}) | ${final.filter((m) => m === "✗").length} | ` +
      `${seconds(median(all.map((r) => r.readMs)))} | ${seconds(median(all.map((r) => r.totalMs)))} |`,
  );
}

// One row per item.
console.log("");
console.log("| # | Item | Correct date | Standard | Enhanced |");
console.log("| --- | --- | --- | --- | --- |");
let index = 0;
for (const it of items.values()) {
  index += 1;
  const cell = (model) => {
    const attempts = it.attempts[model];
    if (!attempts) return "";
    const last = attempts.at(-1);
    const tries = attempts.length > 1 ? ` (${attempts.length} tries)` : "";
    const time = last.readMs ? `, ${seconds(last.readMs)}` : "";
    return `${describe(last)}${tries}${time}`;
  };
  const name = it.excluded ? `${it.item} (not in summary)` : it.item;
  console.log(
    `| ${index} | ${name} | ${it.expected} | ${cell("standard")} | ${cell("enhanced")} |`,
  );
}

if (unmatched.size > 0) {
  console.log("");
  console.log(
    `Not scored, no correct date (type it in the lab, or add it to the key): ${[...unmatched].join(", ")}`,
  );
}

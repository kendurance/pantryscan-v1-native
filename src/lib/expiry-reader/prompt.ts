/**
 * The instruction sent with every photo (D4).
 *
 * The model only copies text; `parse-response.ts` finds and converts the
 * date. Phase 0 showed why: asked for YYYY-MM-DD, the 450M model got 0 of 7,
 * because it reads print well but cannot convert it. Two more lessons are
 * built in (see .claude/date-reader-eval.md):
 *
 * - No example dates. The small model copies them into its answers.
 * - No rules about which date to choose (EXP over MFG, ignore lot codes). The
 *   model does not follow them reliably, so the parser applies them instead.
 */
export const ExpiryPrompt = [
  "Copy all the text printed near the expiry or best-by date, line by line, exactly as printed.",
  "Reply with only that text, or NONE if no date is legible.",
].join("\n");

/**
 * The most tokens a reply may use. Copied lines need a few dozen; the cap
 * also ends the occasional reply that repeats itself until stopped.
 */
export const MaxReplyTokens = 96;

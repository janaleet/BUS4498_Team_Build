// T2 · Prepare clarification request — the fixed parts, in code.
// The AI (draft.ts) only words the intro and the questions. Code decides which issues
// need a question, the reply-by date (3 business days, Monday–Friday, minus holidays),
// the subject and body layout, and checks every draft before anyone sees it.
// Format follows the team Skill (our_team_agent/agent/skills/prepare-clarification-request/).

const FIELD_LABELS = {
  event_type: "Event type",
  event_date: "Event date",
  start_time: "Start time",
  end_time: "End time",
  guest_count: "Guest count",
  preferred_layout: "Room layout",
};

// What a usable answer looks like, per field (setup-and-routing-rules.md, section 1).
const USABLE = {
  event_type: "the type of event (for example a corporate meeting or a birthday party)",
  event_date: "one calendar date, including the year",
  start_time: "a clock time, such as 6:00 PM",
  end_time: "a clock time, such as 10:00 PM",
  guest_count: "one number of guests",
  preferred_layout: "one of: theater, classroom, banquet (seated at round tables), reception (standing), or boardroom",
};

export const DEADLINE_BUSINESS_DAYS = 3;
export const REMINDER_BUSINESS_DAY = 2;

/** Today's date in the venue's time zone (America/Los_Angeles), as YYYY-MM-DD. */
export function todayInVenue(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit" })
    .formatToParts(now);
  const get = (t) => parts.find((p) => p.type === t).value;
  return `${get("year")}-${get("month")}-${get("day")}`;
}

/** Add n business days (Monday–Friday, skipping holidays) to a YYYY-MM-DD date. */
export function addBusinessDays(startIso, n, holidays = []) {
  const skip = new Set(holidays);
  const d = new Date(`${startIso}T12:00:00Z`);
  let added = 0;
  while (added < n) {
    d.setUTCDate(d.getUTCDate() + 1);
    const iso = d.toISOString().slice(0, 10);
    const day = d.getUTCDay();
    if (day !== 0 && day !== 6 && !skip.has(iso)) added++;
  }
  return d.toISOString().slice(0, 10);
}

/** 2026-11-11 -> "Wednesday, November 11, 2026" (matches the database's to_char format). */
export function formatDeadline(iso) {
  const d = new Date(`${iso}T12:00:00Z`);
  return new Intl.DateTimeFormat("en-US", { timeZone: "UTC", weekday: "long", month: "long", day: "numeric", year: "numeric" }).format(d);
}

/** "30–50", "30-50", "about 30 to 50": one range, not two statements that disagree (Skill: ask which single number). */
export function isRange(value) {
  return /^\D{0,12}\d[\d,]*\s*(?:-|–|—|to)\s*\d[\d,]*\D{0,20}$/i.test(String(value || "").trim());
}

/**
 * The issues that need a question, from D1 (missing or conflicting fields) and from T3
 * (no room fits, equipment not in the venue's list). Each issue keeps its source so the
 * employee can see where each question came from.
 */
export function buildIssues(decision, assessment) {
  const issues = [];
  if (decision && decision.d1_result === "missing") {
    for (const name of decision.missing_fields) {
      const f = decision.fields[name] || {};
      issues.push({
        field: name,
        label: FIELD_LABELS[name] || name,
        status: f.status === "conflicting" ? (isRange(f.value) ? "range" : "conflicting") : "missing",
        known: f.value || "",
        evidence: f.evidence || "",
        usable_answer: USABLE[name] || "",
        source: "T1 · D1",
      });
    }
  }
  if (assessment && assessment.route === "clarify") {
    if (!assessment.room) {
      issues.push({
        field: "guest_count_and_layout",
        label: "Guest count and layout",
        status: "unclear",
        known: `${assessment.guest_count} guests, ${assessment.layout} layout`,
        evidence: assessment.unresolved[0] || "",
        usable_answer: "a smaller guest count, or a different layout",
        source: "T3 · no room fits",
      });
    }
    for (const item of assessment.av || []) {
      if (item.status !== "unknown") continue;
      issues.push({
        field: "equipment",
        label: item.item,
        status: "unclear",
        known: item.item,
        evidence: item.source,
        usable_answer: "whether the client can bring it, or can do without it",
        source: "T3 · equipment not in the venue's list",
      });
    }
  }
  return issues;
}

/** Plain short description of the event for the opening line, from the client's own details. */
export function eventSummary(fields) {
  const v = (n) => (fields[n] && fields[n].status === "found" ? fields[n].value : "");
  const parts = [v("event_type") || "your event"];
  if (v("event_date")) parts.push(`on ${formatDeadline(v("event_date"))}`);
  return parts.join(" ");
}

/** Put the AI's wording into the fixed layout: subject and body with the inquiry ID and reply-by date. */
export function assembleDraft(inquiryId, deadlineIso, wording) {
  const deadline = formatDeadline(deadlineIso);
  const questions = (wording.questions || []).map((q, i) => `${i + 1}. ${q.label} — ${String(q.text).trim()}`);
  const lines = [
    "Hello [CLIENT NAME],",
    "",
    String(wording.intro || "Thank you for your inquiry. To prepare your proposal, we need a few more details:").trim(),
    "",
    ...questions,
    "",
  ];
  if (wording.closing_note && String(wording.closing_note).trim()) lines.push(String(wording.closing_note).trim(), "");
  lines.push(
    `Please reply to this message by ${deadline}, keeping ${inquiryId} in the subject line, so we can match your answers to your request.`,
    "",
    "Thank you,",
    "[EMPLOYEE NAME]",
    `Reference: ${inquiryId}`,
  );
  return {
    subject: `${inquiryId} – A few details needed for your event proposal`,
    body: lines.join("\n"),
    questions: wording.questions || [],
  };
}

/** A draft written by code from the issue list, used when the AI cannot draft (the spec's checklist fallback). */
export function checklistWording(issues) {
  return {
    intro: "Thank you for your inquiry. To prepare your proposal, we need a few more details:",
    questions: issues.map((issue) => ({
      label: issue.label,
      text: `${issue.known ? `You mentioned "${issue.known}". ` : ""}Please let us know ${issue.usable_answer || "the details"}.`,
    })),
    closing_note: "",
  };
}

const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9-]+(?:\.[A-Z0-9-]+)*\.[A-Z]{2,}/i;
const PHONE = /\(?\b\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}\b/;
const STREET = /\b\d{1,6}\s+(?:[A-Z][a-z]+\s){1,4}(?:Street|St|Avenue|Ave|Road|Rd|Boulevard|Blvd|Drive|Dr|Lane|Ln|Way|Court|Ct|Place|Pl)\b/;

/**
 * Check a draft against the T2 output contract (same checks as the skill's check command
 * and the database's approve rule): inquiry ID in subject and body, numbered questions,
 * no more questions than issues, the exact reply-by date, a reply instruction, and no
 * email address, phone number, or street address.
 */
export function checkDraft(draft, inquiryId, deadlineIso, issueCount) {
  const problems = [];
  const subject = String(draft.subject || "");
  const body = String(draft.body || "");
  if (!subject.includes(inquiryId)) problems.push(`The subject must include ${inquiryId}.`);
  if (!body.includes(inquiryId)) problems.push(`The message must include ${inquiryId}.`);
  const numbers = [...body.matchAll(/^\s*(\d+)[.)]\s+\S/gm)].map((m) => Number(m[1]));
  if (numbers.length === 0) problems.push("The message has no numbered questions.");
  else if (numbers.some((n, i) => n !== i + 1)) problems.push("The questions are not numbered 1, 2, 3… in order.");
  if (issueCount !== undefined && numbers.length > issueCount) problems.push(`${numbers.length} questions for ${issueCount} issue(s); ask only what blocks the proposal.`);
  if (deadlineIso && !body.includes(formatDeadline(deadlineIso))) problems.push(`The reply-by date (${formatDeadline(deadlineIso)}) is missing.`);
  if (!/\breply\b/i.test(body)) problems.push("The message must ask the client to reply.");
  for (const [label, pattern] of [["an email address", EMAIL], ["a phone number", PHONE], ["a street address", STREET]]) {
    if (pattern.test(subject + "\n" + body)) problems.push(`The message contains ${label}; remove it.`);
  }
  return { ok: problems.length === 0, problems, questions: numbers.length };
}

/**
 * A client's reply updates the earlier record (memory rule 2): a detail the reply gives
 * replaces the earlier one; a detail the reply leaves out is copied from the earlier record.
 */
export function mergeReplyFields(previous, reply) {
  const merged = {};
  const names = new Set([...Object.keys(previous || {}), ...Object.keys(reply || {})]);
  for (const name of names) {
    const r = reply && reply[name];
    const p = previous && previous[name];
    if (r && (r.status === "found" || r.status === "conflicting")) {
      merged[name] = { value: r.value, status: r.status, evidence: r.evidence || "" };
    } else if (p && p.status !== "missing" && p.value) {
      merged[name] = { value: p.value, status: p.status, evidence: p.evidence ? `From the earlier message: ${p.evidence}` : "From the earlier message" };
    } else {
      merged[name] = { value: "", status: "missing", evidence: "" };
    }
  }
  return merged;
}

const MONTH_DAY = /\b(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\.?\s+\d{1,2}(?:st|nd|rd|th)?\b|\b\d{1,2}\/\d{1,2}(?:\/\d{2,4})?\b/gi;
const PRICE = /\b(?:price|prices|pricing|priced|cost|costs|fee|fees|quote|quoted|rate|rates)\b|\$\s?\d/i;
const LAYOUTS = ["theater", "theatre", "classroom", "banquet", "reception", "boardroom", "cocktail", "standing"];
const STOP = new Set(["about", "would", "could", "should", "their", "there", "these", "those", "which", "where", "whether", "please", "client", "draft", "question", "asking", "instead", "rather", "think", "maybe", "might", "being"]);

/**
 * Check the AI's wording against the Skill's boundaries before it reaches an employee
 * (the clarification step's Never rules, in code):
 *  - no example dates: a month-and-day or 4/25-style date the inquiry itself doesn't contain;
 *  - no price talk in the opening or the questions (the one closing sentence may answer a
 *    client who asked about price);
 *  - no specific layout the client didn't mention, unless a layout question or the
 *    no-room-fits finding names it;
 *  - "two different numbers" only when an issue really is two statements that disagree.
 * A redraft must also take up the employee's rejection reason: at least half of the reason's
 * content words must appear in the new wording. That one is a soft check (`soft`), since a
 * reason can be met in other words; the others are hard (`problems`).
 */
export function checkWording(wording, { issues = [], inquiryText = "", rejectionReason = "" } = {}) {
  const problems = [];
  const soft = [];
  const parts = [String(wording.intro || ""), ...(wording.questions || []).map((q) => `${q.label || ""} ${q.text || ""}`)];
  const main = parts.join("\n");
  const all = `${main}\n${String(wording.closing_note || "")}`;
  const source = String(inquiryText).toLowerCase();
  const evidence = issues.map((i) => `${i.known || ""} ${i.evidence || ""} ${i.client_said || ""}`).join(" ").toLowerCase();

  const dates = [...all.matchAll(MONTH_DAY)].map((m) => m[0]).filter((d) => !source.includes(d.toLowerCase()) && !evidence.includes(d.toLowerCase()));
  if (dates.length) problems.push(`Gives a date the client didn't (${[...new Set(dates)].join(", ")}); never give example dates.`);

  const price = main.match(PRICE);
  if (price) problems.push(`Mentions price ("${price[0]}") outside the closing note; never quote or promise a price.`);

  if (!issues.some((i) => i.field === "preferred_layout")) {
    const named = LAYOUTS.filter((l) => new RegExp(`\\b${l}\\b`, "i").test(all) && !source.includes(l) && !evidence.includes(l));
    if (named.length) problems.push(`Suggests a layout the client didn't mention (${named.join(", ")}); ask about a different layout without naming one.`);
  }

  if (/two (?:different|separate) (?:numbers|counts|values|answers)/i.test(all) && !issues.some((i) => i.status === "conflicting")) {
    problems.push(`Says "two different numbers", but no detail has two statements that disagree; for a range, ask which single number to plan for.`);
  }

  if (rejectionReason) {
    const words = String(rejectionReason).toLowerCase().match(/[a-z]{5,}/g) || [];
    const stems = [...new Set(words.filter((w) => !STOP.has(w)).map((w) => w.slice(0, 5)))];
    const lower = all.toLowerCase();
    const hits = stems.filter((st) => lower.includes(st)).length;
    if (stems.length && hits < Math.ceil(stems.length / 2)) soft.push(`The new draft may not do what the rejection reason asks ("${rejectionReason}").`);
  }
  return { ok: problems.length === 0 && soft.length === 0, problems, soft };
}

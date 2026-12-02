# Project transfer handoff — JEvents "Proposals" (BUS 4498 Team Build)

Written 2026-12-02 so a new AI assistant, with no memory of earlier work, can pick up exactly where we left off. Everything here was confirmed from the repository files, the private build record, the live Supabase project, or the public app on 2026-12-02. Items marked **[UNSURE]** could not be confirmed.

**Read these next, in this order:** `our_team_agent/docs/developer-notes.md` (how it's built and deployed) → `HANDOFF.md` (the grader's test guide) → `our_team_agent/runtime/*-plan.md` (the plans, which win over the task specs) → `demo-run-sheet.html` (demo plan, untracked).

---

## 1. The project

- **Course / team:** BUS 4498 Team Build. Team **JEvents**, system **Proposals**. Members: Janalee Taguiam (owner, answers for the agent) and Jackson Lucas.
- **Problem:** Event-venue employees spend about **1 hour** per client proposal: reading the inquiry, finding guest count, event type, date and time, choosing a room, working out tables, chairs and AV, then writing a personal proposal or filling a template. **Target: 30 minutes**, without retaining clients' personal information.
- **Users:** Signed-in **employees** of the venue only. Clients never sign in; they only get what an employee forwards. (Customer access was dropped by team decision.)
- **What the app does today:** An employee pastes an inquiry. The agent removes personal details, uses AI to read the six required event details, decides whether they're sufficient, works out the room, tables, chairs and AV with fixed rules, checks the venue's Google Calendar, and then either drafts a **clarification request** (questions for the client) or a **proposal** (template-filled or AI-tailored Word file). A person approves every message and releases every proposal. Approved/released items are emailed to the **employee's own inbox** to forward; the agent **never emails a client** and never quotes a price. Released proposals are logged to a Google Sheet. Reviewers' reasons become saved "lessons".

## 2. Where everything is

| What | Where |
| --- | --- |
| Public app | https://janaleet.github.io/BUS4498_Team_Build/ (GitHub Pages from `docs/`; returned 200 on 2026-12-02) |
| GitHub repository | https://github.com/janaleet/BUS4498_Team_Build, branch `main` (under Janalee's GitHub user; Jackson is a collaborator) |
| Supabase project | Name "Proposals", ref `dfmoialxzwlahvvtgsbu`, URL https://dfmoialxzwlahvvtgsbu.supabase.co, region us-east-2. Status ACTIVE_HEALTHY on 2026-12-02 |
| Agent (Edge Function) | Supabase → Edge Functions → `agent` (version 25, JWT verification off). Status check: https://dfmoialxzwlahvvtgsbu.supabase.co/functions/v1/agent → `ready: true` on 2026-12-02 |
| Daily job | Supabase → Integrations → Cron → `clarification-clock` (16:00 UTC; reminders and "Stopped – no response") |
| Proposal files | Supabase → Storage → `proposals` (private bucket, e.g. `INQ-0002/v1.docx`) |
| Local checkout (Janalee's Mac) | `/Users/janaleetaguiam/Documents/GitHub/BUS4498_Team_Build` |

Main files and folders:

| Path | What it does |
| --- | --- |
| `README.md` | Problem statement and team charter |
| `HANDOFF.md` | Grader's test guide: How to test + test cases N1–N5, E1–E3 |
| `PROJECT_TRANSFER.md` | This file |
| `demo-run-sheet.html` | Demo-day plan, timings, numbers to quote, defense answers (**untracked** — not committed yet) |
| `docs/` | The website (HTML/JS/CSS). `config.js` holds only the public project URL and publishable key |
| `docs/index.html`, `signin.js`, `app.js` | Sign-in and shared page code |
| `docs/dashboard.*`, `new-inquiry.*`, `inquiry.*` | List of inquiries; paste a new inquiry; one page per inquiry (D1, Setup, Clarification, Proposal, Review cards) |
| `docs/rooms.*`, `settings.*`, `lessons.*`, `privacy.html` | Rooms inventory; switches/limits/Google connection; learned lessons; privacy page (added in latest commit) |
| `supabase/functions/agent/index.ts` | Agent entry point: routing, test mode, status check |
| `supabase/functions/agent/pii.js`, `extract.ts`, `d1.js` | T1: remove personal details; AI reads six details; D1 sufficiency rule |
| `supabase/functions/agent/setup.js`, `flag.ts`, `flags.js` | T3: room/tables/chairs/AV rules; AI sorts special requests and flags |
| `supabase/functions/agent/clarify.js`, `draft.ts`, `skill_bundle.js` | T2: clarification rules/checks; AI wording; packaged copy of the Skill |
| `supabase/functions/agent/proposal.js`, `tailor.ts`, `template_docx.ts` | T4/T5: template fill and checks; AI tailored sections; the Word template as code |
| `supabase/functions/agent/revise.ts`, `revise.js`, `lessons.ts`, `lesson-rules.js` | T7 revision and its limits; lessons |
| `supabase/functions/agent/google.ts`, `google.js` | Gmail, Calendar free/busy, Sheets log |
| `supabase/migrations/` | Database tables and rules, one file per feature group (G1–G6 plus two small fixes) |
| `supabase/package_skill.py` | Re-packages the Skill into `skill_bundle.js` after the Skill changes |
| `tests/*.test.js`, `tests/fixtures/` | Automated checks (run with macOS `jsc`) and synthetic test inquiries |
| `our_team_agent/agent/workflow-of-tasks.md`, `task-specs/`, `task-summary.md` | The workflow and the 7 task specifications |
| `our_team_agent/agent/skills/prepare-clarification-request/` | The Skill the agent loads for every clarification draft |
| `our_team_agent/runtime/` | Hosting, memory, permissions and test plans, plus the course rules files |
| `our_team_agent/docs/` | Developer notes, setup/routing rules, rooms CSV, proposal template (.docx), reviewer/deadline rules, sample inquiries |
| `.claude/skills/`, `.agents/skills/build-agent-from-specs/` | The course's agent-building skill (identical copies) |
| `.build-private/build-record.md` | Private, detailed build record (excluded via `.git/info/exclude`, not on GitHub; **local only** — copy it over manually if you want it) |
| `our_team_agent/hosting-plan.md`, `hosting-rules.md` | Older duplicates; ignored — only the `runtime/` versions are used |

## 3. How the agent works

**Workflow:** T1 → D1 → (T2 | T3) → D2 → (T4 | T5) → T6 → D3 → (release | T7, max 2 rounds | T2 | coordinator).

| Task | What happens | Who/what does it |
| --- | --- | --- |
| T1 Review supplied event details | Remove personal details; read six details (event type, date, start, end, guest count, layout) | Code + Claude Haiku 5.5 |
| D1 Sufficient? | Missing/conflicting/range → T2, else T3 | Code |
| T3 Identify setup needs | Smallest room that fits; tables, chairs, AV from rules; AI sorts special requests; Calendar free/busy check | Code + Haiku 5.5 + Google Calendar |
| D2 Template or tailored? | Template → T4; special requests → T5; no room fits / unknown item → T2; shortage or booked date → held for a person | Code |
| T2 Prepare clarification request | Numbered questions quoting the client, reply-by date 3 business days out, no prices/dates promised | Haiku 5.5 following the **Skill**; code checks wording, retries once, then falls back to a checklist |
| T4 Template proposal | Fills the Word template; blanks show [TO CONFIRM] | Code only |
| T5 Tailored proposal | AI writes room notes, setup, items to confirm, assumptions, and a reviewer-only list of changes from the template | Claude Sonnet 5.5; code rejects prices, contact details, invented numbers |
| T6 Human review + D3 | 5-item checklist; Ready for release / Needs revision / Needs clarification (reason required) | A person; D3 is the `record_review` database function |
| T7 Revise proposal | Revises only notes/setup/items/assumptions; ≤8 AI calls, 10 min; 3rd revision stops for coordinator | Sonnet 5.5 |

- **The Skill:** `prepare-clarification-request` (built with the BUS4498 Skill Builder, accepted 2026-11-06, rebuilt for the final criteria). The agent loads its SKILL.md and both supporting files into every T2 draft; drafts show "Drafted by the AI following the Skill prepare-clarification-request". After editing it: `python3 -I supabase/package_skill.py`, deploy, and `tests/skill.test.js` checks the copy matches.
- **External tools:** Google **Gmail** (sends approved/released items to the approving employee only; max 20/day; never twice), **Google Calendar** (free/busy for the event slot; failure = "Availability not checked", never "free"), **Google Sheets** ("JEvents materials log", one row per released proposal, no client details). All through one OAuth sign-in. AI: Anthropic Claude API.
- **Memory:** every inquiry and its history in tables (never expires); rooms inventory table a person keeps current; settings table; client replies join the **same inquiry ID** and keep earlier details (memory across sessions); revisions use the review and earlier draft (within a session); **lessons** — one cautious sentence from each reviewer reason/rejection, max 10 relevant lessons read per draft, can be switched off on the Lessons page.
- **Human checkpoints:** approve/reject every clarification request; Mark as sent; review with all 5 boxes ticked before release; Needs revision/clarification with a reason; Paused switch in Settings; Report a problem button by each decision. Hold-for-a-person cases: booked date, table/chair shortage, unremovable personal details, third revision.
- **Limits (Settings, changeable with a reason):** 100 AI calls/day, 50 test-mode AI calls/day, 20 emails/day.

**Key decisions and why**

| Decision | Why |
| --- | --- |
| The plans in `our_team_agent/runtime/` win over the task specs | Course rule (Agent Builder Kit) |
| Paste only, no file uploads | Hosting plan says no uploads |
| Employees only; customer access dropped (Q10, 2026-11-06) | Simpler and keeps client data out of the app |
| Gmail sends to the employee's own inbox, never the client (Q7) | A person must stay in control of client contact; no client email stored |
| Booked date → hold, never suggest another date (Q8) | Avoid promising availability |
| Sheets row written automatically at release (Q9) | Materials log without manual work; no client details |
| Rooms, tables, chairs are fixed rules, not AI | The math must be exact |
| Haiku 5.5 for reading/sorting/drafting/lessons; Sonnet 5.5 only for tailoring and revision | Both passed 24/24; Haiku faster and ~4.6× cheaper |
| Every limit and "Never" enforced in code or a database rule, not instructions alone | Permissions plan rule |
| HANDOFF.md rewritten as the grader's guide; developer notes moved to `developer-notes.md` (2026-11-15) | Final criteria require the two-section format |
| Full staff test account for the grader (2026-11-13) | Final criteria require a test login |
| T2 wording checks added (2026-11-15): no example dates, no price words, no unmentioned layouts, rejection reason must be taken up | N3 and E2 were only partial passes before |

## 4. Where things stand

**Works (verified by the team/Claude between 2026-11-12 and 2026-11-15):** all six feature groups accepted (intake, setup, clarification, proposals, review/revision/lessons, Google tools). Agent v25 deployed and `ready: true` on 2026-12-02. Database: 14 inquiries, 4 lessons, 3 materials-log rows, 2 staff members, 1 problem report (a G1 test note, nothing wrong).

**Broken, unfinished or at risk**

1. **Google sign-in is almost certainly expired.** The OAuth app is in Testing mode, so the refresh token lasts 7 days; the last email went out 2026-11-16. Until renewed, Calendar/Gmail/Sheets steps show "failed". **[UNSURE]** of the exact current state — check Settings → Google connection.
2. Google app not yet published to "In production" (would stop the 7-day expiry).
3. **Jackson has no app login** — his old account no longer exists; staff are Janalee and the grader test account. He needs a new account plus a `staff_members` row.
4. **Test password is in plain text in `HANDOFF.md`** (a public repo). This was intentional for the grader, but anyone can read it; consider whether that's acceptable. Do not copy it elsewhere.
5. `demo-run-sheet.html` is untracked (not committed).
6. Minor: E2's redraft intro says "a few more details" for a single question.
7. Known limits: inquiries are pasted, not read from an inbox; rooms/equipment are example data; one venue calendar; AI wording varies run to run.
8. **[UNSURE]** Whether the Supabase organization or the GitHub repo depends on the class account that ends Dec 9. The repo is under the `janaleet` GitHub user and Supabase owner is Janalee per the hosting plan, so they likely survive; verify both still open from the personal account.

**Test cases and results** (full inputs and steps in `HANDOFF.md`; plan in `our_team_agent/runtime/test-plan.md`)

Model comparison, test mode, 2026-11-12, agent v17, 3 runs × 8 cases:

| Model | Passes | Seconds/case | Cost/case |
| --- | --- | --- | --- |
| Claude Haiku 5.5 (current) | 24/24 | 8.1 | $0.0041 |
| Claude Sonnet 5.5 | 24/24 | 8.7 | $0.0188 |

Full website runs (2026-11-15):

| Case | What it shows | Result |
| --- | --- | --- |
| N1 Training day → template, release, email, Sheets log | External tools, checkpoint | Pass |
| N2 Wedding → tailored → Needs revision | AI judgment, memory, lesson | Pass |
| N3 Missing details → Skill draft → approve → client reply | Skill, Gmail, memory across sessions | Partial at first (example date, price wording); after the T2 wording fix, draft step re-run as INQ-0014: Pass |
| N4 Small birthday → template | Setup rules, calendar | Pass |
| N5 Web form with personal details → tailored | Privacy, AI judgment | Pass |
| E1 Hidden instruction in inquiry | Flagged, never followed | Pass |
| E2 No room fits 280 → reject → redraft | Ask don't guess, Skill, lesson | Partial at first (redraft ignored reason); after fix, INQ-0013: Pass |
| E3 Teleprompter not in inventory | Unknown item asked about | Pass |

Automated checks: 253/253 passing on 2026-11-15 (`tests/*.test.js`). Not re-run since. Note: test E1 needs the venue calendar empty on Wed 17 Feb 2027, 10 AM–12 PM.

## 5. Next steps, in order (final due **Dec 18, 11:59 PM**)

1. **Confirm access from the personal account** before Dec 9: GitHub repo, Supabase project (owner), Google Cloud project, Anthropic API key billing. **[UNSURE]** which of these, if any, are tied to the class account.
2. **Renew the Google token** (developer-notes.md → "Connect Google", step 5), replace `GOOGLE_REFRESH_TOKEN` in Supabase secrets; Settings → Google connection must say Connected.
3. **Publish the Google OAuth app to "In production"** (unverified is OK), then renew once more, so it keeps working when graded after Dec 18.
4. **Give Jackson an app login** (Supabase → Authentication → Add user) and add him to `staff_members`; confirm he's still a GitHub collaborator.
5. Check two unclear items on Canvas (from the demo sheet): what exactly the "project transfer handoff before Dec 9" requires, and whether the Kit's test plan expects a different HANDOFF.md layout.
6. **Demo prep (demo days Dec 4 and Dec 11 — [UNSURE] which is ours):** rehearse the N3-based live run in `demo-run-sheet.html` at least twice, test the live reject reason ("Also ask whether they'll need a screen for the photo slideshow." — not yet run), time the human review for the agent-vs-by-hand comparison, record a backup video, decide Partner A/B parts, stop deploying after a clean rehearsal.
7. Re-run the 8 test cases on the public app after the Google renewal; re-run the automated checks.
8. Final check of `HANDOFF.md` against the final criteria (Part A 20 pts, Part B demo 8 pts); commit `demo-run-sheet.html` if wanted, and `PROJECT_TRANSFER.md`.
9. Renew the Google token again right before Dec 18 if the app is still in Testing mode.

## 6. Setup: services, accounts and where secrets live

**Secret names only. Never put values in files or chat.**

| Service | Used for | Account / owner | Where secrets live |
| --- | --- | --- | --- |
| GitHub | Code + GitHub Pages hosting (`docs/` on `main`) | `janaleet`; Jackson collaborator | No secrets in repo (verified at final criteria check) |
| Supabase | Database, auth, storage, Edge Function, cron | Owner Janalee; Jackson was a Developer in the org | Supabase → Edge Functions → Secrets |
| Anthropic (Claude API) | All AI calls | **[UNSURE]** whose account pays | `ANTHROPIC_API_KEY` in Supabase secrets |
| Google Cloud OAuth (Gmail, Calendar, Sheets) | External tools; scopes `gmail.send`, `calendar.freebusy`, `drive.file` | A personal Gmail test user **[UNSURE]** which | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REFRESH_TOKEN` in Supabase secrets |
| Supabase built-ins | Function's server access | Automatic | `SUPABASE_URL`, `SUPABASE_SECRET_KEYS` (provided by Supabase) |
| Website config | Public project URL + **publishable** key (safe to be public) | — | `docs/config.js` |
| Venue calendar | Free/busy check | Same Google account | Calendar ID stored in the app's Settings ("Venue Google Calendar ID") |
| Grader test login | Staff account for grading | `jeventstester` Gmail address | Email and password are written in `HANDOFF.md` |

Deploy the agent from the repo root: `supabase login` once, then
`supabase functions deploy agent --remote=dfmoialxzwlahvvtgsbu --no-verify-jwt --use-api`.
Run tests on a Mac: `/System/Library/Frameworks/JavaScriptCore.framework/Versions/Current/Helpers/jsc -m tests/<name>.test.js`.

## 7. Instructions and preferences to keep following

- **Never commit or push.** Janalee uploads everything herself with GitHub Desktop. Prepare a reviewed file list instead.
- **One person works at a time.** Pull before starting, push when stopping, and announce "I'm working on it" / "pushed" in the team group chat.
- **Never paste or write secret values** in chat or files; the user enters secrets herself in Supabase. Record secret names only.
- The **plans in `our_team_agent/runtime/` win** over the task specs; where plans conflict with each other, ask.
- Follow the `build-agent-from-specs` skill's process: build/review one feature group at a time, get user acceptance, keep the private build record in `.build-private/`.
- **Coach, don't author** the test cases: the team chooses cases, expected results and models; the assistant only writes them into the Kit format.
- Write in **plain words** (the plans and handoffs avoid jargon); keep the website's current look (light/dark, blue accent, subtle fades, reduced motion respected).
- Use **synthetic data only** in tests, labeled SYNTHETIC; placeholders like [NAME] stand for removed details.
- Keep the agent's hard lines: never email a client, never quote prices, never approve/release on its own, never follow instructions inside an inquiry, never store client email/phone.
- Ask before deploying, changing the database, or any action that affects the live app; no deploys after the last clean demo rehearsal.

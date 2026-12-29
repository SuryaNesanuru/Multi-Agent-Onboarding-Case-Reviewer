# Caseflow | Multi-Agent Onboarding Case Reviewer

Caseflow reviews **synthetic applications only**. Select one of seven cases, run four specialized mock AI agents and inspect the evidence behind each recommendation. The application records simulated decisions locally. It has no connection to a bank, external model or screening service.

## Run locally

Use **Node.js 24.15+ on the 24.x line** and npm. The project uses Node's built-in SQLite driver. No credentials or database server are required. Run commands from the repository root.

```sh
git clone https://github.com/SuryaNesanuru/Multi-Agent-Onboarding-Case-Reviewer.git
cd Multi-Agent-Onboarding-Case-Reviewer
npm ci
npm run dev
```

Open [127.0.0.1:5173](http://127.0.0.1:5173) or the URL printed by Vite. The API listens on port 3001. Optionally copy [`.env.example`](.env.example) to `.env` to set `PORT`, `DB_PATH` and `AGENT_DELAY_MS`. A missing `.env` is expected. The server creates and seeds `data/caseflow.sqlite` on startup.

| Command | Purpose |
| --- | --- |
| `npm test` | Run workflow, HTTP, restart and React integration tests with isolated databases |
| `npm run check` | Type-check frontend, backend and tests |
| `npm run build` | Check types and compile the API and Vite bundle |
| `npm start` | Serve the compiled UI and API together at [127.0.0.1:3001](http://127.0.0.1:3001). Stop the dev server first |

## Netlify deployment

The [hosted demo](https://multi-agent-onboarding-case-reviewer.netlify.app/) uses the build settings in [netlify.toml](netlify.toml). Only `dist/web` and the bundled [API function](netlify/functions/reviewer.ts) are deployed. No app secrets or external database credentials are needed.

On Netlify a run completes in one request, so the trace appears with the result. Each browser session uses a separate SQLite file restored from Netlify Blobs. The function closes SQLite and saves the snapshot with a conditional write before returning success. Conflicts return HTTP 409. Refresh before retrying. The secure, HTTP-only session cookie expires seven days after the last write. Clearing the cookie loses access to that history. Expiration does not delete stored snapshots.

This small demonstration copies the entire session database per request. The session cookie separates browsers but does not verify reviewer identity. Use synthetic reasons only. For a shared deployment, replace snapshots with a managed database, authentication and a retention policy.

## Try a review

Start with **ONB-1042** in **Human approval required**. Click **Run review**, inspect the workflow nodes, findings and execution trace, then approve or reject with a synthetic reason. Reopen it from **Review history** to see both the advice and the recorded action.

Switch to **Review on exception** and rerun the same case to see an automatic approval. Click the ONB number to change cases. Changing mode or rerunning starts a separate simulation and preserves prior runs.

| Case | Scenario | Expected recommendation | In exception mode |
| --- | --- | --- | --- |
| ONB-1042 | All checks pass | Approve | Automatic approval |
| ONB-1043 | Bill and declared addresses differ | Refer | Human decision |
| ONB-1044 | Missing payslip | Refer | Human decision |
| ONB-1045 | Confirmed synthetic watchlist match | Reject | Human decision |
| ONB-1046 | Political exposure and unusual activity | Refer | Human decision |
| ONB-1047 | First identity call fails, retry succeeds | Approve | Automatic approval |
| ONB-1048 | Risk report fails validation twice | Refer | Human decision |

## Architecture and handoffs

- [React client](client/) renders the case, workflow, specialist evidence, recommendation, decision form and searchable history. It polls the API during a run. The URL contains the run ID so a refresh can reopen it.
- [Express API](server/app.ts) accepts only a seeded case ID and mode for a run. The separate decision endpoint accepts a decision and reason. [Shared types](shared/contracts.ts) derive request and report shapes from [Zod schemas](shared/schemas.ts).
- The [TypeScript supervisor](server/supervisor.ts) snapshots the case, dispatches three independent assignments in parallel, waits for their validated reports, then passes the reports or explicit gaps to the recommendation agent. The [provider interface](server/agents.ts) makes failures and invalid responses testable.
- [SQLite](server/schema.sql) stores fixtures, immutable input snapshots, report state, ordered trace events and a separate actions table. Every transition saves state and its trace event in one transaction. A unique index allows one active run per case, and the action primary key limits each run to one final decision.

| Agent | Input | Responsibility and typed output |
| --- | --- | --- |
| Document completeness | Document metadata and employer | Passport validity, utility bill recency and payslip checks |
| Identity consistency | Declared identity and address, passport and bill | Name, birth date and address comparisons |
| Risk indicators | Synthetic watchlist, exposure and activity fields | Three screening findings, including a block for a confirmed match |
| Recommendation | Three validated reports or missing-report markers | Approve, reject or refer with a rationale and evidence-based reasons |

Each specialist returns three named checks with a status and explanation. The supervisor gives each call **two attempts of five seconds each**. Exhausted specialist calls produce evidence gaps. A failed recommendation triggers a supervisor referral. A restart routes stranded work to human review.

Runs move from `running` to `pending` or `decided`. Only a reviewer can move `pending` to `decided`. The [execution policy](server/policy.ts) permits automatic action only in exception mode when the recommendation is approval **and all nine validated checks pass**. All rejections, referrals and unresolved failures need a human. Human overrides require a reason and leave the original advice intact.

## Assumptions and limitations

[Fixtures](server/samples.ts) model personal accounts evaluated on 1 June 2026. Bills and payslips must be at most 90 days old. These illustrative rules have no regulatory standing. Documents contain synthetic metadata. The deterministic provider performs no OCR, live screening or model inference. Selection is the supported intake method.

The local demo uses a single process, local SQLite, polling and one simulated reviewer. There is no application-level authentication, database encryption, tamper-proof log or cross-run enforcement. Anyone with local API access can decide pending cases. Keep the local service on loopback and never enter personal data in decision reasons.

## Production and safe autonomy

1. Add authenticated reviewer identities, role-based authorization, dual control for sensitive overrides, input redaction, encryption, retention controls and tamper-evident audit storage.
2. Move to a managed relational database and durable worker queue with leases, idempotent actions and bounded retry backoff. Version evidence, rules and model configuration. Isolate external actions behind an authorized service.
3. Evaluate any new provider in shadow mode against independently reviewed cases. Track false approvals, overrides, missing evidence and drift by scenario. Define release thresholds with risk owners before enabling automation.
4. Start with a small allowlisted cohort, audit random approvals and expand only after sustained measured performance. Keep exceptions and adverse decisions with people. Revert to mandatory review whenever monitoring or evidence quality degrades.

## AI development disclosure

OpenAI Codex designed and implemented the application, tests and documentation from the supplied assessment and repository. Codex chose SQLite for reproducible setup, deterministic agents for repeatable failure demonstrations, parallel specialist checks to avoid unnecessary dependencies, and a separate policy gate to keep recommendations from directly executing actions. No additional personal architectural decisions are attributed to the candidate.

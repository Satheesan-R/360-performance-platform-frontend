# Goals & OKRs — backend integration

## Progress Reports (UI 15)

Implemented after approval of the inspection, file scope, metric definitions and
conservative export policy. The supplied five images, TSX, types, utilities,
fixture, CSS, HTML, browser reference, test results, README, CODEX-PROMPT and common
contract were read from Downloads. Reference copies used for utility tests are
isolated under ignored `build/ui15-reference`; application code does not import
the report fixture. No Downloads files were modified.

### Workspace and existing-module preservation

- One route: `/employee/goals/progress-reports`, within the existing personal
  Goal boundary for HR, Employee, Department Manager and Tech Lead. Unsupported
  roles retain their existing redirects; non-HR users gain no `/hr` access.
- The existing planned HR Goal sidebar item is promoted once. Manager/Team Lead
  Goal navigation and existing My Goals link to the same route. No duplicate
  My Goals, Analytics workspace, route or state provider was created.
- Reports reuse existing UI06 Goal Details and independently authorized UI14
  Progress History routes. Their own adapters recheck access at the destination.
- Analytics, Audit, Review Cycles, global auth/RBAC, organization schemas, legacy
  service-backed Goals and all UI01–14 business operations remain unchanged.
- Overview, Department & team and Goal details are tabs of one responsive screen.
  Blue reported and teal verified indicators, accessible filters, local table
  pagination, apply/reset/refresh and empty/unavailable/error states are included.

### Shared-state projection and proposed contract

`prototypePlanStore.reportAdapterForContext` exposes `get` and `exportCsv` with
the supplied ReportAdapter shape. Stateless `prototype-reports.ts` projects the
same shared Goals and Plans; it stores no report records. Factory ReportPolicy
options are cloned along with other trusted prototype policy inputs. Existing
revision subscriptions invalidate report reads after successful business changes.
Identity resets and adapter generation checks prevent obsolete reads/exports.

HR reads only Goals marked visible in visible Plans. Personal-role reports use
existing owned/delegated detail visibility; a manager/lead role does not grant
organization-wide access. ReportPolicy field grants can narrow this projection,
never broaden the Goal population. Owner/progress/unit restrictions are applied
before search, grouping, options, statistics or CSV. Historical access requires
the independent UI14 metadata grant, not report or Details visibility.

Department/team context is mapped only from explicit Goal IDs to the existing
trusted prototype labels. Parent links, owner names and Employee membership are
not used to fill missing context. Existing sample individual Goals therefore
remain Unassigned / unavailable where their context is absent. Department and
team summaries are separate overlapping dimensions, not additive populations.

All matching lifecycle states count. Achievement means include active/completed
Goals only, with independent available-value denominators. Zero is available;
null is excluded and stays unavailable. Completion rate is lifecycle completed
divided by active + completed; an Active Goal at 100% remains Active. Stored
progress is used without KR recomputation or another hierarchical roll-up.

Verification state is derived only from complete trusted own-KR source history:
each KR's latest effective measurement must have independent acceptance. Cached
percentages, equal channels, `unverified` alone and legacy completed status do not
prove completeness. Legacy or incomplete child/blended provenance remains unknown.
This does not certify exact target attainment or create a review rating/proof.

The complete authorized population is bounded at 2,000 Goals. Validation rejects
duplicates, invalid/off-page values, extra private row fields, mismatched filters,
options, totals, channel denominators or group statistics. No truncated page is
treated as a complete report. Table pagination uses eight rows from the already
validated population. Larger production populations require a separately approved
backend aggregation/paging contract and consistent read context.

The proposed `/progress-reports` and `/progress-reports/export` endpoints remain
unconnected. Report DTOs match the supplied common contract; query input is
allowlisted, bounded, conjunctive and searches literal authorized title/owner
text. These browser-memory projections are not production authorization.

### Export behavior

Export requires a separate explicit User + Employee bound prototype grant.
The default app singleton has no such grant, so Export CSV is disabled until
trusted export capability is supplied. HR role/report visibility alone does not
enable it. Authorized export is implemented and tested using the same shared-store
factory with explicit trusted test grants, not the standalone reporting fixture.

Each export reprojects the complete authorized dataset using applied filters and
a fresh UTC timestamp, rechecks capability and verifies context/revision after
the asynchronous read. It never uses table-page rows or the displayed report as
its data source. Unapplied filters are clearly distinguished. Export timestamps
are included per row and may differ from the report timestamp; exact snapshot
export is not claimed. Empty exports contain headers.

CSV uses allowlisted fields, UTF-8 BOM, CRLF, quoted/escaped cells and spreadsheet
formula neutralization. It excludes internal IDs, private comments, evidence and
ratings. Duplicate clicks are locked. Changed filters, identity, adapter or shared
revision cancel pending downloads; ignored late responses cannot download data.
Errors are safe and refresh access without retrying export automatically.

Production persistence, trusted Employee/tenant/field capabilities, authoritative
verification provenance, backend export reauthorization and approved audit logging
remain integration dependencies. Performance Review snapshot publication, period
eligibility and rating computation remain outside UI15.

### Actual UI15 validation

| Check | Actual result |
| --- | --- |
| Combined UI01–15 Goal/service and organization regressions | **365/365 passed**, including 21 new report tests. `build/ui15-regressions.txt`. |
| New reporting utility/integration tests | **21/21 passed**: cohorts, null/zero, all-state counts, Active at 100%, explicit grouping, restricted fields, four-role population, independent navigation/export, full CSV, timestamps, input/population/DTO bounds, identity, shared UI05 creation and trusted verification. `build/ui15-report-tests.txt`. |
| Supplied utility tests | **10/10 passed unchanged**, after strict ES2020 compilation of isolated reference copies. `build/ui15-supplied-compile.txt`, `build/ui15-supplied-tests.txt`. |
| UI15 actual React/browser suite | **Passed** on actual Next four-role routes and actual React/shared-store reports: filters/tabs/means/denominators/groups/pages, shared refresh, Details/History actions, real complete CSV download, applied filters, duplicate clicks, independent permissions/revocation, delayed filter/export/identity responses, safe errors, labels and mobile. `build/ui15-browser-results.txt`. |
| UI05–14 browser regressions | **All ten suites passed**: creation, Details, Alignment, My Goals, Approvals, Check-ins, Verification, Aggregation, Completion and History. `build/ui15-*-browser.txt`. |
| Responsive and existing modules | 1600/1440/768/390/320px without document overflow; desktop/mobile screenshots inspected. White HR sidebar preserved; Analytics/Audit/Review Cycles pages preserved; zero live Goal/org API requests or unhandled browser exceptions. `build/ui15-browser/`. |
| Actual React/Next Goal-module type checking | **Passed**. `build/ui15-goals-typecheck.txt`. |
| Full application TypeScript | Same **four existing unrelated errors**: missing getTemplateDepartments at template-editor.tsx:11 and missing tech_lead mappings at framework-scoring.ts:48,115,116. `build/ui15-full-typecheck.txt`. |
| Lint | **Exit 0**, only the same three existing Performance Framework unused-import warnings; zero UI15 warnings/errors. `build/ui15-lint.txt`. |
| Production build | Blocked by the existing missing getTemplateDepartments service export in browser/SSR dependency traces. `build/ui15-build.txt`. |
| Other repository suites | **70 passed / 13 failed**, matching UI14: 11 Framework/review-template expectations and two orphan suites referencing absent lib/goal-alignment-tree.ts and components/goals/key-results-data.ts. `build/ui15-other-regressions.txt`. |
| Whitespace | `git diff --check` passed. |

### UI15 changed files

New (10):

```
app/employee/goals/progress-reports/page.tsx
components/goals/reports.types.ts
components/goals/reports-utils.ts
components/goals/prototype-reports.ts
components/goals/use-progress-reports.ts
components/goals/progress-reports.tsx
components/goals/progress-reports-preview.tsx
components/goals/reports.module.css
tests/goals-reports.test.mjs
tests/goals-reports.browser.mjs
```

Updated (7):

```
components/goals/prototype-plans.ts
components/goals/sidebar-menu.tsx
components/goals/personal-goals-shell.tsx
components/goals/my-goals.tsx
tests/goals-overview.test.mjs
package.json
docs/goals-and-okrs.md
```

The existing Overview navigation regression was updated to expect exactly one
working Reports link and twelve implemented links, replacing its earlier
assertion that the last Reports item was disabled. Previous uncommitted UI01–14
work was preserved. Work stops after UI15; no reconciliation or live integration
was started.

## Progress History (UI 14)

Implemented after approval of the read-only inspection, exact file scope and six
history policies. Scope is the restarted frontend prototype. UI15 was not started.
All supplied UI14 files and six images were reviewed from the Downloads package;
no reference files were changed or imported by the application. The repository
did not contain references/UI-14 at inspection time.

### Existing workspace integration and Audit preservation

- One route `/employee/goals/progress-history` with optional authorized `goalId`.
  It uses the existing personal Goal role boundary for HR, Employee, Department
  Manager and Tech Lead. No global role guard or authentication changes.
- Promoted the existing planned Progress History navigation item once. Existing
  My Goals has a workspace link and authorized card actions; existing Goal Details
  has an authorized contextual action. No duplicate My Goals, route or provider.
- The separate `/hr/audit` placeholder and HR Audit navigation remain unchanged.
  There is no consolidated Audit service/store in the inspected frontend to reuse.
  Goal history therefore belongs to the existing shared Goal store, not Audit.
- Existing Goal Plan, proposal, definition, approval, activation, check-in,
  verification, aggregation, completion and completed-state restrictions remain.
  Existing service-backed legacy Goal/KR history remains separate; no live API
  mapping, automatic migration or guessed legacy identifiers were introduced.

### Immutable recording in shared transactions

`prototype-plans.ts` owns HistoryState alongside all UI01–13 data. The stateless
`prototype-history.ts` prepares snapshots and projects authorized read pages.
There is no additional provider, localStorage database or disconnected Goal store.

Existing authorized business operations now prepare their history snapshot before
the synchronous shared-store commit. Business data, source records, history,
coverage and shared revision publish together. Validation failures publish none;
subscriber/refresh failures after commit cannot change the known successful
receipt. Shared revision/generation guards reject obsolete or reentrant commits.

| Originating operation | Recorded event |
| --- | --- |
| UI05 Goal creation | goal_created, definition and initial progress, known complete coverage |
| UI06 KR add/edit | key_result_added/key_result_updated, event-time definition/measurement fields, no achievement invented |
| UI09 submit/withdraw/decision | approval_submitted/withdrawn/approved/changes_requested/rejected, exact source reference and transition |
| UI09 activation | goal_activated with draft -> active lifecycle transition |
| UI10 submission/correction | check_in_submitted/check_in_corrected with absolute actual, original pending status, captured definition, correction measurement sequence and progress |
| UI11 decision | verification_accepted/verification_rejected with separate raw measurement/status/reason and before/after progress |
| UI12 configuration | aggregation_changed with exact saved mode, integer basis-point shares/weights and contributor labels at that event |
| UI13 request/decision | completion_requested/confirmed/rejected with exact source request and applicable transition/counters |
| UI13 coordinator parent update | distinct progress_recalculated on each affected parent, including unchanged recalculations, correlated internally with the originating completion |

Each Goal has its own immutable history sequence, separate from KR sequence and
the four definition/workflow revision counters. Internal eventKey uniqueness
prevents duplicate recording of source/audit operations. Trusted correlation and
source references remain internal; the read DTO does not emit correlation IDs,
event keys, raw graphs or private User IDs. Existing workflow records are not
rewritten to become history records.

Original pending check-in events remain pending after later verification. Rejected
measurements remain visible as rejected decision events without replacing earlier
measurements. Corrections append new measurement events and reference the original
KR sequence. Historical progress, actuals, actor labels, reasons and configuration
labels are captured once rather than projected from today's Goal or directory.
The read UI performs no authoritative progress calculations.

### Coverage and approved historical policy

No automatic backfill or invented cross-workflow ordering was added. Legacy/seeded
Goals without recorded history display unknown coverage, including a legitimately
empty timeline. Recording new events for an existing Goal establishes partial
coverage; it does not certify earlier history. Goals created after UI14 recording
begins have complete event coverage from creation. Missing historical fields and
progress remain null/unavailable, distinct from confirmed zero. Coverage refers
to recorded history, not the number of visible fields or pages loaded.

The prototype remains browser-memory state. Production persistence, legacy import
ordering/deduplication and recovery require separately approved backend work.

### Read contract, authorization and pagination

HistoryAdapter exposes only options/history; there are no history mutation
controls or endpoints. The supplied proposed REST contract is not wired to HTTP.
Local DTOs retain its event families, four nullable revisions, Goal choices, UTC
filters, page boundaries and coverage, adding captured definition summaries,
authorized typed source references and an options availability flag.

HistoryPolicy supplies explicit trusted Goal/Employee/User grants. Goal metadata
also requires current Goal and Plan visibility. Historical field groups cover
owner, actor, reason, definition, measurement, workflow, aggregation, progress,
evidence and source navigation. No HR/role shortcut grants historical data.
Contributor visibility is checked separately; inaccessible contributor names,
identifiers and weights are withheld. Actor/reason/evidence/source fields are
released only when permitted. Unsafe URLs are withheld; safe HTTPS evidence links
open with noopener/noreferrer, and evidence URLs are never automatically fetched.

Numeric public sequence/high-water metadata is allowed only under an explicit
history metadata grant. If policy hides individual event existence, access stays
unavailable until an opaque authenticated cursor/nonrevealing identifier contract
is approved. UI14 does not expose a filtered numeric cursor that leaks hidden
activity. Source proof access is checked through existing UI09/UI13 authorization;
historical access does not automatically grant full submission or completion proof.

The default page size is 20; the adapter validates limits 1–100. Options are a
complete authorized bounded catalog (maximum 2,000); incomplete/invalid options
fail rather than silently truncate. Each page is limited to 10 MiB. The UI displays
only the actual number of events loaded and never interprets high-water or loaded
pages as a total event count.

- First read omits both cursor fields. Older pages preserve snapshotThrough,
  applied filters and limit, using returned nextBeforeSequence. Issued cursor
  context is private to the adapter/authentication generation.
- New events do not enter a pinned timeline; explicit Reload history establishes
  a fresh boundary. The UI orders by recorded sequence, not decision timestamps.
- Goal/catalog filter changes clear selection/pages. Category/date Apply validates
  and resets pagination; unapplied draft controls are explicitly identified.
- Both date boundaries are inclusive UTC days, with the day after To as an
  exclusive bound. Timestamp offsets normalize to UTC; leap dates are validated.
  Date labels and event display explicitly say UTC.
- Every page rechecks authorized options and history access. Aborts, identity,
  route Goal and access-generation changes prevent obsolete results from being
  displayed. Revoked/invalid reads clear loaded detail and catalog data; changing
  filters cannot resurrect that cached metadata. Reload reconciles authorization.

### Authorized source review

Approval events can open the existing UI09 exact submitted version by submissionId.
Completion events can open the existing UI13 exact request by requestId. UI13 gained
an authorized request selector rather than another review page. A pending deep-linked
request requires explicit fresh review before its existing decision form opens.
Original source snapshots remain immutable, and each source screen revalidates its
own permissions. When source access is unavailable, history offers no source action.

### Changed files — UI14 only

New (12):

```text
app/employee/goals/progress-history/page.tsx
components/goals/history.types.ts
components/goals/history-utils.ts
components/goals/prototype-history.ts
components/goals/use-progress-history.ts
components/goals/progress-history.tsx
components/goals/progress-history-preview.tsx
components/goals/history-detail.tsx
components/goals/history-actions.tsx
components/goals/history.module.css
tests/goals-history.test.mjs
tests/goals-history.browser.mjs
```

Modified (15):

```text
components/goals/prototype-plans.ts
components/goals/prototype-progress.ts
components/goals/prototype-completion.ts
components/goals/goal-details.tsx
components/goals/goal-details-preview.tsx
components/goals/my-goals.tsx
components/goals/my-goals-preview.tsx
components/goals/personal-goals-shell.tsx
components/goals/sidebar-menu.tsx
components/goals/completion-requests.tsx
components/goals/completion-requests-preview.tsx
app/employee/goals/completion-requests/page.tsx
tests/goals-overview.test.mjs
package.json
docs/goals-and-okrs.md
```

Prior UI01–13 working-tree changes are preserved and excluded from this UI14 list.
No backend, authentication, global RBAC, organization schema, Audit or unrelated
module files changed. UI15 Progress Reports remains planned.

### Actual UI14 validation

| Check | Actual result |
| --- | --- |
| Combined UI01–14 Goal/service and organization regressions | **344/344 passed**: prior 322 plus 22 history tests. `build/ui14-regressions.txt`. |
| New history tests | **22/22 passed**: transaction capture, exact historical status/progress, original corrections/rejections, configuration labels/weights, correlated parent recalculation, source authorization, metadata/field/child privacy, UTC offsets/boundaries, pinned pagination, invalid cursors/pages, legacy coverage, identity, atomic failures and unchanged snapshots. `build/ui14-history-tests.txt`. |
| Supplied utility tests | **9/9 passed unchanged**, strictly compiled from a workspace-local copy with JSON module support. Downloads unchanged. `build/ui14-supplied-tests.txt`. |
| UI14 browser suite | **Passed** on actual Next role routes/navigation/Audit preservation and actual React/shared-store components: catalog/event/date filters, exact correction/rejection/configuration/completion details, source links, high-water/new-arrival/duplicate paging, access revocation, stale responses, identity isolation, coverage/null/error states and evidence safety. `build/ui14-browser-results.txt`. |
| Existing UI05–13 browser suites | **All nine passed**. `build/ui14-{create-objective,details,alignment,my-goals,approvals,check-ins,verification,aggregation,completion}-browser.txt`. |
| Responsive/accessibility | Labels, native keyboard controls and focus styles; 1600/1440/768/390/320 px without document overflow. Desktop/mobile screenshots visually inspected in `build/ui14-browser/`. Zero live Goal/org API requests, evidence fetches or browser exceptions. |
| Goal-module actual React/Next TypeScript | **Passed**. `build/ui14-goals-typecheck.txt`. |
| Full application TypeScript | Same **four existing unrelated errors**: missing getTemplateDepartments at template-editor.tsx:11 and missing tech_lead mappings at framework-scoring.ts:48,115,116. `build/ui14-full-typecheck.txt`. |
| Lint | **Exit 0**, only the same three existing Performance Framework unused-import warnings; zero UI14 warnings/errors. `build/ui14-lint.txt`. |
| Production build | Still blocked by existing missing getTemplateDepartments service export in browser/SSR dependency traces. `build/ui14-build.txt`. |
| Other repository suites | **70 passed / 13 failed**, matching UI13's unrelated baseline: 11 Framework/review-template expectations plus two orphan tests referencing absent targets. `build/ui14-other-regressions.txt`. |
| Whitespace | `git diff --check` passed. |

Fixed authorized test contexts and snapshots are confined to tests/ignored bundles.
They do not introduce demo identity switches, scenario controls, imported reference
fixtures or fallback records into the application.

Remaining production dependencies are trusted identity/history-field grants,
durable atomic history storage, backend authorization/invalidation, reconciled API
routes, any approved legacy import and an opaque-cursor policy where event existence
is private. Without trusted history capabilities the app deliberately displays
unavailable history rather than fabricate or release data.

## Completion Requests (UI 13)

Implemented after approval of the UI13 inspection, affected files and eight policy
decisions. Scope is the restarted frontend prototype only. UI14 was not started.
The Downloads reference package was read and left unchanged; its isolated fixture
and demo controls are not imported by the application.

### Entry points and preserved functionality

- One shared personal-role route: `/employee/goals/completion-requests`, accepting
  an optional authorized `goalId`. HR, Employee, Department Manager and Tech Lead
  use the existing personal Goal route boundary and shells; role names do not
  establish request or decision authority. Anonymous/unsupported roles retain
  their existing redirects.
- Promoted the existing planned Completion Requests sidebar item once. Added a
  workspace link to existing My Goals and contextual actions to existing My Goals
  cards and Goal Details. No replacement workspace, duplicate provider or new
  authentication implementation.
- Existing proposal, filters, pagination, expandable KRs, approval, check-in,
  verification and aggregation behavior is preserved. Overview now obtains its
  authorized completion decision count and destination from shared state.
- The older `/hr/goals` service-backed workspace no longer offers direct
  `completed` status mutation. Its button explains that independent completion
  is not connected for those records; the status form also excludes completion.
  Other existing legacy functionality is preserved. No legacy IDs are mapped to
  prototype IDs and no service/backend files changed.

### Shared state and transitions

`prototype-plans.ts` owns completion records/events alongside existing Goals,
Plans, approval records, check-ins, verification decisions and aggregation audits.
`prototype-completion.ts` and `prototype-progress.ts` are stateless calculations
and transitions over that data. New draft Goals receive known completion
revision zero; old Goals without metadata remain unavailable for writes. Legacy
completed Goals never acquire invented confirmation history.

The context-bound CompletionAdapter exposes load/request/decide. State, records
and counters reset on authenticated context changes, and stale adapters cannot
read or mutate another workspace. A synchronous store revision guard protects
the entire validation/Plan-graph/commit operation, including reentrant changes.
Subscriber errors cannot invalidate a successful receipt.

- Request: authorized accountable Employee and matching User, active Goal/Plan,
  exact approved/activated definition, trusted complete proof and independent
  assigned superior. Append immutable request; increment completionRevision;
  set pending pointer; Goal remains Active.
- Confirm: eligible independent assigned superior, excluding owner/requesting
  Employee and User aliases; exact review confirmation; current four revisions;
  fresh root/subtree proof and current proof access. Refresh affected progress
  before freezing, then commit completed lifecycle, completedAt, confirmation
  reference, cleared pending pointer, completion revision and immutable decision.
- Reject: same independent decision boundary, nonblank reason, current four
  revisions and exact review. May resolve stale/restricted proof without
  confirming it. Clear pending pointer, keep Goal Active, preserve old snapshot
  and decisions. A new eligible attempt receives a new request record.

Definition business version, approval revision and check-in revision are not
invented or incremented by completion transitions. Completion has its own
revision. Existing active/draft guards lock completed check-ins, verification,
definition edits and aggregation configuration.

### Exact readiness and contribution policy

Readiness reuses exact UI09 approval provenance, UI11 trusted submitted
measurement/decision history and UI12 basis-point/configuration validation.
It does not use displayed percentages or cached raw Goal actuals as proof.

- Increase requires accepted effective actual >= target; decrease <= target;
  milestone requires actual 1. Raw actual, baseline, target, unit, sequence,
  evidence policy and acceptance state are displayed. Rounding 9.9999/10 to
  100% does not establish readiness.
- Latest non-rejected measurement by sequence must be independently accepted.
  A rejected latest measurement can fall back to an older accepted record.
  Every pending verification record on contributing branches, including older
  pending records, blocks completion. No accepted record is not an accepted
  baseline. Unknown history is not empty history.
- Own mode checks own KRs; Children Only excludes own KRs and supports zero own
  KRs; Blended checks both branches. Only explicitly weighted actual direct
  children contribute. Child proof is recursively checked against its immutable
  independent completion and current frozen achievement references.
- Active, legacy-completed without proof, cancelled, ineligible or unavailable
  selected children block readiness. Cancelled weights remain assigned; they
  are not redistributed. Unselected children do not become contributors.
- Complete trusted Plan graph certification is required. The coordinator reuses
  UI12 progress mathematics at the shared prototype boundary, updates the root
  and affected active ancestors, and rejects unavailable progress or frozen
  contributing ancestors. It never recalculates already completed Goals.
- An active Plan allows completion after the check-in window. Closed/archived
  Plans cannot receive completion writes. Existing eligible check-ins can
  continue while a request is pending; they stale its proof. There is no
  reopening, exceptional Plan closure or rating workflow in UI13.

Immutable request proof retains definition/configuration, effective measurement
and audit references, selected child completion references and canonical
fingerprints internally. Confirmation revalidates the root and subtree, even
when displayed percentages are unchanged. Rejection uses current revisions,
while the displayed historical snapshot retains the original business version.

### Authorization, privacy and UI recovery

CompletionPolicy provides explicit superior Employee/User assignments, owner
request/history/proof grants and complete Plan certifications. No HR fallback,
name/email inference, sample Employee mapping or production identity switch is
added. Referenced child/evidence access is independently checked. Restricted
snapshots withhold configuration references, child names/IDs, measurements and
evidence; confirmation is disabled, while a current independent rejection may
remain authorized. Safe HTTPS links open with noopener/noreferrer. No evidence
URL is fetched by the application.

The workspace provides personal readiness and requests, pending decisions,
authorized history, four pre-filter counts, literal title/owner search, Plan
filtering, exact proof review and loading/empty/error/unavailable/read-only states.
The complete authorized response is bounded to 2,000 combined Goal/request
records and 10 MiB. Invalid, partial or duplicate data never produces partial
counts. Unknown capabilities display Unavailable rather than zero.

Forms capture the reviewed row and shared revision. Obsolete proof is withheld
and fresh review is required after refresh/context changes. Inputs survive
confirmed rejections; duplicate events are synchronously locked. Uncertain
writes require reconciliation and are never automatically retried. Validated
success receipts remain separate from refresh errors, with refresh-only recovery.
Identity and route Goal changes remount the workspace and clear private inputs.

### Contract compatibility and remaining dependencies

Request bodies contain only expectedVersion, expectedApprovalRevision,
expectedCheckInRevision, expectedCompletionRevision, reason and confirmed; a
decision adds only decision. Client identity, actuals, progress, snapshots,
timestamps and lifecycle fields are rejected. Result receipts are checked
against the operation, request ID, lifecycle and expected completion revision.

Local DTOs extend the supplied reference with safe aggregation configuration,
child summaries, nullable unavailable revisions and an availability flag. Raw
internal graph/fingerprint and User authority references are never projected.
No HTTP integration or production schema migration was added.

Production still needs trusted User-to-Employee/superior resolution, capabilities,
backend persistence/transaction enforcement, evidence access, complete graph
certification and contract reconciliation. The ordinary application deliberately
fails closed without this trusted context. Eligible integration tests use fixed
explicit policies and actual UI09 -> UI10 -> UI11 provenance in ignored test
bundles, not production demo switches.

UI12 child/blended activation and contribution-dependent check-in/verification
writers remain guarded. The new coordinator is used for completion only; it
does not claim to enable those earlier workflows. Valid trusted imported active
aggregate contexts exercise all completion modes. The existing backend legacy
status endpoint is unchanged; preventing bypass outside this frontend requires
the future backend completion service.

### Changed files — UI13 only

New (14):

```text
app/employee/goals/completion-requests/page.tsx
components/goals/completion.types.ts
components/goals/completion-validation.ts
components/goals/prototype-completion.ts
components/goals/prototype-progress.ts
components/goals/use-completion.ts
components/goals/completion-requests.tsx
components/goals/completion-requests-preview.tsx
components/goals/completion-request-form.tsx
components/goals/completion-review-form.tsx
components/goals/completion-actions.tsx
components/goals/completion.module.css
tests/goals-completion.test.mjs
tests/goals-completion.browser.mjs
```

Modified (14):

```text
components/goals/prototype-plans.ts
components/goals/prototype-goal-eligibility.ts
components/goals/my-goals.tsx
components/goals/my-goals-preview.tsx
components/goals/goal-details.tsx
components/goals/goal-details-preview.tsx
components/goals/personal-goals-shell.tsx
components/goals/sidebar-menu.tsx
components/goals/overview.fixture.ts
components/goals/overview-preview.tsx
components/goals/workspace.tsx
tests/goals-overview.test.mjs
package.json
docs/goals-and-okrs.md
```

Earlier UI01–12 working-tree changes are preserved and excluded from that list.

### Actual UI13 validation

| Check | Result |
| --- | --- |
| Combined UI01–13 Goal/service and organization regressions | **322/322 passed**, prior 302 plus 20 completion tests. `build/ui13-regressions.txt`. |
| New completion tests | **20/20 passed**: exact types/targets, pending/fallback history, independent authority, four revisions, immutable snapshots/decisions, restricted proof, stale rejection/resubmission, all aggregation branches, cancelled/legacy children, subtree changes, shared identity/locks and reentrant Plan revision guard. `build/ui13-completion-tests.txt`. |
| Supplied utility tests | **7/7 passed unchanged**, compiled from a workspace-local reference copy. Downloads unchanged. `build/ui13-supplied-tests.txt`. |
| UI13 browser suite | **Passed** on actual Next role routes/shell/navigation and actual React/shared-store components. Readiness, filters/counts, request/reject/confirm/history, child/blended/cancelled/restricted proof, duplicate/stale/uncertain writes, refresh-only recovery, identity isolation and completed entry points. `build/ui13-browser-results.txt`. |
| Existing UI05–12 browser suites | **All eight passed**. `build/ui13-{create-objective,details,alignment,my-goals,approvals,check-ins,verification,aggregation}-browser.txt`. |
| Responsive/accessibility checks | Explicit labels/native controls and focus styles; 1600/1440/768/390/320 px without document overflow; safe evidence links; zero live Goal/org API calls or unhandled browser exceptions. Desktop/mobile screenshots visually inspected in `build/ui13-browser/`. |
| Actual React/Next Goal-module TypeScript | **Passed**. `build/ui13-goals-typecheck.txt`. |
| Full application TypeScript | Same **four existing Performance Framework errors**: missing getTemplateDepartments at template-editor.tsx:11 and missing tech_lead mappings at framework-scoring.ts:48,115,116. `build/ui13-full-typecheck.txt`. |
| Lint | **Exit 0**, only the same three existing Performance Framework unused-import warnings; zero UI13 warnings/errors. `build/ui13-lint.txt`. |
| Production build | Still blocked by the existing missing getTemplateDepartments service export in browser/SSR traces. `build/ui13-build.txt`. |
| Other repository suites | **70 passed / 13 failed**, matching the unrelated UI12 baseline: 11 Framework/review-template expectations plus two orphan tests referencing absent targets. `build/ui13-other-regressions.txt`. |
| Whitespace validation | `git diff --check` passed. |

## Aggregation Configuration (UI 12)

UI12 adds contextual `/hr/goals/objectives/[id]/aggregation` and
`/employee/goals/objectives/[id]/aggregation` routes, opened from the authorized
UI06 Configure/View Aggregation action. Both mount one reusable screen with the
existing role shell. The personal Goal whitelist recognizes only the new nested
route; sidebar highlighting is updated without adding an item. My Goals, its
provider, routes, proposal form and working navigation are preserved. Existing
sample Goals and their stored progress are not overwritten.

### Shared configuration and capabilities

The existing `createPrototypePlanStore` owns optional explicit Goal configuration
and append-only aggregation audits. `prototype-aggregation.ts` is stateless;
`aggregationAdapterForContext` uses the same generation guards, synchronous commit
and shared subscriptions as earlier stages. Identity changes reset configuration
mutations and audits with the rest of the workspace. No new storage or provider
is introduced.

Read access follows existing scoped Goal access or an explicit trusted read grant.
Changes require an explicit Employee AND User-bound configure grant, eligible
draft status, draft/active Plan, editable approval state, known zero check-ins,
consistent workflow history and all three expected counters. Role alone grants
no configuration write. Current approved/active/completed/cancelled definitions,
pending submissions and closed/archived Plans stay read-only. A contributing
active/completed ancestor blocks changes pending coordinated progress support.

Trusted `AggregationPolicy` supplies complete direct-child coverage, independent
read grants, organization membership and contribution eligibility. New selections
must be approved active/completed direct children, same Plan/organization and
strictly narrower scope. Parent ownership does not imply child visibility.
Inaccessible retained contributors redact the complete configuration; their IDs
and names do not enter the response. Missing metadata stays unavailable rather
than becoming invented weights or an empty complete hierarchy.

Own Key Results remains the default for UI05-created Goals. A known legacy own
mode has the unique canonical 10000/0 configuration; unknown/non-own legacy modes
without stored weights remain unavailable. Configuration uses integer basis
points: 10000 = 100%. Child weights are independently positive and sum to 10000;
blended own/child shares are both positive and sum to 10000. Individual Goals are
own-only. New selection weights and new blended shares are blank until explicitly
entered. No implicit inclusion, normalization or automatic redistribution occurs.

Cancelled contributors may retain their existing weight, displayed read-only at
zero contribution in both channels with incomplete verification. They cannot be
newly selected or reweighted. Explicit eligible draft revisions may remove them;
approved/active material revisions remain unavailable. No cancellation simulation
control enters the application.

### Preview, saving and UI09

Current stored progress, separately derived own-KR progress, child contribution
and proposed progress are distinct. Own projection reuses UI11's complete history
and provenance checks, selecting measurements by submission sequence. Unknown
history stays unavailable; known baseline without acceptance is marked incomplete.
Preview arithmetic is unrounded and never writes progress. Zero-share unavailable
channels do not poison participating channels. Cancelled retained weights contribute
zero without redistributing. Read-only configurations can still show valid previews.
The reference's hypothetical 80/60 draft achievements are not copied into project
Goals.

Save serializes exactly `configuration`, `reason`, `confirmed`, `expectedVersion`,
`expectedApprovalRevision`, `expectedCheckInRevision`, using the proposed contextual
path. It rejects unknown fields, invalid/no-op configurations, blank/overlong reason,
unconfirmed and stale requests. Success increments business version and the approval
revision used to clear/reset approval state, sets `not_submitted`, clears the current
submission reference, and appends a reason/actor/before/after audit atomically.
Check-in revision, raw measurements, stored progress and all historical approval
snapshots/events stay unchanged.

UI09 now validates each mode, permits Children Only without own KRs, snapshots exact
configuration/child names/IDs/weights/shares, and includes explicit configuration in
the definition fingerprint. Legacy own-KR fingerprints and immutable records remain
compatible. Contributor access and current eligibility are rechecked before review;
unavailable snapshots are redacted and cannot be decided. Withdrawal permits a new
explicit draft version and resubmission without changing the earlier snapshot.
UI06 can prepare own KRs in an eligible children-only draft before switching to a
blended or own contribution. Existing lifecycle/history/approval locks still apply.

Approval does not activate a Goal. Existing own-KR activation continues to require
the exact approved version. **Child/blended activation remains blocked** because
the complete guarded ancestor progress integration is not available. UI10/UI11
retain their dependency guards and additionally detect configured active/completed
parents, preventing stale absence-of-contribution grants from enabling unsafe writes.
No authoritative recursive progress pipeline or legacy bypass route is enabled.

The form captures its view and expected counters, freezes stale contexts, preserves
confirmed validation failures, resets confirmation after edits/reload, and locks
duplicate submissions synchronously. Unknown write outcomes require reconciliation.
A validated successful receipt followed by failed retrieval offers refresh-only
recovery; it never repeats the save. Goal/identity changes remount the screen and
late obsolete responses cannot publish into another workspace.

### UI12 files

New files (11):

```text
app/hr/goals/objectives/[id]/aggregation/page.tsx
app/employee/goals/objectives/[id]/aggregation/page.tsx
components/goals/aggregation-configuration.tsx
components/goals/aggregation-configuration-preview.tsx
components/goals/aggregation-form.tsx
components/goals/aggregation.types.ts
components/goals/aggregation-validation.ts
components/goals/prototype-aggregation.ts
components/goals/aggregation.module.css
tests/goals-aggregation.test.mjs
tests/goals-aggregation.browser.mjs
```

Modified files (18):

```text
components/goals/prototype-plans.ts
components/goals/prototype-goal-eligibility.ts
components/goals/key-results.types.ts
components/goals/key-result-validation.ts
components/goals/goal-details.tsx
components/goals/goal-details-preview.tsx
components/goals/personal-goals-shell.tsx
components/goals/sidebar-menu.tsx
components/goals/approvals.types.ts
components/goals/approval-validation.ts
components/goals/prototype-approvals.ts
components/goals/goal-approvals.tsx
components/goals/prototype-check-ins.ts
components/goals/prototype-verification.ts
tests/goals-check-ins.test.mjs
tests/goals-verification.test.mjs
package.json
docs/goals-and-okrs.md
```

The remaining proposed existing Details/approval test files did not need edits;
new UI06/UI09 assertions are consolidated in the aggregation suite. Existing
browser checks run unchanged. Earlier uncommitted UI01–11 work is preserved.

### Actual UI12 validation

| Check | Result |
| --- | --- |
| Combined UI01–12 Goal/service and organization regressions | **302/302 passed**: prior 279 plus 21 aggregation tests and two dependency-guard regressions. `build/ui12-regressions.txt`. |
| `npm run test:aggregation` | **21/21 passed**: all modes, exact basis points, current/own separation, cancelled zero/retained weights, unavailable channels, direct child/Plan/org/scope policy, privacy/completeness/caps, locks, counters/payload/receipt, immutable save/audit/progress, UI09 zero-KR Children Only, withdrawal/resubmission, historical fingerprints, UI06 KR preparation and shared projections. `build/ui12-aggregation-tests.txt`. |
| Supplied utility suite | **10/10 passed unchanged**, after strict compilation of a workspace-local copy. Downloads references unchanged. `build/ui12-supplied-tests.txt`. |
| `npm run test:aggregation:browser` | **Passed** against actual Next contextual routes/auth/Details navigation and actual React/store components: modes, weights/shares, current/proposed progress, UI09 snapshot, empty own KRs, cancellation, missing/private data, stale/uncertain writes, synchronous duplicate locks, refresh-only recovery and identity isolation. `build/ui12-browser-results.txt`. |
| Existing UI05–11 browser suites | **All seven passed**. Logs `build/ui12-create-objective-browser.txt`, `build/ui12-details-browser.txt`, `build/ui12-alignment-browser.txt`, `build/ui12-my-goals-browser.txt`, `build/ui12-approvals-browser.txt`, `build/ui12-check-ins-browser.txt`, `build/ui12-verification-browser.txt`. |
| Accessibility and responsive checks | Explicit field/radio labels, native controls, confirmation reset, 1600/1440/768/390/320 px without document overflow, zero live Goal/org API calls or unhandled browser exceptions. Desktop/mobile screenshots visually inspected in `build/ui12-browser`. |
| `npm run typecheck:goals` | **Passed** with actual installed React/Next types. `build/ui12-goals-typecheck.txt`. |
| Full application TypeScript | Same **four existing unrelated errors**: missing `getTemplateDepartments` at `template-editor.tsx:11`; missing `tech_lead` mappings at `framework-scoring.ts:48,115,116`. `build/ui12-full-typecheck.txt`. |
| `npm run lint` | **Exit 0**, only the same three Performance Framework unused-import warnings. `build/ui12-lint.txt`. |
| `npm run build` | Blocked by the same missing Performance Framework `getTemplateDepartments` export in browser/SSR imports. `build/ui12-build.txt`. |
| Other repository suites | **70 passed / 13 failed**, matching UI11's unrelated baseline: 11 Framework/review-template expectations and two orphan tests referencing absent targets. `build/ui12-other-regressions.txt`. |

Eligible browser scenarios use fixed, explicit trusted test policies in an ignored
temporary bundle of actual components and the same store factory. They do not add
production identity switching, cancellation controls, fixtures or application routes.

### Remaining dependencies

Live integration stays deferred. It requires trusted Employee/organization mapping,
current scoped configure/contributor permissions, complete authorized graph/history,
and reconciliation of additive nullable `View` fields and approval-revision reset
semantics with the proposed API contract. Ordinary sessions without those grants
correctly receive read-only or unavailable controls.

Before child/blended activation or contribution-dependent check-ins/decisions can be
enabled, implement the approved complete-graph progress coordinator and shared
serialization/transaction guard, including lifecycle and relationship writers,
with actual persistence race tests. Approved/active material revisions and cancelled
contributor reweighting need their separate approved continuity policy. UI12 supplies
configuration, preview and approval definition support; it does not pretend these
backend dependencies are complete.

No backend, global authentication/RBAC, shared organization schema, unrelated module,
Jira/Asana, completion confirmation or final ratings are changed. Work stops at UI12.

## Achievement Verification (UI 11)

UI 11 adds `/employee/goals/verification`, with pending and history tabs in one
workspace. It uses the existing personal Goal route boundary for Employee,
Department Manager, Tech Lead and HR, retaining their existing shells. HR's
planned Verification entry is promoted once; Manager/Tech Lead use their existing
personal Goal navigation, and Employee enters through the existing My Goals
header. Client navigation preserves the shared browser-memory prototype.

### Shared state and compatibility

`prototype-verification.ts` contains stateless policy/projection/decision helpers.
The existing `createPrototypePlanStore` owns all measurements and decision audits
inside its existing check-in state. There is no new Goal provider, approval store,
My Goals page, identity selector, browser storage or API fallback.

New UI10 measurements retain an immutable submitted definition, Goal version,
approval revision, append revision, Goal title, owner name and trusted owner User
identity from the actually approved and activated submission. Records without
this metadata are not reconstructed from current editable definitions. Unknown
history, missing proof and missing mappings keep decisions unavailable.

Explicit prototype verifier assignments bind Employee AND User identity to a
Goal/KR (and optionally a particular check-in). History grants are separate.
Neither role, management visibility nor permission to review evidence grants
Goal Details access. The accountable owner and original submitting Employee/User
cannot verify. Active Goal, active Plan, exact approved definition, activation
proof, complete history and explicit absence of ancestor contribution are checked
inside the synchronous shared-store write. Non-own aggregation remains blocked.
As approved for UI11, eligible verification may occur after the check-in window
while the Plan remains active; UI10's submission window remains enforced.

Decisions use the exact path/record ID and allowlisted body:
`decision`, `reason`, `confirmed`, `expectedVersion`, `expectedApprovalRevision`,
`expectedCheckInRevision`, `expectedSequence`. No caller-controlled identity,
measurement, evidence changes or percentage is sent. Reasons are trimmed and
limited to 1000 characters; rejection requires a reason. Acceptance requires a
valid measurement and safe required evidence. Unsafe historical evidence remains
text only; valid HTTPS links open with `noopener noreferrer`, without fetching.

Only pending status changes. Each terminal decision appends one immutable audit
containing trusted verifier identity, time, reason, version, sequence and revision.
Duplicate IDs, foreign audit links, repeated decisions, missing provenance and
stale counters fail before commit. Raw measurements, comments, links, correction
references and older decisions remain unchanged.

Each decision increments only `checkInRevision`; Goal definition version,
approval revision and lifecycle remain unchanged. History completeness now counts
both appends and decisions. UI10's additive `decisionCount` projection preserves
that invariant and permits subsequent check-ins/corrections without losing audits.
`VerificationWorkspace.available` distinguishes unknown policy from an authorized
empty inbox. Local verification DTOs retain nullable unavailable metadata and a
separate immutable definition rather than forcing reference defaults.

Prototype reported progress uses the highest-sequence pending/accepted record;
verified progress uses the highest-sequence accepted record. Decision time never
controls either selection. Rejection falls back to earlier non-rejected records.
With none, raw effective actual stays null and progress uses the baseline. All KRs
participate in the unrounded own-KR equal mean. Trusted `unverified` metadata labels
known zero baselines without acceptance as **0% · Unverified**; unavailable values
remain unavailable. No record is silently accepted and 100% never completes a Goal.

One atomic store commit publishes the revised Goal/KR projections and audit.
Existing Overview, Objectives, Details, Alignment, My Goals and Manual Check-ins
subscribers receive it. Overview's verified average/sample and verification count
now use authorized shared projections instead of prototype constants. Components
display stored progress; the verification component does not calculate Goal progress.

The review captures the exact submitted record, clears confirmation after edits,
freezes changed responses and requires a fresh review after stale conflicts.
Synchronous locks prevent duplicate clicks. Unknown outcomes require history
reconciliation; committed writes with failed refresh expose refresh-only recovery.
Identity changes clear the shared store and remount the workspace. Aborted/obsolete
reads and late writes cannot publish into another identity or adapter source.

### UI11 changed files

New files (11):

```text
app/employee/goals/verification/page.tsx
components/goals/achievement-verification.tsx
components/goals/achievement-verification-preview.tsx
components/goals/verification-review-form.tsx
components/goals/verification.types.ts
components/goals/verification-validation.ts
components/goals/verification.module.css
components/goals/prototype-verification.ts
components/goals/use-verification.ts
tests/goals-verification.test.mjs
tests/goals-verification.browser.mjs
```

Modified files (23):

```text
components/goals/prototype-plans.ts
components/goals/prototype-check-ins.ts
components/goals/check-in-validation.ts
components/goals/check-ins.types.ts
components/goals/objectives.types.ts
components/goals/key-results.types.ts
components/goals/overview.types.ts
components/goals/overview-utils.ts
components/goals/overview.fixture.ts
components/goals/overview-preview.tsx
components/goals/overview.tsx
components/goals/objectives.tsx
components/goals/goal-details.tsx
components/goals/my-goals.tsx
components/goals/manual-check-ins.tsx
components/goals/check-in-form.tsx
components/goals/personal-goals-shell.tsx
components/goals/sidebar-menu.tsx
tests/goals-overview.test.mjs
tests/goals-check-ins.browser.mjs
tests/goals-approvals.browser.mjs
package.json
docs/goals-and-okrs.md
```

The UI09 browser harness is the one additional compatibility file beyond the
proposed list: UI09/UI10 temporary Webpack bundles now supply Next's compile-time
environment for the new client navigation link. Their application assertions
remain intact. Additional shared-screen regression assertions are consolidated in
the new verification suite; the other proposed existing test files did not need
modification. Earlier uncommitted UI01–10 work is preserved.

### Actual UI11 validation

| Check | Result |
| --- | --- |
| Combined UI01–11 Goal/service and organization regression command | **279/279 passed**, including 18 new verification tests. `build/ui11-regressions.txt`. |
| `npm run test:verification` | **18/18 passed**: immutable submission/audit, independence including delegates and User aliases, four guards, payload allowlist, evidence, sequence ordering, rejection baseline, new check-ins after decisions, Plan locks/window, provenance, cross-Goal integrity, full population cap and shared projections. |
| Supplied UI11 utility suite | **12/12 passed unchanged**, after strict TS compilation of a workspace-local copy. `build/ui11-supplied-tests.txt`; reference files in Downloads unchanged. |
| `npm run test:verification:browser` | **Passed** against actual Next routes and actual React/store components: four-role shells, My Goals entry, complete counts/filtering, exact review, accept/reject/history, safe/unsafe evidence, corrections, milestone/decrease, duplicates, stale/uncertain writes, refresh-only recovery, identity isolation and unavailable/loading/empty/error states. `build/ui11-browser-results.txt`. |
| Existing UI05–10 browser suites | **All six passed**. Logs: `build/ui11-create-objective-browser.txt`, `build/ui11-details-browser.txt`, `build/ui11-alignment-browser.txt`, `build/ui11-my-goals-browser.txt`, `build/ui11-approvals-browser.txt`, `build/ui11-ui10-browser.txt`. |
| Browser accessibility/responsiveness | Explicit labels, confirmation reset and keyboard-accessible native controls; 1600/1440/768/390/320 px without document overflow; zero live Goal/org API calls or unhandled exceptions. UI11 desktop/mobile screenshots visually inspected in `build/ui11-browser`. |
| `npm run typecheck:goals` | **Passed** with installed React/Next types. `build/ui11-goals-typecheck.txt`. |
| `npm run lint` | **Exit 0**; only three existing Performance Framework unused-import warnings. `build/ui11-lint.txt`. |
| Full `tsc --noEmit --incremental false` | Same **four pre-existing unrelated errors**: missing `getTemplateDepartments` export at `template-editor.tsx:11`; missing `tech_lead` mappings at `framework-scoring.ts:48,115,116`. `build/ui11-full-typecheck.txt`. |
| `npm run build` | Blocked by the same missing `getTemplateDepartments` export in Performance Framework browser/SSR imports. `build/ui11-build.txt`. |
| Other repository suites | **70 passed / 13 failed**, matching the recorded UI10 baseline: 11 Framework scoring/review-template expectations and two orphan tests targeting absent `lib/goal-alignment-tree.ts` and `components/goals/key-results-data.ts`. `build/ui11-other-regressions.txt`. |

Eligible verifier browser flows run in an isolated temporary bundle of the actual
application components/store using fixed explicit trusted test policies and real
UI09 approval/activation and UI10 measurements. No test identity controls or routes
enter the application. Ordinary login routes correctly show unavailable decisions
until trusted Employee mapping, assignment and provenance are supplied.

### Remaining dependencies and boundary

Full live integration remains deferred. It requires the approved User-to-Employee
resolver, current verifier/reporting policy, scoped history/evidence authorization,
snapshot/audit migration and reconciliation of additive nullable/count metadata.
The proposed server routes are not wired to the incompatible legacy service.
Real persistence must implement the shared authorized write guard, CAS, unique
terminal decision constraints, transactions and actual database race tests before
production writes. Inaccessible/unknown legacy histories are not migrated here.

No backend, global authentication/RBAC, organization schema, other developer's
feature, weighted aggregation, completion, performance rating, Jira/Asana or live
API integration is changed. Development stops at UI11; UI12 is not implemented.

## Manual Check-ins (UI 10)

UI 10 adds one canonical `/employee/goals/check-ins` workspace. Its list, new form,
correction form and expandable history represent the four supplied reference
states. HR's existing Check-ins sidebar entry becomes **Manual Check-ins** once;
Manager/Team Lead personal navigation points to the same route. Employee enters
from the existing My Goals workspace. Existing role shells/navigation remain in
place, including the white HR shell and the existing Employee shell. No second
My Goals page, proposal form, Goal store or state provider is introduced.

My Goals and Goal Details use `CheckInActions` to open this same form with an
authorized Goal/KR and optional latest correction ID. A Goal-only entry opens its
list/history. Route IDs are resolved against the authorized response, not trusted
as permission. Missing, locked, repeated or incompatible context cannot select a
different record. The workspace remount key includes identity, Employee and route
selection. Detail navigation uses the allowlisted `from=check-ins` marker so its
existing back action returns to Manual Check-ins; this is not a redirect URL or
authorization override.

`prototypePlanStore.checkInAdapterForContext(session)` owns reads and appends over
the existing Goal/Plan/approval data. Check-in records are kept in that same store
factory, reset with its session generation, and published with Goal/KR reported
values in one synchronous commit. `prototype-check-ins.ts` contains stateless
domain functions, not an independent data source. New UI 05 drafts initialize
known empty history and `checkInRevision: 0`. Existing records without reliable
metadata remain unknown; their history and counts are never fabricated.

Three guards are required for every append: business `expectedVersion`, workflow
`expectedApprovalRevision`, and Goal-level `expectedCheckInRevision`. A successful
append increments only the last counter. Each KR receives its next contiguous
sequence within the same shared commit. UI 09's exact approved-definition and
activation proof is reused; achievement fields do not change its definition
fingerprint or historical snapshot. Missing/legacy approval strings alone cannot
authorize a check-in. Subscriber refresh failures after commit preserve the
successful receipt.

The adapter validates active Goal and Plan, current approved business version,
absence of pending approval, trusted owner/delegate capability, complete permitted
histories, valid measurements, the Plan date window and supported own-KR progress
policy. Explicit `checkInPolicy` grants are scoped to Employee and Goal and separate
history access, write access and detail navigation. Delegated Goals are included
only in this independently authorized workspace. My Goals remains personally owned
only. Delegation never grants KR definition-editing permission. Private stored
records retain both owner and submitting Employee/User identities; safe responses
omit those private actor IDs and any historical decision metadata.

`knownCheckInHistory` and `checkInRevision` must agree with all stored records and
per-KR sequences. Unknown, partial, malformed, redacted or inconsistent histories
cannot enable writes. Responses use `history: null` for unavailable/private history
and `[]` only for confirmed empty history; missing KRs similarly remain null.
Unknown revision values remain null. Complete pending counts are unavailable if
any returned history/revision is unavailable. An empty new draft remains readable
even when its workflow/history permission is not available. No legacy sequence,
acceptance decision, evidence or progress is invented.

The new/correction form is a single component. It shows read-only Goal, KR and
measurement context; accepts an absolute actual; supports increase, decrease and
binary milestone measurements; and displays an illustrative reported preview plus
unchanged verified progress. Actuals must be finite within ±1 trillion. Milestones
require baseline 0, target 1, unit `completion`, and actual 0 or 1. Comments are
trimmed and limited to 2,000 characters, with a nonblank explanation for correction.
Evidence policy comes from the KR definition: up to five distinct trimmed HTTPS
links, at most 2,048 characters each, with no credentials, internal whitespace or
backslashes. Links are displayed as text, never fetched, embedded as HTML or used
as proof of authenticity. No upload or external integration is added.

Corrections reference the latest record by submission sequence, regardless of its
status. The form shows that prior measurement, status, comment and identifier.
The write appends another pending record and preserves all earlier records and
historical decisions. A stale reference is rejected. UI 10 cannot accept, reject,
edit or delete achievements.

Reported KR progress uses the latest nonrejected record by sequence, with baseline
as the fallback for a confirmed empty history. Raw over-target actuals are retained;
percentages are clamped. Supported own-KR Goal reported progress is the unrounded
equal mean of all KR percentages. These updates occur in the adapter, not as client
percentages in the submission. The UI rounds display only. Verified actual/progress
values, lifecycle, content version and approval revision remain unchanged. Reaching
100% does not complete the Goal. Configured ancestor contribution, unsupported
aggregation or unknown contribution policy blocks reference writes; alignment does
not imply automatic aggregation. Any recorded check-in sets the UI 06 history lock,
including pending, corrected or historically rejected records.

For the approved prototype policy, business dates use `Asia/Colombo`, with inclusive
Plan start through end plus validated grace days (0–365). The adapter owns the
clock; forms cannot submit a date. Tests inject an explicit 2027 clock. Current
active sample Plans start in 2027, so their windows are closed on 2026-12-09. Real
server-derived business dates/timezone and shared transactional policy must be
reconciled before live integration; the browser-memory prototype is not server
authorization.

`useCheckIns` validates Employee context and response shape, ignores aborted/late
reads, and hides obsolete rows/counts during loading or failure. The form captures
its original three counters. A shared update freezes saving while preserving typed
inputs instead of silently adopting a newer revision. Identity/route changes and
late write callbacks cannot update another workspace. Duplicate clicks are locked.
Confirmed input rejection preserves fields; stale outcomes require reloading.
Uncertain outcomes block automatic retry and offer history reconciliation. Known
successful writes keep their receipt if subsequent refresh fails; recovery retries
only reads/refresh callbacks. Dirty cancellation, sidebar links, browser traversal
and unload use the existing Goal-module protection pattern.

Summary counts are calculated from the full authorized response before Plan/title/
owner filtering. Plan IDs distinguish duplicate titles. Reported progress remains
blue and verified teal. Loading, empty ownership/results, denied/unavailable context,
unknown history, locked definitions and read failures have explicit states. Complete
responses are bounded to 2,000 Goals, 10,000 combined Goal/KR/history rows and a
10 MiB safe projection. Limits fail explicitly rather than silently truncating;
larger deployments need authorized server pagination and separate complete counts.

Normal logins still use the existing synthetic `prototype-self` context because
`AuthUser` has no trusted Employee/organization mapping. No role/email/User-ID
mapping or production identity switch was added. Eligible writes require explicit
trusted check-in grants, complete history, approved activation proof, contribution
policy and an open date window. Unresolved normal-login cases remain read-only.
The supplied demonstration fixture is not imported at runtime.

The existing service-backed `/hr/goals` workspace, its `value`/`note` check-in form
and older API services are preserved. UI 10 does not call them or translate their
legacy histories into verified records. Before live integration, reconcile mounts,
ObjectIds/envelopes, trusted identity/organization and delegation, history/evidence
authorization, migration, business clock, audit/index/idempotency policy and one
transaction/serialization protocol shared by Plan, Goal/KR, approval, check-in and
future verification/aggregation writers. No backend or global RBAC changes are
part of this stage.

UI 10 adds these twelve files:

```text
app/employee/goals/check-ins/page.tsx
components/goals/manual-check-ins.tsx
components/goals/manual-check-ins-preview.tsx
components/goals/check-in-form.tsx
components/goals/check-in-actions.tsx
components/goals/check-ins.types.ts
components/goals/check-in-validation.ts
components/goals/check-ins.module.css
components/goals/prototype-check-ins.ts
components/goals/use-check-ins.ts
tests/goals-check-ins.test.mjs
tests/goals-check-ins.browser.mjs
```

UI 10 updates these seventeen files, preserving earlier uncommitted UI 01–09 work:

```text
app/employee/goals/objectives/[id]/page.tsx
components/goals/prototype-plans.ts
components/goals/prototype-goal-eligibility.ts
components/goals/prototype-approvals.ts
components/goals/my-goals.tsx
components/goals/my-goals-preview.tsx
components/goals/my-goals.module.css
components/goals/goal-details.tsx
components/goals/goal-details-preview.tsx
components/goals/personal-goals-shell.tsx
components/goals/sidebar-menu.tsx
tests/goals-overview.test.mjs
tests/goals-my-goals.test.mjs
tests/goals-details.test.mjs
tests/goals-approvals.test.mjs
package.json
docs/goals-and-okrs.md
```

Actual validation on 2026-12-09:

| Check | Actual result |
| --- | --- |
| Unmodified supplied utilities/fixture, copied into ignored `build/ui10-reference`; `tsc --strict --target ES2022 --module commonjs --outDir .test-build check-in-validation.ts check-ins.fixture.ts check-ins.types.ts`, then `node --test check-ins.test.cjs` | 10/10 passed; separate reference validation, not application coverage. |
| Actual check-in application suite, `npm run test:check-ins` | 31 tests included in the combined passing run, covering adapter/domain, React form, hook and workspace behavior. |
| `node --test tests/goals.test.mjs tests/goals-service.test.mjs tests/goals-overview.test.mjs tests/goals-plans.test.mjs tests/goals-create-plan.test.mjs tests/goals-objectives.test.mjs tests/goals-create-objective.test.mjs tests/goals-details.test.mjs tests/goals-alignment.test.mjs tests/goals-my-goals.test.mjs tests/goals-approvals.test.mjs tests/goals-check-ins.test.mjs tests/organization-hierarchy.test.mjs tests/organization-response.test.mjs` | 261/261 passed, including UI 01–09, legacy Goal/service and organization regressions plus UI 10 integration. Output: `build/ui10-regressions.txt`. |
| `npm run test:check-ins:browser`, with `UI10_BASE_URL=http://127.0.0.1:3000` | Passed: actual Next route/auth/shell and My Goals/Goal Details navigation; actual React new/correction/history flows, increase/decrease/milestone, evidence, three revisions, duplicate locks, historical decisions, shared reported changes, unchanged verified values, no completion at 100%, delegation, locked/date/unknown states, authorized preselection, stale forms, uncertain writes and refresh-only recovery. Output: `build/ui10-browser-results.txt`. |
| Existing `npm run test:create-objective:browser`, `npm run test:details:browser`, `npm run test:alignment:browser`, `npm run test:my-goals:browser`, `npm run test:approvals:browser` | All five passed. Outputs: `build/ui10-ui05-browser.txt` through `build/ui10-ui09-browser.txt`. |
| Accessibility and responsive checks | Keyboard history expansion, associated form labels, dirty cancellation, 1600/1440/768/390/320 px without horizontal document overflow. No live Goal/org API requests or unhandled browser exceptions. Desktop/mobile screenshots visually inspected under `build/ui10-browser`. |
| `npm run typecheck:goals` | Passed with actual installed React/Next types, including the new route/components. |
| `npx tsc --noEmit` | Four existing unrelated errors: missing `getTemplateDepartments` export at `template-editor.tsx:11`, and missing `tech_lead` mappings at `framework-scoring.ts:48,115,116`. Output: `build/ui10-full-typecheck.txt`. |
| `npm run lint` | Exit 0, with only three existing unused-import warnings in Performance Framework files; no UI 10 warnings/errors. Output: `build/ui10-lint.txt`. |
| `npm run build` | Blocked by the same existing missing `getTemplateDepartments` export in browser/SSR traces. Output: `build/ui10-build.txt`. |
| `node --test tests/performance-framework-service.test.mjs tests/framework-criteria.test.mjs tests/framework-scoring.test.mjs tests/review-template.test.mjs tests/organization-views.test.mjs tests/reporting-hierarchy.test.mjs tests/goal-alignment-tree.test.mjs tests/goals-key-results-preview.test.mjs` | 70 passed, 13 failed, matching the earlier unrelated baseline: 11 scoring/review-template expectations and two pre-existing tests with absent targets (`lib/goal-alignment-tree.ts`, `components/goals/key-results-data.ts`). Those modules/tests were not modified. Output: `build/ui10-other-regressions.txt`. |
| `git diff --check` | Passed. |

Eligible owner/delegate browser flows run in an isolated temporary bundle of the
actual React components, CSS modules and shared store factory, with fixed trusted
test contexts, real UI 09 approval/activation proof and an explicit business clock.
The installed Next webpack builds it under ignored `build/ui10-harness`, served by
a temporary localhost test server. There is no Next test route, production test
hook, identity control, new dependency or fixture fallback. Ordinary Next routes
are independently tested with the existing authentication boundary and unresolved
mapping/read-only cases.

UI 10 changes only the approved 29 files. It implements no achievement decisions,
automatic completion, weighted child aggregation, upload, Jira/Asana integration,
backend change or full live API integration. Development stops after UI 10.

## Goal Approvals (UI 09)

UI 09 adds `/employee/goals/approvals` as one Goal-module workspace with Pending
decisions, My submissions and History views. HR's existing Approvals sidebar item
is enabled once and points to that route. Manager/Team Lead personal Goal
navigation adds the same destination. Employee retains its existing shell and
enters through **Goal approvals** in the enhanced My Goals workspace. No second
My Goals page, sidebar entry, proposal form, store or provider is introduced.
Existing UI 01–08 routes and the legacy `/hr/goals` workspace are preserved.
HR keeps its white shell; Employee keeps its existing Employee shell.

The runtime host uses `prototypePlanStore.approvalAdapterForContext(session)`.
Submission records and terminal/activation events belong to that same store
factory, share its Goal/Plan records, subscription revision and session generation,
and reset with the rest of the prototype on authenticated identity change.
`prototype-approvals.ts` contains stateless domain functions, not another store.
Every mutation revalidates current ownership/assigned eligibility, Plan policy,
definitions, content version, workflow revision and current submission before
publishing Goal state plus history together. Subscriber failures after commit do
not turn a successful write into an uncertain one.

`version` remains the business/content version incremented by UI 06 definition
writes. `workflow.revision` increments independently for submit, decide, withdraw
and activate. New UI 05 drafts receive workflow revision zero; old records lacking
workflow metadata remain unavailable/read-only. No legacy pending or approved
string is converted into an invented snapshot or approval record. Unknown history
produces an explicit notice and unavailable history/pending-submission summaries.
Known records can still be displayed. Safe integer bounds apply to both counters.

Submissions capture the exact Goal version with title, description, owner, Plan,
scope, alignment, aggregation and complete KR definitions/evidence policy. Private
records also retain Plan/parent/KR identifiers, submitting User/Employee, assigned
approver and an exact definition fingerprint. Returned snapshots are cloned safe
projections. They exclude check-in histories, achievement values and private
actor/parent identifiers. Parent labels are reauthorized for the current viewer;
redaction never rewrites the stored historical snapshot. Later revisions create
new attempts with new IDs and leave old snapshots/terminal events intact.

The adapter allows owner-only submission/withdrawal. An assigned independent
approver must differ from both the owner and submitting Employee/User and remain
eligible at decision time. Changes/rejection require a nonblank trimmed reason of
at most 1,000 characters. The UI requires confirmation of the exact reviewed
submission; changing decision/reason clears confirmation. Requests include both
`expectedVersion` and `expectedApprovalRevision`. `submissionId` is a local routing
value; the tested `mutationRequest` helper places it in the proposed URL and omits
it from the JSON body. No HTTP call or new service integration is implemented.

Pending and approved definitions stay locked. After withdrawal, changes requested
or rejection, eligible owners revise KRs through the existing UI 06 form and then
resubmit. UI 09 does not add a separate Goal title/ownership/Plan edit form.
Goal Details now refreshes on the shared revision. If a definition changes during
an open KR edit, that form keeps its inputs and freezes saving instead of silently
using a new expected version. A pending workflow change also freezes the editor.
The owner must return to refreshed details before opening an eligible edit again.

Approval leaves the Goal in Draft. Separate activation requires the exact approved
version/fingerprint, a matching approved decision, an active Plan, valid own-KR
definitions, authorized owner capability, no pending attempt and confirmed absence
of check-in history. Draft Plans can support approval, but cannot activate Goals.
Active/completed/cancelled Goals, closed/archived Plans, missing/unknown KR history,
unsupported aggregation and approval exemptions cannot use these actions.
Activation records an event and changes lifecycle only; it creates no achievement,
progress, check-in or completion data.

My Goals and Goal Details render reusable approval actions from the same adapter.
My Goals summaries and UI 01/02/04/07 projections observe the shared updates.
Overview's approval decision count/destination now comes from the authorized
workflow rather than its former placeholder. Other Overview progress/decision
channels remain unchanged. Search is literal title text, and Plan filters use IDs
so duplicate titles remain distinct. Summaries cover the complete authorized
workspace before filtering. The combined Goal/submission dataset fails above
2,000 rows instead of silently truncating.

`useGoalApprovals` hides obsolete data during loading/failure, validates response
identity/shape, ignores aborted/late reads and late writes across adapter/Employee
changes, and locks duplicate actions. Confirmed success and refresh failure remain
separate messages. Uncertain or rejected writes require an explicit reload before
another attempt; no write is automatically replayed. A background shared revision
does not clear an uncertain-write lock. No production identity switch is included.

### Remaining policy and live-integration dependencies

The existing `AuthUser` still lacks trusted Employee/organization mapping. Normal
logins retain UI 05/08's isolated synthetic `prototype-self` context; they are not
mapped to sample Employees by role, email, name or User ID. Runtime approval
assignment is therefore unavailable by default. **Submission/decision/activation
controls remain blocked until a trusted Employee context and explicit independent
approver policy are provided.** The store factory accepts an explicit
`approvalPolicy` for trusted prototype/test contexts, with eligible owner IDs,
assigned approver Employee/name/current eligibility and optional User binding.
It does not infer reporting lines, fall back to HR, or implement alternative
approver assignment. There is no fictional approval fixture imported at runtime.

The older service-backed `/hr/goals` workspace still has direct lifecycle writes.
It is preserved, not used by UI 09. Before any live approval integration, backend
owners must reconcile route mounts/ObjectIds/envelopes, trusted actor resolution,
reporting/Department/Team eligibility and historical migration, and enforce one
transaction/serialization protocol across legacy and new writers. That protocol
must prevent legacy direct activation from bypassing approved-version checks.
Production DB pagination/counts, indexes/audit guarantees, alternative assignments,
exemptions and approved-draft material revision policy remain separate work.

UI 09 adds these eleven files:

```text
app/employee/goals/approvals/page.tsx
components/goals/goal-approvals.tsx
components/goals/goal-approvals-preview.tsx
components/goals/goal-approval-actions.tsx
components/goals/use-goal-approvals.ts
components/goals/approvals.types.ts
components/goals/approval-validation.ts
components/goals/approvals.module.css
components/goals/prototype-approvals.ts
tests/goals-approvals.test.mjs
tests/goals-approvals.browser.mjs
```

UI 09 updates these fifteen files, preserving earlier uncommitted UI 01–08 work:

```text
components/goals/prototype-plans.ts
components/goals/prototype-goal-eligibility.ts
components/goals/goal-details.tsx
components/goals/goal-details-preview.tsx
components/goals/my-goals.tsx
components/goals/my-goals-preview.tsx
components/goals/personal-goals-shell.tsx
components/goals/sidebar-menu.tsx
components/goals/overview.fixture.ts
components/goals/overview-preview.tsx
tests/goals-overview.test.mjs
tests/goals-details.test.mjs
tests/goals-my-goals.test.mjs
package.json
docs/goals-and-okrs.md
```

Actual validation on 2026-12-08:

| Check | Actual result |
| --- | --- |
| Supplied reference suite: in ignored `build/ui09-reference`, `tsc --strict --target ES2022 --module commonjs --lib ES2022,DOM --outDir .test-build approvals.types.ts approval-validation.ts approvals.fixture.ts`, then set `APPROVAL_BUILD` to that output directory and run `node --test approval.test.cjs` | 9/9 passed, unmodified reference utilities/fixture; separate from application validation. |
| New actual application suite, `npm run test:approvals` | 25/25 passed within the combined regression run. Tests cover domain rules, shared adapter, React hook and UI behavior, privacy, Plan IDs, conflicts, uncertainty, identity isolation and immutable history. |
| `node --test tests/goals.test.mjs tests/goals-service.test.mjs tests/goals-overview.test.mjs tests/goals-plans.test.mjs tests/goals-create-plan.test.mjs tests/goals-objectives.test.mjs tests/goals-create-objective.test.mjs tests/goals-details.test.mjs tests/goals-alignment.test.mjs tests/goals-my-goals.test.mjs tests/goals-approvals.test.mjs tests/organization-hierarchy.test.mjs tests/organization-response.test.mjs` | 227/227 passed, including UI 01–08, legacy Goals/services, organization regressions and new UI 09 integration checks. Output: `build/ui09-regressions.txt`. |
| `npm run test:approvals:browser` with `UI09_BASE_URL=http://127.0.0.1:3000` | Passed. Actual Next route/My Goals navigation, four-role boundaries, existing shell and identity reset; actual React review/reasons/confirmation, rejection/changes, duplicate prevention, withdrawal, UI 06 revision/resubmission, immutable history, shared My Goals counts, activation/draft-Plan locks, stale decisions, uncertain writes and failed-refresh recovery. Output: `build/ui09-browser-results.txt`. |
| Existing `npm run test:create-objective:browser`, `npm run test:details:browser`, `npm run test:alignment:browser`, `npm run test:my-goals:browser` | All four passed against Next/React. Logs: `build/ui09-ui05-browser.txt`, `build/ui09-ui06-browser.txt`, `build/ui09-ui07-browser.txt`, `build/ui09-ui08-browser.txt`. |
| Browser accessibility/responsive checks | Keyboard confirmation/focus, explicit field labels, 1600/1440/768/390/320 px without document overflow, zero live Goal/org requests and zero unhandled exceptions. UI 09 screenshots: `build/ui09-browser`; desktop/mobile snapshots visually inspected. |
| `npm run typecheck:goals` | Passed using installed React/Next types, including the new route and components. |
| `npx tsc --noEmit` | Four existing errors outside this scope: missing `getTemplateDepartments` export at `template-editor.tsx:11`, and missing `tech_lead` mappings at `framework-scoring.ts:48,115,116`. Output: `build/ui09-full-typecheck.txt`. |
| `npm run build` | Blocked by the existing missing `getTemplateDepartments` service export in browser/SSR dependency traces. Output: `build/ui09-build.txt`. |
| `npm run lint` | Exit 0; only the same three pre-existing Performance Framework unused-import warnings. Output: `build/ui09-lint.txt`. |
| `node --test tests/performance-framework-service.test.mjs tests/framework-criteria.test.mjs tests/framework-scoring.test.mjs tests/review-template.test.mjs tests/organization-views.test.mjs tests/reporting-hierarchy.test.mjs tests/goal-alignment-tree.test.mjs tests/goals-key-results-preview.test.mjs` | 70 passed, 13 failed, matching the recorded unrelated failures: 11 scoring/review-template expectations and two pre-existing tests referencing absent `lib/goal-alignment-tree.ts` and `components/goals/key-results-data.ts`. Those files/tests were not changed. Output: `build/ui09-other-regressions.txt`. |
| `git diff --check` | Passed. |

Reviewer browser tests use a temporary bundle generated from the actual React
components, CSS modules and shared store factory using the installed Next webpack.
It is served only by a temporary localhost test server, with fixed trusted contexts
and artifacts under ignored `build/ui09-harness`. This validates actual React
owner/reviewer interactions without adding any Next test route, runtime identity
control, dependency or live API call. The ordinary Next route is tested separately
using the existing authentication boundary and its unresolved-mapping state.

UI 09 changes only the approved 26 files. No backend, global auth/RBAC, shared
organization schema, unrelated module or Jira integration is modified. Development
stops after UI 09; check-ins, verification, completion and weighted aggregation
are not implemented here.

## Existing My Goals enhancement (UI 08)

UI 08 upgrades the existing `/employee/goals` placeholder in place. It adds no
route or second Goal store. The Employee sidebar's existing **Goals** entry and
Dashboard's **Open my goals** entry still open that route. The Dashboard entry now
uses a client Link so navigating preserves the shared browser-memory prototype.
`MyGoals` provides the collapsed and expanded reference states in one reusable
component; `my-goals-preview.tsx` connects it to the existing session and revision
subscription. Runtime code imports neither the reference fixture nor its demo
identity controls.

The existing `/hr/goals` Goals workspace and its service-backed legacy behavior
are preserved, along with Employee Objectives at `/employee/goals/objectives`,
the existing proposal route, the UI 06 detail routes and the UI 01–07 components.
My Goals is a Goal module view. The Employee layout/navigation is shared with
Profile, Reviews, Feedback and Development; those pages keep their original
Employee shell and exact role guard. No backend, API service, global auth/RBAC,
organizational schema or Performance Framework file changes are part of UI 08.

The approved module-only role boundary applies to these existing paths:

```text
/employee/goals
/employee/goals/propose
/employee/goals/objectives/[id]
```

Employee keeps the existing Employee shell, including its dark sidebar. HR uses
the existing white HR shell and the existing **My Goals** item is enabled once,
pointing to the canonical route. Manager and Team Lead use a small white personal
Goal shell with their own Dashboard link. This does not widen any other Employee
or HR route guard. Personal Goal reads still require an Employee context and
authorized Plans; role alone grants no peer/subordinate records or proposal
capability. HR administrative assignment remains separate from self-proposal.

`prototypePlanStore.myGoalsAdapterForContext(session)` implements the proposed
`MyGoalsAdapter.list(query, signal)` over the same Goal and Plan collections as
UI 01–07. It restricts ownership to the resolved accountable Employee before
counting/filtering and includes all four Goal scopes. Authorized closed/archived
Plan history remains readable; definition edits stay subject to UI 06 locks.
Every read is bound to session generation, honors abort, validates its response
and clones its result. Reads above 2,000 personally owned Goals fail explicitly.
Off-page records are validated too; no partial population is silently returned.

The existing auth model has only User ID, email and role. It has no trusted
User-to-Employee/organization mapping. UI 08 preserves UI 05's approved synthetic
`prototype-self` context, isolated by session, and never maps login IDs/emails to
sample Employee IDs. A normal prototype login therefore initially has zero
personally owned sample Goals. Its own UI 05 proposals appear immediately. The
store accepts an explicit trusted prototype Employee context for adapter/tests;
there is no production identity switch. Explicit missing/invalid/denied contexts
fail closed. Resolving real Employee/organization scope and server capabilities
remains an API reconciliation dependency, not completed authorization work.

Total, active, own pending approval and completed counts cover the full personal
population before filters. Unknown approval makes the pending count unavailable.
Title-only literal search (160 characters), authorized Plan and lifecycle filters
combine with bounded pagination (six cards by default, limit 1–50, pages
1–10,000). Ordering is title then ID. Owner/Employee/org/role query overrides are
rejected. Empty ownership and empty filtered results have different messages;
out-of-range pages offer recovery. Loading/errors hide old records/counts; Retry
only reads. Filter, revision, adapter and authenticated identity changes clear
obsolete expansion, and late responses cannot update another workspace.

Cards show Plan, scope, lifecycle and independent approval, current aggregation,
authorized parent context, and separately reported/verified progress. Blue and
teal are retained. No official Goal/KR progress is calculated locally. Null or
invalid progress/actual values render **Unavailable**; real zero remains zero.
`keyResults: null` means unavailable, while `[]` means confirmed empty. Expanded
summaries show measurement type, baseline/target/unit, evidence policy and both
actual/progress channels. The projection excludes check-in history, evidence
links, comments, edit capabilities and hidden parent IDs. Parents require an
authorized same-Plan broader-scope record; root, standalone and unavailable
alignment remain distinct. Hidden parents are never invented or fetched.

**Propose Goal** reuses UI 05 `CreateObjectiveForm` with `mode="propose"`, blank
Plan, locked Individual scope and the session's Employee owner. It requires the
existing proposal capability and at least one eligible Plan. Successful creation
keeps the existing receipt and adds **Back to My Goals**, which verifies a fresh
personal read before navigating to the refreshed list. **View Goal Details**
remains a secondary action. Failed refresh/navigation never repeats creation;
uncertain writes retain UI 05's check-before-retry handling. The unchanged UI 05
validation, duplicate lock, dirty cancellation and stale-write protections apply.
My Goals details use UI 06 with a personal ownership read. Its existing back
action returns to My Goals when opened from there; direct legacy Employee
Objectives entry retains its original return path. The `from=my-goals` marker is
an allowlisted destination hint, never a permission or arbitrary redirect URL.

UI 08 adds these eight files:

```text
components/goals/my-goals.tsx
components/goals/my-goals-preview.tsx
components/goals/my-goals.types.ts
components/goals/my-goals-utils.ts
components/goals/my-goals.module.css
components/goals/personal-goals-shell.tsx
tests/goals-my-goals.test.mjs
tests/goals-my-goals.browser.mjs
```

UI 08 updates these fifteen files, preserving earlier uncommitted UI 01–07 work:

```text
app/employee/layout.tsx
app/employee/dashboard/page.tsx
app/employee/goals/page.tsx
app/employee/goals/objectives/[id]/page.tsx
components/goals/prototype-plans.ts
components/goals/prototype-goal-eligibility.ts
components/goals/use-goals-session.ts
components/goals/create-objective-preview.tsx
components/goals/create-objective-form.tsx
components/goals/goal-details-preview.tsx
components/goals/sidebar-menu.tsx
tests/goals-create-objective.test.mjs
tests/goals-overview.test.mjs
package.json
docs/goals-and-okrs.md
```

Actual validation on 2026-12-07:

| Check | Actual result |
| --- | --- |
| Unmodified supplied UI 08 utility suite, compiled in ignored `build/ui08-reference` using `tsc --strict --target ES2022 --module commonjs --outDir .test-build my-goals-utils.ts my-goals.fixture.ts`, then `node --test my-goals.test.cjs` | 13/13 passed; reference validation, separate from application tests. |
| `npm run test:my-goals` | 29/29 passed against the actual store, utilities and React components. |
| `node --test tests/goals.test.mjs tests/goals-service.test.mjs tests/goals-overview.test.mjs tests/goals-plans.test.mjs tests/goals-create-plan.test.mjs tests/goals-objectives.test.mjs tests/goals-create-objective.test.mjs tests/goals-details.test.mjs tests/goals-alignment.test.mjs tests/goals-my-goals.test.mjs tests/organization-hierarchy.test.mjs tests/organization-response.test.mjs` | 198/198 passed, including UI 01–07, legacy Goal/service and organization regressions. Output: `build/ui08-regressions.txt`. |
| `npm run test:my-goals:browser` | Passed in installed headless Chrome against actual Next/React. Existing route, blank Plan/locked owner/scope, duplicate submission, personal refresh, UI 06 KR mutations/version/evidence, keyboard expansion, title/Plan/lifecycle filtering, six-card pagination, Dashboard memory retention, four-role route boundaries and identity isolation. No live Goal/org API calls or unhandled exceptions. |
| `npm run test:create-objective:browser`, `npm run test:details:browser`, `npm run test:alignment:browser` | All passed, retaining UI 03–07 integration/navigation and earlier cancellation/uncertain-write behavior. Logs: `build/ui08-ui05-browser.txt`, `build/ui08-ui06-browser.txt`, `build/ui08-ui07-browser.txt`. |
| Responsive browser checks | All four browser suites checked 1600/1440/768/390/320 px without document overflow. UI 08 desktop/mobile screenshots were visually inspected; artifacts: `build/ui08-browser`. |
| `npm run typecheck:goals` | Passed with installed React/Next TypeScript types. |
| `npx tsc --noEmit` | Failed on four existing errors outside UI 08: `template-editor.tsx:11` imports missing `getTemplateDepartments`; `framework-scoring.ts:48,115,116` lacks `tech_lead` mappings. Output: `build/ui08-full-typecheck.txt`. |
| `npm run build` | Failed on the same existing missing service export, in browser and SSR dependency traces. Output: `build/ui08-build.txt`. |
| `npm run lint` | Exit 0; three existing unused-import warnings in Performance Framework files, zero UI 08 warnings/errors. Output: `build/ui08-lint.txt`. |
| Other repository tests: `node --test tests/performance-framework-service.test.mjs tests/framework-criteria.test.mjs tests/framework-scoring.test.mjs tests/review-template.test.mjs tests/organization-views.test.mjs tests/reporting-hierarchy.test.mjs tests/goal-alignment-tree.test.mjs tests/goals-key-results-preview.test.mjs` | 70 passed, 13 failed: 11 existing scoring/review-template expectations outside this work and two pre-existing test files with absent targets (`lib/goal-alignment-tree.ts`, `components/goals/key-results-data.ts`). Those tests and modules were not changed. Output: `build/ui08-other-regressions.txt`. |
| `git diff --check` | Passed. |

Application tests explicitly exercise Manager-owned Department, Team Lead-owned
Team, Employee-owned Individual and HR-owned Organization Goals through trusted
test contexts; browsers use existing session-local prototype identities, without
production fixture injection. Actual Goals/KR null/zero/progress semantics,
unauthorized/missing Employee context, parent privacy, off-page corruption,
pagination/summary independence, obsolete responses and identity changes are
covered separately from the supplied fixture suite.

API routes/envelopes remain proposed contracts. Live personal reads, trusted
Employee/organization resolution, server ownership/capability enforcement,
persistence and large-population DB pagination/counts must be reconciled later.
UI 08 adds no approval, verification, check-in, completion, activation,
aggregation, reparenting or integration workflow. Development stops after UI 08.

## Goal Alignment Tree (UI 07)

Open `/hr/goals/alignment` using the existing **Goal & OKR → Goal Alignment**
sidebar entry. The route inherits the existing HR shell and guard, including the
white sidebar and mobile drawer. `GoalAlignment` is one reusable recursive view;
`goal-alignment-preview.tsx` supplies the session-bound shared-store adapter and
authorized UI 06 navigation. No demo identity controls, summary dialog or fixture
store are imported into the application.

`prototypePlanStore.alignmentAdapterForContext(session)` implements the supplied
`AlignmentAdapter.get(planId, signal)` interface over the same Goals and Plans
used by UI 01–06. It captures the current session/generation, rejects old-session
reads, clones returned data, and performs no writes. The host subscribes to the
existing shared revision so UI 03 Plans, UI 05 drafts and UI 06 changes are
reflected on the next read. Browser memory still resets on full reload or identity
change. There are no live API calls, external organizational lookups, persistence
changes or fixture fallbacks after errors.

The default Plan is the first authorized Plan in the shared catalogue's stable
order. Only authorized Plan options are returned, including historical
closed/archived Plans. No authorized Plans and an authorized empty Plan have
different messages. Initial seed counts are Organization 1, Department 1, Team 1,
Individual 3, matching the app's six shared Goals. The reference fixture's seventh
Goal and changed proposal/alignment/progress values are not substituted. Unknown
aggregation modes remain **Aggregation unavailable**. Reported and verified
progress use the supplied values, blue and teal respectively; null/invalid values
display **Unavailable** and zero remains zero. No authoritative progress is
calculated or inferred from hierarchy.

Relationships come exclusively from recorded direct `parentId` links. Valid
visible links must remain in the same Plan and point to a strictly broader scope;
skipped levels are supported. Organization roots, justified standalone Goals,
multiple roots, unavailable parents and invalid visible links are distinct.
Missing/inaccessible parent IDs are removed from the returned projection and no
ancestor is invented or fetched. The projection exposes no standalone reasons,
private owner IDs or KR/history metadata. Existing authorized list visibility is
separate from `canViewDetails`, which controls the **View Objective** action.

Malformed visible links are omitted from the projection, affected Goals appear
as invalid root branches, and a read-only integrity warning is shown. Underlying
relationships are never repaired or persisted. The complete response validator
rejects duplicate IDs, wrong-Plan rows, malformed metadata, invalid visible links,
inconsistent root metadata and invalid Plan selections. Strict rank bounds depth
to four and prevents cycles. A selected Plan exceeding 2,000 Goals fails with
`HIERARCHY_LIMIT`; no partial tree or fabricated count is rendered. Historical
completed/cancelled Goals and their valid links remain visible regardless of
current creation eligibility or organizational membership changes.

Search matches authorized title/owner text. Search, scope and lifecycle combine
with AND semantics. The filtered tree contains only matches and their visible
ancestors; nonmatching ancestors are labelled **Context only** and are not added
to the matching count. The four scope counts cover the complete authorized Plan,
before filters. Matching paths open automatically, with expansion controls
disabled while filtering. Outside filtering, individual branches and all branches
can expand/collapse. The nested lists have labelled buttons, `aria-expanded` and
matching child-list IDs; hidden children leave keyboard navigation. Indentation
shrinks at mobile widths and progress bars have descriptive accessible names.

Changing Plans resets filters and expansion. Changing identity remounts all
workspace state. Abort signals and response-context checks ignore obsolete
successes/failures, including adapters that ignore abort. A response for a different
requested Plan cannot render. Loading/errors hide old Goal rows and show unknown
counts instead of zeros. Read failures can retain previously authorized selector
options from the same adapter for recovery, without retaining stale Goals.
**Retry** performs reads only. **View Objective** requires both per-record detail
capability and an authorized destination, then opens the existing UI 06 route;
there is no additional detail page.

UI 07 creates these files:

```text
app/hr/goals/alignment/page.tsx
components/goals/goal-alignment.tsx
components/goals/goal-alignment-preview.tsx
components/goals/alignment.types.ts
components/goals/alignment-tree.ts
components/goals/alignment.module.css
tests/goals-alignment.test.mjs
tests/goals-alignment.browser.mjs
```

UI 07 modifies these files, preserving existing UI 01–06 work:

```text
components/goals/prototype-plans.ts
components/goals/sidebar-menu.tsx
tests/goals-overview.test.mjs
package.json
docs/goals-and-okrs.md
```

Shared ObjectiveRow/scope/lifecycle, Aggregation and PlanStatus types are reused.
The existing Goal-module TypeScript project already includes the new route and
TS/TSX modules; no shared-type or authentication changes are needed.

Actual UI 07 validation:

| Check | Result |
| --- | --- |
| Supplied strict utility compilation and original `alignment.test.cjs` | Passed; 12/12 tests |
| Adapted utilities, adapter and React component tests | 30/30 passed |
| UI 01 / UI 02 / UI 03 / UI 04 / UI 05 / UI 06 regressions | 12/12, 19/19, 17/17, 17/17, 24/24, 31/31 passed |
| Legacy Goals utilities/services and organization regressions | 10/10 and 8/8 passed |
| Combined application suite | 168/168 passed |
| `npm.cmd run typecheck:goals` | Passed with actual installed React/Next types |
| Full application `tsc --noEmit --incremental false` | Same four existing Performance Framework errors; no Goal-module errors |
| `npm.cmd run lint` | Passed; same three existing Performance Framework unused-import warnings |
| `npm.cmd run test:alignment:browser` | Passed against actual Next/React routes in headless Chrome |
| Existing UI 05 and UI 06 browser suites | Both passed, including earlier UI 01–06 integration paths |
| `npm.cmd run build` | Blocked by existing missing `getTemplateDepartments` export in Performance Framework, browser/SSR traces |

The UI 07 browser run checks actual/skipped parent links, the six shared Goals,
stable pre-filter scope counts, combined filters, three context ancestors for the
authentication search, individual/all expansion, Enter-operated controls, field
labels, UI 06 navigation, UI 05 standalone/multiple-root creation, UI 03 empty Plan
visibility, closed/archived Plan selection, identity reset, role guards and logout.
There is no document overflow at 1600/1440/768/390/320 px. The three browser suites
record zero live Goal/organization API requests and zero unhandled browser
exceptions. Injected-adapter tests cover unavailable/invalid links, invalid data,
permission failures, unavailable progress, delayed responses, failed reads,
same-adapter Plan races and missing parent confidentiality. These unusual data
states do not require production fixture controls.

Run `npm.cmd run test:alignment` for the 30 application tests. Start the existing
dev server before `npm.cmd run test:alignment:browser`. `UI07_BASE_URL` defaults
to `http://localhost:3000`; `UI07_BROWSER` can select an installed Chromium browser.
The original reference sources/tests were copied from the supplied Downloads
package into ignored `build/ui07-reference/`. The combined application report is
`build/ui07-application-tests.txt`; screenshots are in `build/ui07-browser/`.
The two pre-existing untracked tests referring to missing
`lib/goal-alignment-tree.ts` and `components/goals/key-results-data.ts` remain
untouched and are not included in the approved passing regression command.

Future API integration remains deferred. The proposed read contract is GET
`/api/goals/alignment?planId=...` with a complete authorized Plan snapshot. Before
connecting it, reconcile the actual mount, envelope/error codes, trusted
actor/Employee/organization scope, sanitized parent projections, authorized Plan
ordering, legacy aggregation/progress availability, and the 2,000-Goal boundary
or an approved complete subtree contract. The component performs no reparenting,
creation, approval, check-in, verification, aggregation configuration or other
writes. Backend files, global authentication/RBAC, shared organizational schemas
and unrelated modules are unchanged. Work stops after UI 07; UI 08 is deferred.

## Goal Details and Key Result definitions (UI 06)

UI 04's **View Goal Details** action now opens `/hr/goals/objectives/:id` or
`/employee/goals/objectives/:id` under the existing role-specific shell and guard.
UI 05's saved receipt offers **View Goal Details** and validates an authorized
detail read before navigation. A failed navigation retries only that read, never
creation. Both entry paths use the same reusable `GoalDetails` and
`KeyResultForm` components. Add and Edit are form states of the detail workspace.
No sidebar item, identity selector, active-Goal toggle or reset control was added.

The detail view shows description, scope, accountable owner, Plan/title/status,
independent lifecycle and approval, parent alignment or standalone justification,
aggregation mode, business version, and separate reported/verified progress.
Only an authorized parent projection may provide its link/title. Missing and
inaccessible Goals share a non-disclosing unavailable state. Authentication,
permission, loading and read errors have explicit states. Failed refreshes hide
previously loaded details while retaining any successful-save notice.

`prototypePlanStore.detailAdapterForContext(session)` implements the supplied
`DetailAdapter.get/add/edit` boundary against the existing collection. It captures
the store generation and authenticated context, rejecting old reads and writes.
Details remount on Goal or identity changes; obsolete read responses and late
mutation callbacks cannot update or navigate another user's workspace. The store
is still temporary browser memory: full reload and identity changes reset it.
There are no live API calls, persistence changes or fictional-data error fallbacks.

UI 05 drafts have an empty internal KR collection with confirmed absence of
history, retaining their version-one creation receipt. The existing `individual`
prototype Goal has explicit read-only version-four detail data matching UI 06D.
Other existing records retain unknown detail metadata rather than invented
versions or editable capabilities. The six shared Goal IDs/population and their
existing Goal-level progress remain unchanged. No standalone reference fixture
or demonstration store is imported into runtime components.

Writes allowlist exactly `title`, `type`, `baseline`, `target`, `unit`,
`evidenceRequired` and `expectedVersion`. The proposed limits are trimmed title
1–160, trimmed unit 1–40, finite JSON numeric measurements within ±1e12, boolean
evidence policy, and a positive safe business version. Increase requires target
above baseline; decrease requires target below baseline. Milestone fixes baseline
0, target 1 and unit `completion`. Evidence defaults to false. The form's example
percentage is illustrative; actuals and calculated progress are never submitted.
New definitions have unavailable actuals and verified progress, with reported
progress zero. Saving a definition does not record an achievement.

Both the view and adapter require an eligible draft Goal, draft/active Plan,
approval `not_submitted|changes_requested|rejected`, `own_key_results`, a valid
incrementable version and an explicit capability. Any historical check-in,
including rejected/corrected history, locks all definitions in an inconsistent
draft; unknown history also locks them. Invalid legacy definitions remain
read-only. Pending/approved submissions and active/completed/cancelled Goals
cannot be edited. Definitions and the Goal version update synchronously in one
prototype mutation, then publish the shared revision. Stale expected versions
and failed validation leave all records/version unchanged.

A synchronous submission lock prevents duplicate writes. Confirmed validation
errors preserve inputs for a later explicit attempt. Stale/locked state requires
reload. Unknown outcomes and malformed receipts freeze resubmission and offer a
read-only reload. Saved receipts remain distinct from subsequent refresh errors.
Cancellation, sidebar departures and page unload protect unsaved changes.
Browser Back/Forward uses the Navigation API before Next restores cached routes;
browsers without that API use a temporary same-route history entry to keep the
form mounted during discard confirmation. Effect setup accommodates React Strict
Mode. This fallback was also exercised in Chrome with the Navigation API disabled.

The supplied ObjectiveRow/enums are compatible with UI 04. `planStatus` also
accepts null for unavailable Plans; an unknown status cannot enable writes.
Proposed future paths remain GET `/api/goals/objectives/:goalId`, POST
`/api/goals/objectives/:goalId/key-results` and PATCH
`/api/goals/objectives/:goalId/key-results/:krId`, with authorized GoalDetail
receipts. The existing legacy API has different routes/fields/envelopes and lacks
these approval, verification, history and capability semantics; its services are
not repurposed. Future integration needs confirmed field mappings, authenticated
Employee/organization context, all-history projections, error semantics and a
transaction/concurrency guard coordinating all relevant writers. No check-in,
verification, approval, activation, deletion, material revision or aggregation
configuration workflow is introduced. UI 07 remains deferred.

UI 06 changed files:

```text
Created
  app/hr/goals/objectives/[id]/page.tsx
  app/employee/goals/objectives/[id]/page.tsx
  components/goals/goal-details.tsx
  components/goals/goal-details-preview.tsx
  components/goals/goal-details.module.css
  components/goals/key-result-form.tsx
  components/goals/key-results.types.ts
  components/goals/key-result-validation.ts
  tests/goals-details.test.mjs
  tests/goals-details.browser.mjs
Modified
  components/goals/prototype-plans.ts
  components/goals/prototype-objectives.ts
  components/goals/prototype-goal-eligibility.ts
  components/goals/objectives.tsx
  components/goals/objectives-preview.tsx
  components/goals/employee-objectives-preview.tsx
  components/goals/create-objective-preview.tsx
  components/goals/create-objective-form.tsx
  components/goals/sidebar-menu.tsx
  tests/goals-objectives.test.mjs
  tests/goals-create-objective.test.mjs
  tests/goals-create-objective.browser.mjs
  tsconfig.goals.json
  package.json
  docs/goals-and-okrs.md
```

Actual UI 06 verification:

| Check | Result |
| --- | --- |
| Supplied strict utility compilation and original tests | Passed; 17/17 |
| `npm.cmd run test:details` | 31/31 passed |
| UI 01 / UI 02 / UI 03 / UI 04 / UI 05 tests | 12/12, 19/19, 17/17, 17/17, 24/24 passed |
| Legacy Goals utilities/services + organization regressions | 10/10 + 8/8 passed |
| Combined application suite | 138/138 passed |
| `npm.cmd run typecheck:goals` | Passed with installed React/Next types, including both detail routes |
| `npm.cmd run lint` | Passed; three existing Performance Framework unused-import warnings |
| `npm.cmd run test:details:browser` | Passed in headless Chrome against actual Next/React routes |
| Same browser suite with `UI06_LEGACY_HISTORY=1` | Passed with Navigation API disabled |
| `npm.cmd run test:create-objective:browser` | Passed, including UI 01–05 regression paths |
| Full-project TypeScript check | Four existing Performance Framework errors: missing `getTemplateDepartments` and incomplete `tech_lead` scoring mappings |
| Production build | Blocked by existing missing `getTemplateDepartments` export in browser/SSR traces |
| Two pre-existing untracked tests | Both fail on missing pre-existing source files; preserved unchanged |

Browser checks cover creation-to-details and summary-to-details, empty drafts,
add/edit and all three measurement types, wrong target directions, evidence
configuration, duplicate clicks, business version changes, active read-only Goals,
unavailable values, hidden parents, unavailable URL/retry, identity resets,
employee proposal details, role guards and logout. Labels, keyboard focus and
Cancel/sidebar/Back discard handling pass. There is no document overflow at
1600/1440/768/390/320 px, and the runs record zero live Goal/organization API
requests and zero unhandled browser exceptions. Injected-adapter component tests
cover confirmed/uncertain errors, stale versions, historical/unknown locks,
obsolete reads, late writes and saved-then-refresh-failed outcomes.

Start `npm.cmd run dev` before browser tests. `UI06_BASE_URL` defaults to
`http://localhost:3000`; `UI06_BROWSER` selects an installed Chrome/Edge executable.
Reference test artifacts are in ignored `build/ui06-reference/`, browser screenshots
in `build/ui06-browser/`, and the combined test report in
`build/ui06-application-tests.txt`. Existing untracked
`tests/goal-alignment-tree.test.mjs` and `tests/goals-key-results-preview.test.mjs`
reference absent `lib/goal-alignment-tree.ts` and
`components/goals/key-results-data.ts`; they are not included in the passing
approved regression command and their separate failures are recorded in
`build/ui06-pre-existing-untracked-tests.txt`.

## Overview preview (UI 01A)

Open `/hr/goals/overview` from the expandable **Goal & OKR** sidebar. The existing
`/hr/goals` workspace and its API integration remain available as **Goals workspace**.
Both routes inherit the existing HR shell and authentication guard.

The overview is explicitly labelled **Design preview · sample data**.
`components/goals/overview-preview.tsx` imports the fictional overview adapter in
`overview.fixture.ts`. It makes no overview API calls, writes no records, and never
uses sample data as an error fallback. The fixture's “My active goals” value belongs
to its fictional population, not to the signed-in HR user.

The dashboard includes plan selection, multiple active plans, authorized-population
summary cards, a bounded objective preview, owner/scope, separate lifecycle and
approval labels, reported/verified progress, and an Action Center. Narrow screens
render objective rows as cards. Unknown progress/counts display **Unavailable**;
zero remains zero. The verified average uses the supplied summary and discloses
its denominator; it is not calculated from the preview rows or used as a rating.

`overview.tsx` takes a stable `OverviewLoad(planId, signal)` callback. It cancels
obsolete requests, rejects mismatched plan contexts, clears old selection content,
and handles loading, errors/retry and empty populations. The `destinations` prop
declares mounted action routes; links require both a destination and the relevant
capability, including per-record detail permissions. UI 02 supplies plan-detail
destinations; objective and decision destinations remain unavailable. Future
workflow entries in the sidebar are disabled text, not links to absent pages.

The proposed projection lives in `components/goals/overview.types.ts`, separate
from existing backend API types. Compared with the supplied proposal,
`visibleObjectives` and `myActiveGoals` also accept `null` so unsupported statistics
are not fabricated. Confirm this availability refinement, the endpoint, envelope,
field names and backend authorization before replacing the preview adapter. The
current API's `progress` must not be relabelled as verified progress. No backend,
new roles, approval/verification workflows or live overview integration are included.

Run `npm.cmd run test:overview` for the overview utility, adapter, React rendering,
request cancellation, retry, selection, availability, capability and navigation checks.

## Goal Plans preview (UI 02A / UI 02B)

Open `/hr/goals/plans` from **Goal & OKR → Goal Plans**, or open an authorized
plan from Overview. Details use `/hr/goals/plans/:id`; the sidebar remains selected
on direct detail URLs. Both pages reuse the existing HR layout and route guard.

`components/goals/plans-preview.tsx` explicitly injects the stable list/detail
`prototypePlansAdapter` from `prototype-plans.ts`. The shared catalogue starts with
the five supplied fictional plans and accepts UI 03 drafts in browser memory. Returned data is independently cloned or
projected, so editing a returned object cannot change another screen. There is no
API request, localStorage write, demo identity control or error fallback.

The list shows total/active/draft/closed/archived counts across the full preview
population before filtering or pagination. Search is a literal case-insensitive
substring of title/description, limited to 120 characters and debounced by 200 ms.
Status and search changes reset the page. The default page size is six; URL query
state supports `search`, `status`, `page` and `limit` (1–100) and survives detail/back
navigation and browser refresh. Invalid URL filters normalize to safe defaults.
Pages outside the result set offer First page without claiming they contain data.

Details show approval policy, grace days, authorized visible objective count,
business version and the current read-only lifecycle step. Zero and false remain
distinct from null; null displays **Unavailable**. A configured exemption is
explicitly policy restricted. Missing, inaccessible and mismatched detail responses
share a non-disclosing error with retry and back navigation. Dates are validated
as date-only values and formatted in UTC; lifecycle is never inferred from dates.

Creation needs both `access.createPlan` and a working `onCreate` callback. UI 03 now
supplies that callback and enables **+ Create Goal Plan**. The disabled placeholder
remains available to hosts that omit a creation destination. Unauthorized users do
not see the button. UI 02 still has no edit, activate, close or archive actions.

Integration differences from the supplied reference:

- Banking Application Delivery retains UI 01's `demo-plan` ID instead of `demo-1`.
  Other IDs and plan policies follow the supplied UI 02 fixture.
- Overview uses the shared five-plan catalogue. UI 04 reconciles objective counts
  to the six actual shared prototype records, replacing the earlier aggregate-only
  count of 15. Banking has six objectives; the other seed plans and newly created
  drafts have zero. Verified values and the supplied prototype mean retain a
  denominator of six. Selecting an empty plan reports zero objectives.
- CSS Modules scope the design. List query props and query-change callbacks preserve
  route state; the supplied `PlansAdapter` list/detail method signatures are unchanged.
- Live API integration remains deferred. The legacy API uses `_id`/`name` and
  `/goal-plans`; the proposed read projection uses `id`/`title`, policy fields and
  summary envelopes. No legacy schema, endpoint or policy values are silently mapped.

Run `npm.cmd run test:plans` for utility, adapter, React rendering, pagination,
availability, capability, retry, cancellation, navigation and shared-catalogue checks.

UI 02 changed files (earlier UI 01 work is preserved):

```text
Created
  app/hr/goals/plans/page.tsx
  app/hr/goals/plans/[id]/page.tsx
  components/goals/plans.tsx
  components/goals/plan-detail.tsx
  components/goals/plans-preview.tsx
  components/goals/plans.types.ts
  components/goals/plans-utils.ts
  components/goals/plans.module.css
  components/goals/prototype-plans.ts
  tests/goals-plans.test.mjs
Modified
  components/goals/sidebar-menu.tsx
  components/goals/overview.fixture.ts
  components/goals/overview-preview.tsx
  components/goals/overview.tsx
  tests/goals-overview.test.mjs
  package.json
  docs/goals-and-okrs.md
```

UI 02 validation: Plans 18/18, supplied reference tests 5/5, Overview 11/11,
existing Goals 10/10 and Organization 8/8 passed. The supplied utility sources and
adapted application utilities both passed strict TypeScript compilation. ESLint
passed with the same three existing Performance Framework unused-import warnings.
The full typecheck still has four pre-existing Performance Framework errors:
missing `getTemplateDepartments` and incomplete `tech_lead` scoring mappings.
The production build fails on that same missing export (browser and SSR traces).
Those unrelated modules were not changed.

Browser checks passed for list search/status/clear, summary stability, pagination,
detail/back state preservation, direct missing URLs, retry, out-of-range page
recovery, the mobile drawer, UI 01 plan links and the inherited authentication guard.
List and detail pages had no horizontal page overflow at 1440, 768, 390 or 320 px.
Keyboard checks passed: typed search retains focus, Tab exposes the focus ring,
and Enter selects a status and opens plan details.

## Create Goal Plan prototype (UI 03)

**+ Create Goal Plan** now opens `/hr/goals/plans/create`. The static create route
takes precedence over the existing `[id]` detail route and keeps Goal Plans selected
in the sidebar. The page inherits the existing HR shell and authentication guard,
checks the prototype create capability and injects the explicit
`prototypeCreatePlanAdapter`. The adapter independently checks the same capability.

The form accepts a name, optional description, date-only start/end dates and grace
days (default zero). Independent approval is fixed as required. Validation accepts
equal dates and overlapping periods, rejects invalid calendar dates/year zero and
requires a whole-number grace period. The prototype uses the supplied 120-character
name, 2000-character description and 0–365-day limits. The retained backend allows
200-character `name` values and does not yet expose the same approval/grace policy
fields. These are documented prototype conventions, not a claim of live API parity.

`toInput` trims strings and allowlists exactly `title`, `description`, `startDate`,
`endDate`, `approvalRequired: true` and `graceDays`. It never serializes identity,
organization, status, version or computed progress. The prototype store generates
the ID and the draft/zero-objective/version-one metadata. No Goal, Key Result,
Review Cycle, approval request or lifecycle mutation is created automatically.

UI 01, UI 02 and UI 03 use the single `prototypePlanStore` instance. Its list/detail
and create adapters share the same records. A revision subscription refreshes the
mounted list and Overview without losing their filters/selection. The exported
store factory exists for isolated tests. Records stay in browser page memory across
in-app navigation; a full reload resets the store to its five seed plans. No backend,
localStorage or sessionStorage persistence is added. All creation and list pages
explicitly describe that limitation; failures never select a demo fallback.

Field errors have associated labels/descriptions and the first invalid field gains
focus on submit. Cancel confirms dirty input; a scoped link guard also confirms
sidebar departures, and a `beforeunload` listener requests the browser's standard
full-page departure warning. Guards are removed on cleanup or confirmed success.
Browser Back within the client router is not intercepted by those link/unload guards.

A synchronous ref lock prevents duplicate create calls before React rerenders.
Fields and cancellation are disabled while saving. Only a typed `CreatePlanError`
that guarantees no write leaves the form editable for another explicit attempt.
Unexpected responses, network/unknown errors and post-write failures instead lock
resubmission and offer **Check Goal Plans**. They are never retried automatically.

A matching draft receipt produces a separate success screen. **Back to Goal Plans**
refreshes list reads and opens the draft page containing the new record, even when
the original filters excluded drafts. If the refresh/navigation callback fails,
the saved receipt stays visible and its next attempt only reopens/refreshes the
list; it never calls create again. This does not implement server-side idempotency
or promise exactly-once backend writes. Live API integration remains deferred.

UI 03 changed files:

```text
Created
  app/hr/goals/plans/create/page.tsx
  components/goals/create-plan-form.tsx
  components/goals/create-plan-preview.tsx
  components/goals/create-plan.types.ts
  components/goals/create-plan-validation.ts
  components/goals/create-plan.module.css
  components/goals/use-prototype-plans.ts
  tests/goals-create-plan.test.mjs
Modified
  components/goals/prototype-plans.ts
  components/goals/plans-preview.tsx
  components/goals/plans.tsx
  components/goals/overview-preview.tsx
  components/goals/overview.tsx
  tests/goals-plans.test.mjs
  tests/goals-overview.test.mjs
  package.json
  docs/goals-and-okrs.md
```

Run `npm.cmd run test:create-plan`. UI 03 validation results:

| Check | Actual result |
| --- | --- |
| Creation tests | 16/16 passed |
| Supplied reference tests | 7/7 passed; strict reference compilation passed |
| Adapted utility compilation | Strict TypeScript passed |
| Plans regression tests | 19/19 passed |
| Overview regression tests | 12/12 passed |
| Existing Goals tests | 10/10 passed |
| Organization tests | 8/8 passed |
| ESLint | Passed; same three existing Performance Framework warnings |
| Full typecheck | Four existing Performance Framework errors; no new diagnostics |
| Production build | Blocked by existing missing `getTemplateDepartments` export |

Browser checks passed for the enabled Create entry, field validation/focus, numeric
limits, equal/overlapping dates, cancel/sidebar discard confirmation, rapid duplicate
submission, the saved receipt, refreshed counts, zero-objective draft details and
UI 01's shared plan selector. A full reload reset the new plan and an unauthenticated
create URL redirected to login. Enter/Tab and visible focus rings passed. The form
fit at 1440, 768, 390 and 320 px, with input/textarea bounds checked at phone widths.
There were no live Goal API requests or unhandled browser exceptions in that flow.

## Objectives workspace (UI 04)

Open `/hr/goals/objectives` from the single **Objectives** sidebar entry. UI 04A
and UI 04B are the list and expanded-summary states of this page, not separate
routes. The existing HR shell, theme and route guard remain in use. The legacy
`/hr/goals` workspace is preserved.

The page has complete-population total/active/draft/completed/cancelled counts,
literal case-insensitive title/authorized-owner search, independently authorized
Plan options, four scopes and separate lifecycle/approval filters. Approval
**Unavailable** matches null, independently of **Not submitted**. Five rows appear
per page by default, ordered by title then ID. Filter changes reset page and
expansion; page changes, refreshes and new response snapshots clear expanded
summaries. A shrinking result set returns to a valid page. Filter state is local to
the workspace and resets with its session identity.

Reported progress is blue and verified progress is teal. Their supplied finite
0–100 values are formatted only for display. Null/invalid values show
**Unavailable** without a bar; zero remains a real 0% bar. There is no new progress
calculation, child aggregation, verification inference or lifecycle inference.
Summary cards use the complete authorized prototype dataset before every filter;
the result heading uses the separate filtered total before pagination. Loading and
failed reads never manufacture zero counts. Errors expose safe retry text without
falling back to records. Obsolete requests and debounce timers are cancelled.

Each row shows the required Plan, scope, accountable owner, lifecycle, independent
approval and both progress values. The keyboard-operated summary button has an
expanded state and matching controls ID. The summary contains description and
read-only metadata. The table scrolls inside a labelled, keyboard-focusable region
on narrow screens; the document itself does not overflow horizontally.

`objectives-preview.tsx` explicitly injects the shared store's stable
`ObjectivesAdapter`. It does not import the supplied standalone
`objectives.fixture.ts`. The six existing UI 01 records, with stable IDs and Plan
IDs, now live in `prototype-objectives.ts` and are read by both workspaces through
`prototypePlanStore`. UI 02 counts derive from those same records; the previous
aggregate-only counts for unrepresented objectives are no longer used. A UI 03
draft appears in the Plan selector with zero objectives and does not change the
global objective population. Prototype state remains temporary browser memory.

`use-goals-session.ts` is a Goal-module boundary using existing auth readers and
auth/storage events. It captures no token in an adapter closure. An auth change
clears shared drafts before publishing the new session, increments the read
generation and remounts the affected Overview/list/create/Objectives workspaces.
Pending old-session reads reject, filters and expanded rows clear, and missing or
non-HR context fails closed using existing dashboard/login routing. Module-lifetime
observation also handles logout while outside Goal routes; unrelated storage keys
are ignored. Global authentication, RBAC and organizational schemas were not edited.

Create Objective/Propose Goal require their respective capabilities. Authorized
actions remain disabled with UI 05 hints because the app supplies no creation
destinations. Full Goal Details additionally requires per-record permission and a
UI 06 destination. No such destination is supplied. UI 04 adds no Goal creation,
editing, approval, check-in, verification or lifecycle mutation.

TypeScript reuses UI 01's compatible scope/lifecycle/approval enums. Objective DTO
field names and `ObjectivesAdapter.list(query, signal)` follow the supplied read
contract. The host supplies controlled query props and a stable query callback;
CSS uses a module. Plan and owner labels, approval and progress retain their null
semantics. Client filtering is not an authorization implementation: the prototype
source is an explicit, complete configured sample population. Live integration
still requires agreed backend authorization, envelope, endpoint and field mapping.
The retained legacy API's `level`/single `progress` fields are not silently mapped
to department support, independent approval or verified progress. UI 05–06 and
later workflows remain deferred.

UI 04 changed files:

```text
Created
  app/hr/goals/objectives/page.tsx
  components/goals/objectives.tsx
  components/goals/objectives-preview.tsx
  components/goals/objectives.types.ts
  components/goals/objectives-utils.ts
  components/goals/objectives.module.css
  components/goals/prototype-objectives.ts
  components/goals/use-goals-session.ts
  tests/goals-objectives.test.mjs
Modified
  components/goals/prototype-plans.ts
  components/goals/use-prototype-plans.ts
  components/goals/overview.fixture.ts
  components/goals/overview-preview.tsx
  components/goals/plans-preview.tsx
  components/goals/create-plan-preview.tsx
  components/goals/sidebar-menu.tsx
  tests/goals-overview.test.mjs
  tests/goals-plans.test.mjs
  tests/goals-create-plan.test.mjs
  package.json
  docs/goals-and-okrs.md
```

UI 04 actual verification:

| Check | Result |
| --- | --- |
| `npm.cmd run test:objectives` | 16/16 passed |
| Supplied reference utility tests | 6/6 passed; strict reference compilation passed |
| Adapted utility compilation | Strict TypeScript passed |
| Goal-module React/TSX typecheck | Passed in a focused project extending the existing tsconfig |
| Plans / Overview / Create Plan | 19/19, 12/12, 17/17 passed |
| Existing Goals / Organization | 10/10, 8/8 passed |
| Combined application test run | 82/82 passed |
| `npm.cmd run lint` | Passed; same three existing Performance Framework warnings |
| Full project typecheck | Four existing Performance Framework errors; no Goal-module diagnostics |
| `npm.cmd run build` | Blocked by existing missing `getTemplateDepartments` export |

Browser checks passed for all filters/search/clear, pagination, zero progress,
Enter-operated expansion, capability placeholders and contained keyboard table
scrolling. No document overflow occurred at 1600, 1440, 768, 390 or 320 px. UI 03
creation still worked and exposed the new empty Plan in Objectives. Switching
users removed that draft, cleared search/expansion and refetched; Overview showed
six of six objectives, and logout redirected to login. No live Goal API requests or
unhandled browser exceptions occurred in the verified flow. Error/retry, stale
reads, page shrink and nullable values were exercised by injected-adapter React
tests. Unrelated modules and the two pre-existing untracked tests were preserved.

## Create Objective and employee proposals (UI 05)

UI 05 uses one `CreateObjectiveForm` for assignment and self-proposal. Open
`/hr/goals/objectives`, then **Create Objective**. Employees use **Propose an
Objective** in their existing dashboard's Quick actions, opening
`/employee/goals/propose`. The existing employee guard protects this entry;
employees are not sent into HR routes. No sidebar item or identity-switching
control was added. My Goals remains deferred to UI 08.

The receipt opens the reused UI 04 Objectives list: `/hr/goals/objectives` for HR,
or `/employee/goals/objectives` for employees. The latter returns only the current
prototype Employee's records and counts. Search/page parameters locate the new
record even when its title sorts beyond the first page. Next's current search
parameters, rather than the pre-transition browser URL, initialize the list.

The form includes title (160 characters), optional description (2000), eligible
Plan, scope, Department or Team, accountable Employee, parent alignment, standalone
justification (1000), and read-only initial settings. Organization Goals are roots;
Department accepts Organization parents; Team accepts Organization or Department;
Individual accepts Organization, Department or Team. Lower scopes need a parent
or a justified standalone reason. Parent selection does not configure progress
aggregation. The screenshots guide the form's white cards, alignment preview and
two-column desktop layout. Narrow layouts stack the cards. The HR white sidebar
and the existing employee shell are preserved as approved.

`prototypePlanStore.objectiveCreateAdapter` implements the supplied
`options(query, signal)` / `create(input)` interface. It reads the same Plan and
Goal collections used by UI 01–04, revalidates every write, and appends one Goal
before publishing a store revision. UI 04 lists/counts, UI 02 authorized Plan
counts, and UI 01 visible-objective statistics observe that revision. A new
unverified draft does not enter the supplied verified-progress sample or change
its existing mean. No standalone fixture is imported as runtime data or an error
fallback. A UI 03 Plan becomes eligible while draft/active; closed/archived Plans
cannot receive new Goals. Prototype creation permission uses Plan status, not
check-in grace days or an assumed date-window rule.

`prototype-goal-eligibility.ts` defines explicit sample Employees, Engineering,
Backend Engineering and their memberships inside this Goal prototype. The stable
six seed Goals now have explicit owner/unit/parent metadata; owner names are not
used to infer identity or relationships. Parent options require the same Plan,
draft/active lifecycle, visibility, a broader scope, matching unit membership and
a valid complete ancestry. Missing ancestry, invalid units, unknown owners and
cycles fail closed.

As approved, the authenticated account maps to a **synthetic, session-local
Employee** (`prototype-self`) with its account email as the label and explicit
sample Engineering/Backend memberships. This is not a production Employee lookup,
and the account ID is never treated as an Employee ID. Employee mode permits only
self-proposal; assignment and Plan creation remain HR-only. Proposal scope is
Individual and ownership is read-only. Its creation payload omits `ownerId`,
`departmentId` and `teamId`; the prototype adapter derives ownership from its
current context. Production mapping and eligibility must later come from trusted
backend context.

Goal-module session observation uses existing auth readers/events without
altering global authentication or RBAC. It now recognizes HR and employee
contexts, while each host still requires its own role. Identity changes clear
the entire transient collection before remounting the form/list; old option reads
reject. Mode is also part of the form's React key. Records do not persist across
reloads or identities, including switching between HR and employee accounts.

Every created record starts `draft`, `not_submitted`, `own_key_results`, version
1, reported progress 0 and verified progress null. No Key Results, approval
submission, activation, check-ins, verification, parent contribution or live API
integration are created. The `CreatedObjective` extension reuses the existing
UI 04 DTO and enums. The candidate `/api/goals/objectives` contract is retained at
the adapter boundary; it is not silently mapped onto the retained legacy
`/goals` API with different field names/envelopes and incomplete department,
approval and verified-progress semantics. Production authorization, transactions,
concurrency guards and creation-date policy remain backend integration work.

Plan/scope/unit/owner changes clear dependent selections and alignment. Option
requests are aborted and stale results/errors ignored, including adapter and
shared-revision changes. Loading, errors, explicit read retry, empty options and
unavailable selected values cannot enable submission. A ref lock prevents
duplicate submission before React renders. Confirmed no-write rejection preserves
input and refreshes choices; another write requires an explicit user action.
Uncertain outcomes and malformed receipts block further writes and offer list
inspection. Recorded success remains separate from subsequent list refresh or
navigation; retrying the latter does not call create again. Dirty Cancel, link
navigation and page unload have discard protection. As with UI 03, browser Back
inside the client router is not intercepted.

UI 05 changed files (earlier uncommitted UI 01–04 work is preserved):

```text
Created
  app/hr/goals/objectives/create/page.tsx
  app/employee/goals/propose/page.tsx
  app/employee/goals/objectives/page.tsx
  components/goals/create-objective-form.tsx
  components/goals/create-objective-preview.tsx
  components/goals/create-objective.types.ts
  components/goals/create-objective-validation.ts
  components/goals/create-objective.module.css
  components/goals/prototype-goal-eligibility.ts
  components/goals/employee-objectives-preview.tsx
  components/goals/employee-proposal-entry.tsx
  tests/goals-create-objective.test.mjs
  tests/goals-create-objective.browser.mjs
  tsconfig.goals.json
Modified
  app/employee/dashboard/page.tsx
  components/goals/prototype-plans.ts
  components/goals/prototype-objectives.ts
  components/goals/use-goals-session.ts
  components/goals/objectives-preview.tsx
  components/goals/objectives.tsx
  tests/goals-objectives.test.mjs
  package.json
  docs/goals-and-okrs.md
```

Actual UI 05 verification:

| Check | Result |
| --- | --- |
| Supplied strict utility compilation | Passed; original source read from supplied Downloads package |
| Supplied `create-objective.test.cjs` | 12/12 passed |
| `npm.cmd run test:create-objective` | 24/24 passed |
| UI 01 / UI 02 / UI 03 / UI 04 regressions | 12/12, 19/19, 17/17, 16/16 passed |
| Legacy Goals utilities/services + organization regressions | 10/10 + 8/8 passed |
| Combined application test command | 106/106 passed |
| `npm.cmd run typecheck:goals` | Passed with actual installed React types and all Goal TS/TSX hosts |
| ESLint on changed implementation/test files | Passed with no warnings |
| Full-project `tsc --noEmit --incremental false` | Same four existing Performance Framework errors; no Goal diagnostics |
| `npm.cmd run build` | Blocked by existing missing `getTemplateDepartments` export in Performance Framework |
| `npm.cmd run test:create-objective:browser` | Passed against the actual running Next/React application in headless Chrome |

The combined test command is:

```text
node --test tests/goals-overview.test.mjs tests/goals-plans.test.mjs tests/goals-create-plan.test.mjs tests/goals-objectives.test.mjs tests/goals-create-objective.test.mjs tests/goals.test.mjs tests/goals-service.test.mjs tests/organization-hierarchy.test.mjs tests/organization-response.test.mjs
```

Browser checks cover HR assignment, employee dashboard entry and locked proposal,
all four scopes, parent options, dependency resets, standalone justification,
draft receipts, the new row and UI 01/02 counts, UI 03 Plan creation and subsequent
eligibility, UI 04 search/filter/count stability and pagination, keyboard summary
expansion, associated field labels, discard rejection, identity isolation, logout
and route guards. No document overflow occurred at 1600, 1440, 768, 390 or 320 px.
The run recorded zero unhandled browser exceptions and zero live Goal or
organization API requests. Error/retry, stale requests, rejection, duplicate
submission, uncertain writes and post-success navigation failure are exercised
with injected adapters in component tests.

Browser automation uses an installed Chrome/Edge through its DevTools protocol
without adding dependencies or a production testing hook. Start the existing dev
server before running the browser script. `UI05_BASE_URL` defaults to
`http://localhost:3000`; `UI05_BROWSER` can select the executable. Screenshots are
in ignored `build/ui05-browser/`; reference compilation/test outputs are in
ignored `build/ui05-reference/`. The user's existing dev server was reused and
left running. UI 06 and later stages were not implemented.

## Existing Goals workspace

Open `/hr/goals` from the HR sidebar. The existing HR route guard protects the workspace.

The HR workspace now uses `services/goals.service.ts` and the shared Axios client in `lib/api.ts`. Set `NEXT_PUBLIC_API_URL` to the backend root, normally `http://localhost:5000/api`. Every request carries the existing session's Bearer token. Backend authorization and validation errors remain visible, with unsaved form input preserved.

Create a dated goal plan, then create draft objectives in it. Owners are selected by employee ID from employees with active accounts; team objectives additionally select an active team. The backend checks company access and owner/team membership. Individual goals derive their team from their owner. Plan, scope, owner and team links are immutable after creation; goal dates come from the plan.

Add increasing, decreasing or milestone key results to a saved objective. The initial measurement equals the baseline. Activate the plan and objective before recording check-ins. Check-ins save an absolute measurement and optional note; their paginated history is available from each key result. After the first check-in, the metric definition is locked, while title and unit remain editable. The UI renders the backend's progress and overdue values rather than recalculating them using the old draft rules.

Complete an active objective only when all results reach their targets. Cancel an objective instead of deleting it; the API has no deletion endpoints and preserves history. HR can reopen completed/cancelled objectives while the plan is active. Closing a plan freezes objectives/check-ins and cannot be undone. Closed plans can be archived. Status changes require confirmation in a separate form.

The service follows the existing backend contract in `../360-performance-platform-backend/docs/goals-api.md`:

| Operation | Endpoint |
| --- | --- |
| List/create plans | `GET/POST /goal-plans` |
| Change plan status | `PATCH /goal-plans/:id` |
| List/create objectives | `GET/POST /goals` |
| Edit objective or change status | `PATCH /goals/:id` |
| Add key result | `POST /goals/:id/key-results` |
| Edit key result definition | `PATCH /key-results/:id` |
| Record/list progress history | `POST/GET /key-results/:id/check-ins` |
| Employee and team options | `GET /employees`, `GET /teams` |

Lists use the backend's named resource arrays and `pagination` object; writes use `plan`, `goal`, or `keyResult` wrappers. Objective filters (`planId`, `level`, `status`) and pagination are server-side. The backend does not support text search; the UI explicitly labels search as applying to the current page. Plans and active teams load all option pages.

Legacy drafts remain untouched under `performance-goals-drafts:v1:<user-id>` in localStorage. They are not displayed as server goals or automatically uploaded: owner names, dates and archived status cannot be safely mapped to employee IDs, goal plans and the backend lifecycle. `goals-draft.service.ts`, the old editor, and draft domain helpers remain for compatibility with that data. The active HR workspace no longer reads or writes browser drafts.

Scope is the HR workspace. Employee goal pages remain placeholders. The UI does not yet expose parent-goal cascading or plan metadata editing, though the backend supports those operations. Goal plans are separate from review cycles; goals do not feed framework scoring.

The backend requires a configured organization, activated owner accounts and transaction-capable MongoDB (Atlas or a replica set) for transactional goal writes. Match the backend's `FRONTEND_URL` to the frontend origin for CORS.

## Manual verification

1. Start the backend and frontend; sign in as HR and open `/hr/goals`.
2. Create a dated plan, create an objective with an active employee owner, and add two results: increasing 0→100 and decreasing 8→4.
3. Activate the plan, then the objective. Record check-ins of 50 and 6; overall progress should be 50%. Refresh and confirm persistence and history.
4. Edit titles/units; confirm metric fields are locked after check-in. Try completing unfinished results and confirm the server error preserves the confirmation form.
5. Check in at the targets, complete the objective, reopen it, then cancel it. Confirm history remains available. Close the plan and confirm editing/check-in actions disappear.
6. Verify plan/scope/status filters, page navigation, page-local search, empty states, failed-request retries and narrow layouts. Stop the backend during a save and confirm the form remains open without duplicate records being submitted automatically.
7. Verify an old localStorage draft is unchanged after all server operations. Do not use live company records for destructive lifecycle checks.

Automated frontend checks: `npm.cmd run test:goals`. Service tests use mocked Axios responses and cover authentication, endpoint contracts, server filters, pagination, option loading, lifecycle requests, check-ins and error propagation. Draft-domain tests remain for legacy data. Backend tests: `node --test ../360-performance-platform-backend/test/goals.test.js` (mocked database/transactions and local HTTP routes).

Live authenticated browser/database persistence must still be verified with a running backend. Automated service tests are not proof of a live MongoDB connection.

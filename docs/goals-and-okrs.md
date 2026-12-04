# Goals & OKRs — backend integration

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

# Changelog

## [0.58.1] - 2026-12-31

### Changed

- During setup, open the account menu to see your full email address or sign out, even on a small screen.
- Suggested names for weekly schedules now use the weekday in your language.

### Fixed

- For domains using Cloudflare DNS, manual verification now checks Cloudflare’s nameservers if a lookup misses a new TXT record.
- Schedule cost reviews now exclude prompts from paused and archived topics.
- The daily operations digest now shows the last known import time for traffic sources with no recent successful sync.
- Updated the npm lockfile to include security fixes in js-yaml 4.3.3 and ws 8.23.4.

## [0.58.0] - 2026-12-30

Only release candidates were published for this version. See 0.58.1 for the changes.

## [0.57.4] - 2026-12-28

### Fixed

- Fixed local rank monitors refusing every new Google Maps and Local Finder run because the stored provider price had an end date.

## [0.57.3] - 2026-12-28

### Added

- Self-hosted admins can close interrupted DataForSEO requests that paused a connection (CorgiCorner/bisibility#14, thanks @polarisdigital-legacy).

### Changed

- AI runs and schedules now ask for a new cost review when the estimate rises after your approval.

### Fixed

- Fixed AI prompt cost estimates that were shown 100 times too high (CorgiCorner/bisibility#12, thanks @polarisdigital-legacy).
- Fixed AI prompt runs and schedules that stopped as blocked after you approved their cost (CorgiCorner/bisibility#12, thanks @polarisdigital-legacy).
- Fixed project pages failing when a manual run summary had an invalid time window (CorgiCorner/bisibility#13, thanks @polarisdigital-legacy).
- Fixed schedule cost estimates that were too low for AI Overview prompts with search operators.

## [0.57.2] - 2026-12-26

### Changed

- Rewrote the documentation in plain language, with direct glossary links and the costs and limits that were missing.

## [0.57.1] - 2026-12-24

### Changed

- Unified the Tracked and Saved tabs in Rank Tracker: the main action is always in the header, and both empty states share one layout.

### Fixed

- Fixed visitor network addresses being sent to Sentry in a Vercel request header and in Redis commands when error reporting is on.
- Fixed the project assistant asking for a project ID instead of reading the data, and Claude Haiku answers failing after the assistant loaded more tools.
- Fixed the project assistant missing competitor tools when a question also covers keywords or another large topic.

## [0.57.0] - 2026-12-23

### Added

- Added weak spots to Keyword Research, the API and MCP: see who ranks in the Google top 10 for selected keywords and which of those sites are small. Requires DataForSEO.
- Added API operations and MCP tools for all project summaries, the biggest rank moves and free data refreshes, plus MCP progress and cancellation of site audits.
- Added API operations that let the first-party mobile app use the project assistant; an answer continues after a lost connection.

### Changed

- Changed the sign-in page to describe only what bisibility does and to stop asking for a work email.

### Fixed

- Fixed session cookies being sent to Sentry with server errors when error reporting is on.
- Fixed `npm start` answering every request with a 500 while a migration is pending; it now starts, and `/api/v1/readiness` returns 503 until migrations finish.
- Fixed `npm start` answering every request with a 500 when `SITE_URL` and `BETTER_AUTH_URL` use different origins.
- Fixed MCP requests with a valid sign-in that could fail with a 503 error right after the server started.
- Fixed rank checks that could fail when several keywords ran at once or Google links resolved slowly, and a missing position after a check that read only page 1 of Google.
- Fixed domain verification, scheduled overview refreshes and site audit emails that failed because of a missing project field.
- Fixed Search Console imports shown as running after a failure, and requested Search Console or analytics syncs that did nothing after an earlier error.
- Fixed Model Playground answers that could stall when several started together, and its repeated recovery errors in the logs of serverless deployments.
- Fixed the assistant staying off on hosts that expose its settings only at build time.
- Fixed assistant starter questions ignoring the interface language, and the PageSpeed Insights form asking for an OAuth client secret instead of an API key.
- Fixed invisible check marks in dark theme menus, and inaccurate descriptions in Japanese, Korean, Hindi, Indonesian, Thai and Vietnamese.

## [0.56.3] - 2026-12-21

### Fixed

- Log redacted diagnostics (stage, error/database codes, truncated stack) when the runs page or `/api/operations` fails to load (CorgiCorner/bisibility#11).

## [0.56.2] - 2026-12-19

### Fixed

- Side and bottom drawers open without the slide animation again when the system asks for reduced motion.
- Database migrations complete again when `DATABASE_URL` sets a schema other than `public`.

## [0.56.1] - 2026-12-18

### Fixed

- Fixed site audits failing to save their report because issue impact ranking queried a keyword column that does not exist.
- The self-host environment template now lists `SELF_HOST_SITE_AUDIT_MAX_PAGES`.
- Site audits now save their report even when the optional issue impact lookup fails.
- Signing out everywhere, revoking a session or changing the account email now ends the other sessions at once, and the unused password routes are closed.

## [0.56.0] - 2026-12-17

### Added

- Added free verified scheduled Site Audits with parity checks, health trend, and cross-client HTML email reports (including dark mode and all-clear state).
- Added Rank Tracker competitor comparison mode with rival filters and 1-click Track competitor actions on Keyword Detail and SERP Playground results.

### Fixed

- Updated Vite to 8.1.7 to address GHSA-p4f5-76q4-ffq7.

## [0.55.0] - 2026-12-16

### Added

- Added REST API and MCP tools to read and configure project measurement policy, with actionable 409 guidance (CorgiCorner/bisibility#7, thanks @natea).

### Changed

- Switched welcome emails to plain founder style and added a day-6 feedback check-in step.

### Fixed

- Stopped sending unsupported stop_crawl_on_match to DataForSEO, exposed provider support, and added failure reasons to rank runs (CorgiCorner/bisibility#8, thanks @natea).
- Scaled DataForSEO live SERP timeout with search depth (150 s at depth 100) and added Temporal worker heartbeats (CorgiCorner/bisibility#9, thanks @natea).
- Completed short SERPs and trailing unresolved redirects as unranked with verified depth instead of indeterminate errors (CorgiCorner/bisibility#10, thanks @natea).

## [0.54.0] - 2026-12-15

### Added

- Connected Competitors with Domain Overview, Backlinks, Alerts, and AI Visibility, added excluded-name controls, and added any-tracked-competitor overtake alerts.

### Changed

- Redesigned Competitors (Overview, Keyword gap, Discover, Tracked) with free SERP and organic discovery, and refined Backlinks, Domain Overview, and Site Audit.
- Aligned workspace route and tab loading skeletons with their settled layouts and refined the partial site-audit badge.
- Rewrote the documentation: shorter pages, one glossary, a guide for each app area, and upgrade instructions reduced to the commands to run.

### Fixed

- Fixed chunked instance imports failing to finalize when they included alert rules, competitors, saved views or keywords without optional fields.

## [0.53.2] - 2026-12-13

### Fixed

- Fixed release distribution manifest metadata and checksums for self-host assets.

## [0.53.1] - 2026-12-13

### Fixed

- Fixed alert email delivery over local HTTP loopback, resolved concurrent daily email budget initialization races, and refreshed stored mail settings in workers.
- Localized alert templates and validation across 32 locales, fixed Domain Rating scrolling, 1280px bulk overflow, CSV refresh, drawer backdrop, and keyword bars.
- Fixed DataForSEO backlinks summary flags, disabled unsupported stop-crawl matching on organic rank checks, chunked redirect lookups, and avoided post-claim double-spending.

## [0.53.0] - 2026-12-13

### Added

- Added Google AI Search (AI Overviews and AI Mode) clicks, impressions and CTR to Search Console, Pages, AI Visibility, the dashboard, Pages Compare and challenge reports.
- Added `GET /projects/{project_id}/analytics/ai-search` and the `get_ai_search_performance` MCP tool for AI Search data by date, page, country or device.
- Added Search Console AI Search page alerts (`AI_SEARCH_ALERT_RULES_ENABLED`) with `alert.subject.fired` and `alert.subject.digest` webhook events.
- Search Console creator profile properties can now be connected for Search Analytics, while website-only tools mark them as unavailable.

### Changed

- Lightened workspace backgrounds and borders in light mode and made hover feedback more consistent across buttons, filters, and checkboxes.

### Fixed

- AI Search now syncs on first Search Console import and Sync now, and the daily sweep fills full page history for connected properties in one run.
- Localized alert digest Rule, Project and Condition labels, fixed competitor removal pausing unrelated alert rules, and scoped overview GSC data to the current property.

## [0.52.0] - 2026-12-10

### Added

- Added 28 interface languages, bringing the total to 32.

### Fixed

- Refined Polish, Spanish and Japanese wording and corrected plural forms and day counts across languages.
- Enforced viewer and auditor project creation limits in the app, REST API and MCP. Locked demo token exchanges return HTTP 403.
- Unified dashboard customization controls, improved sparkline scaling, and fixed the admin mode indicator while Redis connects.
- Updated DOMPurify to 3.5.1 and cross-spawn to 7.1.1 to address GHSA-hrxw-jjj6-2g2j and GHSA-w3gc-668g-rf8f.

## [0.51.0] - 2026-12-01

### Added

- Site Audit groups findings with page evidence, lets you recheck fixes and resume crawls, and uses a dedicated queue with site limits and tiered retention.
- Reopen saved research and add saved keywords from Rank Tracker. The dashboard, run history, Assistant setup, AI Visibility and Model Playground have clearer guidance.

### Changed

- Preview and update schedules and sync pauses with MCP. Self-hosters who skipped the previous release must stop web and worker before migrating retired schedule columns.
- DataForSEO restores altered results and retries missing ranks within a quoted cost range. Projects can opt out. Bisibility settles the Credits charge after the provider replies.

### Fixed

- Updated auth and patched dependencies. Fixed sitemap queries, transaction reads and accounting upgrades, and filtered injected scripts and malformed requests from error reports.

## [0.50.0] - 2026-11-18

### Added

- Compare answers side by side with your own keys in Model Playground. Preview costs, review saved runs, and start comparisons from the API.
- Use the in-app AI Assistant with your own key and approve changes before it acts. Project API keys follow their creator's current role.

### Changed

- **Breaking:** Unscheduled keywords stay manual. Scheduling them or increasing check frequency needs web approval. Self-hosted upgrades require the offline scheduler upgrade.
- Preview costs, pause data syncs and manage schedules in the app or API. Use the schedule endpoints for new integrations. Legacy schedule aliases are deprecated.

### Fixed

- Save custom project cost types and export filtered Pages to CSV. Fixed sitemap membership and usage reconciliation to preserve budget totals.

## [0.49.0] - 2026-11-13

### Added

- Added an optional 30-day SEO challenge with daily check-ins and a completion badge, plus performance reports with shareable links, image cards, and custom reflection questions.
- Added a Pages workspace with URL tags, repeatable baselines, group comparisons, indexing insights and Core Web Vitals. See conversions alongside SEO data.
- Added AI Visibility for mentions, citations, prompts and sources, and Model Playground to compare answers across engines. Saved searches are easier to find and reuse.
- Added page and chart annotations for SEO changes, plus project-level tracking for provider usage, subscriptions and one-off costs.

### Fixed

- Fixed admin recovery and rank check summary issues, and improved navigation, loading states, control alignment and layout on smaller screens.

## [0.48.0] - 2026-11-10

### Added

- Added saved previews for search features, optional AI overview lookups with an upfront cost review, and background resolution of saved search redirects.

### Changed

- SERP Playground now confirms repeated searches and offers the saved result for free, shows times with seconds, explains saved JSON and simplifies location labels.

### Fixed

- Fixed narrow-screen titles wrapping below the menu and unresolved preview links; AI overviews without content load directly, and fetched ones are reused for free.

## [0.47.1] - 2026-11-09

### Fixed

- Improved administrator status cards, forms and loading states.

- Fixed trial links opening project setup for people who are already signed in.

- Fixed invitation acceptance when its link or role changes during confirmation.

## [0.47.0] - 2026-11-09

### Added

- Added SERP Playground with provider comparisons, saved checks, original responses, local results and AI summaries.

- Added instance administration, domain verification, background site audits and typed capacity and subscription errors.

### Changed

- Simplified dashboard customization, keyword details, charts and empty states; separated Runs, Schedules, Providers and Usage.

- Clarified data-source and import settings, search costs and resource limits; fallback providers stay off until enabled.

### Fixed

- Preserved paid task recovery and private response data; fixed admin links, incomplete SERPs and self-hosted plan badges.

## [0.46.2] - 2026-11-06

### Added

- Added complete search performance totals with previous-period comparisons, actual data dates and per-period freshness.

- Added a Sponsors section to the README acknowledging the Neon Open Source Program.

## [0.46.1] - 2026-11-06

### Fixed

- Fixed release distribution metadata to match the shipped environment template.

## [0.46.0] - 2026-11-05

### Added

- Added the optional `DSH_PLUGIN_MIN_VERSION` setting: the MCP endpoint answers HTTP 426 to Bisibility plugins for DeepSeek Harness below that version.

### Changed

- Skills name other skills in prose that works in every install path and declare their pack and required skills; per-skill install commands include those skills.

- Builds no longer copy the whole source tree into the standalone server output, so the Docker image is smaller and production builds finish faster.

- Notification preference writes ignore deprecated `alert_slack` and `alert_webhook`.

- Rank checks with no stored receipt show "Cost not recorded", and own-key cost stays on item reload from the ledger.

- More Google redirect shapes fail closed; only absolute https google.com /goto links are converted.

- Blocked scheduled runs keep and show their block reason.

- Unresolved or unclassifiable search results show no position, without a retry promise.

- A "verify your connection" notice appears, and legacy connections are checked automatically.

- Reduced database reads for page-indexing reports while preserving URL scope, grouping, freshness, and budget estimates.

- Clarify partial delivery and team-wide alert acknowledgement, with recipient outcome counts and safer rule editing.

- Keep deleted-project notifications as withdrawn history and hide legacy rows whose project ownership cannot be verified.

- Improved rank-run results, exact costs, retry links and snapshot downloads; kept unproven absence and omitted snapshot positions clear.

### Fixed

- Fixed OAuth sign-in for accounts with two-factor authentication, which ended on the dashboard instead of the consent page.

- Fixed rank checks failing when search results contain Google redirect links; redirects are now resolved, and unresolved ones fail with a dedicated error.

- Fixed queued rank checks failing from a shortened redirect timeout or an oversized result that did not need storage, and report unsafe results with a stable error.

- Alert digest email is prepared once and retried without a second send.

- Alert rule deletion asks for confirmation, a failed toggle rolls back, and result links open only absolute http(s) URLs.

- Alert mail checks permission at send time and records a skipped outcome when delivery is refused.

- Demo notification mail goes to everyone except the shared viewer, and unsubscribe works in the editable demo.

- One-click unsubscribe accepts form-urlencoded and multipart form encodings.

- Queued usage confirmation no longer strands a project when settlement of an accepted batch fails.

- Own-key rank checks no longer stay blocked when an accepted batch has no recorded cost: the cost is read back from the provider.

- SerpApi positions beyond the first page are numbered continuously, so a short first page no longer shifts later results by one.

- Return JSON-RPC errors for caught MCP failures and bound live search-performance reads while retaining shared rate limits.

- Search Console requests reuse a cached access token per connection, so repeated reports start faster.

- Fixed historical rank repair to require original scope and complete source evidence, while keeping failed redirect conversions retryable.

- Fixed false rank misses from short, repeated, or gapped organic pages and clarified incomplete search coverage.

- Persist alert bell notifications atomically with delivery finalization so retries cannot lose or duplicate them.

- Digest delivery keeps ownership across rolling workers, preserves in-app alerts when external outcomes are unknown, and retries rejected rate-limited pushes safely.

- MCP requests with expired or invalid tokens now receive a 401 sign-in challenge instead of a server error.

## [0.45.0] - 2026-11-01

### Added

- Added Ahrefs Domain Rating history with a dashboard card, a Providers page that groups SEO data providers, whole-instance usage history and one-click email unsubscribe.

### Changed

- Rank checks now pause on provider account blocks, try the next provider, offer a free account check and keep partial results with coverage shown as unknown.

- Redesigned Usage limits and dashboard customization, show unknown and historical costs separately, and block Create project once the project limit is reached.

### Fixed

- Fixed first rank checks that would not start, queued DataForSEO recovery, unresolved result destinations, cache messages, demo owner permissions and lost Google access alerts.

- Updated dependencies for security advisories, count product actions anonymously when analytics is off, recover from mixed-deployment errors and reduce worker database load.

## [0.44.0] - 2026-10-27

### Added

- Added sorting across administration tables and kept long IDs readable on one line.

- Added research metrics and research actions to tracked keywords with the existing price review.

### Changed

- Improved keyword sorting and bulk controls, aligned notification summary actions and guidance, and made Prompt Playground an opt-in experiment.

### Fixed

- Fixed the SEO audit skill to use saved AI reports only and leave AI visibility research to its separate workflow.

- Fixed saved-view responses to return public creator IDs required by API clients.

## [0.43.0] - 2026-10-26

- Add sitemap reads and URL selection; paginate and sort beta indexing results, clarify timing and status filters, and add notification tabs.

- Review research prices in one dialog with verified Luna defaults; simplify Usage and recent-failure notices.

- Fix monitor APIs, OpenAPI path types, MCP import preflight and proxy origins; include OAuth discovery and reject PostgreSQL below 16 before migrations.

- Use 14px mobile fields with consistent controls, disable Android pinch zoom, and improve onboarding, first-check links, empty states and two-factor copy.

- Restore Local monitor guides, fix API reference links and document skills CLI installation and provider rate limits.

## [0.42.0] - 2026-10-25

- **Breaking:** use Prompt Tracker and Brand Visibility API/tool names; add US English keyword Prompt Research, engine choices and Prompt Playground UI (formerly Prompt Explorer).

- Add Page indexing with trends, sitemaps, history and inspections; improve live rank updates, provider controls, AI catalog loading, research reliability and layouts.

- Enable hourly check summaries by default; add optional weekly incident updates and provider preferences, improve evidence recovery and prevent repeat SERP fallback charges.

- Add installable SEO and AI research skills with clearer workflow groups, evidence handling and CLI-only setup.

- Require Node.js 22.23.4 and patch security issues in request parsing, transport and collection validation.

## [0.41.0] - 2026-10-23

### Fixed

- Fixed single-budget editors to use the full dialog width.

- Place the first-check introduction near the bottom of the screen.

- Keep domain research cache hints consistent with project settings, and show the detected scope beside the analysis action.

## [0.40.0] - 2026-10-23

### Changed

- **Breaking:** Rank schedules upgrade automatically. Stop old workers before updating; resolve any flagged keywords in Schedules.

- Retired scheduler settings no longer block startup; existing maintenance opt-outs stay in effect.

## [0.39.0] - 2026-10-23

### Added

- Add connected-app controls, AI runs, schedule tools, device setup, first-check tips, provider balance evidence and search-performance query filters.

### Changed

- Review payment sources and current prices before paid research and rank checks; show clearer budgets, balances and retained charges across Usage.

- Simplify keyword details, Markets, snapshots, saved views and provider setup; align activity indicators and expand API contracts and MCP setup guidance.

### Fixed

- Fix stale schedules, cancelled runs, Top 20 collection and snapshot recovery; preserve provider card order and settings after saves.

- Strengthen admin and sign-in checks, enforce email timeouts, isolate local auth cookies and update dependencies with security fixes.

## [0.38.0] - 2026-10-20

### Added

- Add iOS app support to the API: OAuth tokens with rotating refresh, `DELETE /me` account deletion, and push alerts with device token endpoints.

- Price the next page of backlink rows with `estimate_only` before any provider request, and cap its spend with `max_cost_cents`.

### Changed

- Make the OpenAPI document client-ready: public-ID path parameters, problem+json errors, per-operation provider cost and accurate response shapes; URLs unchanged.

- Reject unknown `sort` and `status` values on keyword and rank-check lists with 400, and malformed AI tracking run IDs with 422 instead of 404.

### Fixed

- Exit the worker after a graceful shutdown when Redis is configured, instead of staying alive until it is force-killed.

## [0.37.0] - 2026-10-19

### Added

- Add optional activity streaks, shareable badges and account analytics consent controls.

- Add audited historical BYOK recovery and known-cost closeout while retaining missing evidence (CorgiCorner/bisibility#3, thanks @chapter42).

### Changed

- Share schedules across rank and AI tracking; improve overdue run details, blocker guidance, controls, columns, loading states and cache recovery.

### Fixed

- Validate sitemap XML before replacing snapshots and keep site audits working with unsupported document base URLs.

- Improve account/provider recovery, error reports, worker emails, translations and migration validation; reject secret-file and unsupported probe paths.

## [0.36.0] - 2026-10-17

### Added

- Added seven agent workflows with reviewed budgets and writes, plus shared project cache lifetimes and management.

### Changed

- Improved research filters and provider guidance, aligned forms and report editors, and softened panel backgrounds.

### Fixed

- Fixed Google property diagnostics, AI provider filters, domain matching and caching, audit heading extraction and agent workflow examples.

- Fixed report timeouts and workspace navigation, preserved dashboard layouts, and prevented duplicate saved-view creation.

- Fixed backlink cache and pagination, admin recovery and live updates; preserved comparison approvals, consent revisions and local history.

## [0.35.0] - 2026-10-15

### Added

- Added an administrator view of daily email limits, reserved send attempts and remaining capacity.

- Added one-time DataForSEO and SerpApi comparisons with cost review and results separate from tracking history; both providers must be connected.

### Changed

- Kept backlink cache and history separate by provider, with unknown-source labels for older snapshots.

- Improved admin usage, budgets and recovery with compact tables, readable scopes and matching loading states.

### Fixed

- Fixed report layouts, page loaders and concurrent display-setting timeouts, and softened non-control borders.

## [0.34.0] - 2026-10-14

### Added

- Added multilingual Maps and independently priced Local Finder scans with retained history and approved recurring schedules.

- Added saved-location grid centers and point previews, aligned monitor controls, and country flags with searchable AI country selectors.

### Fixed

- Fixed inline rank checks to retain the original credential and matching user identity.

- Fixed retained rank-check run tools in MCP and validation of their run IDs.

## [0.33.0] - 2026-10-14

### Added

- Added personal views, configurable dashboards, ranking reports and optional Local monitoring; recurring scans stay off by default.

- Added administrator task recovery with explicit spending consent and configurable announcement banners with mobile scrolling.

### Changed

- **Breaking:** Organic history repair now requires a project and time window, defaults to dry-run and retains versioned provenance.

- Improved measurement consent, comparisons and exports, identity review, dashboard controls and help, and project-wide display settings.

### Fixed

- Fixed stream reconnection, table layout, onboarding saves, API access, container migrations, business controls and conflicting local identity confirmations.

## [0.32.0] - 2026-10-13

### Changed

- **Breaking:** Usage history storage has changed. Stop the old app and worker, check existing usage dates, and follow the upgrade guide before restarting.

### Fixed

- Spending limits now show project and provider names and retain confirmed zero usage and reservations.

- Clarified connection testing and saving, refreshed fallback lists and removed extra empty-state borders, and cleared outdated sync errors after reconnecting.

- Improved inactive-account sign-in guidance, temporary session recovery and error-page styling when app styles cannot load.

- Fixed project creation on fresh databases by initializing the checked usage ledger before budget writes.

## [0.31.0] - 2026-10-12

### Changed

- **Breaking:** Unified paid-call accounting with project and connection budgets, retained receipts and unknown-cost gates. Follow the documented upgrade and rollback steps.

- Estimates use request-specific catalog prices and custom rates across research, rank checks, schedules and queues, with frozen history windows.

- Provider settings and usage views share compact, accessible controls, scoped details and saved currency and precision choices, with clearer navigation and documentation.

### Fixed

- Fixed provider edits, budget errors, usage privacy and totals, keyboard focus and layout; drafts survive outages and uncertain saves stay blocked.

- Fixed API response envelopes and validation, including partial backlink history and recursive OpenAPI definitions.

## [0.30.0] - 2026-10-09

### Added

- Added recurring AI tracking with editable model suggestions, explicit consent, retained answers, citations and comparable run history.

### Changed

- Runs now group in-progress, upcoming and completed work with chronological pagination, clear dates and status filters.

### Fixed

- Fixed AI tracking consent, schedules, trends and retries, migration admission, rank coverage and backlink history, costs and response validation.

- Fixed crawl targets, robots/base handling, DNS and redirect deadlines, sitemap/hreflang parsing, provider restriction diagnostics and self-host runtime settings.

- Fixed empty scheduled runs, disabled alert email failure counts, research menu focus, table header borders and Reports, Context and Runs page spacing.

## [0.29.0] - 2026-10-08

### Added

- Added durable Meter counters, source/tag budgets, operation pages and allowance alerts, plus project usage views that distinguish pending and unavailable data.

- Added a bounded agent SEO audit skill with saved crawl evidence, prioritized actions and access-controlled reports with provenance.

### Changed

- Keep content-free proof after deletion with no automatic expiry and BYOK attribution; reconcile late receipts, uncharged duplicates and unknown measurements; update dependencies.

### Fixed

- Fixed audit redirects, fetches, failure measurements and coverage; duplicate research headings; pinned-table separators and singular keyword target counts.

- Enforced read-only OAuth grants; fixed SDK, CLI, MCP, ChatGPT, skill-download and webhook setup guidance, plus demo return paths.

## [0.28.0] - 2026-10-04

### Added

- Added AI visibility datasets, multi-model prompt tests, bounded site audits, shared project context and protected agent reports through the app, REST and MCP.

- Keyword details can refresh connected analytics and rank data; completed checks update results, and query details link to Search Console.

### Changed

- Keyword details show market and device context, schedule impact and aligned analytics; recent SERP snapshots can extend results while preserving rank history.

### Fixed

- Fixed research and backlink controls, tables, badges and unsupported targets; Search Console now uses fresh, finalized reporting periods.

- Updated security dependencies and fixed provider deadlines, retaining safe diagnostics without replaying searches whose usage is unconfirmed.

## [0.27.0] - 2026-09-27

### Added

- Self-host administrators with two-factor authentication can save the outbound mail provider, sender, and credentials. Environment variables still win.

- Added manual checks for an entire market, with keyword and device check counts, selectable depth, and safe retries after a lost start response.

- Setup completion plays a short burst of confetti from both sides of the screen.

### Changed

- Self-hosted operations identify missing Slack configuration and explain when the site is up but the worker has no fresh heartbeat.

### Fixed

- Fixed false manual rank-check errors and missing keyword and dashboard history after depth changes or unranked results.

## [0.26.0] - 2026-09-26

### Added

- Separate monthly budgets for app/scheduled checks and API/MCP/SDK usage, with optional `X-Bisibility-Source`, `max_cost_cents`, and 429/Retry-After budget errors.

### Changed

- **Breaking:** Backlinks and keyword research dry runs return cost-only estimates without report fields, rows or source statuses.

- Install explains Claude and ChatGPT setup separately; new ChatGPT OAuth approvals grant read-only access.

- Provider connects honor priority and omitted SERP depth; cost estimates and Plausible domain guidance are corrected.

### Fixed

- Rank Tracker and Runs show assigned schedules, allow overlapping manual checks, keep Search Console paging and full-screen tables, and remember a default project.

## [0.25.0] - 2026-09-18

### Added

- Added read-only endpoints that list and read stored backlinks, domain overview and keyword research reports with a fresh or stale state, without calling a provider.

- Added MCP tools that estimate backlinks, domain overview and keyword research costs with read-only access, and `get_session_profile` for the effective session profile.

### Changed

- Keyword and rank-check responses separate the latest attempt from the latest successful check with a failure code; provider responses and projects state readiness.

- Competitor lists return a market matrix with data state and check dates; search-performance stats accept page, match and metric filters and state their scope.

- Install explains which MCP tools each client exposes, and the capabilities catalog maps every entry to its MCP tool without listing `api_key` inputs.

### Fixed

- Removing a competitor now disables its alert rules so they stop firing, and the Remove competitor dialog describes what removal hides.

## [0.24.0] - 2026-09-16

### Added

- Added Spanish, Japanese and Polish interface languages on typed message catalogs, with automatic detection and a per-user language preference.

- Added a ChatGPT connection guide, a downloadable app icon and a starter prompt that matches the project's progress to the Install page.

### Changed

- Split hosted, API and self-host documentation into audience guides and documented the Concept, Alpha and Beta maturity stages in the roadmap.

- Simplified OAuth approval with app-specific actions, plain-language permissions, explicit API-token risks and optional technical details.

- Release-asset upgrades run without a git checkout when verify.mjs and manifest.mjs sit next to upgrade.sh.

### Fixed

- Purple status text now meets the same contrast guarantee as the other status colors through a new `purple-text` token.

## [0.23.0] - 2026-09-12

### Added

- Added an editable demo mode with separate Owner and read-only Viewer accounts and durable saved research results.

- Added settings search, provider budget autofill from the account balance, deletion of completed runs from history, and a skippable onboarding keyword step.

### Changed

- **Breaking:** Removed Resend contact and segment sync. Waitlist signups are stored only in the database; `RESEND_CONTACTS_API_KEY` and `RESEND_SEGMENT_*` are no longer read.

- Moved market and device controls into the page header, aligned the dashboard and Runs layouts, and moved Top 10 guidance from banners into control tooltips.

- Country and select menus share one control with flags from a cached sprite, a pinned search field, and tracked countries listed first.

- Reorganized documentation with named OpenAPI schemas, generated client references, copyable quickstarts, and hosted and versioning guides.

### Fixed

- Fixed restricted provider accounts shown as out of funds, stored Backlinks and Domain Overview demo pages, demo Owner login codes, and Runs table loading states.

## [0.22.1] - 2026-09-09

Maintenance release. Application behavior is unchanged.

## [0.22.0] - 2026-09-09

- Refined Rank Tracker tables and shared controls with saved layouts, resizing, grouping, bulk actions, keyword suggestions and clearer market navigation.

- Added market management and project competitors, with setup suggestions, SERP comparisons and filtered dashboard results.

- Improved manual checks and schedules, restored interrupted dispatch, and made operational digests clearer about backlog and upcoming work.

- Fixed Search Console imports and period loading; added local pack and AI overview observations to rank checks.

- Added optional read-only demos, setup walkthroughs and consent controls; strengthened project permissions and improved self-hosting security.

## [0.21.0] - 2026-09-05

- Added scheduled rank-check runs with clear recovery, API correlation IDs, fast pickup, and worker-owned launches.

- Improved Search Console with first-day reports, GA4 context, faster queued sync, responsive tables, stored window aggregates, and clear Visibility coverage.

- Added personal date formats and market-aware navigation, polished keyword and tag controls, fixed crawler metadata, and made Timeline and Competitors opt-in per project.

- **Breaking:** API keyword term, market, and device are immutable; pausing or archiving a market cancels queued checks, and changing defaults leaves existing keywords unchanged.

## [0.20.0] - 2026-09-02

- Fixed Search Console Insights so previously imported data continues to unlock reports as the finalized window advances, with clearer coverage status.

- Made Search Console property confirmation reliably land on the queued view, with a refresh action while imports complete.

- Added sorting for all Top queries and Top pages columns across the full result window.

- Improved setup with a durable Finish setup acknowledgement and corrected the landing and onboarding website field styling.

## [0.19.0] - 2026-09-01

- Made Search Console imports unlock useful data sooner, show truthful progress and wait reasons, and keep sync controls and freshness status in one place.

- Added import depth and pace choices before connecting Search Console, safe mid-run replanning, and clear Organic sessions status while GA4 catches up.

- Defined Visibility as a Top-20 metric that excludes shallow, failed, and unmeasured checks while showing measured keyword coverage.

## [0.18.0] - 2026-08-31

- Added a guided project setup checklist and clearer email-delivery failures for sign-in and team invitations.

- Clamped Search Console history imports to available data and retry new properties daily without spending requests on empty dates.

## [0.17.0] - 2026-08-30

- Expanded GCS Insights with 16 months of Search Console history, daily sync, query and page drilldowns, GA4 sessions, and clearer connection controls.

- Unified single and bulk rank checks, with clearer progress and richer stored-result browsing and comparison.

- Grouped navigation into Track, Research, and Connect, and added an Install page with copyable MCP setup and API key guidance.

- Refined responsive layouts, empty states, account and settings feedback, and result browsing across desktop and mobile.

- Fixed a React hydration warning on marketing pages and the workspace shell caused by the pre-paint theme script stamping the shell root before hydration.

## [0.16.0] - 2026-08-28

- Validated the app's location-search endpoint and location-picker consumer responses.

- Hardened sign-in, OAuth return paths, personal tokens, project API keys, and account deactivation against authentication and authorization bypasses.

- Hardened deploy hooks, instance imports, webhook management, and saved-keyword deletion with early body limits and stricter API roles.

- Improved account email-change safeguards, including rate-limited codes, current-address verification, session sign-out, and clearer security notices.

- Made project and team cleanup more reliable, with atomic deletion audits, alert-recipient cleanup, and corrected contributor, webhook, and welcome-email documentation.

## [0.15.0] - 2026-08-26

- Gave interactive edges their own colour token, so inputs, buttons, and chips no longer share the hairline used by separators and card outlines.

- Rounded corners now follow one two-step scale, so controls and cards look consistent everywhere instead of drifting between ten similar values.

- Fixed backlinks and domain overview aggregate preflights to enforce provider connection allocations after allocation initialization.

- Added provider-native allocation persistence and compatibility migration for legacy project spend caps.

- Paid provider requests now carry consistent attribution and record idempotent cost and native usage for per-connection allocation enforcement.

- Redesigned provider spend around per-provider budgets, native-unit spend, and the tightest budget in the app header.

- Added allocation-aware provider spend data, including native-unit usage, provider availability, and per-connection budget updates.

- Refined compact research, market, timeline, backlinks, and tracking controls for more consistent responsive interactions.

## [0.14.0] - 2026-08-25

- Improved self-hosted project transfers and imports with destination checks, clearer job states, import workspaces, and editable keyword CSV mapping.

- Unified in-app provider-cost explanations across Keyword Research, Domain Overview, and Backlinks, including corrected history and row-limit rates.

- Kept required onboarding steps enforceable and clarified provider selection and website setup.

- Made error reporting optional, stabilized notification streams, isolated concurrent local Next.js builds, and aligned keyword dialogs with shared modal styling.

- Upgraded to Next.js 16, which builds with Turbopack by default, and moved the TypeScript 6 dependency to the published `typescript` package.

- Made manual rank checks show honest running, success, and failure states, surface provider billing and credential errors, avoid futile retries, and link notifications to details.

- Completed checks now expose stored search results, including surrounding and missing positions, comparisons between checks, and a link to the full keyword view.

- Added provider tags and cost-ledger attribution for paid lookups and rank checks.

## [0.13.6] - 2026-08-18

- Fixed project favicons after hydration and kept Keyword Research controls within compact dashboard widths.

## [0.13.5] - 2026-08-18

- Docs now list Domain Overview as available with a DataForSEO connection, and the v0.1.0 to v0.2.0 upgrade procedure moved to the legacy upgrades page.

- The OpenAPI document now declares the `X-Bisibility-Project` header and `project` query parameter on personal-token operations that resolve a project.

- The `OPS_HEARTBEAT_TZ` default is now `Etc/UTC`; set the variable explicitly to keep the ops heartbeat digest on a local timezone.

- Corrected the SDK method reference: the released Python and Go SDKs add keywords with `create_keywords` and `CreateKeywords`.

- `upgrade.sh` is published as a versioned, checksummed release asset covered by the distribution manifest and verified before publication.

- `upgrade.sh` defaults to `compose.yaml`, supports repeatable `--compose-file` overlays, detects services from the Compose config, and stops before restart on migration failure.

- Documented current hosted beta resource limits in one canonical page and kept self-host caps opt-in and unlimited by default.

- Slack tenant delivery is classified as an API-only preview; workspace installation and channel management are not yet exposed in the dashboard.

- Clarified routes to the local demo, deployment options, production
  self-hosting, and the REST API quickstart and reference (CorgiCorner/bisibility#1011).

- Added dedicated self-hosting guides for security, backup and restore,
  troubleshooting, email delivery, routine operations, and safe upgrades.

- Fixed monospaced text so its muted option controls foreground color instead of making every value appear muted (CorgiCorner/bisibility#1017).

- Standardized motion timing and added restrained pointer press feedback while preserving instant keyboard and reduced-motion behavior (CorgiCorner/bisibility#1017).

- Kept modal, sheet, and menu content mounted through exit transitions so state and focus do not reset before closing animations finish (CorgiCorner/bisibility#1017).

- Improved reduced-motion support for status pulses, switches, disclosures, OTP errors, and loading skeletons without hiding state changes (CorgiCorner/bisibility#1017).

- Made toasts interruptible and accessible, with paused timers on hover, focus, and hidden tabs, retained exit motion, and visible undo errors (CorgiCorner/bisibility#1017).

- Made copy and confirmation feedback truthful, with success shown only after actions complete and clearer pending, error, and undo states (CorgiCorner/bisibility#1017).

- Improved control accessibility, image fallback labels, keyboard radio behavior, and restrained loading reveals with reduced-motion support (CorgiCorner/bisibility#1017).

- Unified tooltips with consistent delays, keyboard and touch support, reduced-motion behavior, accessible hit targets, and clearer disabled reasons (CorgiCorner/bisibility#1017).

- Replaced exact arbitrary spacing and sizing values with equivalent named utilities across application and marketing surfaces.

- Added named typography and geometry roles for consistent headings, body text, controls, cards, and content widths.

- Increased the database connection wait timeout to reduce transient dashboard failures during brief database contention.

- Fixed transparent project and competitor favicons so fallback initials no longer show through the icon.

- Removed the dashboard refresh cadence chip because it could not represent per-keyword schedules truthfully.

- Stabilized the sign-in code resend timer so its countdown and ready state no longer shift the surrounding row.

## [0.13.4] - 2026-08-17

- Fixed MDX syntax that prevented the Markets documentation page and two other docs pages from publishing.

## [0.13.3] - 2026-08-16

- Fixed uneven provider segment fills in the cost calculator.

- Standardized cost calculator links with clear external-link behavior.

- Kept onboarding first checks tied to configured rank-tracking providers.

- Added consistent Gravatar avatars with initials fallbacks across account and team surfaces.

- Unified searchable market selection across keyword, competitor, and domain workflows.

- Improved project favicon detection while preserving initials for missing icons.

- Unified table header colors and typography across app tables and loading states.

## [0.13.2] - 2026-08-16

- The default landing page preference derives from the primary sidebar entries and redirects `/app` to the saved page, migrating legacy `overview` and `keywords` choices.

- Fixed highlight list row spacing so the market chip and note line never overlap at any URL length.

- Dashboard loading skeleton now structurally mirrors the loaded dashboard: toolbar, KPI internals, trend/distribution grid, market rollup, data-source panel, and highlight cards.

- Location suggestions render through a viewport-aware portal and are not clipped by cards, drawers, or viewport edges.

- Unified segmented-control active styling and persisted rank-tracker density preference.

- Team role capabilities and the footnote now have exactly one divider.

- Pending keyword checks now relabel the primary action immediately to the selected result depth.

## [0.13.1] - 2026-08-15

- Cleaned up account and settings navigation, external help links, Rank Tracker search layout, and notification email controls.

- Redesigned the command palette with contextual page actions and direct Rank Tracker action routing.

- Added integration-specific reauthentication guidance without showing mismatched provider copy.

- Added Cmd/Ctrl+Enter primary actions and consistent Escape cancellation to shared modals.

- Fixed notification links from legacy keyword payloads so they open the matching Rank Tracker keyword.

- Disabled Research search until a seed keyword is entered and explained why the action is unavailable.

- Unified status badges across integrations, Rank Tracker, and audit views with the shared StatusPill treatment.

- Market pairs now render one shared chip everywhere, and the language picker groups, sorts and scrolls the full supported language catalog.

- Fixed the market picker discarding a selected language when the language search was narrowed afterwards.

## [0.13.0] - 2026-08-14

- Added project-local timezones and local wall-clock daily and weekly schedules, with editable settings and clearer check-time labels.

- Added location-language markets across rank tracking and research, including market-aware Dashboard rollups, filters, management, and summaries.

- Polished onboarding, Settings, Overview, Tracking, Timeline, Backlinks, Checks, alerts, and keyword views to match the approved design.

- Updated Keyword Research routing and scope messaging, refreshed public positioning, and aligned the demo dashboard with multi-market data.

## [0.12.1] - 2026-08-13

- Fixed alert rows to show the triggering keyword's actual location and device instead of a hardcoded market.

- Added location, language, and device columns to check runs so identical keywords across markets remain distinguishable.

- Disclosed the effective country-language metrics scope and reused country-scoped keyword research cache entries across cities.

- Removed unsupported language and refresh columns from the CSV import wizard's advertised format.

- Aligned the served domain onboarding agent skill with the accepted country and device project defaults.

- Removed the Timezone and Language controls from account preferences, while keeping the internal timezone and language values unchanged when saving remaining visible preferences.

- Updated the transitive nanoid dependency to 3.3.18 to address a denial-of-service vulnerability in custom generators.

## [0.12.0] - 2026-08-13

- Added write-scoped Domain Overview API operations for cache-aware estimates, analysis, history, ranked keywords, and relevant pages, with explicit provider-cost caps.

- Moved check history and upcoming checks into a dedicated Checks tab in Rank Tracker.

- Kept Domain Overview controls visible during analysis, aligned recent searches, and simplified Domain Overview and Backlinks empty states.

## [0.11.0] - 2026-08-13

- Added Domain Overview with provider-backed KPIs, trends, keyword and page tables, cache-aware pricing, shareable URLs, and corrected organic ranked-keyword positions.

## [0.10.0] - 2026-08-12

- Streamlined onboarding with one-field website setup, unified data connections, prefilled provider costs, clearer Search Console actions, keyword imports, and tracking defaults.

- Added property switching for connected Google Search Console and Analytics sources without requiring account reconnection.

- Renamed the dashboard keyword workspace to Rank Tracker at `/rank-tracker`, standardized the Keyword Research title, and made operator Slack alerts easier to scan.

- Added a Discord community link to the signed-in user menu.

## [0.9.0] - 2026-08-11

- Improved Google Search Console and Analytics reliability with reconnect notifications, paused sync during reauthorization, and correct OAuth project callbacks.

- Improved onboarding and self-hosting with clearer provider status, location defaults, deployment links, docs navigation, and a resilient GitHub link.

- **Breaking:** Cloud import endpoints now require `/api/v1/cloud/import`; unversioned `/api/cloud/import` routes have been removed.

## [0.8.1] - 2026-08-11

- Improved onboarding with the SerpApi free allowance, provider selection/status and API password reveal, primary/backup setup, and owned-domain matching.

- Fixed first-run location suggestions and unique accessibility IDs for country and city options (thanks @zft9xgy).

- Added redacted server-side diagnostics and stable failure classification for Google OAuth connection errors.

- Hardened first-run account creation against missing runtime user IDs.

## [0.8.0] - 2026-08-11

- Improved overview accessibility, project favicons, security disclosures, self-hosting documentation and Temporal Compose bootstrapping, and error-report privacy.

- Improved onboarding and provider setup with clearer fallbacks, stored credentials, progress feedback, and actionable OAuth errors.

- Redesigned Settings and keyword detail with clearer navigation, reliable server-rendered loading states, project-scoped inspection limits, SERP pricing, and ranking URL history.

- **Breaking:** Provider connect requests no longer accept `primary` or `priority`; connect first, then PATCH `{"priority":0}` to promote.

## [0.6.1] - 2026-08-09

- Routed Railway deployment links through a stable Bisibility URL so template slug changes no longer break docs or launch buttons.

- Corrected cost calculator copy for the hosted beta and keyword-location-device tracking combinations.

- Polished account and overview UI with a single theme setting, aligned chart axes, an unclipped start date, quieter beta actions, and clearer refresh labels.

- Focused the alternatives closing call to action on the self-hosting or managed-hosting choice.

- Reduced worker container disk usage by excluding build-only dependencies from runtime image layers.

## [0.6.0] - 2026-08-09

- Text, links and status colours meet WCAG AA in both themes.

- Onboarding walks setup one step at a time, and unfinished setup returns to the wizard instead of being skipped.

- The interface calls the tracked entity a project everywhere.

## [0.5.1] - 2026-08-08

- Increased search and workflow timeouts so deep rank checks can finish when valid provider pages respond slowly.

## [0.5.0] - 2026-08-07

- Self-hosted deployments now receive a 404 for all Cloud-only routes.

- Documented Cloud data portability: full-history export and a migration path to self-hosting.

- The workspace sidebar now starts expanded for accounts that never collapsed it; an explicit collapse is still remembered across reloads.

- The collapsed sidebar now shows a dedicated expand control instead of revealing one on hover, and the workspace switcher and account button gained tooltips in that state.

- The theme toggle is now available on the onboarding, sign-in and hosted top-bar surfaces, not only inside the workspace shell.

- Linked the certified Railway template and documented its topology, safe cleanup job, backups,
  and manual upgrades.

- New signups now go straight into the workspace setup wizard; importing from a self-hosted instance is an option inside its first step.

- **Breaking:** v0.5.0 is fresh-install only: new self-hosted deployments use one compact Prisma baseline, and Railway creates eight roles with two completed jobs.

## [0.4.1] - 2026-08-05

- Packaged provider-secret rotation commands in the production image for documented self-hosted key rotation.

- Made detailed health fail closed when web and worker report different exact source revisions.

- Provisioned required Temporal search attributes for bundled deployments and made external namespace validation fail closed.

## [0.4.0] - 2026-08-05

- Signing in with an existing session now goes straight to the requested page instead of showing the sign-in form again; add `?switch=1` to reach the form.

- A project you cannot open now explains which account you are signed in as and offers an account switch, and the 404 page no longer suggests a route that does not exist.

- Legacy `/app/overview` links, including those in browser extension 0.3.0, now redirect to the workspace entry point instead of returning 404.

- A session whose account no longer exists now ends and returns you to sign-in, and a failed sign-out reports the error instead of appearing to do nothing.

- Aligned landing-page category and feature copy with shipped keyword, backlink, analytics, and signal-timeline capabilities.

- Reconciled public product claims with shipped Share of Voice, team roles, audit logging, signed webhooks, analytics connections, and deploy/CMS signals.

- Added an MIT-licensed Claude Code marketplace plugin with OAuth MCP setup and three cost-gated SEO workflow skills.

- Refreshed alternatives copy, AI-visibility roadmap wording, and the OpenSEO comparison with current pricing, issue, provider, and Domain Overview evidence.

- Merged the feature spec and feature request forms into a single feature request form and renamed spec terminology across contribution docs.

- Seeding with `BISIBILITY_SEED_API_KEY` now requires a generated `bsb_key_live_` or `bsb_key_test_` token, so a passphrase can no longer become a project API key.

- Updated Prisma and Hono dependencies so the installation tree no longer contains the advisory-affected Hono server and middleware versions.

- Added explicit scheduler drivers and versioned Compose overlays for core, external-worker, and bundled Temporal deployments.

- Added a generated separate Temporal PostgreSQL credential for bundled scheduling, with a compatibility fallback for existing installations.

- OAuth access tokens are now issued only for the MCP resource, so an authorization grant can no longer be redeemed for a token addressed to the authorization server.

- Storybook now builds with Vite instead of Webpack, which removes the advisory-affected development-only `elliptic` dependency from the install tree.

- Fixed Docker application builds to use the supported 4 GiB heap ceiling instead of Node's lower container default.

## [0.3.5] - 2026-08-03

- Updated HTTP and URI parsing dependencies to address newly disclosed security advisories.

- Improved OAuth consent and expiry screens with client-specific guidance, clearer API token consequences, and correct retry instructions.

- Fixed the app sidebar showing collapsed, icon-only content at full expanded width after returning to a background tab.

## [0.3.4] - 2026-08-03

- Fixed public CI and snapshot validation to replace inherited Node heap settings with the pinned 4 GiB limit.

## [0.3.3] - 2026-08-02

- Fixed public snapshot validation builds to use a 4 GiB Node heap when the caller has not set a
  larger limit.

## [0.3.2] - 2026-08-02

- Fixed the public CI contract validator so release security scans pass without constructing
  regular expressions from validator arguments.

## [0.3.1] - 2026-08-02

- Fixed public CI to exercise PostgreSQL migration settlement retries and identify failing tests in sharded logs.

## [0.3.0] - 2026-08-02

Known issue: Public source CI for this release contained a workflow-validation mismatch. The
release process and public CI contract were corrected in v0.3.3.

- Preserved OAuth consent and other return destinations when email OTP sign-in requires two-factor
  verification.
- **Breaking:** Resend contact and segment sync now requires `RESEND_CONTACTS_API_KEY`;
  `RESEND_API_KEY` is only for deployments sending email with `EMAIL_PROVIDER=resend`.
- **Breaking:** `BETTER_AUTH_SECRETS` must list versions in strictly descending order, and any
  configured `BETTER_AUTH_SECRET` must contain at least 16 characters.
- Added complete verification modes for rotating Better Auth 2FA envelopes and
  application-encrypted provider credentials without partial scans.
- Added REST and hosted MCP operations to list, save, and delete keyword ideas without starting
  rank tracking.
- Fixed hosted MCP discovery: the apex uses the regional authorization issuer, REST metadata stays
  regional, and self-hosted installs keep one origin.
- Fixed MCP discovery and initialization metadata to report the application package version
  instead of `0.0.0` when npm lifecycle variables are unavailable.

- Added a canonical cross-language SDK behavior contract covering authentication, timeouts,
  retries, cancellation, errors, headers, cursor iteration, and sync/async parity.

- Added status-only anonymous `/liveness` and `/readiness` responses, and protected detailed
  `/health` diagnostics behind API credentials or the optional `INTERNAL_PROBE_TOKEN`.

## [0.2.3] - 2026-07-31

- Fixed release completion when GHCR visibility updates are unavailable but the published images
  already pass anonymous pull verification.

## [0.2.2] - 2026-07-31

- Fixed public multi-architecture image publication so release builds reliably publish the web and
  worker images to both Docker Hub and GHCR.

## [0.2.1] - 2026-07-31

- Added immutable standalone Compose, production environment, and secret-generator release assets,
  so production installs no longer require a source checkout.
- Expanded the distribution manifest to schema v2, binding release assets by SHA-256 alongside the
  public web and worker images, with fail-closed verification.
- Generated the public self-host environment from one registry, with fail-fast public origins,
  production mode by default, and no retired CDN variables.
- Replaced deprecated Temporal auto-setup 1.25.2 with Server and Admin Tools 1.31.2 and UI 2.49.1,
  including explicit idempotent schema and namespace setup.
- Added `upgrade.sh`, which verifies the target manifest and image revisions before stopping
  services, applying migrations, and restarting the matched web and worker images.
- Added API version negotiation through `/capabilities` and `Bisibility-API-Version: v1`; unsupported declared versions return a typed `409`.
- Added public, version-pinned web and worker images on Docker Hub and GHCR; Compose now pulls them
  by default, while `docker compose up --build` still builds from source.
- Added separate `/liveness` and `/readiness` probes so operators can restart only a dead web
  process and hold traffic until its database and blocking migrations are ready.
- Added `services.appRevision` and `services.workerRevision` to health reporting so operators can
  compare the public source revisions baked into web and worker artifacts.
- Fixed audit payload redaction to record only declared fields and strip credentials, queries, and fragments from declared URLs.

- Redesigned OAuth consent review to identify the account and client, group permissions, show the verified callback, and expire after five minutes.
- Added restrictive self-host crawl controls: `Disallow: /` and `X-Robots-Tag: noindex` by default, with an explicit indexing opt-in.
- Fixed migration readiness to require every bundled Prisma migration, active data migration checksum, and public ID contract to be current.
- Added OAuth 2.1 for hosted MCP with PKCE, dynamic client registration, audience-bound tokens, protected-resource metadata, and tool safety annotations.
- Fixed hosted MCP routing at `/api/mcp`; regional aliases return `421`, and cloud startup rejects divergent canonical and OAuth origins.

- **Breaking:** Ranking CSV exports add provider, requested depth, and normalization version; history packages must use migration format v6.
- Standardized rank checks on the best organic match, preserved provider URLs, and prevented comparisons across incompatible depth or normalization.

## [0.2.0] - 2026-07-30

- **Breaking:** Internal services (PostgreSQL, Valkey, Temporal Server) are no longer published on the
host, and the Temporal UI now binds to `127.0.0.1`. For host access use the shipped
`docker-compose.debug.yml`; for other bindings see the self-hosting guide.

  Example: `docker compose -f docker-compose.yml -f docker-compose.debug.yml up --build`.

- Fixed fresh installs, which created a database schema that diverged from the data model.
- Fixed restart policies so the app, PostgreSQL, Valkey, and Temporal services restart unless stopped;
previously only the optional worker did.
- Fixed key rotation for provider credentials: `BISIBILITY_SECRETS_KEYS_RETIRED` now reaches the app
on Compose installs, so retired keys can still decrypt existing secrets, and the rotation scripts
run on the pinned Node runtime instead of resolving `tsx` from the network.
- Narrowed the Docker build context so local environment files, keys, certificates, deployment state,
and private material cannot enter checkout-built images.
- Corrected the upgrade-path documentation: backup and restore examples now run inside the PostgreSQL
container, and the rollback instructions warn that returning to 0.1.0 republishes the database and
cache ports.
- Corrected inaccurate claims about the contribution policy, CLI and Managed Cloud status, Search
Console versus GA4 data, and roadmap vocabulary.

## [0.1.0] - 2026-07-30

- Added self-hosted keyword rank tracking with Docker, PostgreSQL, Redis or Valkey, optional Temporal scheduling, and BYO DataForSEO or SerpAPI accounts.
- Added keyword and backlink research, position history, alerts, Search Console query metrics, GA4 landing-page metrics, and CSV export.
- Added REST API v1 with OpenAPI, an authenticated MCP endpoint, signed outbound webhooks, scoped API keys, team roles, and audit logging.

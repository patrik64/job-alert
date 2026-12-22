# job-alert

Up-to-date information about the jobs at the portfolio companies of venture
capital funds. Scrapes each fund's public job board, stores the jobs in
Supabase (postgres), and highlights newcomers — jobs that appeared on a board since the
last fetch. Jobs that leave their board leave the database with them.

Built with SvelteKit 2, Svelte 5, remult and Tailwind CSS 4

## Try

live at https://job-alert-pax.vercel.app/

## Pages

- **dashboard** (`/`) — one card per fund with job count, newcomer badge and
  last-fetch time; the whole card links to the fund's page. A box above the
  cards narrows them by the fund's name (or its board's address, so "getro"
  shows every Getro-hosted board). In development a **fetch all** button runs
  every scraper, and each card has its own **refresh** button.
- **fund** (`/funds/[slug]`) — the fund's listed jobs grouped by company, with
  each job's function, location and pay where the board publishes them, a link
  to the job's page on the board and one to the posting itself; a search box
  narrows the list.
- **newcomers** (`/newcomers`) — jobs found by the latest fetch that were not
  in the database before, grouped by fund. The very first fetch of a fund is a
  baseline import and is not counted as newcomers. A **clean** button
  (development only) acknowledges the current newcomers.
- **search** (`/search`) — searches all listed jobs across every board by
  title, company, category, sector or location (server-side, debounced),
  through a word index: words match from their start ("eng" finds
  "Engineer"; a one-letter word, as in "C#", only as a whole word). A term
  naming a feed's topic — rust, go or golang, c++ or cpp, svelte, kotlin,
  react, devops, product manager, software architect — finds what that feed
  does, for the
  languages including jobs whose stored description names them. Terms combine
  with uppercase `AND` and `OR` (`AND` binds tighter); a term in `"quotes"`
  must match a title, company or location exactly, or be a whole
  category/sector tag.
- **timeline** (`/timeline`) — the newcomers of the last three days grouped by
  the day they first appeared and then by fund, newest day first; **show
  earlier** widens the window. A checkbox brings the funds' baseline imports
  in, each showing as a count on its day.
- **statistics** (`/statistics`) — the newcomers counted month by month: new
  jobs by day, the funds and companies adding the most, the job functions,
  where the jobs are, each rss feed's topic with a chart of its own, and the
  jobs listed across the boards. The nightly run counts each night into a
  ledger (one row a day, `statistics` table) and sums the months into a
  summary row that `/statistics.json` serves — so the numbers stand even once
  the jobs have left their boards, and a page view costs the database one
  small row. The days before the ledger began were counted after the fact,
  from the jobs still listed then.
- **rust jobs** (`/rust-jobs`) — the timeline's form over the listed jobs that
  have to do with rust: the language named in the title or job function, or
  mentioned in the description where one is stored (a word match — "Trust"
  does not count). Three days at a time; a link at the bottom pulls three
  more onto the page.
- **download** (`/download`) — a JSON file with every listed job grouped by fund
  and company (no descriptions). A dev-only convenience: in production the
  route 404s and neither the icon nor the menu item appears.
- **about** (`/about`) — what the app does and how the pages fit together.
- **rss** — the nightly newcomer digests as feeds: one item per night that
  found some, naming the jobs under their funds (the first hundred per
  fund, counting the rest).
  - `/rss-rust.xml` — rust jobs
  - `/rss-svelte.xml` — svelte jobs
  - `/rss-cpp.xml` — c++ jobs
  - `/rss-go.xml` — go jobs
  - `/rss-devops.xml` — devops jobs
  - `/rss-kotlin.xml` — kotlin jobs
  - `/rss-react.xml` — react jobs
  - `/rss-product-manager.xml` — product manager jobs
  - `/rss-software-architect.xml` — software architect jobs
  - `/rss-ux.xml` — ux & graphic design jobs

Every job row shows when the job was first encountered ("first seen"). Job
descriptions are collected too, but not shown yet.

## API

`GET /api/v1/jobs` — the jobs that turned up on the boards in a recent window
(not the ones a board's baseline import brought in), filtered, one entry per
posting — a posting several funds list comes once, naming them all — newest
first. Public and read-only; each distinct query is cached for an hour. A
misspelt or malformed parameter gets a 400 that names the problem and lists
every parameter.

| parameter | meaning |
| --- | --- |
| `days` | the window: jobs first seen in the last n days, 1–30 (default 14) |
| `since` | the window from an ISO date or time instead, at most 30 days back |
| `title` | words in the title or job function, comma-separated, any of them — whole words in any case; a space or hyphen within a word also matches none (`back end` finds Backend and Back-End); a trailing `*` matches word beginnings (`engineer*`) |
| `exclude` | words that rule a job out, matched as in `title` |
| `company` | words in the company name, matched as in `title` |
| `fund` | fund slugs, any of them |
| `topic` | the rss feeds' topics, any of them: `rust`, `svelte`, `kotlin`, `react`, `go`, `cpp`, `devops`, `product-manager`, `software-architect`, `ux` |
| `remote` | `only`, `none` or `any` (default) — as the location says |
| `region` | where the job can be done from, any of `eu`, `uk`, `europe`, `us`, `canada`, `latam`, `apac`, `mena`, `africa` — and `unknown`, a location naming no place (a bare "Remote") |
| `salary` | `only`: jobs publishing a figure |
| `currency` | only figures in this currency (an ISO code) |
| `minSalary` | a yearly figure reaching at least this much, in `currency` |
| `limit`, `offset` | paging: up to 500 a page (default 100); the answer links the next page |
| `format` | `json` (default) or `md`, a markdown list of direct links grouped by company |

Regions are read off the free-text location lines the boards publish
(`src/server/regions.ts`): countries, their regions and cities, the codes
boards abbreviate them to (`Austin, TX`, `Berlin, BE, DE`) and stretches of
the world (Europe, EMEA, LATAM…). `eu` is the EU with the countries sharing
its free movement (Norway, Iceland, Liechtenstein, Switzerland); a job named
for Europe, EMEA or the whole world counts in every region those span.

Each entry in the JSON answer carries the company, the title, `url` — the ad
itself, on the company's careers site or applicant tracking system where the
board knows it — and `boardUrl`, the `funds` listing it, the location with
`remote` and `regions`, the job function, the salary and when it was first
seen. The answer also echoes the query as understood, the total and the
window.

Remote backend jobs someone in the EU can take, from the last two weeks, as a
list of links:

```sh
curl 'https://job-alert-pax.vercel.app/api/v1/jobs?remote=only&region=eu&title=back%20end,platform,infrastructure,software%20engineer*&exclude=front%20end,mobile,ios,android&format=md'
```

## Data

- `funds` — one row per tracked board: listed job count, newcomer count, last
  fetch, last error, and the day and size of its baseline import.
- `jobs` — one row per job ever seen, keyed `fund:board-job-id`: company,
  title, the job's page on the board, the posting's own url, category (job
  function), sector (the company's industry tags), location, salary range,
  posted date, and the newcomer / baseline / enriched state.
- `job_details` — job descriptions (html or markdown, as the board delivers
  them), kept apart so listing and diffing never drag them along. Stored
  only when a description-reading feed's language turns up in the text —
  nothing else ever reads it — and one copy per posting, keyed by the apply
  link the funds share (`jobs.detailKey`: the link without the tracking tags
  boards add, but with the rest of its query, which some sites use to tell
  their postings apart — `src/shared/posting.ts`), for the jobs that appear
  after a board's baseline import. A nightly sweep drops the descriptions nobody
  references or that fall out of the feeds' thirty-day reach.

Identity is the board's own job id, so refetches are idempotent.

## Setup

```sh
pnpm install
```

Put the Supabase postgres connection string (the transaction pooler) in
`.env`:

```
DATABASE_URL=postgresql://postgres.<project-ref>:<password>@aws-1-<region>.pooler.supabase.com:6543/postgres
```

Without `DATABASE_URL`, remult falls back to JSON files in `./db/` — handy for
local experiments. Tables are created automatically on first use.

```sh
pnpm dev             # start the dev server
pnpm check           # typecheck (svelte-check)
pnpm test-scrapers   # smoke-test every board scraper outside the app
pnpm test-scrapers gv khosla   # ...or just some of them
pnpm build           # production build
```

The first fetch of a board is best run locally (dashboard → **refresh**): the
Getro boards list ten thousand jobs each, and their descriptions are fetched
one page per job in bounded passes that take several minutes in total.

## Deployment

The app is meant for Vercel (`DATABASE_URL` as an environment variable on the
project). `vercel` for a preview deploy, `vercel --prod` for production.

## Nightly refresh

`scripts/fetch-all.mjs` refreshes every fund against the deployment by calling
the same endpoints the dashboard's buttons use — the listing, then enrichment
passes until every new job has its description — and leaves what each fund
gained in `fetch-results.json`. A board just added to the code is picked up
too: its first fetch imports the baseline (the biggest boards are still best
imported locally first — see Setup). `scripts/post-rust-jobs.mjs` then announces the
night's new rust jobs on Bluesky from
[rust-job-alert.bsky.social](https://bsky.app/profile/rust-job-alert.bsky.social):
every one located in Europe as a bullet list — company and title linking to its
page on the board, the European place after it — over as many posts as it
takes, then how many new rust jobs there are in all and at how many VCs, and
last the link to the rust jobs page. A job several VCs list counts once;
"in Europe" means its location names a European country, city or code, or
Europe or EMEA as a whole (the jobs api's region classifier,
`src/server/regions.ts`). A night without any new rust job stays quiet. The
engine behind the posts is `scripts/bluesky.mjs`.

```sh
pnpm fetch-all                       # refresh every fund against production
pnpm fetch-all --only=gv,khosla      # ...or just some of them
pnpm post-rust-jobs --dry-run        # compose the bluesky post, post nothing
pnpm post-rust-jobs                  # ...and publish it
pnpm post-rust-jobs --current        # ...covering every standing rust newcomer
pnpm post-rust-jobs --check          # prove the app password still works
```

`BASE_URL` points both scripts at another deployment (e.g. a local dev
server).

`.github/workflows/daily-fetch.yml` runs the two scripts every night at 22:43
UTC (before GitHub's scheduler adds its own hours of delay); it can also be
run by hand from the Actions tab. The announcement signs as `rust-job-alert.bsky.social`
with the app password in the `BLUESKY_RUST_APP_PASSWORD` secret; without it
the step composes and posts nothing, and the refresh runs on its own.

The same digests are served as RSS feeds, straight from the database: one
item per night that found newcomers, with the jobs named under their funds
and linked to their pages on the boards. The feeds are rendered once at the
end of the nightly run — after the night has settled — and stored, so
serving them costs the database one small row rather than the whole newcomer
window per request. Each feed reaches back thirty days, every night in full:
the render asks the database only for the jobs a feed's words or stored
descriptions turn up (a substring pass, then the feed's own patterns). A
description counts only by its text, never its markup: a svelte-built
careers page's `id="svelte-announcer"` or a link to `…/bun-in-rust` names
no language.

- `/rss-rust.xml` — the rust jobs, matched as on the rust jobs page (title,
  function, or the stored description)
- `/rss-svelte.xml` — the svelte jobs: "svelte" or "sveltekit" in the title,
  the function, or the stored description, since the framework hardly ever
  makes a title
- `/rss-cpp.xml` — the c++ jobs: "c++" in the title or function, or "cpp"
  where the title is about software work — elsewhere the word is a hospital
  unit or a pension plan
- `/rss-go.xml` — the go jobs: "golang" in the title or function, or "go"
  where an engineering title names the language — "(Go)", "Go/Rust",
  "Senior Go Engineer" — rather than a product ("Monopoly GO!") or
  go-to-market; or "golang" in the stored description, since prose uses go
  for too much else to count the bare word there
- `/rss-devops.xml` — the devops jobs: "devops" or "dev ops" in the title or
  the board's job function
- `/rss-kotlin.xml` — the kotlin jobs, matched like the svelte ones
- `/rss-react.xml` — the react jobs: in a description only as the
  framework's proper name, since react is also just a verb
- `/rss-product-manager.xml` — the product manager jobs: "product manager"
  or "product management" in the title, or a job function saying literally
  "product manager" (the boards' Product Management tag also hangs on
  marketing and production roles, so it does not count on its own)
- `/rss-software-architect.xml` — the software architect jobs: "software
  architect", "software architecture" or "software engineering architect" in
  the title or function; other architects (solutions, data, cloud) stay out
- `/rss-ux.xml` — the ux & graphic design jobs: "ux", "user experience" or
  "graphic design(er)" in the title or function — never in the description,
  where every second engineering posting promises close work with the ux team

## Scrapers

`src/server/scrapers/index.ts` maps fund slugs (see `src/shared/funds.ts`) to
board scrapers. A scraper lists every job on its board and, if the board keeps
descriptions on pages of their own, knows how to fetch a job's detail:

- **Getro** boards (Khosla Ventures, Insight Partners, 2150, Accel) — `getro.ts`: the
  public search api, 20 jobs a page, paced to stay under its rate limit; the
  description and job functions come from each job page's next.js data.
- **Consider** boards (GV, 01 Advisors, Sequoia Capital) — `consider.ts`: the
  board's own search api behind a csrf handshake, up to a thousand jobs a page;
  no job pages, so a job links to its company's page on the board, and no
  descriptions of its own — those are read from the posting's applicant
  tracking system (`ats.ts`: Greenhouse, Ashby, Lever and Workday publish
  their postings through open apis; about two thirds of these boards' jobs
  sit on one of them). Getro boards fall back to the same source when a job
  page carries no description.
- **Greenhouse** boards (Flagship Pioneering) — `greenhouse.ts`: a fund's own
  greenhouse job board whose offices are the portfolio companies; one request
  lists everything, pay ranges included.
- **Y Combinator** — `ycombinator.ts`: the job search sits behind a login, so
  the board is read company by company — the jobs sitemap names the hiring
  companies, each company page embeds its current postings — and a job's own
  page is read for its description (markdown).

Jobs whose application link is a bare linkedin posting
(`…linkedin.com/jobs/view/…`) are skipped at import: getro's sourcing pads
boards with postings lifted off linkedin — spam and other companies' roles
under portfolio names — while genuine openings apply through the company's
own site or applicant tracking system. Jobs whose location names a place
outside the US and Europe (Sydney, Bengaluru, Toronto, Tel Aviv…) are
skipped too — the database is a free tier's half gigabyte, and they were a
seventh of it — while a job naming no place ("Remote", "Hybrid", an office's
name) or open to the whole world is kept; `withinReach` in
`src/server/regions.ts` decides.

Scrapers fail loudly rather than import a partial list (which would mark the
missing jobs removed, only to have them reappear as newcomers later); a failing
fund shows its error on the dashboard card while the other fetches continue.

# bisibility

<p>
  <img src="public/brand/readme-banner.svg" width="900" alt="bisibility - Your personal SEO dashboard" />
</p>

[![Live demo](https://img.shields.io/badge/demo-explore-1f6c40?style=flat&labelColor=1a3b2a)](https://demo.bisibility.com)
[![Documentation](https://img.shields.io/badge/docs-read-1f6c40?style=flat&labelColor=1a3b2a)](https://bisibility.com/docs)
[![License: AGPL-3.0-only](https://img.shields.io/badge/license-AGPL--3.0--only-1f6c40?style=flat&labelColor=1a3b2a)](LICENSE)
[![Latest public release](https://img.shields.io/github/v/release/CorgiCorner/bisibility?style=flat&label=release&labelColor=1a3b2a&color=1f6c40)](https://github.com/CorgiCorner/bisibility/releases/latest)
[![CI gate](https://img.shields.io/github/check-runs/CorgiCorner/bisibility/main?nameFilter=ci-ok&label=CI%20gate)](https://github.com/CorgiCorner/bisibility/actions/workflows/ci.yml)
[![Docker deployment guide](https://img.shields.io/badge/Docker-deploy-1f6c40?style=flat&labelColor=1a3b2a&logo=docker&logoColor=white)](https://bisibility.com/docs/self-hosting/docker)

[![Self-hosting guide](https://img.shields.io/badge/self--hosted-your%20data-1f6c40?style=flat&labelColor=1a3b2a)](https://bisibility.com/docs/self-hosting)
[![Bring your own provider keys](https://img.shields.io/badge/BYOK-your%20providers-1f6c40?style=flat&labelColor=1a3b2a)](https://bisibility.com/docs/integrations)
[![REST API with OpenAPI](https://img.shields.io/badge/REST-OpenAPI-1f6c40?style=flat&labelColor=1a3b2a&logo=openapiinitiative&logoColor=white)](https://bisibility.com/docs/api/overview)
[![MCP and agent guide](https://img.shields.io/badge/MCP-agent%20guide-1f6c40?style=flat&labelColor=1a3b2a)](https://bisibility.com/docs/agents)

**bisibility is an open source, self-hosted rank tracker and SEO tool for Google.**
It shows where your site appears in Google for the searches you care about, and how
that changes.

It is an alternative to Semrush and Ahrefs for five jobs. You can track Google
positions, research keywords, look up backlinks (links from other sites),
check a domain's estimated traffic, and run basic site audits. The keyword, backlink,
and domain data comes from DataForSEO, a paid data service. Use your own account with
it or, on the hosted Cloud, pay with prepaid Credits.

Run it on your own server with no license fee, or use our hosted Cloud.

**AI answers:** Prompt Tracker sends your questions to ChatGPT, Gemini, and Google AI
Overviews, on demand or on a schedule. It keeps each answer and the pages it cites.
It needs your own DataForSEO account, even on a Cloud plan.

**What it does not do:** it does not track rankings outside Google, write content, or
research competitors' ads. It has no keyword or backlink index of its own.

**[Explore the demo](https://demo.bisibility.com)** ·
[Get started](#get-started) ·
[Documentation](https://bisibility.com/docs)

## Sponsors

<table>
  <tr>
    <td align="center" width="240">
      <a href="https://neon.com">
        <picture>
          <source media="(prefers-color-scheme: dark)" srcset="public/brand/sponsors/neon-on-dark.svg" />
          <img src="public/brand/sponsors/neon-on-light.svg" width="180" alt="Neon" />
        </picture>
      </a>
    </td>
  </tr>
</table>

Sponsored by the [Neon Open Source Program](https://neon.com).

## Features

- **Rank Tracker**: Google positions by country or city, on desktop and mobile, with
  scheduled checks, history, alerts, and **Share of voice** against competitors.
- **Local rankings**: Google Maps positions on a grid of up to 5 x 5 points. It needs
  your own DataForSEO account.
- **Keyword Research**: ideas with search volume, difficulty, trend, and intent,
  plus weak spots in Google's top 10.
- **Backlinks**: the sites that link to you, new and lost links, and 12 months of history.
- Domain Overview: a site's organic visibility, ranked keywords, and top pages.
  It is metered. A self-hosted instance requires a bring-your-own DataForSEO connection;
  the hosted Cloud also accepts Credits. The app and REST API are available.
  See [Client versions](https://bisibility.com/docs/compatibility).
- **Prompt Tracker**: repeat prompts and compare AI answers and citations over time.
- **Site Audit**: check a sample of pages for HTTP errors and on-page issues.
- **Search Console**: imports up to 16 months of history and keeps it after Google
  drops it.
- **GA4 or Plausible**: sessions and conversions next to your rankings.

[![bisibility dashboard with synthetic ranking history](public/screenshots/dashboard-overview.png)](public/screenshots/dashboard-overview-full.png)

*Local demo with synthetic data. Select the image to view the full dashboard.*

## Get started

- **Hosted Cloud**: we run the servers. Rank checks need a paid plan. See the
  [Hosted quickstart](https://bisibility.com/docs/hosted-quickstart).
- **Self-hosted instance**: you run bisibility on your own server. You pay for the
  server and provider usage, with no subscription or license fee. See
  [Self-hosting](https://bisibility.com/docs/self-hosting).

Compare the two in [Deployment options](https://bisibility.com/docs/deployment-options).

### Try locally

You need Git, Docker with Compose, and OpenSSL. The local demo uses made-up data
and needs no provider account.

```bash
git clone https://github.com/CorgiCorner/bisibility.git bisibility
cd bisibility
./scripts/dev/bootstrap-local.sh
docker compose -f compose.yaml up -d
```

Open [localhost:3000](http://localhost:3000) and sign in with `demo@acme.dev`
and code `000000`. Anyone who reaches the demo can sign in, so keep it local.
See the [Local demo quickstart](https://bisibility.com/docs/quickstart).

## Providers and costs

Rank tracking works with DataForSEO or SerpApi. Keyword, backlink, and domain
research use DataForSEO. **Prompt Tracker** always needs your own DataForSEO key,
even on the hosted Cloud.

With your own keys, you pay providers directly. You can cap spending per project. See
[Providers](https://bisibility.com/docs/integrations) and the
[rank tracking cost calculator](https://bisibility.com/rank-tracking-cost-calculator).

## API and agents

Automate with the [REST API](https://bisibility.com/docs/api/overview), the
[TypeScript, Python, and Go SDKs](https://bisibility.com/docs/sdks/overview),
the [CLI](https://bisibility.com/docs/cli), and
[signed webhooks](https://bisibility.com/docs/api/webhooks), or connect an AI
agent through [MCP](https://bisibility.com/docs/agents).

Slack tenant delivery is available as an API-only preview. Workspace installation and channel management
are not yet exposed in the dashboard. See
[Alerts](https://bisibility.com/docs/guides/alerts).

## Feedback

[Report a bug](https://github.com/CorgiCorner/bisibility/issues/new?template=bug_report.yml) ·
[Request a feature](https://github.com/CorgiCorner/bisibility/issues/new?template=feature_request.yml) ·
[Discussions](https://github.com/CorgiCorner/bisibility/discussions) ·
[Releases](https://github.com/CorgiCorner/bisibility/releases) ·
[X](https://x.com/bisibility_com) ·
[Maker](https://x.com/msniezynski)

This repository publishes release snapshots and does not accept external pull
requests. See [Contributing](.github/CONTRIBUTING.md) for other ways to help.
Report vulnerabilities through the [Security Policy](.github/SECURITY.md), not in
a public issue.

## License

The application is [AGPL-3.0-only](LICENSE). The
Claude Code plugin ([bisibility skills](plugins/bisibility/)) is separately
[MIT licensed](plugins/bisibility/LICENSE).

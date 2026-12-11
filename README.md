# ZeusAI AI-Readiness Audit — GitHub Action

Zero-key GitHub Action that audits any website across 12 AI-Search & security readiness checks (`/llms.txt`, `OAI-SearchBot`/`GPTBot`/`PerplexityBot`/`ClaudeBot` `robots.txt` rules, Schema.org JSON-LD, OpenGraph, sitemap, HSTS, CSP, TTFB), posts an idempotent Pull Request summary with a live SVG badge, and optionally enforces a minimum quality score.

## Quick Start

```yaml
name: AI-Readiness Check
on:
  pull_request:
  push:
    branches: [main]

permissions:
  contents: read
  pull-requests: write

jobs:
  ai-readiness:
    runs-on: ubuntu-latest
    steps:
      - name: Run ZeusAI 12-Point AI-Readiness Audit
        uses: ruffy80/zeusai-audit-action@v1
        with:
          url: 'https://your-site.com'
          min-score: '80'
          comment-pr: 'true'
```

## Inputs

| Input | Required | Default | Description |
| :--- | :--- | :--- | :--- |
| `url` | Yes | — | Target website URL or domain to audit |
| `min-score` | No | `0` | Fail CI if live score is below this threshold (`0` disables failure) |
| `comment-pr` | No | `true` | Post or update a single PR comment with badge & 12-point table |
| `competitor-url` | No | `''` | Optional competitor domain for `/vs/` head-to-head link |
| `github-token` | No | `${{ github.token }}` | Token used to post PR comments |

## Outputs

- `score` — Live `0–100` score
- `passed` — Checks passed out of `12`
- `report-url` — Permanent scorecard URL (`https://zeusai.pro/audit/<host>`)
- `badge-url` — Dynamic SVG badge URL (`https://zeusai.pro/badge/<host>.svg`)

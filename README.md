![JavaScript](https://img.shields.io/badge/JavaScript-ES2022-yellow) ![Zero dependencies](https://img.shields.io/badge/dependencies-0-brightgreen) ![Tests](https://img.shields.io/badge/tests-15%2F15-brightgreen) ![License](https://img.shields.io/badge/license-MIT-blue) ![Privacy](https://img.shields.io/badge/privacy-100%25%20in--browser-purple)

# RENEWSCOPE

### Find the subscriptions your bank statement remembers — even the ones you forgot

*Drop a bank or card statement into your browser and RenewScope finds every recurring charge, flags silent price hikes, free-trial conversions and duplicate payment routes, and shows your real monthly burn. In our sample, 28 charges hid ₹3,147/month (₹37,764/year) of subscriptions — including a trial that jumped ₹199 → ₹1,999. No bank login. Nothing uploads.*

## The Problem We're Solving

Subscriptions are designed to be forgotten:

- **Paid trackers want your bank login.** Rocket Money — the best-known subscription canceller — charges a sliding **$7–14/month** for Premium and **$15/month + tax** for Premium+ (prices checked 31 Dec 2026). It also only works with US banks, and it needs you to link your accounts.
- **Prices rise silently.** Streaming and music plans raise prices a little at a time. You notice the total, never the line item.
- **Free trials convert.** A ₹199 intro month becomes ₹1,999/month while you are not looking.
- **Duplicate routes double-bill.** The same plan billed via UPI *and* card, or app store *and* direct, quietly costs 2×.
- **India runs on UPI AutoPay.** Mandates spread across GPay, PhonePe, Paytm and bank SI hubs — there is no single screen that lists them all. Your statement is the only complete record.

The cost of failure is boring and real: a few hundred to a few thousand a month, every month, for services nobody uses.

## Why a Statement Scan, Not a Bank Link

> **Your statement already knows. You don't need to hand anyone your bank login to read it.**

Every paid tracker asks for account access because that is their business model. But the detection problem is just pattern matching over dates, merchants and amounts — work a browser does in milliseconds. RenewScope does it locally: paste or drop the CSV your bank already lets you download, get the full picture, close the tab. Nothing is stored, sent or tracked.

## Demo / Live Link

**Live demo:** https://renewscope.vercel.app

The demo shows:

- **Home** — the problem, sample findings, paid-vs-free comparison
- **Scanner** — drop a CSV or paste rows; monthly/yearly burn, per-subscription cadence, next expected charge, flags, cancel checklist, copyable Markdown report
- **Checks** — every detection rule explained
- **Cancel Guide** — exact cancel paths (Netflix, ChatGPT, App Store, UPI AutoPay mandates, card SI hubs)
- **Pricing** — Rocket Money $7–15/month vs RenewScope $0
- **Guide** — export your statement and scan in one minute

## System Architecture

```mermaid
graph LR
    A[Statement CSV / pasted rows] --> B[Parser<br/>header detection, dates, amounts]
    B --> C[Merchant normaliser<br/>UPI/card narration → canonical name]
    C --> D[Recurring detector<br/>cadence, confidence]
    D --> E[Flag engine<br/>hikes, trials, duplicates, dormant]
    E --> F[Burn summary<br/>monthly / yearly / next due]
    F --> G[Web report + cancel checklist]
    F --> H[Markdown report / CLI]
    style A fill:#1a2921,color:#e8f2ec
    style F fill:#059669,color:#fff
    style G fill:#65a30d,color:#fff
    style H fill:#65a30d,color:#fff
```

## Data Flow: What Happens to a Single Charge

```mermaid
sequenceDiagram
    participant U as You
    participant P as Parser
    participant N as Normaliser
    participant D as Detector
    U->>P: 2026-12-05, UPI/NETFLIX.COM/664120, 799.00
    P->>N: date + description + debit amount
    N->>D: merchant = Netflix (Streaming), route = UPI
    D->>D: group with 5 earlier Netflix charges
    D->>D: median gap 30d → monthly; 649 → 799 = price hike; UPI + CARD routes = duplicate
    D-->>U: Netflix · monthly · ₹799 · next 2027-01-05 · flags: price-hike, duplicate-channel
```

## Pipeline / How It Works Deep Dive

### Stage 1 — Parse (`src/core.js: parseStatement`)

| Operation | What It Does | Key Output |
|---|---|---|
| Header detection | Finds the row with a date + description column | Column map |
| Column mapping | Debit/withdrawal vs credit/deposit, amount + type variants | Charge rows only |
| Plain-line mode | Parses pasted lines like `05 Jan 2026 NETFLIX 649.00` | Same charge shape |
| Date parsing | ISO, day-first `05/01/2026`, `5 Jan 2026`, `Jan 5, 2026` | `Date` objects |
| Amount parsing | Strips ₹/$/€/£, commas, `(500)` accounting negatives | Numbers |

Credits, salary and refunds are excluded — only money out can be a subscription.

### Stage 2 — Normalise merchants (`normalizeMerchant`)

| Input narration | Canonical | Category |
|---|---|---|
| `UPI/NETFLIX.COM/664120` | Netflix | Streaming |
| `OPENAI CHATGPT SUBSCRIPTION` | ChatGPT | AI |
| `APPLE.COM/BILL ICLOUD` | Apple Services | App Store |
| `UPI/JIOHOTSTAR/5512` | JioHotstar | Streaming |
| Unknown narration | Cleaned first words | Other |

30+ known merchants (global + Indian: JioHotstar, ZEE5, SonyLIV, Cult.fit, Airtel, Jio…) each carry an exact cancel hint. SIPs, EMIs, rent and insurance are labelled as what they are — never "leaks".

### Stage 3 — Detect recurring charges (`analyse`)

| Rule | Threshold | Meaning |
|---|---|---|
| Minimum charges | ≥ 2 (1 if known merchant → "possible") | One-off ≠ subscription |
| Median gap | ≥ 5 days | Daily coffee is not a subscription |
| Cadence bands | 6–8d weekly · 25–35d monthly · 80–100d quarterly · 340–395d yearly | Rhythm + monthly equivalent |
| Confidence | charge count + amount stability + cadence fit | 0–100 score |

### Stage 4 — Flag engine

| Flag | Trigger |
|---|---|
| `price-hike` | Last charge > first × 1.05 over ≥ 3 charges |
| `trial-converted` | First charge ≤ last ÷ 3 |
| `duplicate-channel` | Same merchant via 2+ routes (UPI / CARD / POS / ACH / AutoPay) |
| `dormant` | No charge for > 0.8× cadence past its due date |
| `annual` | Yearly cadence — easy to forget before renewal |

## Data / Corpus / Inputs

- Your statement CSV/TSV (bank or card, any country) or pasted rows
- Built-in sample statement (`SAMPLE` in `src/core.js`) — 28 charges with a hike, a trial conversion, a duplicate route and a dormant plan baked in
- Known-merchant table with categories and cancel hints, maintained in code

## Test Scenarios

15 tests, all passing (`npm test`, Node's built-in runner, zero dependencies):

| Area | Cases |
|---|---|
| Parsing | CSV debit/credit, plain lines, 4 date formats, currency/comma amounts |
| Normalisation | Known merchants, unknown narration cleanup |
| Detection | Monthly cadence + next due, weekly → monthly equivalent, daily charges rejected |
| Flags | Price hike, trial conversion, duplicate routes, dormant excluded from burn |
| Output | Markdown report totals, empty input safety |

Sample result: **4 active subscriptions · ₹3,147/month · ₹37,764/year**, 1 dormant, 3 price hikes, 1 trial conversion, 1 duplicate route.

## Tech Stack

| Layer | Choice | Why |
|---|---|---|
| Core | Vanilla JavaScript (ES modules) | Runs identically in browser and Node |
| Web | Static HTML/CSS, 6 pages | No build step, instant load |
| CLI | `node run.js statement.csv` | Same engine, Markdown out |
| Tests | `node --test` | Zero dependencies |
| Hosting | Vercel static | Free, global CDN |

## Project Structure

```
renewscope/
├── index.html          # Home — problem + sample findings
├── scanner.html        # The tool (drop CSV / paste rows)
├── checks.html         # Every detection rule
├── fixes.html          # Cancel guide
├── pricing.html        # Paid trackers vs free
├── guide.html          # One-minute scan guide
├── style.css           # Premium dark theme
├── src/
│   └── core.js         # Parser + normaliser + detector + report (pure, tested)
├── tests/
│   └── core.test.js    # 15 tests
├── run.js              # CLI entry
├── sample-output.txt   # Real sample report
└── package.json
```

## Getting Started

### Prerequisites

Node 18+ for CLI/tests. Any modern browser for the web tool.

### Installation

```bash
git clone https://github.com/xyvara/renewscope.git
cd renewscope
```

No `npm install` — zero dependencies.

### Run

```bash
npm test                    # 15/15
node run.js                 # sample report
node run.js statement.csv   # your statement → Markdown report
```

Or open `index.html` / use the live demo.

## Sample Output

```markdown
# RenewScope report

**4 active subscriptions · ₹3,147/month · ₹37,764/year**

| Subscription | Cadence | Charge | Per month | Next expected | Flags |
|---|---|---|---|---|---|
| ChatGPT | monthly | ₹1,999 | ₹1,999 | 2026-12-31 | price-hike, trial-converted |
| Netflix | monthly | ₹799 | ₹799 | 2027-01-05 | price-hike, duplicate-channel |
| JioHotstar | monthly | ₹299 | ₹299 | — (dormant) | dormant |
| Google One | monthly | ₹210 | ₹210 | 2027-01-03 | — |
| Spotify | monthly | ₹139 | ₹139 | 2027-01-12 | price-hike |
```

Full output in `sample-output.txt`.

## What Makes RenewScope Different

| | Rocket Money | Manual trackers (GitHub) | RenewScope |
|---|---|---|---|
| Price | $7–15/month | Free | **Free** |
| Bank login | Required | No | **Never** |
| Detection | Automatic (linked accounts) | You type every subscription | **Automatic from your statement** |
| Countries | US banks only | Any | **Any, incl. UPI AutoPay India** |
| Privacy | Your financial data on their servers | Local | **100% in-browser, MIT** |
| Price-hike / trial / duplicate flags | Partial | No | **Yes, with amounts** |

GitHub search on 31 Dec 2026: `"recurring charges detector statement csv"` returned **0 repositories**; existing subscription managers are manual-entry trackers. RenewScope is the statement-scan approach, open source.

## Roadmap

- PDF statement text extraction in-browser
- Multi-statement merge (bank + card) with cross-account duplicate detection
- Renewal calendar export (.ics) from predicted next-charge dates
- More merchant rules via community PRs — add yours in `KNOWN_MERCHANTS`

## Team / Acknowledgments

Built by **Xyvara Labs** — independent product engineering studio. Pricing research: Rocket Money Premium $7–14/month (sliding scale) and Premium+ $15/month + tax, checked 31 Dec 2026 against December 2026 pricing coverage. MIT License — use it, fork it, ship it.

# TidyData v2.1 — Privacy-First CSV, JSON & Bank Statement Cleaner

A fast, zero-dependency, **100% client-side** data cleaning workbench for spreadsheets, bank statements, CSV, TSV, and JSON files — built for both non-technical users (bookkeepers, accountants, shop owners, HR, sales, VAs) and developers.

No backend, no build step, and zero file uploads.

**Live app:** [https://tidydata.sangne.com/](https://tidydata.sangne.com/) · **Support:** `support@sangne.com`

## What's New in v2.1 — Finance & Bookkeeping Wedge

- **Bank CSV → QuickBooks / Xero (1-click Goal):** Auto-detects bookkeeping headers (`Posting Date`, `Description`, `Payee`, `Reference`, `Debit`, `Credit`, `Amount`), strips noisy bank prefixes (`POS DEBIT`, `ACH CREDIT`, `CHECKCARD 4321`, `SQ *`, `TST*`, `PAYPAL *`, `STRIPE *`) and trailing card/ref clutter (`XXXX9912`, `#12345`, `REF #...`), merges separate Debit & Credit columns into a signed Amount, and exports ready-to-import CSVs.
- **QuickBooks CSV Export:** `Date,Description,Amount` (clean ISO dates + plain signed decimals + optional UTF-8 BOM).
- **Xero CSV Export:** `*Date,*Amount,Payee,Description,Reference`.
- **Debit/Credit Split & Merge Toggles:** Combine `Debit` & `Credit` → signed `Amount` (or split signed `Amount` → positive `Debit` & `Credit`).
- **4th Sample Dataset:** `Bank Statement` (`Posting Date`, `POS DEBIT STARBUCKS`, `ACH CREDIT STRIPE PAYOUT`, `CHECKCARD PAYPAL *AWS CLOUD`, separate `Debit`/`Credit`, accounting parens, blank row, duplicate row).
- **Launch Offer Pricing:** **~~$15~~ $8.99 USD / ₫225,000 VND one-time** (`Launch Offer · 40% Off`, zero subscriptions, zero fake urgency).

## Core v2.0 Features

- **Plain-English 1-Click Goal Bar** (*"What do you want to fix today?"*): `Bank CSV → QuickBooks / Xero`, `Fix for Excel`, `Clean Contact List`, `Fix Sales / Money Sheet`, `Safe for AI / ChatGPT`.
- **Smart Auto-Detect Banner:** Summarizes detected issues in plain English with a 1-click **Fix Recommended Issues** button.
- **Health Check (`Profile`) Tab:** Per-column type detection, empty %, unique/duplicate counts, lengths, samples, and warnings for leading zeros, 15+ digit IDs, accounting negatives, invalid emails, and mixed types.
- **What Changed (`Changes`) Tab:** Cell-by-cell diff (`Row · Column · Before → After · Reason`) plus dropped duplicate & blank rows.
- **Market-Validated Excel & Numeric Fixes:** UTF-8 BOM CSV export, opt-in Excel-safe IDs (`="0901234567"`), accounting negatives `(1,250.00) → -1250.00` (prose untouched), explicit `iso-mdy` / `iso-dmy` dates.
- **Chainable Transform Pipeline:** `replace`, `rename`, `drop`, `keep`, `fillDown`, `split`, `merge`, `filter`, and `maskPii` (emails, phones, card-like digits).

## Free vs. Pro Pack (Launch Offer · 40% Off)

- **Free forever:** Core CSV/JSON cleaner, UTF-8 BOM, accounting/date/leading-zero fixes, **Health Check (`Profile`)**, **What Changed (`Changes`)**, all standard exports, and **up to 2 live Transform Pipeline steps**.
- **Pro Pack (~~$15~~ $8.99 USD / ₫225,000 VND one-time via Polar.sh):** Ready-to-import **QuickBooks & Xero CSV** workflows, bank memo cleanup & Debit/Credit merge, **unlimited** Transform Pipeline chains, **PII Redaction**, **Reusable Recipes** (Save / Export / Import JSON), and **Batch Multi-File Clean & Merge** with schema mismatch alerts.

## Project Structure

```text
apps/csv-json-cleaner/
├── CNAME                    # tidydata.sangne.com custom domain
├── index.html               # Landing page, goal bar, split-pane workbench, modals, FAQ
├── package.json             # Marks ES module type for Node 18 unit tests (zero deps)
├── README.md
├── src/
│   ├── app.js               # UI state, goal bar, auto-detect, finance toggles, pipeline, exports
│   ├── cleaner.js           # Pure ES module engine + BOM/accounting/Excel-IDs/dates/changeLog
│   ├── config.js            # App metadata, $8.99 launch pricing, Polar.sh public config
│   ├── finance.js           # Bookkeeping header detection, memo cleanup, Debit/Credit, QB/Xero
│   ├── license.js           # Polar.sh Customer Portal validation & safe localStorage helpers
│   ├── pipeline.js          # Chainable transforms, PII masking & recipe JSON validator
│   ├── profiler.js          # Column schema & data health profiler
│   ├── samples.js           # Fictional Bank Statement, Finance, CSV & Nested JSON samples
│   └── styles.css           # Precision dark/light CSS system (zero external CDNs)
└── tests/
    ├── cleaner.test.mjs     # Parser, cleaning, Excel/BOM/dates/accounting/changeLog tests
    ├── finance.test.mjs     # Bank memo cleanup, Debit/Credit, QuickBooks & Xero CSV tests
    ├── license.test.mjs     # Polar license validation & storage tests (mocked fetch)
    ├── pipeline.test.mjs    # Transform pipeline, regex guard, PII & recipe tests
    └── profiler.test.mjs    # Column profiler & health flag tests
```

## Run Locally & Test

```bash
cd apps/csv-json-cleaner
python3 -m http.server 8080
```

```bash
cd apps/csv-json-cleaner
node --test tests/*.test.mjs
```

## Polar.sh & Privacy

- **Endpoint:** `POST https://api.polar.sh/v1/customer-portal/license-keys/validate`
- **Public Organization ID:** `ea0efa81-11ce-41f2-92cf-911035e11a73`
- **Key Prefix:** `TIDY`
- **Checkout Link:** `https://buy.polar.sh/polar_cl_tbIF8KKZIw86kM14m7xs5BdcsrppeLPKhoEfm3AB0Nr`
- **Analytics:** Cookieless Cloudflare Web Analytics counts anonymous pageviews only; zero user CSV/JSON data is ever uploaded.

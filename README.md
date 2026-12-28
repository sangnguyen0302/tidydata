# TidyData v2.0 — Privacy-First CSV & JSON Cleaner & Workbench

A fast, zero-dependency, **100% client-side** data cleaning workbench for spreadsheets, CSV, TSV, and JSON files — built for both non-technical users (shop owners, accountants, HR, sales, VAs) and developers.

No backend, no build step, no third-party CDNs, and zero file uploads.

**Live app:** [https://tidydata.sangne.com/](https://tidydata.sangne.com/) · **Support:** `support@sangne.com`

## What's New in v2.0

- **Plain-English 1-Click Goal Bar** (*"What do you want to fix today?"*):
  - **Fix for Excel** (UTF-8 BOM for Vietnamese/accented/CJK text + keep leading zeros + drop blank rows)
  - **Clean Contact List** (trim spaces + dedupe + drop blank rows + Title Case headers)
  - **Fix Sales / Money Sheet** (convert `(1,250.00)` → `-1250.00`, strip currency symbols, ISO dates, drop blank rows)
  - **Safe for AI / ChatGPT** (PII redaction — Pro)
- **Smart Auto-Detect Banner:** Summarizes detected issues from your file in plain English with a 1-click **Fix Recommended Issues** button.
- **Health Check (`Profile`) Tab:** Per-column type detection, empty %, unique/duplicate counts, length range, sample values, and warning badges for leading-zero IDs, 15+ digit IDs, accounting negatives, invalid emails, and mixed types.
- **What Changed (`Changes`) Tab:** Structured cell-by-cell audit log (`Row · Column · Before → After · Reason`) plus dropped duplicate & empty row records.
- **Market-Validated Excel & Numeric Fixes:**
  - **Fix accents in Excel (UTF-8 BOM)** (default ON for CSV exports)
  - **Keep leading 0s in phones/ZIPs** (`="0901234567"` Excel-safe mode, opt-in)
  - **Turn `(250)` into `-250` & remove `$€£₫`** (never touches prose like `"pending (250)"`)
  - **ISO Date Normalization** (`Keep as-is`, `MM/DD → YYYY-MM-DD`, `DD/MM → YYYY-MM-DD`; preserves impossible dates like `2026-13-45`)
- **Chainable Transform Pipeline** (`src/pipeline.js`):
  - `replace` (literal or regex, invalid regex guarded safely), `rename`, `drop`, `keep`, `fillDown`, `split`, `merge`, `filter`, and `maskPii`.
- **3rd One-Click Sample:** `Messy Finance & Contacts` (Vietnamese/EU accented names, accounting negatives, VND/USD/EUR/GBP, leading-zero phones/ZIPs, 16-digit IDs, invalid email, blank row, card-like test number).

## Free vs. Pro ($15 one-time)

- **Free forever:** Core cleaner, UTF-8 BOM, accounting/date/leading-zero fixes, **Health Check (`Profile`)**, **What Changed (`Changes`)**, all 5 exports (`Excel CSV`, `JSON`, `TSV`, `Markdown`, `SQL`), and **up to 2 live Transform Pipeline steps**.
- **Pro Pack ($15 USD / ₫375,000 VND one-time via Polar.sh):** Unlimited chained pipeline steps, **PII Redaction** (emails, phones, card-like digits), **Reusable Recipes** (Save / Load / Export JSON / Import JSON), and **Batch Multi-File Clean & Merge** with schema mismatch alerts.

## Project Structure

```text
apps/csv-json-cleaner/
├── CNAME                    # tidydata.sangne.com custom domain
├── index.html               # Landing page, goal bar, split-pane workbench, modals, FAQ
├── package.json             # Marks ES module type for Node 18 unit tests (zero deps)
├── README.md
├── src/
│   ├── app.js               # UI state, goal bar, auto-detect, tabs, pipeline builder, downloads
│   ├── cleaner.js           # Pure ES module engine + BOM/accounting/Excel-IDs/dates/changeLog
│   ├── config.js            # App metadata, live URL, Polar.sh public config
│   ├── license.js           # Polar.sh Customer Portal validation & safe localStorage helpers
│   ├── pipeline.js          # Chainable transforms, PII masking & recipe JSON validator
│   ├── profiler.js          # Column schema & data health profiler
│   ├── samples.js           # Fictional Messy Finance, Messy CSV & Nested JSON samples
│   └── styles.css           # Precision dark/light CSS system (zero external CDNs)
└── tests/
    ├── cleaner.test.mjs     # Parser, cleaning, Excel/BOM/dates/accounting/changeLog tests
    ├── license.test.mjs     # Polar license validation & storage tests (mocked fetch)
    ├── pipeline.test.mjs    # Transform pipeline, regex guard, PII & recipe tests
    └── profiler.test.mjs    # Column profiler & health flag tests
```

## Run Locally & Test

```bash
cd apps/csv-json-cleaner
python3 -m http.server 8080
```

Run all unit tests (Node 18+, no `npm install` needed):

```bash
cd apps/csv-json-cleaner
node --test tests/*.test.mjs
```

## Polar.sh Checkout & License Key Validation

- **Endpoint:** `POST https://api.polar.sh/v1/customer-portal/license-keys/validate`
- **Public Organization ID:** `ea0efa81-11ce-41f2-92cf-911035e11a73`
- **Key Prefix:** `TIDY`
- **Checkout Link:** `https://buy.polar.sh/polar_cl_tbIF8KKZIw86kM14m7xs5BdcsrppeLPKhoEfm3AB0Nr`

> **Note:** Client-side Pro gating is stored in browser `localStorage` because TidyData has no backend server. No user CSV/JSON files are ever uploaded.

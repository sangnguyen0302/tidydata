# TidyData — Privacy-First CSV & JSON Cleaner & Formatter

A fast, zero-dependency, **100% client-side** web app and landing page for cleaning, normalizing, flattening, and exporting messy CSV, TSV, and JSON files directly in the browser.

No backend, no build step, no third-party CDNs, and zero uploads.

## Features

- **Privacy-first local processing:** Everything runs inside the browser tab using vanilla ES Modules (`FileReader`, `Blob`, Clipboard API). No analytics, cookies, or tracking scripts.
- **Auto-detect & drag-and-drop:** Paste text or drop `.csv`, `.tsv`, `.json`, or `.txt` files. Includes one-click **Messy CSV** and **Nested JSON** sample datasets.
- **RFC 4180 CSV/TSV parser:** Properly handles quoted fields with embedded commas, multi-line cells, escaped quotes (`""`), semicolons, tabs, and UTF-8 BOMs.
- **Cleaning & transform controls:**
  - Trim whitespace & collapse duplicate spaces (preserving embedded newlines)
  - Remove empty rows
  - Deduplicate rows (all columns or any selected key column)
  - Strip UTF-8 BOM, normalize line endings (`CRLF`/`CR` → `LF`), convert smart quotes & non-breaking spaces
  - Flatten nested JSON objects into dot-notation columns
  - Normalize headers (`Keep original`, `snake_case`, `camelCase`, `Title Case`) with automatic duplicate disambiguation
  - Column value helpers: text casing (`lower` / `UPPER` / `Title Case`), safe numeric extraction (currency symbols, thousands commas, accounting parentheses), and optional ISO date normalization (`YYYY-MM-DD`, US MM/DD default)
- **Live summary stats:** Rows before/after, duplicates removed, empty rows removed, cells cleaned, and column count.
- **Preview & 5 export formats:**
  - Searchable preview table (first 50 rows with horizontal scroll) and raw output view
  - Copy to clipboard or download as **CSV**, **JSON** (pretty or minified), **TSV**, **Markdown Table**, or **SQL `INSERT`** statements (editable table name + safe quote escaping)
- **Dark & light mode:** Follows system preference by default with a manual toggle.
- **Polar.sh Pro Pack checkout & license keys:** Links directly to Polar.sh one-time checkout ($15 USD / ₫375,000 VND) and validates `TIDY-...` license keys against Polar's public Customer Portal endpoint. Core single-file cleaning and all 5 export formats stay 100% free.
- **Pro features (unlocked client-side with a valid key):** Saved cleaning presets (`localStorage`) and batch multi-file cleaning & merged export.

## Project Structure

```text
apps/csv-json-cleaner/
├── index.html           # Landing page, tool UI, pricing, privacy notice, Pro modal
├── package.json         # Marks ES module type for Node 18 unit tests (zero deps)
├── README.md
├── src/
│   ├── app.js           # UI state, file/drag-drop, presets, batch merge, downloads
│   ├── cleaner.js       # Pure ES module engine (zero DOM deps, Node 18+ testable)
│   ├── config.js        # App metadata, live URL, Polar.sh public config
│   ├── license.js       # Polar.sh Customer Portal validation & safe localStorage helpers
│   ├── samples.js       # Fictional messy CSV & nested JSON samples
│   └── styles.css       # Responsive dark/light theme styles
└── tests/
    ├── cleaner.test.mjs # Cleaning/parser/export unit tests (node:test)
    └── license.test.mjs # Polar license validation & storage unit tests (mocked fetch)
```

## Run Locally

Because the app uses native ES Modules (`<script type="module">`), serve it over HTTP locally (or via any static host):

```bash
cd apps/csv-json-cleaner
python3 -m http.server 8080
```

Then open `http://localhost:8080` in your browser.

## Run Unit Tests

Requires Node 18+ (no `npm install` needed):

```bash
cd apps/csv-json-cleaner
node --test tests/*.test.mjs
```

## Polar.sh Checkout & License Key Validation

Live URL: [https://tidydata.sangne.com/](https://tidydata.sangne.com/) · Support: `support@sangne.com`

TidyData validates `TIDY-...` lifetime license keys directly in the browser using Polar's **public, unauthenticated** Customer Portal endpoint (no secret API tokens are shipped):

- **Endpoint:** `POST https://api.polar.sh/v1/customer-portal/license-keys/validate`
- **Public Organization ID:** `ea0efa81-11ce-41f2-92cf-911035e11a73`
- **Key Prefix:** `TIDY`
- **Checkout Link:** `https://buy.polar.sh/polar_cl_tbIF8KKZIw86kM14m7xs5BdcsrppeLPKhoEfm3AB0Nr` (`$15` USD / `₫375,000` VND one-time)

> **Note on static client-side gating:** Because TidyData has no backend server, the activated Pro status and saved presets are stored in browser `localStorage` after a successful Polar.sh validation call. No user data or CSV/JSON files are ever sent to Polar.sh or any other server.

To change the product, organization ID, or price later, edit [`src/config.js`](./src/config.js) and push to `main`. GitHub Pages serves the update automatically with no build step.

## Deploying to GitHub Pages (Later, When Approved)

No build step is needed because everything is plain static HTML, CSS, and ES Modules:

1. Push this directory to a GitHub repository (either as the repo root or inside `apps/csv-json-cleaner/`).
2. In the GitHub repo, go to **Settings → Pages**.
3. Under **Build and deployment**:
   - **If `index.html` is at the repo root:** Select **Deploy from a branch** → choose `main` / `/ (root)` → **Save**.
   - **If kept inside `apps/csv-json-cleaner/`:** Use **GitHub Actions** with `actions/upload-pages-artifact` pointing to `path: apps/csv-json-cleaner` and `actions/deploy-pages`.
4. (Optional) Add a custom domain in **Settings → Pages → Custom domain** with HTTPS enabled.

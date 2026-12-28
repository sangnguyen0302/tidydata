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
- **Honest Pro Pack hook:** Ready for Polar.sh one-time checkout ($19) via a single config constant — no fake checkout, no fake reviews, and no fake license bypasses.

## Project Structure

```text
apps/csv-json-cleaner/
├── index.html           # Landing page, tool UI, pricing, privacy notice, Pro modal
├── package.json         # Marks ES module type for Node 18 unit tests (zero deps)
├── README.md
├── src/
│   ├── app.js           # UI state, file/drag-drop handling, preview, clipboard, downloads
│   ├── cleaner.js       # Pure ES module engine (zero DOM deps, Node 18+ testable)
│   ├── config.js        # App metadata & POLAR_CHECKOUT_URL placeholder
│   ├── samples.js       # Fictional messy CSV & nested JSON samples
│   └── styles.css       # Responsive dark/light theme styles
└── tests/
    └── cleaner.test.mjs # Unit tests using built-in node:test & node:assert/strict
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
node --test tests/cleaner.test.mjs
```

## Plugging in Polar.sh Checkout (Later)

1. Create a one-time product ($15–$19) in your [Polar.sh](https://polar.sh/) dashboard.
2. Open [`src/config.js`](./src/config.js) and replace the placeholder URL:

   ```js
   POLAR_CHECKOUT_URL: 'https://buy.polar.sh/polar_cl_your_real_link',
   ```

3. Update `PRO_PRICE_LABEL` if you pick a different price (e.g., `'$15'`).
4. Commit and redeploy. Both the pricing card button and the Pro modal CTA automatically switch from placeholder mode to your live Polar.sh link.

## Deploying to GitHub Pages (Later, When Approved)

No build step is needed because everything is plain static HTML, CSS, and ES Modules:

1. Push this directory to a GitHub repository (either as the repo root or inside `apps/csv-json-cleaner/`).
2. In the GitHub repo, go to **Settings → Pages**.
3. Under **Build and deployment**:
   - **If `index.html` is at the repo root:** Select **Deploy from a branch** → choose `main` / `/ (root)` → **Save**.
   - **If kept inside `apps/csv-json-cleaner/`:** Use **GitHub Actions** with `actions/upload-pages-artifact` pointing to `path: apps/csv-json-cleaner` and `actions/deploy-pages`.
4. (Optional) Add a custom domain in **Settings → Pages → Custom domain** with HTTPS enabled.

import { CONFIG, isCheckoutConfigured } from './config.js';
import { DEFAULT_OPTIONS, cleanDataset, formatOutput } from './cleaner.js';
import { SAMPLE_CSV, SAMPLE_JSON } from './samples.js';

const THEME_STORAGE_KEY = 'tidydata_theme';

const FORMAT_META = {
  csv: { label: 'CSV', ext: 'csv', mime: 'text/csv;charset=utf-8' },
  json: { label: 'JSON', ext: 'json', mime: 'application/json;charset=utf-8' },
  tsv: { label: 'TSV', ext: 'tsv', mime: 'text/tab-separated-values;charset=utf-8' },
  markdown: { label: 'Markdown', ext: 'md', mime: 'text/markdown;charset=utf-8' },
  sql: { label: 'SQL', ext: 'sql', mime: 'application/sql;charset=utf-8' },
};

const state = {
  rawInput: '',
  options: { ...DEFAULT_OPTIONS },
  outputFormat: 'csv',
  outputView: 'table',
  jsonPretty: true,
  sqlTableName: 'cleaned_data',
  searchQuery: '',
  lastDataset: null,
  lastOutput: '',
  loadedFileName: '',
};

// Elements
const els = {
  brandName: document.getElementById('brand-name'),
  footerBrand: document.getElementById('footer-brand'),
  footerVersion: document.getElementById('footer-version'),
  heroPrice: document.getElementById('hero-price'),
  proPrice: document.getElementById('pro-price'),
  proTerm: document.getElementById('pro-term'),
  proCheckoutBtn: document.getElementById('pro-checkout-btn'),
  checkoutStatusNote: document.getElementById('checkout-status-note'),

  themeToggle: document.getElementById('theme-toggle'),
  dataInput: document.getElementById('data-input'),
  dropzone: document.getElementById('dropzone'),
  fileInput: document.getElementById('file-input'),
  sampleCsvBtn: document.getElementById('sample-csv-btn'),
  sampleJsonBtn: document.getElementById('sample-json-btn'),
  clearInputBtn: document.getElementById('clear-input-btn'),
  resetOptionsBtn: document.getElementById('reset-options-btn'),
  detectedBadge: document.getElementById('detected-badge'),
  inputMeta: document.getElementById('input-meta'),
  errorBanner: document.getElementById('error-banner'),
  warningBanner: document.getElementById('warning-banner'),

  optTrim: document.getElementById('opt-trim'),
  optRemoveEmpty: document.getElementById('opt-remove-empty'),
  optStandardize: document.getElementById('opt-standardize'),
  optFlattenJson: document.getElementById('opt-flatten-json'),
  optHasHeader: document.getElementById('opt-has-header'),
  optDedupe: document.getElementById('opt-dedupe'),
  optDedupeKey: document.getElementById('opt-dedupe-key'),
  optHeaderStyle: document.getElementById('opt-header-style'),
  optFormat: document.getElementById('opt-format'),
  optDelimiter: document.getElementById('opt-delimiter'),
  optColumnCase: document.getElementById('opt-column-case'),
  optColumnCaseTarget: document.getElementById('opt-column-case-target'),
  optCleanNumbers: document.getElementById('opt-clean-numbers'),
  optCleanNumbersTarget: document.getElementById('opt-clean-numbers-target'),
  cleanNumbersScopeRow: document.getElementById('clean-numbers-scope-row'),
  optNormalizeDates: document.getElementById('opt-normalize-dates'),
  optNormalizeDatesTarget: document.getElementById('opt-normalize-dates-target'),
  normalizeDatesScopeRow: document.getElementById('normalize-dates-scope-row'),

  statRows: document.getElementById('stat-rows'),
  statDupes: document.getElementById('stat-dupes'),
  statEmpty: document.getElementById('stat-empty'),
  statCells: document.getElementById('stat-cells'),
  statCols: document.getElementById('stat-cols'),

  viewTabs: Array.from(document.querySelectorAll('.seg-btn[data-view]')),
  formatTabs: Array.from(document.querySelectorAll('.format-tab[data-format]')),
  previewSearch: document.getElementById('preview-search'),
  searchOpt: document.getElementById('search-opt'),
  jsonPrettyOpt: document.getElementById('json-pretty-opt'),
  optJsonPretty: document.getElementById('opt-json-pretty'),
  sqlTableOpt: document.getElementById('sql-table-opt'),
  optSqlTable: document.getElementById('opt-sql-table'),

  copyBtn: document.getElementById('copy-output-btn'),
  downloadBtn: document.getElementById('download-output-btn'),
  tableView: document.getElementById('table-view'),
  tableEmptyState: document.getElementById('table-empty-state'),
  previewTable: document.getElementById('preview-table'),
  previewThead: document.getElementById('preview-thead'),
  previewTbody: document.getElementById('preview-tbody'),
  rawView: document.getElementById('raw-view'),
  rawOutput: document.getElementById('raw-output'),
  previewMeta: document.getElementById('preview-meta'),
  outputSizeMeta: document.getElementById('output-size-meta'),

  proModal: document.getElementById('pro-modal'),
  closeProModal: document.getElementById('close-pro-modal'),
  modalCloseBtn: document.getElementById('modal-close-btn'),
  modalFeatureNote: document.getElementById('pro-modal-feature-note'),
  modalCheckoutStatus: document.getElementById('modal-checkout-status'),
  modalCheckoutLink: document.getElementById('modal-checkout-link'),
  toast: document.getElementById('toast'),
};

let toastTimer = null;
function showToast(message) {
  els.toast.textContent = message;
  els.toast.hidden = false;
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    els.toast.hidden = true;
  }, 2400);
}

function formatBytes(bytes) {
  if (!bytes) return '0 bytes';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

// Theme handling (gracefully tolerates disabled localStorage)
function initTheme() {
  let saved = null;
  try {
    saved = localStorage.getItem(THEME_STORAGE_KEY);
  } catch {
    saved = null;
  }
  if (saved === 'light' || saved === 'dark') {
    document.documentElement.dataset.theme = saved;
  } else {
    document.documentElement.dataset.theme = 'auto';
  }
}

function toggleTheme() {
  const current = document.documentElement.dataset.theme;
  const prefersDark =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-color-scheme: dark)').matches;
  const isDark = current === 'dark' || (current === 'auto' && prefersDark);
  const next = isDark ? 'light' : 'dark';
  document.documentElement.dataset.theme = next;
  try {
    localStorage.setItem(THEME_STORAGE_KEY, next);
  } catch {
    // Ignore storage restrictions
  }
}

function initConfigUI() {
  els.brandName.textContent = CONFIG.APP_NAME;
  els.footerBrand.textContent = CONFIG.APP_NAME;
  els.footerVersion.textContent = CONFIG.VERSION;
  els.heroPrice.textContent = CONFIG.PRO_PRICE_LABEL;
  els.proPrice.textContent = CONFIG.PRO_PRICE_LABEL;
  els.proTerm.textContent = CONFIG.PRO_PRICE_TERM;

  const checkoutLive = isCheckoutConfigured();
  const priceNote = CONFIG.PRO_PRICE_NOTE || `${CONFIG.PRO_PRICE_LABEL} ${CONFIG.PRO_PRICE_TERM}`;
  if (checkoutLive) {
    els.proCheckoutBtn.href = CONFIG.POLAR_CHECKOUT_URL;
    els.proCheckoutBtn.target = '_blank';
    els.proCheckoutBtn.rel = 'noopener noreferrer';
    els.proCheckoutBtn.textContent = `Get Pro — ${CONFIG.PRO_PRICE_LABEL} ${CONFIG.PRO_PRICE_TERM}`;
    els.checkoutStatusNote.textContent = `Checkout opens on Polar.sh (${priceNote}).`;

    els.modalCheckoutLink.href = CONFIG.POLAR_CHECKOUT_URL;
    els.modalCheckoutLink.target = '_blank';
    els.modalCheckoutLink.rel = 'noopener noreferrer';
    els.modalCheckoutLink.textContent = `Buy Pro (${CONFIG.PRO_PRICE_LABEL}) on Polar.sh`;

    els.modalCheckoutStatus.textContent = '';
    const strong = document.createElement('strong');
    strong.textContent = 'Checkout opens on Polar.sh';
    const p = document.createElement('p');
    p.textContent = `Continue to Polar.sh to complete your one-time purchase (${priceNote}).`;
    els.modalCheckoutStatus.append(strong, p);
  } else {
    els.proCheckoutBtn.href = '#buy-pro';
    els.proCheckoutBtn.textContent = `Get Pro (${CONFIG.PRO_PRICE_LABEL}) — Ready for Polar.sh`;
  }
}

function openProModal(featureName) {
  if (featureName) {
    els.modalFeatureNote.textContent =
      `"${featureName}" is part of the Pro Pack. Core single-file cleaning and all 5 export formats remain free right now.`;
  } else {
    els.modalFeatureNote.textContent =
      'TidyData Pro is a one-time upgrade for repeat workflows. Core single-file cleaning and all 5 export formats remain free right now.';
  }
  if (typeof els.proModal.showModal === 'function') {
    els.proModal.showModal();
  } else if (isCheckoutConfigured()) {
    window.open(CONFIG.POLAR_CHECKOUT_URL, '_blank', 'noopener,noreferrer');
  } else {
    showToast('Pro checkout placeholder — configure Polar.sh URL in src/config.js');
  }
}

function closeProModal() {
  if (typeof els.proModal.close === 'function' && els.proModal.open) {
    els.proModal.close();
  }
}

function syncColumnDropdown(selectEl, headers, defaultLabel, currentValue) {
  const frag = document.createDocumentFragment();
  const allOpt = document.createElement('option');
  allOpt.value = '';
  allOpt.textContent = defaultLabel;
  frag.appendChild(allOpt);

  for (const h of headers) {
    const opt = document.createElement('option');
    opt.value = h;
    opt.textContent = h;
    frag.appendChild(opt);
  }

  selectEl.textContent = '';
  selectEl.appendChild(frag);
  if (currentValue && headers.includes(currentValue)) {
    selectEl.value = currentValue;
  } else {
    selectEl.value = '';
  }
}

function syncControlsFromState() {
  const o = state.options;
  els.optTrim.checked = o.trimWhitespace;
  els.optRemoveEmpty.checked = o.removeEmptyRows;
  els.optStandardize.checked = o.standardizeLineEndings;
  els.optFlattenJson.checked = o.flattenJson;
  els.optHasHeader.checked = o.hasHeader;
  els.optDedupe.checked = o.deduplicate;
  els.optHeaderStyle.value = o.headerStyle;
  els.optFormat.value = o.format;
  els.optDelimiter.value = o.delimiter;
  els.optColumnCase.value = o.columnCase;
  els.optCleanNumbers.checked = o.cleanNumbers;
  els.cleanNumbersScopeRow.hidden = !o.cleanNumbers;
  els.optNormalizeDates.checked = o.normalizeDates;
  els.normalizeDatesScopeRow.hidden = !o.normalizeDates;
  els.optDedupeKey.disabled = !o.deduplicate;
}

function readOptionsFromControls() {
  state.options.trimWhitespace = els.optTrim.checked;
  state.options.removeEmptyRows = els.optRemoveEmpty.checked;
  state.options.standardizeLineEndings = els.optStandardize.checked;
  state.options.flattenJson = els.optFlattenJson.checked;
  state.options.hasHeader = els.optHasHeader.checked;
  state.options.deduplicate = els.optDedupe.checked;
  state.options.dedupeKey = els.optDedupeKey.value;
  state.options.headerStyle = els.optHeaderStyle.value;
  state.options.format = els.optFormat.value;
  state.options.delimiter = els.optDelimiter.value;
  state.options.columnCase = els.optColumnCase.value;
  state.options.columnCaseTarget = els.optColumnCaseTarget.value;
  state.options.cleanNumbers = els.optCleanNumbers.checked;
  state.options.cleanNumbersTarget = els.optCleanNumbersTarget.value;
  state.options.normalizeDates = els.optNormalizeDates.checked;
  state.options.normalizeDatesTarget = els.optNormalizeDatesTarget.value;

  els.cleanNumbersScopeRow.hidden = !state.options.cleanNumbers;
  els.normalizeDatesScopeRow.hidden = !state.options.normalizeDates;
  els.optDedupeKey.disabled = !state.options.deduplicate;
}

function showError(message) {
  if (message) {
    els.errorBanner.textContent = message;
    els.errorBanner.hidden = false;
  } else {
    els.errorBanner.textContent = '';
    els.errorBanner.hidden = true;
  }
}

function showWarnings(warnings) {
  if (warnings && warnings.length) {
    els.warningBanner.textContent = warnings.join(' ');
    els.warningBanner.hidden = false;
  } else {
    els.warningBanner.textContent = '';
    els.warningBanner.hidden = true;
  }
}

function updateStats(stats) {
  els.statRows.textContent = `${stats.rowsBefore.toLocaleString()} → ${stats.rowsAfter.toLocaleString()}`;
  els.statDupes.textContent = stats.duplicatesRemoved.toLocaleString();
  els.statEmpty.textContent = stats.emptyRowsRemoved.toLocaleString();
  els.statCells.textContent = stats.cellsCleaned.toLocaleString();
  els.statCols.textContent = stats.columnsCount.toLocaleString();
}

function renderPreviewTable(dataset) {
  const { headers, rows } = dataset;
  if (!headers.length) {
    els.previewTable.hidden = true;
    els.tableEmptyState.hidden = false;
    els.previewMeta.textContent = 'Showing 0 rows';
    return;
  }

  const query = state.searchQuery.trim().toLowerCase();
  const filteredRows = query
    ? rows.filter((r) => r.some((cell) => String(cell).toLowerCase().includes(query)))
    : rows;

  const limit = CONFIG.PREVIEW_ROW_LIMIT;
  const visibleRows = filteredRows.slice(0, limit);

  // Build thead safely using textContent
  const theadFrag = document.createDocumentFragment();
  const headTr = document.createElement('tr');
  const numTh = document.createElement('th');
  numTh.className = 'row-num';
  numTh.textContent = '#';
  headTr.appendChild(numTh);

  for (const h of headers) {
    const th = document.createElement('th');
    th.textContent = h;
    headTr.appendChild(th);
  }
  theadFrag.appendChild(headTr);
  els.previewThead.textContent = '';
  els.previewThead.appendChild(theadFrag);

  // Build tbody safely using textContent (XSS-safe for any CSV/JSON payload)
  const tbodyFrag = document.createDocumentFragment();
  if (visibleRows.length === 0) {
    const tr = document.createElement('tr');
    const td = document.createElement('td');
    td.colSpan = headers.length + 1;
    td.className = 'muted';
    td.textContent = query
      ? `No rows match "${state.searchQuery}".`
      : 'No data rows after cleaning (header only).';
    tr.appendChild(td);
    tbodyFrag.appendChild(tr);
  } else {
    visibleRows.forEach((row, idx) => {
      const tr = document.createElement('tr');
      const idxTd = document.createElement('td');
      idxTd.className = 'row-num';
      idxTd.textContent = String(idx + 1);
      tr.appendChild(idxTd);

      for (let c = 0; c < headers.length; c += 1) {
        const td = document.createElement('td');
        td.textContent = row[c] ?? '';
        tr.appendChild(td);
      }
      tbodyFrag.appendChild(tr);
    });
  }

  els.previewTbody.textContent = '';
  els.previewTbody.appendChild(tbodyFrag);

  els.tableEmptyState.hidden = true;
  els.previewTable.hidden = false;

  const totalLabel = query
    ? `${filteredRows.length.toLocaleString()} matching (of ${rows.length.toLocaleString()})`
    : `${rows.length.toLocaleString()} total`;
  els.previewMeta.textContent =
    filteredRows.length > limit
      ? `Showing first ${limit} of ${totalLabel}`
      : `Showing ${visibleRows.length.toLocaleString()} of ${totalLabel}`;
}

function updateOutputView() {
  const hasData = Boolean(state.lastDataset && state.lastDataset.headers.length > 0);
  const meta = FORMAT_META[state.outputFormat];

  els.downloadBtn.textContent = `Download ${meta.label}`;
  els.copyBtn.disabled = !hasData;
  els.downloadBtn.disabled = !hasData;

  els.jsonPrettyOpt.hidden = state.outputFormat !== 'json';
  els.sqlTableOpt.hidden = state.outputFormat !== 'sql';
  els.searchOpt.hidden = state.outputView !== 'table';

  for (const tab of els.viewTabs) {
    const active = tab.dataset.view === state.outputView;
    tab.classList.toggle('is-active', active);
    tab.setAttribute('aria-selected', String(active));
  }

  for (const btn of els.formatTabs) {
    btn.classList.toggle('is-active', btn.dataset.format === state.outputFormat);
  }

  els.tableView.hidden = state.outputView !== 'table';
  els.rawView.hidden = state.outputView !== 'raw';

  if (!hasData) {
    state.lastOutput = '';
    els.rawOutput.value = '';
    els.outputSizeMeta.textContent = '0 chars';
    renderPreviewTable({ headers: [], rows: [] });
    return;
  }

  state.lastOutput = formatOutput(state.lastDataset, state.outputFormat, {
    jsonPretty: state.jsonPretty,
    sqlTableName: state.sqlTableName,
  });
  els.rawOutput.value = state.lastOutput;
  els.outputSizeMeta.textContent = `${state.lastOutput.length.toLocaleString()} chars · ${meta.label}`;

  renderPreviewTable(state.lastDataset);
}

function processInput() {
  const text = els.dataInput.value;
  state.rawInput = text;

  try {
    const dataset = cleanDataset(text, state.options);
    state.lastDataset = dataset;
    showError('');
    showWarnings(dataset.warnings);

    // Update badge
    if (dataset.detectedFormat === 'empty') {
      els.detectedBadge.textContent = 'Ready';
      els.detectedBadge.classList.remove('is-detected');
    } else {
      const label =
        dataset.detectedFormat === 'csv'
          ? `CSV (${dataset.delimiter === ';' ? ';' : dataset.delimiter === '\t' ? 'tab' : ','})`
          : dataset.detectedFormat.toUpperCase();
      els.detectedBadge.textContent = label;
      els.detectedBadge.classList.add('is-detected');
    }

    const filePrefix = state.loadedFileName ? `${state.loadedFileName} · ` : '';
    els.inputMeta.textContent = `${filePrefix}${formatBytes(dataset.stats.inputBytes)} · Processed purely in memory`;

    // Sync column dropdowns while keeping user selection valid
    syncColumnDropdown(
      els.optDedupeKey,
      dataset.headers,
      'All columns (exact row match)',
      state.options.dedupeKey
    );
    syncColumnDropdown(
      els.optColumnCaseTarget,
      dataset.headers,
      'All columns',
      state.options.columnCaseTarget
    );
    syncColumnDropdown(
      els.optCleanNumbersTarget,
      dataset.headers,
      'All numeric-looking columns',
      state.options.cleanNumbersTarget
    );
    syncColumnDropdown(
      els.optNormalizeDatesTarget,
      dataset.headers,
      'All date-looking columns',
      state.options.normalizeDatesTarget
    );

    // Reflect normalized selection back in state if a header vanished after style change
    state.options.dedupeKey = els.optDedupeKey.value;
    state.options.columnCaseTarget = els.optColumnCaseTarget.value;
    state.options.cleanNumbersTarget = els.optCleanNumbersTarget.value;
    state.options.normalizeDatesTarget = els.optNormalizeDatesTarget.value;

    updateStats(dataset.stats);
    updateOutputView();
  } catch (err) {
    state.lastDataset = null;
    els.detectedBadge.textContent = 'Error';
    els.detectedBadge.classList.remove('is-detected');
    showError(err instanceof Error ? err.message : String(err));
    showWarnings([]);
    updateStats({
      rowsBefore: 0,
      rowsAfter: 0,
      duplicatesRemoved: 0,
      emptyRowsRemoved: 0,
      cellsCleaned: 0,
      columnsCount: 0,
    });
    updateOutputView();
  }
}

function loadFile(file) {
  if (!file) return;
  const maxBytes = CONFIG.MAX_RECOMMENDED_FILE_MB * 1024 * 1024;
  if (file.size > maxBytes) {
    showWarnings([
      `Large file (${formatBytes(file.size)}) — browser processing may take a moment.`,
    ]);
  }

  const reader = new FileReader();
  reader.onload = () => {
    state.loadedFileName = file.name;
    els.dataInput.value = typeof reader.result === 'string' ? reader.result : '';
    processInput();
    showToast(`Loaded ${file.name} locally`);
  };
  reader.onerror = () => {
    showError(`Could not read "${file.name}". Please check file permissions and try again.`);
  };
  reader.readAsText(file);
}

async function copyOutput() {
  if (!state.lastOutput) return;
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(state.lastOutput);
    } else {
      const temp = document.createElement('textarea');
      temp.value = state.lastOutput;
      temp.style.position = 'fixed';
      temp.style.opacity = '0';
      document.body.appendChild(temp);
      temp.select();
      document.execCommand('copy');
      temp.remove();
    }
    const label = FORMAT_META[state.outputFormat].label;
    showToast(`Copied ${label} output to clipboard`);
  } catch {
    showToast('Clipboard blocked — switch to Raw output and press Ctrl/Cmd+C');
  }
}

function downloadOutput() {
  if (!state.lastOutput) return;
  const meta = FORMAT_META[state.outputFormat];
  const baseName = state.loadedFileName
    ? state.loadedFileName.replace(/\.[^.]+$/, '')
    : 'tidydata';
  const fileName = `${baseName}-clean.${meta.ext}`;

  const blob = new Blob([state.lastOutput], { type: meta.mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  showToast(`Downloaded ${fileName}`);
}

let inputTimer = null;
function scheduleProcess() {
  if (inputTimer) clearTimeout(inputTimer);
  inputTimer = setTimeout(processInput, 80);
}

function bindEvents() {
  els.themeToggle.addEventListener('click', toggleTheme);

  els.dataInput.addEventListener('input', () => {
    state.loadedFileName = '';
    scheduleProcess();
  });

  els.sampleCsvBtn.addEventListener('click', () => {
    state.loadedFileName = 'orders_messy.csv';
    els.dataInput.value = SAMPLE_CSV;
    processInput();
    showToast('Loaded messy CSV sample');
  });

  els.sampleJsonBtn.addEventListener('click', () => {
    state.loadedFileName = 'users_nested.json';
    els.dataInput.value = SAMPLE_JSON;
    processInput();
    showToast('Loaded nested JSON sample');
  });

  els.clearInputBtn.addEventListener('click', () => {
    state.loadedFileName = '';
    state.searchQuery = '';
    els.previewSearch.value = '';
    els.dataInput.value = '';
    processInput();
    els.dataInput.focus();
  });

  els.resetOptionsBtn.addEventListener('click', () => {
    state.options = { ...DEFAULT_OPTIONS };
    syncControlsFromState();
    processInput();
    showToast('Cleaning options reset');
  });

  els.fileInput.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (file) loadFile(file);
    els.fileInput.value = '';
  });

  // Drag & drop
  let dragDepth = 0;
  els.dropzone.addEventListener('dragenter', (e) => {
    e.preventDefault();
    dragDepth += 1;
    els.dropzone.classList.add('is-dragover');
  });
  els.dropzone.addEventListener('dragover', (e) => {
    e.preventDefault();
  });
  els.dropzone.addEventListener('dragleave', () => {
    dragDepth = Math.max(0, dragDepth - 1);
    if (dragDepth === 0) els.dropzone.classList.remove('is-dragover');
  });
  els.dropzone.addEventListener('drop', (e) => {
    e.preventDefault();
    dragDepth = 0;
    els.dropzone.classList.remove('is-dragover');
    const file = e.dataTransfer?.files?.[0];
    if (file) loadFile(file);
  });

  // Option controls
  const optionEls = [
    els.optTrim,
    els.optRemoveEmpty,
    els.optStandardize,
    els.optFlattenJson,
    els.optHasHeader,
    els.optDedupe,
    els.optDedupeKey,
    els.optHeaderStyle,
    els.optFormat,
    els.optDelimiter,
    els.optColumnCase,
    els.optColumnCaseTarget,
    els.optCleanNumbers,
    els.optCleanNumbersTarget,
    els.optNormalizeDates,
    els.optNormalizeDatesTarget,
  ];
  for (const el of optionEls) {
    el.addEventListener('change', () => {
      readOptionsFromControls();
      processInput();
    });
  }

  // Output view tabs
  for (const tab of els.viewTabs) {
    tab.addEventListener('click', () => {
      state.outputView = tab.dataset.view;
      updateOutputView();
    });
  }

  // Output format tabs
  for (const tab of els.formatTabs) {
    tab.addEventListener('click', () => {
      state.outputFormat = tab.dataset.format;
      updateOutputView();
    });
  }

  els.previewSearch.addEventListener('input', () => {
    state.searchQuery = els.previewSearch.value;
    if (state.lastDataset) renderPreviewTable(state.lastDataset);
  });

  els.optJsonPretty.addEventListener('change', () => {
    state.jsonPretty = els.optJsonPretty.checked;
    updateOutputView();
  });

  els.optSqlTable.addEventListener('input', () => {
    state.sqlTableName = els.optSqlTable.value;
    updateOutputView();
  });

  els.copyBtn.addEventListener('click', copyOutput);
  els.downloadBtn.addEventListener('click', downloadOutput);

  // Pro modal hooks (only intercept #buy-pro when checkout URL is still placeholder)
  document.querySelectorAll('.pro-trigger').forEach((btn) => {
    btn.addEventListener('click', () => openProModal(btn.dataset.proFeature));
  });

  els.proCheckoutBtn.addEventListener('click', (e) => {
    if (!isCheckoutConfigured()) {
      e.preventDefault();
      openProModal('Pro Pack checkout');
    }
  });

  els.modalCheckoutLink.addEventListener('click', (e) => {
    if (!isCheckoutConfigured()) {
      e.preventDefault();
      showToast('Set CONFIG.POLAR_CHECKOUT_URL in src/config.js when ready.');
    }
  });

  els.closeProModal.addEventListener('click', closeProModal);
  els.modalCloseBtn.addEventListener('click', closeProModal);
  els.proModal.addEventListener('click', (e) => {
    if (e.target === els.proModal) closeProModal();
  });
}

// Initialize app
initTheme();
initConfigUI();
syncControlsFromState();
bindEvents();

// Pre-load the messy CSV sample? Keep empty with clear CTA so users see the true state,
// OR leave empty with instant sample buttons. Let's keep clean empty state + crisp sample buttons.
processInput();

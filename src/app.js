import { CONFIG, isCheckoutConfigured } from './config.js';
import {
  DEFAULT_OPTIONS,
  cleanDataset,
  formatOutput,
  resolveDateMode,
  toCSV,
} from './cleaner.js';
import { profileDataset } from './profiler.js';
import {
  FREE_PIPELINE_LIMIT,
  PIPELINE_RULE_META,
  applyPipeline,
  parseRecipeJson,
} from './pipeline.js';
import {
  cleanBankDescription,
  detectBookkeepingColumns,
  exportQuickBooksCsv,
  exportXeroCsv,
  hasBankMemoNoise,
  mergeDebitCredit,
  splitSignedAmount,
} from './finance.js';
import {
  clearStoredLicense,
  loadStoredLicense,
  maskLicenseKey,
  saveStoredLicense,
  validateLicenseKey,
} from './license.js';
import { SAMPLE_BANK_CSV, SAMPLE_CSV, SAMPLE_FINANCE_CSV, SAMPLE_JSON } from './samples.js';

const THEME_STORAGE_KEY = 'tidydata_theme';
const PRESETS_STORAGE_KEY = 'tidydata_presets';

const FORMAT_META = {
  csv: { label: 'CSV', ext: 'csv', suffix: 'clean', mime: 'text/csv;charset=utf-8' },
  quickbooks: { label: 'QuickBooks CSV', ext: 'csv', suffix: 'quickbooks', mime: 'text/csv;charset=utf-8' },
  xero: { label: 'Xero CSV', ext: 'csv', suffix: 'xero', mime: 'text/csv;charset=utf-8' },
  json: { label: 'JSON', ext: 'json', suffix: 'clean', mime: 'application/json;charset=utf-8' },
  tsv: { label: 'TSV', ext: 'tsv', suffix: 'clean', mime: 'text/tab-separated-values;charset=utf-8' },
  markdown: { label: 'Markdown', ext: 'md', suffix: 'clean', mime: 'text/markdown;charset=utf-8' },
  sql: { label: 'SQL', ext: 'sql', suffix: 'clean', mime: 'application/sql;charset=utf-8' },
};

const state = {
  rawInput: '',
  options: {
    ...DEFAULT_OPTIONS,
    normalizeDates: 'off',
    cleanBankMemo: false,
    mergeDebitCredit: false,
    splitSignedAmount: false,
  },
  pipeline: [],
  outputFormat: 'csv',
  outputView: 'table', // 'table' | 'profile' | 'changes' | 'raw'
  jsonPretty: true,
  sqlTableName: 'cleaned_data',
  searchQuery: '',
  lastDataset: null,
  lastProfile: null,
  lastPipelineResult: null,
  lastOutput: '',
  loadedFileName: '',
  license: null,
  presets: [],
  batchDataset: null,
};

const els = {
  brandName: document.getElementById('brand-name'),
  footerBrand: document.getElementById('footer-brand'),
  footerVersion: document.getElementById('footer-version'),
  heroPrice: document.getElementById('hero-price'),
  proDiscountBadge: document.getElementById('pro-discount-badge'),
  proRegularPrice: document.getElementById('pro-regular-price'),
  proPrice: document.getElementById('pro-price'),
  proTerm: document.getElementById('pro-term'),
  proCheckoutBtn: document.getElementById('pro-checkout-btn'),
  checkoutStatusNote: document.getElementById('checkout-status-note'),

  themeToggle: document.getElementById('theme-toggle'),
  topbarProCta: document.getElementById('topbar-pro-cta'),
  heroBankBtn: document.getElementById('hero-bank-btn'),
  heroFinanceBtn: document.getElementById('hero-finance-btn'),
  heroCsvBtn: document.getElementById('hero-csv-btn'),
  heroJsonBtn: document.getElementById('hero-json-btn'),
  heroFileInput: document.getElementById('hero-file-input'),
  goalBankBtn: document.getElementById('goal-bank-btn'),
  goalExcelBtn: document.getElementById('goal-excel-btn'),
  goalContactsBtn: document.getElementById('goal-contacts-btn'),
  goalMoneyBtn: document.getElementById('goal-money-btn'),
  goalAiSafeBtn: document.getElementById('goal-ai-safe-btn'),
  goalAiProChip: document.getElementById('goal-ai-pro-chip'),
  smartDetectBanner: document.getElementById('smart-detect-banner'),
  smartDetectMessage: document.getElementById('smart-detect-message'),
  smartFixBtn: document.getElementById('smart-fix-btn'),
  proStatusBtn: document.getElementById('pro-status-btn'),
  batchFilesBtn: document.getElementById('batch-files-btn'),
  batchProChip: document.getElementById('batch-pro-chip'),
  presetsBtn: document.getElementById('presets-btn'),
  presetsProChip: document.getElementById('presets-pro-chip'),
  openLicenseModalBtn: document.getElementById('open-license-modal-btn'),
  footerSiteLink: document.getElementById('footer-site-link'),
  footerSupportLink: document.getElementById('footer-support-link'),

  dataInput: document.getElementById('data-input'),
  dropzone: document.getElementById('dropzone'),
  fileInput: document.getElementById('file-input'),
  sampleBankBtn: document.getElementById('sample-bank-btn'),
  sampleFinanceBtn: document.getElementById('sample-finance-btn'),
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
  optIncludeBom: document.getElementById('opt-include-bom'),
  optExcelSafeIds: document.getElementById('opt-excel-safe-ids'),
  optCleanBankMemo: document.getElementById('opt-clean-bank-memo'),
  optMergeDebitCredit: document.getElementById('opt-merge-debit-credit'),
  optSplitSignedAmount: document.getElementById('opt-split-signed-amount'),

  statRows: document.getElementById('stat-rows'),
  statDupes: document.getElementById('stat-dupes'),
  statEmpty: document.getElementById('stat-empty'),
  statCells: document.getElementById('stat-cells'),
  statCols: document.getElementById('stat-cols'),

  viewTabs: Array.from(document.querySelectorAll('.seg-btn[data-view]')),
  formatTabs: Array.from(document.querySelectorAll('.format-tab[data-format]')),
  profileIssueBadge: document.getElementById('profile-issue-badge'),
  changesCountBadge: document.getElementById('changes-count-badge'),
  previewSearch: document.getElementById('preview-search'),
  searchOpt: document.getElementById('search-opt'),
  csvBomOpt: document.getElementById('csv-bom-opt'),
  csvExcelIdsOpt: document.getElementById('csv-excel-ids-opt'),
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
  profileView: document.getElementById('profile-view'),
  profileSummaryBar: document.getElementById('profile-summary-bar'),
  profileTable: document.getElementById('profile-table'),
  profileTbody: document.getElementById('profile-tbody'),
  profileEmptyState: document.getElementById('profile-empty-state'),
  changesView: document.getElementById('changes-view'),
  changesSummaryBar: document.getElementById('changes-summary-bar'),
  changesTable: document.getElementById('changes-table'),
  changesTbody: document.getElementById('changes-tbody'),
  changesEmptyState: document.getElementById('changes-empty-state'),
  rawView: document.getElementById('raw-view'),
  rawOutput: document.getElementById('raw-output'),
  previewMeta: document.getElementById('preview-meta'),
  outputSizeMeta: document.getElementById('output-size-meta'),

  pipelineToggleBtn: document.getElementById('pipeline-toggle-btn'),
  pipelineBody: document.getElementById('pipeline-body'),
  pipelineCountBadge: document.getElementById('pipeline-count-badge'),
  quickPiiBtn: document.getElementById('quick-pii-btn'),
  piiProChip: document.getElementById('pii-pro-chip'),
  pipelineClearBtn: document.getElementById('pipeline-clear-btn'),
  pipelineAddForm: document.getElementById('pipeline-add-form'),
  ruleTypeSelect: document.getElementById('rule-type-select'),
  ruleDynamicFields: document.getElementById('rule-dynamic-fields'),
  pipelineRulesList: document.getElementById('pipeline-rules-list'),

  proModal: document.getElementById('pro-modal'),
  closeProModal: document.getElementById('close-pro-modal'),
  modalCloseBtn: document.getElementById('modal-close-btn'),
  modalFeatureNote: document.getElementById('pro-modal-feature-note'),
  modalCheckoutStatus: document.getElementById('modal-checkout-status'),
  modalCheckoutLink: document.getElementById('modal-checkout-link'),
  licenseForm: document.getElementById('license-form'),
  licenseKeyInput: document.getElementById('license-key-input'),
  activateLicenseBtn: document.getElementById('activate-license-btn'),
  licenseStatus: document.getElementById('license-status'),
  licenseActivePanel: document.getElementById('license-active-panel'),
  activeKeyMasked: document.getElementById('active-key-masked'),
  activeKeyMeta: document.getElementById('active-key-meta'),
  removeLicenseBtn: document.getElementById('remove-license-btn'),

  presetsModal: document.getElementById('presets-modal'),
  closePresetsModal: document.getElementById('close-presets-modal'),
  presetsCloseBtn: document.getElementById('presets-close-btn'),
  presetSaveForm: document.getElementById('preset-save-form'),
  presetNameInput: document.getElementById('preset-name-input'),
  exportRecipeBtn: document.getElementById('export-recipe-btn'),
  importRecipeInput: document.getElementById('import-recipe-input'),
  presetsList: document.getElementById('presets-list'),

  batchModal: document.getElementById('batch-modal'),
  closeBatchModal: document.getElementById('close-batch-modal'),
  batchCloseBtn: document.getElementById('batch-close-btn'),
  batchFileInput: document.getElementById('batch-file-input'),
  batchSchemaAlert: document.getElementById('batch-schema-alert'),
  batchSummaryMeta: document.getElementById('batch-summary-meta'),
  batchResultsWrap: document.getElementById('batch-results-wrap'),
  batchResultsBody: document.getElementById('batch-results-body'),
  batchLoadEditorBtn: document.getElementById('batch-load-editor-btn'),
  batchDownloadBtn: document.getElementById('batch-download-btn'),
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

function initTheme() {
  let saved = null;
  try {
    saved = localStorage.getItem(THEME_STORAGE_KEY);
  } catch {
    saved = null;
  }
  document.documentElement.dataset.theme = saved === 'light' ? 'light' : 'dark';
}

function toggleTheme() {
  const isDark = document.documentElement.dataset.theme !== 'light';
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
  if (els.heroPrice) els.heroPrice.textContent = CONFIG.PRO_PRICE_LABEL;
  if (els.topbarProCta) els.topbarProCta.textContent = `Unlock Pro — ${CONFIG.PRO_PRICE_LABEL}`;
  if (els.proDiscountBadge && CONFIG.PRO_DISCOUNT_BADGE) {
    els.proDiscountBadge.textContent = CONFIG.PRO_DISCOUNT_BADGE;
  }
  if (els.proRegularPrice && CONFIG.PRO_REGULAR_PRICE_LABEL) {
    els.proRegularPrice.textContent = CONFIG.PRO_REGULAR_PRICE_LABEL;
  }
  els.proPrice.textContent = CONFIG.PRO_PRICE_LABEL;
  els.proTerm.textContent = CONFIG.PRO_PRICE_TERM;
  els.footerSiteLink.href = CONFIG.SITE_URL;
  els.footerSiteLink.textContent = CONFIG.SITE_URL.replace(/^https?:\/\//, '').replace(/\/$/, '');
  els.footerSupportLink.href = `mailto:${CONFIG.SUPPORT_EMAIL}`;
  els.footerSupportLink.textContent = CONFIG.SUPPORT_EMAIL;

  const checkoutLive = isCheckoutConfigured();
  const priceNote = CONFIG.PRO_PRICE_NOTE || `${CONFIG.PRO_PRICE_LABEL} ${CONFIG.PRO_PRICE_TERM}`;
  if (checkoutLive) {
    els.proCheckoutBtn.href = CONFIG.POLAR_CHECKOUT_URL;
    els.proCheckoutBtn.target = '_blank';
    els.proCheckoutBtn.rel = 'noopener noreferrer';
    els.proCheckoutBtn.textContent = `Get Pro — ${CONFIG.PRO_PRICE_LABEL} ${CONFIG.PRO_PRICE_TERM}`;
    els.checkoutStatusNote.textContent = `Opens on Polar.sh · ${priceNote}`;

    els.modalCheckoutLink.href = CONFIG.POLAR_CHECKOUT_URL;
    els.modalCheckoutLink.target = '_blank';
    els.modalCheckoutLink.rel = 'noopener noreferrer';
    els.modalCheckoutLink.textContent = `Buy Pro (${CONFIG.PRO_PRICE_LABEL}) on Polar.sh`;

    els.modalCheckoutStatus.textContent = '';
    const strong = document.createElement('strong');
    strong.textContent = 'Checkout opens on Polar.sh';
    const p = document.createElement('p');
    p.textContent = `Continue to Polar.sh to complete your one-time purchase (${priceNote}) and receive your ${CONFIG.POLAR_LICENSE_PREFIX}-... license key.`;
    els.modalCheckoutStatus.append(strong, p);
  }
}

function isProActive() {
  return Boolean(state.license && state.license.status === 'granted' && state.license.key);
}

function setLicenseStatus(message, isValid = false) {
  if (!message) {
    els.licenseStatus.hidden = true;
    els.licenseStatus.textContent = '';
    els.licenseStatus.classList.remove('is-valid', 'is-error');
    return;
  }
  els.licenseStatus.textContent = message;
  els.licenseStatus.classList.toggle('is-valid', isValid);
  els.licenseStatus.classList.toggle('is-error', !isValid);
  els.licenseStatus.hidden = false;
}

function updateProUI() {
  const active = isProActive();
  els.proStatusBtn.hidden = !active;
  if (els.topbarProCta) els.topbarProCta.hidden = active;
  els.batchProChip.hidden = active;
  els.presetsProChip.hidden = active;
  els.piiProChip.hidden = active;
  if (els.goalAiProChip) els.goalAiProChip.hidden = active;
  els.licenseForm.hidden = active;
  els.licenseActivePanel.hidden = !active;
  els.modalCheckoutStatus.hidden = active;
  els.modalCheckoutLink.hidden = active;

  if (active) {
    els.activeKeyMasked.textContent = maskLicenseKey(state.license.key);
    els.activeKeyMeta.textContent = state.license.expiresAt
      ? `Valid until ${state.license.expiresAt.slice(0, 10)}`
      : 'Lifetime license';
    els.openLicenseModalBtn.textContent = `Pro Active (${maskLicenseKey(state.license.key)}) — Manage`;
    els.modalCloseBtn.textContent = 'Done';
  } else {
    els.openLicenseModalBtn.textContent = 'Already have a license key? Activate';
    els.modalCloseBtn.textContent = 'Keep Using Free Tool';
  }

  updatePipelineBadge();
}

function updatePipelineBadge() {
  const enabledCount = state.pipeline.filter((r) => r.enabled !== false).length;
  if (isProActive()) {
    els.pipelineCountBadge.textContent = `${enabledCount} active · Pro Unlimited`;
    els.pipelineCountBadge.classList.add('is-detected');
  } else {
    els.pipelineCountBadge.textContent = `${enabledCount} / ${FREE_PIPELINE_LIMIT} free`;
    els.pipelineCountBadge.classList.toggle('is-detected', enabledCount > 0);
  }
}

function openProModal(featureName) {
  if (featureName) {
    els.modalFeatureNote.textContent =
      `"${featureName}" is part of the Pro Pack (${CONFIG.PRO_PRICE_LABEL} one-time launch price, 40% off regular ${CONFIG.PRO_REGULAR_PRICE_LABEL}). Core cleaning, Health Check, What Changed, exports, and 2 pipeline steps stay free.`;
  } else {
    els.modalFeatureNote.textContent =
      'Unlock unlimited Transform Pipeline rules, PII Redaction, JSON recipe import/export, and Batch multi-file merging alongside QuickBooks/Xero workflows with a one-time license.';
  }
  if (typeof els.proModal.showModal === 'function') {
    els.proModal.showModal();
  }
}

function closeProModal() {
  if (typeof els.proModal.close === 'function' && els.proModal.open) {
    els.proModal.close();
  }
}

function loadPresetsFromStorage() {
  try {
    const raw = localStorage.getItem(PRESETS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function savePresetsToStorage() {
  try {
    localStorage.setItem(PRESETS_STORAGE_KEY, JSON.stringify(state.presets));
  } catch {
    // Ignore storage restrictions
  }
}

function renderPresetsList() {
  els.presetsList.textContent = '';
  if (!state.presets.length) {
    const empty = document.createElement('p');
    empty.className = 'muted';
    empty.textContent = 'No recipes saved yet. Configure rules & pipeline steps and save one above.';
    els.presetsList.appendChild(empty);
    return;
  }

  state.presets.forEach((preset, idx) => {
    const row = document.createElement('div');
    row.className = 'preset-item';

    const info = document.createElement('div');
    const name = document.createElement('div');
    name.className = 'preset-item-name';
    name.textContent = preset.name;
    const meta = document.createElement('div');
    meta.className = 'preset-item-meta';
    const o = preset.options || {};
    const stepCount = Array.isArray(preset.pipeline) ? preset.pipeline.length : 0;
    meta.textContent = `headers: ${o.headerStyle || 'keep'} · dedupe: ${o.deduplicate ? 'on' : 'off'} · pipeline: ${stepCount} step(s)`;
    info.append(name, meta);

    const actions = document.createElement('div');
    actions.className = 'preset-item-actions';

    const applyBtn = document.createElement('button');
    applyBtn.type = 'button';
    applyBtn.className = 'btn btn-soft btn-xs';
    applyBtn.textContent = 'Apply';
    applyBtn.addEventListener('click', () => {
      state.options = { ...DEFAULT_OPTIONS, ...preset.options };
      state.pipeline = Array.isArray(preset.pipeline)
        ? preset.pipeline.map((r) => ({ ...r }))
        : [];
      syncControlsFromState();
      renderPipelineRules();
      processInput();
      if (els.presetsModal.open) els.presetsModal.close();
      showToast(`Applied recipe "${preset.name}"`);
    });

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'btn btn-ghost btn-xs';
    delBtn.textContent = 'Delete';
    delBtn.addEventListener('click', () => {
      state.presets.splice(idx, 1);
      savePresetsToStorage();
      renderPresetsList();
      showToast(`Deleted recipe "${preset.name}"`);
    });

    actions.append(applyBtn, delBtn);
    row.append(info, actions);
    els.presetsList.appendChild(row);
  });
}

function downloadBlob(content, fileName, mime) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function exportCurrentRecipe() {
  const name = els.presetNameInput.value.trim() || 'tidydata-recipe';
  const payload = {
    app: 'TidyData',
    version: CONFIG.VERSION,
    name,
    options: { ...state.options },
    pipeline: state.pipeline.map((r) => ({ ...r })),
    exportedAt: new Date().toISOString(),
  };
  const safeSlug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'tidydata-recipe';
  downloadBlob(
    JSON.stringify(payload, null, 2),
    `${safeSlug}.json`,
    'application/json;charset=utf-8'
  );
  showToast(`Exported ${safeSlug}.json`);
}

function readFileAsText(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(new Error(`Could not read "${file.name}".`));
    reader.readAsText(file);
  });
}

async function handleBatchFiles(fileList) {
  const files = Array.from(fileList || []);
  if (!files.length) return;

  els.batchResultsBody.textContent = '';
  els.batchSummaryMeta.textContent = `Processing ${files.length} file(s) locally...`;
  els.batchResultsWrap.hidden = false;
  els.batchSchemaAlert.hidden = true;
  els.batchSchemaAlert.textContent = '';
  els.batchLoadEditorBtn.disabled = true;
  els.batchDownloadBtn.disabled = true;

  const headerSet = new Set();
  const parsedItems = [];
  let totalDupes = 0;
  let successCount = 0;

  for (const file of files) {
    const tr = document.createElement('tr');
    const nameTd = document.createElement('td');
    nameTd.textContent = file.name;
    const fmtTd = document.createElement('td');
    const rowsTd = document.createElement('td');
    const dupesTd = document.createElement('td');
    const statusTd = document.createElement('td');

    try {
      const text = await readFileAsText(file);
      let ds = cleanDataset(text, state.options);
      if (state.pipeline.length > 0) {
        const piped = applyPipeline(ds.headers, ds.rows, state.pipeline, {
          allowPro: isProActive(),
        });
        ds = { ...ds, headers: piped.headers, rows: piped.rows };
      }
      for (const h of ds.headers) headerSet.add(h);
      parsedItems.push({ name: file.name, ds });
      totalDupes += ds.stats.duplicatesRemoved;
      successCount += 1;

      fmtTd.textContent = ds.detectedFormat.toUpperCase();
      rowsTd.textContent = `${ds.stats.rowsBefore} → ${ds.stats.rowsAfter}`;
      dupesTd.textContent = String(ds.stats.duplicatesRemoved);
      statusTd.textContent = 'Cleaned';
    } catch (err) {
      fmtTd.textContent = '—';
      rowsTd.textContent = '—';
      dupesTd.textContent = '—';
      statusTd.textContent = err instanceof Error ? err.message : 'Error';
    }

    tr.append(nameTd, fmtTd, rowsTd, dupesTd, statusTd);
    els.batchResultsBody.appendChild(tr);
  }

  // Schema mismatch detection across files
  const mergedHeaders = Array.from(headerSet);
  if (parsedItems.length > 1) {
    const baseSig = JSON.stringify(parsedItems[0].ds.headers);
    const mismatched = parsedItems.filter(
      (item) => JSON.stringify(item.ds.headers) !== baseSig
    );
    if (mismatched.length > 0) {
      const diffCols = [];
      for (const item of parsedItems) {
        const itemSet = new Set(item.ds.headers);
        const missing = mergedHeaders.filter((h) => !itemSet.has(h));
        if (missing.length > 0) {
          diffCols.push(`${item.name} missing [${missing.slice(0, 4).join(', ')}${missing.length > 4 ? '…' : ''}]`);
        }
      }
      els.batchSchemaAlert.textContent =
        `Schema mismatch detected across ${mismatched.length + 1} files — merged using union of all ${mergedHeaders.length} columns. ${diffCols.slice(0, 3).join(' · ')}`;
      els.batchSchemaAlert.hidden = false;
    }
  }

  const mergedRows = [];
  for (const { ds } of parsedItems) {
    const colMap = new Map(ds.headers.map((h, i) => [h, i]));
    for (const row of ds.rows) {
      mergedRows.push(
        mergedHeaders.map((h) => {
          const idx = colMap.get(h);
          return idx !== undefined ? row[idx] ?? '' : '';
        })
      );
    }
  }

  state.batchDataset = mergedHeaders.length
    ? { headers: mergedHeaders, rows: mergedRows }
    : null;

  els.batchSummaryMeta.textContent =
    `${successCount}/${files.length} files cleaned · ${mergedRows.length.toLocaleString()} merged rows · ${mergedHeaders.length} columns · ${totalDupes} dupes removed`;

  const hasMerged = Boolean(state.batchDataset);
  els.batchLoadEditorBtn.disabled = !hasMerged;
  els.batchDownloadBtn.disabled = !hasMerged;
  const meta = FORMAT_META[state.outputFormat];
  els.batchDownloadBtn.textContent = `Download Merged ${meta.label}`;
}

async function handleLicenseSubmit(e) {
  e.preventDefault();
  const rawKey = els.licenseKeyInput.value;
  els.activateLicenseBtn.disabled = true;
  els.licenseKeyInput.disabled = true;
  els.activateLicenseBtn.textContent = '';
  const spinner = document.createElement('span');
  spinner.className = 'btn-spinner';
  spinner.setAttribute('aria-hidden', 'true');
  els.activateLicenseBtn.append(spinner, document.createTextNode('Checking...'));
  setLicenseStatus('', false);

  try {
    const result = await validateLicenseKey(rawKey);
    if (result.valid) {
      state.license = {
        key: result.key,
        status: result.status,
        expiresAt: result.expiresAt,
      };
      saveStoredLicense(state.license);
      els.licenseKeyInput.value = '';
      setLicenseStatus(result.message, true);
      updateProUI();
      renderPipelineRules();
      processInput();
      showToast('TidyData Pro unlocked on this device');
    } else {
      setLicenseStatus(result.message, false);
    }
  } finally {
    els.activateLicenseBtn.disabled = false;
    els.licenseKeyInput.disabled = false;
    els.activateLicenseBtn.textContent = 'Activate';
  }
}

function handleRemoveLicense() {
  clearStoredLicense();
  state.license = null;
  setLicenseStatus('', false);
  updateProUI();
  renderPipelineRules();
  processInput();
  showToast('License key removed from this device');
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
  selectEl.value = currentValue && headers.includes(currentValue) ? currentValue : '';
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
  els.optCleanNumbers.checked = Boolean(o.cleanNumbers || o.normalizeAccountingNumbers);
  els.cleanNumbersScopeRow.hidden = !els.optCleanNumbers.checked;
  const dateMode = resolveDateMode(o.normalizeDates);
  els.optNormalizeDates.value = dateMode;
  els.normalizeDatesScopeRow.hidden = dateMode === 'off';
  els.optIncludeBom.checked = o.includeBom !== false;
  els.optExcelSafeIds.checked = Boolean(o.excelSafeIds);
  els.optCleanBankMemo.checked = Boolean(o.cleanBankMemo);
  els.optMergeDebitCredit.checked = Boolean(o.mergeDebitCredit);
  els.optSplitSignedAmount.checked = Boolean(o.splitSignedAmount);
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
  state.options.normalizeAccountingNumbers = els.optCleanNumbers.checked;
  state.options.cleanNumbersTarget = els.optCleanNumbersTarget.value;
  state.options.normalizeDates = els.optNormalizeDates.value;
  state.options.normalizeDatesTarget = els.optNormalizeDatesTarget.value;
  state.options.includeBom = els.optIncludeBom.checked;
  state.options.excelSafeIds = els.optExcelSafeIds.checked;
  state.options.cleanBankMemo = els.optCleanBankMemo.checked;
  state.options.mergeDebitCredit = els.optMergeDebitCredit.checked;
  state.options.splitSignedAmount = els.optSplitSignedAmount.checked;

  els.cleanNumbersScopeRow.hidden = !state.options.cleanNumbers;
  els.normalizeDatesScopeRow.hidden = state.options.normalizeDates === 'off';
  els.optDedupeKey.disabled = !state.options.deduplicate;
}

// Dynamic Pipeline Rule Builder
function createField(labelText, inputEl) {
  const wrap = document.createElement('div');
  wrap.className = 'field-row';
  const label = document.createElement('label');
  label.textContent = labelText;
  wrap.append(label, inputEl);
  return wrap;
}

function createColSelect(name, includeAllLabel = null) {
  const sel = document.createElement('select');
  sel.name = name;
  sel.className = 'select';
  const cols = state.lastDataset?.headers ?? [];
  if (includeAllLabel) {
    const allOpt = document.createElement('option');
    allOpt.value = '';
    allOpt.textContent = includeAllLabel;
    sel.appendChild(allOpt);
  }
  for (const h of cols) {
    const opt = document.createElement('option');
    opt.value = h;
    opt.textContent = h;
    sel.appendChild(opt);
  }
  return sel;
}

function createTextInput(name, placeholder) {
  const input = document.createElement('input');
  input.type = 'text';
  input.name = name;
  input.className = 'input';
  input.placeholder = placeholder;
  return input;
}

function renderRuleBuilderFields() {
  const type = els.ruleTypeSelect.value;
  const host = els.ruleDynamicFields;
  host.textContent = '';

  if (type === 'replace') {
    host.append(
      createField('Column', createColSelect('column', 'All columns')),
      createField('Find', createTextInput('find', 'text or regex')),
      createField('Replace with', createTextInput('replace', 'replacement'))
    );
    const checks = document.createElement('div');
    checks.className = 'rule-inline-checks';
    checks.innerHTML =
      '<label class="inline-check"><input type="checkbox" name="isRegex"><span>Regex</span></label>' +
      '<label class="inline-check"><input type="checkbox" name="caseInsensitive" checked><span>Ignore case</span></label>';
    host.appendChild(checks);
  } else if (type === 'rename') {
    host.append(
      createField('Column', createColSelect('column')),
      createField('New name', createTextInput('to', 'new_column_name'))
    );
  } else if (type === 'drop' || type === 'keep') {
    host.append(
      createField(
        'Columns (comma-separated)',
        createTextInput('columns', 'col_a, col_b')
      )
    );
  } else if (type === 'fillDown') {
    host.append(createField('Column', createColSelect('column')));
  } else if (type === 'split') {
    host.append(
      createField('Column', createColSelect('column')),
      createField('Delimiter', createTextInput('delimiter', 'space or ,')),
      createField('Into 1', createTextInput('into1', 'first_part')),
      createField('Into 2', createTextInput('into2', 'second_part'))
    );
  } else if (type === 'merge') {
    host.append(
      createField('Columns (comma-separated)', createTextInput('columns', 'first, last')),
      createField('Separator', createTextInput('separator', ' ')),
      createField('New column', createTextInput('into', 'full_name'))
    );
  } else if (type === 'filter') {
    const modeSel = document.createElement('select');
    modeSel.name = 'mode';
    modeSel.className = 'select';
    modeSel.innerHTML = '<option value="keep">Keep matching</option><option value="remove">Remove matching</option>';
    const opSel = document.createElement('select');
    opSel.name = 'op';
    opSel.className = 'select';
    opSel.innerHTML =
      '<option value="contains">contains</option>' +
      '<option value="not_contains">not contains</option>' +
      '<option value="equals">equals</option>' +
      '<option value="is_empty">is empty</option>' +
      '<option value="not_empty">not empty</option>' +
      '<option value="regex">regex</option>';
    host.append(
      createField('Mode', modeSel),
      createField('Column', createColSelect('column', 'Any column')),
      createField('Operator', opSel),
      createField('Value', createTextInput('value', 'match value'))
    );
  } else if (type === 'maskPii') {
    host.append(createField('Column', createColSelect('column', 'All columns')));
    const checks = document.createElement('div');
    checks.className = 'rule-inline-checks';
    checks.innerHTML =
      '<label class="inline-check"><input type="checkbox" name="maskEmails" checked><span>Emails</span></label>' +
      '<label class="inline-check"><input type="checkbox" name="maskPhones" checked><span>Phones</span></label>' +
      '<label class="inline-check"><input type="checkbox" name="maskCards" checked><span>Cards/IDs</span></label>';
    host.appendChild(checks);
  }
}

function describeRule(rule) {
  switch (rule.type) {
    case 'replace':
      return `"${rule.find}" → "${rule.replace ?? ''}"${rule.column ? ` in ${rule.column}` : ' (all cols)'}${rule.isRegex ? ' [regex]' : ''}`;
    case 'rename':
      return `${rule.column} → ${rule.to}`;
    case 'drop':
      return `drop [${(rule.columns || []).join(', ')}]`;
    case 'keep':
      return `keep [${(rule.columns || []).join(', ')}]`;
    case 'fillDown':
      return `fill blanks down in ${rule.column}`;
    case 'split':
      return `${rule.column} by "${rule.delimiter}" → ${(rule.into || []).join(', ')}`;
    case 'merge':
      return `[${(rule.columns || []).join(' + ')}] → ${rule.into}`;
    case 'filter':
      return `${rule.mode} where ${rule.column || 'any'} ${rule.op}${rule.value ? ` "${rule.value}"` : ''}`;
    case 'maskPii': {
      const parts = [
        rule.maskEmails !== false ? 'emails' : null,
        rule.maskPhones !== false ? 'phones' : null,
        rule.maskCards !== false ? 'cards/IDs' : null,
      ].filter(Boolean);
      return `mask ${parts.join(', ')}${rule.column ? ` in ${rule.column}` : ' (all cols)'}`;
    }
    default:
      return rule.type;
  }
}

function renderPipelineRules() {
  updatePipelineBadge();
  const host = els.pipelineRulesList;
  host.textContent = '';

  if (!state.pipeline.length) {
    const empty = document.createElement('div');
    empty.className = 'pipeline-empty muted';
    empty.textContent = isProActive()
      ? 'No pipeline steps yet — add unlimited rules above to chain transforms live.'
      : 'No pipeline steps yet — add up to 2 steps free, or unlock unlimited chains & JSON recipes with Pro.';
    host.appendChild(empty);
    return;
  }

  state.pipeline.forEach((rule, idx) => {
    const card = document.createElement('div');
    card.className = `pipeline-rule-card${rule.enabled === false ? ' is-disabled' : ''}`;

    const main = document.createElement('div');
    main.className = 'pipeline-rule-main';

    const toggle = document.createElement('input');
    toggle.type = 'checkbox';
    toggle.checked = rule.enabled !== false;
    toggle.setAttribute('aria-label', `Toggle rule ${idx + 1}`);
    toggle.addEventListener('change', () => {
      rule.enabled = toggle.checked;
      renderPipelineRules();
      processInput();
    });

    const num = document.createElement('span');
    num.className = 'pipeline-rule-index';
    num.textContent = `${idx + 1}.`;

    const badge = document.createElement('span');
    badge.className = 'type-pill';
    badge.textContent = PIPELINE_RULE_META[rule.type]?.label || rule.type;

    const desc = document.createElement('span');
    desc.className = 'pipeline-rule-desc';
    desc.textContent = describeRule(rule);

    main.append(toggle, num, badge, desc);

    const actions = document.createElement('div');
    actions.className = 'pipeline-rule-actions';

    const upBtn = document.createElement('button');
    upBtn.type = 'button';
    upBtn.className = 'btn btn-ghost btn-xs';
    upBtn.textContent = '↑';
    upBtn.disabled = idx === 0;
    upBtn.title = 'Move step up';
    upBtn.addEventListener('click', () => {
      [state.pipeline[idx - 1], state.pipeline[idx]] = [state.pipeline[idx], state.pipeline[idx - 1]];
      renderPipelineRules();
      processInput();
    });

    const downBtn = document.createElement('button');
    downBtn.type = 'button';
    downBtn.className = 'btn btn-ghost btn-xs';
    downBtn.textContent = '↓';
    downBtn.disabled = idx === state.pipeline.length - 1;
    downBtn.title = 'Move step down';
    downBtn.addEventListener('click', () => {
      [state.pipeline[idx], state.pipeline[idx + 1]] = [state.pipeline[idx + 1], state.pipeline[idx]];
      renderPipelineRules();
      processInput();
    });

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'btn btn-ghost btn-xs';
    delBtn.textContent = '✕';
    delBtn.title = 'Remove step';
    delBtn.addEventListener('click', () => {
      state.pipeline.splice(idx, 1);
      renderPipelineRules();
      processInput();
    });

    actions.append(upBtn, downBtn, delBtn);
    card.append(main, actions);
    host.appendChild(card);
  });
}

function showError(message) {
  els.errorBanner.textContent = message || '';
  els.errorBanner.hidden = !message;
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

const prevStats = {};
function updateStats(stats) {
  const pairs = [
    ['card-stat-rows', els.statRows, `${stats.rowsBefore.toLocaleString()} → ${stats.rowsAfter.toLocaleString()}`],
    ['card-stat-dupes', els.statDupes, stats.duplicatesRemoved.toLocaleString()],
    ['card-stat-empty', els.statEmpty, stats.emptyRowsRemoved.toLocaleString()],
    ['card-stat-cells', els.statCells, stats.cellsCleaned.toLocaleString()],
    ['card-stat-cols', els.statCols, stats.columnsCount.toLocaleString()],
  ];

  for (const [cardId, valEl, nextText] of pairs) {
    valEl.textContent = nextText;
    if (prevStats[cardId] !== undefined && prevStats[cardId] !== nextText) {
      const card = document.getElementById(cardId);
      if (card) {
        card.classList.remove('is-flash');
        void card.offsetWidth;
        card.classList.add('is-flash');
        setTimeout(() => card.classList.remove('is-flash'), 420);
      }
    }
    prevStats[cardId] = nextText;
  }
}

function appendHighlightedText(parent, text, query) {
  const str = String(text ?? '');
  if (!query) {
    parent.textContent = str;
    return;
  }
  const lower = str.toLowerCase();
  let start = 0;
  let idx = lower.indexOf(query, start);
  while (idx !== -1) {
    if (idx > start) parent.appendChild(document.createTextNode(str.slice(start, idx)));
    const mark = document.createElement('mark');
    mark.textContent = str.slice(idx, idx + query.length);
    parent.appendChild(mark);
    start = idx + query.length;
    idx = lower.indexOf(query, start);
  }
  if (start < str.length) parent.appendChild(document.createTextNode(str.slice(start)));
}

function renderPreviewTable(dataset) {
  const { headers, rows } = dataset;
  if (!headers.length) {
    els.previewTable.hidden = true;
    els.tableEmptyState.hidden = false;
    if (state.outputView === 'table') els.previewMeta.textContent = 'Showing 0 rows';
    return;
  }

  const query = state.searchQuery.trim().toLowerCase();
  const filteredRows = query
    ? rows.filter((r) => r.some((cell) => String(cell).toLowerCase().includes(query)))
    : rows;
  const limit = CONFIG.PREVIEW_ROW_LIMIT;
  const visibleRows = filteredRows.slice(0, limit);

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
        const cellVal = row[c] ?? '';
        if (String(cellVal).length > 32) td.title = String(cellVal);
        appendHighlightedText(td, cellVal, query);
        tr.appendChild(td);
      }
      tbodyFrag.appendChild(tr);
    });
  }

  els.previewTbody.textContent = '';
  els.previewTbody.appendChild(tbodyFrag);
  els.tableEmptyState.hidden = true;
  els.previewTable.hidden = false;

  if (state.outputView === 'table') {
    const totalLabel = query
      ? `${filteredRows.length.toLocaleString()} matching (of ${rows.length.toLocaleString()})`
      : `${rows.length.toLocaleString()} total`;
    els.previewMeta.textContent =
      filteredRows.length > limit
        ? `Showing first ${limit} of ${totalLabel}`
        : `Showing ${visibleRows.length.toLocaleString()} of ${totalLabel}`;
  }
}

function renderProfileView(profile) {
  els.profileSummaryBar.textContent = '';
  els.profileTbody.textContent = '';

  if (!profile || !profile.columns.length) {
    els.profileTable.hidden = true;
    els.profileEmptyState.hidden = false;
    els.profileIssueBadge.hidden = true;
    return;
  }

  const s = profile.summary;
  els.profileIssueBadge.textContent = String(s.totalIssues);
  els.profileIssueBadge.hidden = s.totalIssues === 0;

  const chips = [
    `Columns: <strong>${s.totalColumns}</strong>`,
    `Rows: <strong>${s.totalRows.toLocaleString()}</strong>`,
    `Empty cells: <strong>${s.totalEmptyCells.toLocaleString()}</strong>`,
    `Health flags: <strong>${s.totalIssues}</strong>`,
  ];
  if (s.leadingZeroTotal) chips.push(`Leading-zero IDs: <strong>${s.leadingZeroTotal}</strong>`);
  if (s.longIdTotal) chips.push(`15+ digit IDs: <strong>${s.longIdTotal}</strong>`);
  if (s.accountingNegTotal) chips.push(`Accounting negs: <strong>${s.accountingNegTotal}</strong>`);
  if (s.invalidEmailTotal) chips.push(`Invalid emails: <strong>${s.invalidEmailTotal}</strong>`);
  els.profileSummaryBar.innerHTML = chips.map((c) => `<span>${c}</span>`).join('');

  const frag = document.createDocumentFragment();
  for (const col of profile.columns) {
    const tr = document.createElement('tr');

    const nameTd = document.createElement('td');
    nameTd.textContent = col.name;
    nameTd.title = col.name;

    const typeTd = document.createElement('td');
    const pill = document.createElement('span');
    pill.className = 'type-pill';
    pill.textContent = col.detectedType;
    typeTd.appendChild(pill);

    const nonEmptyTd = document.createElement('td');
    nonEmptyTd.textContent = col.nonEmpty.toLocaleString();

    const emptyTd = document.createElement('td');
    emptyTd.textContent = `${col.emptyCount} (${col.emptyPct}%)`;

    const uniqTd = document.createElement('td');
    uniqTd.textContent = col.uniqueCount.toLocaleString();

    const dupeTd = document.createElement('td');
    dupeTd.textContent = col.duplicateCount.toLocaleString();

    const lenTd = document.createElement('td');
    lenTd.textContent = col.nonEmpty ? `${col.minLen}–${col.maxLen}` : '—';

    const sampleTd = document.createElement('td');
    sampleTd.textContent = col.samples.join(' · ') || '—';
    sampleTd.title = sampleTd.textContent;

    const flagsTd = document.createElement('td');
    if (!col.issues.length) {
      const ok = document.createElement('span');
      ok.className = 'health-chip is-ok';
      ok.textContent = 'Clean';
      flagsTd.appendChild(ok);
    } else {
      for (const issue of col.issues) {
        const badge = document.createElement('span');
        badge.className = `health-chip is-${issue.severity}`;
        badge.textContent = issue.label;
        badge.title = issue.hint;
        flagsTd.appendChild(badge);
      }
    }

    tr.append(nameTd, typeTd, nonEmptyTd, emptyTd, uniqTd, dupeTd, lenTd, sampleTd, flagsTd);
    frag.appendChild(tr);
  }

  els.profileTbody.appendChild(frag);
  els.profileEmptyState.hidden = true;
  els.profileTable.hidden = false;

  if (state.outputView === 'profile') {
    els.previewMeta.textContent = `${s.totalColumns} columns profiled · ${s.totalIssues} health flag(s)`;
  }
}

function renderChangesView(dataset, pipelineRes) {
  els.changesSummaryBar.textContent = '';
  els.changesTbody.textContent = '';

  const cl = dataset?.changeLog;
  const pipeCells = pipelineRes?.cellChanges ?? [];
  const totalCellChanges = (cl?.totalCellChanges ?? 0) + (pipelineRes?.totalCellChanges ?? 0);
  const dropped = cl?.droppedRows ?? [];
  const totalActions =
    totalCellChanges +
    (dataset?.stats.duplicatesRemoved ?? 0) +
    (dataset?.stats.emptyRowsRemoved ?? 0) +
    (pipelineRes?.rowsRemoved ?? 0);

  els.changesCountBadge.textContent = String(totalActions);
  els.changesCountBadge.hidden = totalActions === 0;

  if (!totalActions) {
    els.changesTable.hidden = true;
    els.changesEmptyState.hidden = false;
    if (state.outputView === 'changes') els.previewMeta.textContent = '0 changes recorded';
    return;
  }

  const summaryBits = [
    `<span><strong>${totalCellChanges.toLocaleString()}</strong> cell(s) modified</span>`,
    `<span><strong>${(dataset?.stats.duplicatesRemoved ?? 0).toLocaleString()}</strong> duplicate row(s) removed</span>`,
    `<span><strong>${(dataset?.stats.emptyRowsRemoved ?? 0).toLocaleString()}</strong> empty row(s) dropped</span>`,
  ];
  if (pipelineRes?.rowsRemoved) {
    summaryBits.push(`<span><strong>${pipelineRes.rowsRemoved}</strong> row(s) filtered out</span>`);
  }
  if (cl?.truncated) {
    summaryBits.push(`<span class="muted">(showing first ${cl.cells.length} cell diffs)</span>`);
  }
  els.changesSummaryBar.innerHTML = summaryBits.join('');

  const frag = document.createDocumentFragment();
  const allCells = [...(cl?.cells ?? []), ...pipeCells];

  for (const ch of allCells) {
    const tr = document.createElement('tr');
    const rowTd = document.createElement('td');
    rowTd.className = 'row-num';
    rowTd.textContent = ch.row === 0 ? 'HDR' : String(ch.row);

    const colTd = document.createElement('td');
    colTd.textContent = ch.col;

    const diffTd = document.createElement('td');
    const before = document.createElement('span');
    before.className = 'diff-before';
    before.textContent = ch.before === '' ? '(empty)' : String(ch.before).replace(/\n/g, '↵');
    const arrow = document.createElement('span');
    arrow.className = 'diff-arrow';
    arrow.textContent = '→';
    const after = document.createElement('span');
    after.className = 'diff-after';
    after.textContent = ch.after === '' ? '(empty)' : String(ch.after).replace(/\n/g, '↵');
    diffTd.append(before, arrow, after);
    diffTd.title = `${ch.before} → ${ch.after}`;

    const reasonTd = document.createElement('td');
    reasonTd.className = 'muted';
    reasonTd.textContent = ch.reason;

    tr.append(rowTd, colTd, diffTd, reasonTd);
    frag.appendChild(tr);
  }

  if (dropped.length > 0) {
    const secTr = document.createElement('tr');
    secTr.className = 'changes-section-row';
    const secTd = document.createElement('td');
    secTd.colSpan = 4;
    secTd.textContent = `Dropped Rows (${dropped.length})`;
    secTr.appendChild(secTd);
    frag.appendChild(secTr);

    for (const d of dropped) {
      const tr = document.createElement('tr');
      const rowTd = document.createElement('td');
      rowTd.className = 'row-num';
      rowTd.textContent = String(d.row);

      const typeTd = document.createElement('td');
      const chip = document.createElement('span');
      chip.className = `health-chip ${d.type === 'duplicate' ? 'is-info' : 'is-warn'}`;
      chip.textContent = d.type;
      typeTd.appendChild(chip);

      const prevTd = document.createElement('td');
      prevTd.textContent = d.preview;
      prevTd.title = d.preview;

      const reasonTd = document.createElement('td');
      reasonTd.className = 'muted';
      reasonTd.textContent = d.reason;

      tr.append(rowTd, typeTd, prevTd, reasonTd);
      frag.appendChild(tr);
    }
  }

  els.changesTbody.appendChild(frag);
  els.changesEmptyState.hidden = true;
  els.changesTable.hidden = false;

  if (state.outputView === 'changes') {
    els.previewMeta.textContent = `${totalCellChanges.toLocaleString()} cell edits · ${dropped.length} dropped rows`;
  }
}

function formatDatasetByChoice(dataset, formatChoice) {
  const dateMode =
    resolveDateMode(state.options.normalizeDates) === 'off'
      ? 'iso-mdy'
      : state.options.normalizeDates;
  if (formatChoice === 'quickbooks') {
    return exportQuickBooksCsv(dataset.headers, dataset.rows, {
      dateMode,
      cleanDescriptions: true,
      includeBom: state.options.includeBom,
    });
  }
  if (formatChoice === 'xero') {
    return exportXeroCsv(dataset.headers, dataset.rows, {
      dateMode,
      cleanDescriptions: true,
      includeBom: state.options.includeBom,
    });
  }
  return formatOutput(dataset, formatChoice, {
    jsonPretty: state.jsonPretty,
    sqlTableName: state.sqlTableName,
    includeBom: state.options.includeBom,
    excelSafeIds: state.options.excelSafeIds,
  });
}

function updateOutputView() {
  const hasData = Boolean(state.lastDataset && state.lastDataset.headers.length > 0);
  const meta = FORMAT_META[state.outputFormat];
  const isCsvLike =
    state.outputFormat === 'csv' ||
    state.outputFormat === 'quickbooks' ||
    state.outputFormat === 'xero';

  els.copyBtn.disabled = !hasData;
  els.downloadBtn.disabled = !hasData;

  els.csvBomOpt.hidden = !isCsvLike;
  els.csvExcelIdsOpt.hidden = state.outputFormat !== 'csv';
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
  els.profileView.hidden = state.outputView !== 'profile';
  els.changesView.hidden = state.outputView !== 'changes';
  els.rawView.hidden = state.outputView !== 'raw';

  if (!hasData) {
    state.lastOutput = '';
    els.rawOutput.value = '';
    els.downloadBtn.textContent = `Download ${meta.label}`;
    els.downloadBtn.removeAttribute('title');
    els.outputSizeMeta.textContent = '0 chars';
    renderPreviewTable({ headers: [], rows: [] });
    renderProfileView(null);
    renderChangesView(null, null);
    return;
  }

  state.lastOutput = formatDatasetByChoice(state.lastDataset, state.outputFormat);

  const baseName = state.loadedFileName
    ? state.loadedFileName.replace(/\.[^.]+$/, '')
    : 'tidydata';
  const fileName = `${baseName}-${meta.suffix || 'clean'}.${meta.ext}`;
  const outBytes =
    typeof TextEncoder !== 'undefined'
      ? new TextEncoder().encode(state.lastOutput).length
      : state.lastOutput.length;

  els.downloadBtn.textContent = `Download ${meta.label} (${formatBytes(outBytes)})`;
  els.downloadBtn.title = `Save ${fileName}`;
  els.rawOutput.value = state.lastOutput;
  els.outputSizeMeta.textContent = `${fileName} · ${state.lastOutput.length.toLocaleString()} chars`;

  renderPreviewTable(state.lastDataset);
  renderProfileView(state.lastProfile);
  renderChangesView(state.lastDataset, state.lastPipelineResult);
}

function processInput() {
  const text = els.dataInput.value;
  state.rawInput = text;

  try {
    const cleaned = cleanDataset(text, state.options);
    let finalHeaders = cleaned.headers;
    let finalRows = cleaned.rows;
    let pipeRes = null;
    const allWarnings = [...cleaned.warnings];
    const extraChanges = [];

    if (state.options.cleanBankMemo && finalHeaders.length > 0) {
      const cols = detectBookkeepingColumns(finalHeaders);
      const targetIdx = cols.description >= 0 ? cols.description : cols.payee;
      if (targetIdx >= 0) {
        finalRows = finalRows.map((row, rIdx) => {
          const next = [...row];
          const orig = String(next[targetIdx] ?? '');
          const clean = cleanBankDescription(orig);
          if (clean !== orig) {
            next[targetIdx] = clean;
            extraChanges.push({
              row: rIdx + 1,
              col: finalHeaders[targetIdx],
              before: orig,
              after: clean,
              reason: 'bank memo cleanup',
            });
          }
          return next;
        });
      }
    }

    if (state.options.mergeDebitCredit && finalHeaders.length > 0) {
      const merged = mergeDebitCredit(finalHeaders, finalRows);
      finalHeaders = merged.headers;
      finalRows = merged.rows;
      allWarnings.push(...merged.warnings);
      extraChanges.push(...merged.changes);
    } else if (state.options.splitSignedAmount && finalHeaders.length > 0) {
      const split = splitSignedAmount(finalHeaders, finalRows);
      finalHeaders = split.headers;
      finalRows = split.rows;
      allWarnings.push(...split.warnings);
      extraChanges.push(...split.changes);
    }

    if (state.pipeline.length > 0 && finalHeaders.length > 0) {
      pipeRes = applyPipeline(finalHeaders, finalRows, state.pipeline, {
        allowPro: isProActive(),
      });
      finalHeaders = pipeRes.headers;
      finalRows = pipeRes.rows;
      allWarnings.push(...pipeRes.warnings);
    }

    const combinedPipeRes = {
      rowsRemoved: pipeRes?.rowsRemoved ?? 0,
      totalCellChanges: (pipeRes?.totalCellChanges ?? 0) + extraChanges.length,
      cellChanges: [...extraChanges, ...(pipeRes?.cellChanges ?? [])].slice(0, 200),
    };

    const mergedStats = {
      ...cleaned.stats,
      rowsAfter: finalRows.length,
      columnsCount: finalHeaders.length,
      cellsCleaned: cleaned.stats.cellsCleaned + combinedPipeRes.totalCellChanges,
    };

    const finalDataset = {
      ...cleaned,
      headers: finalHeaders,
      rows: finalRows,
      stats: mergedStats,
    };

    state.lastDataset = finalDataset;
    state.lastPipelineResult = combinedPipeRes;
    state.lastProfile = finalHeaders.length ? profileDataset(finalHeaders, finalRows) : null;

    showError('');
    showWarnings(allWarnings);

    if (cleaned.detectedFormat === 'empty') {
      els.detectedBadge.textContent = 'Ready';
      els.detectedBadge.classList.remove('is-detected');
    } else {
      const label =
        cleaned.detectedFormat === 'csv'
          ? `CSV (${cleaned.delimiter === ';' ? ';' : cleaned.delimiter === '\t' ? 'tab' : ','})`
          : cleaned.detectedFormat.toUpperCase();
      els.detectedBadge.textContent = label;
      els.detectedBadge.classList.add('is-detected');
    }

    const filePrefix = state.loadedFileName ? `${state.loadedFileName} · ` : '';
    els.inputMeta.textContent = `${filePrefix}${formatBytes(cleaned.stats.inputBytes)} · Processed purely in memory`;

    syncColumnDropdown(els.optDedupeKey, cleaned.headers, 'All columns (exact row match)', state.options.dedupeKey);
    syncColumnDropdown(els.optColumnCaseTarget, cleaned.headers, 'All columns', state.options.columnCaseTarget);
    syncColumnDropdown(els.optCleanNumbersTarget, cleaned.headers, 'All numeric-looking columns', state.options.cleanNumbersTarget);
    syncColumnDropdown(els.optNormalizeDatesTarget, cleaned.headers, 'All date-looking columns', state.options.normalizeDatesTarget);

    state.options.dedupeKey = els.optDedupeKey.value;
    state.options.columnCaseTarget = els.optColumnCaseTarget.value;
    state.options.cleanNumbersTarget = els.optCleanNumbersTarget.value;
    state.options.normalizeDatesTarget = els.optNormalizeDatesTarget.value;

    updateStats(mergedStats);
    updateSmartDetectBanner(cleaned, state.lastProfile);
    renderRuleBuilderFields();
    updateOutputView();
  } catch (err) {
    state.lastDataset = null;
    state.lastProfile = null;
    state.lastPipelineResult = null;
    els.smartDetectBanner.hidden = true;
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
    showWarnings([`Large file (${formatBytes(file.size)}) — browser processing may take a moment.`]);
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

let copyFlashTimer = null;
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
    els.copyBtn.textContent = 'Copied!';
    els.copyBtn.classList.add('btn-copied');
    if (copyFlashTimer) clearTimeout(copyFlashTimer);
    copyFlashTimer = setTimeout(() => {
      els.copyBtn.textContent = 'Copy';
      els.copyBtn.classList.remove('btn-copied');
    }, 1500);
    showToast(`Copied ${label} output to clipboard`);
  } catch {
    showToast('Clipboard blocked — switch to Raw view and press Ctrl/Cmd+C');
  }
}

function downloadOutput() {
  if (!state.lastOutput) return;
  const meta = FORMAT_META[state.outputFormat];
  const baseName = state.loadedFileName
    ? state.loadedFileName.replace(/\.[^.]+$/, '')
    : 'tidydata';
  const fileName = `${baseName}-${meta.suffix || 'clean'}.${meta.ext}`;
  downloadBlob(state.lastOutput, fileName, meta.mime);
  showToast(`Downloaded ${fileName}`);
}

let inputTimer = null;
function scheduleProcess() {
  if (inputTimer) clearTimeout(inputTimer);
  inputTimer = setTimeout(processInput, 80);
}

function updateSmartDetectBanner(cleaned, profile) {
  if (!cleaned || !cleaned.headers.length || !profile) {
    els.smartDetectBanner.hidden = true;
    return;
  }

  const parts = [];
  const s = profile.summary;
  if (cleaned.stats.duplicatesRemoved > 0 && state.options.deduplicate) {
    parts.push(`removed ${cleaned.stats.duplicatesRemoved} duplicate row${cleaned.stats.duplicatesRemoved === 1 ? '' : 's'}`);
  }
  if (cleaned.stats.emptyRowsRemoved > 0 && state.options.removeEmptyRows) {
    parts.push(`dropped ${cleaned.stats.emptyRowsRemoved} blank row${cleaned.stats.emptyRowsRemoved === 1 ? '' : 's'}`);
  }

  const fixNeeded = [];
  if (s.leadingZeroTotal > 0 && !state.options.excelSafeIds) {
    fixNeeded.push(`${s.leadingZeroTotal} phone/ZIP value${s.leadingZeroTotal === 1 ? '' : 's'} with leading zeros Excel may break`);
  }
  if (s.longIdTotal > 0 && !state.options.excelSafeIds) {
    fixNeeded.push(`${s.longIdTotal} long ID${s.longIdTotal === 1 ? '' : 's'} (15+ digits)`);
  }
  if (s.accountingNegTotal > 0 && !(state.options.cleanNumbers || state.options.normalizeAccountingNumbers)) {
    fixNeeded.push(`${s.accountingNegTotal} money value${s.accountingNegTotal === 1 ? '' : 's'} like (1,250.00)`);
  }

  const bkCols = detectBookkeepingColumns(cleaned.headers);
  const descIdx = bkCols.description >= 0 ? bkCols.description : bkCols.payee;
  const noisyMemoCount =
    descIdx >= 0
      ? cleaned.rows.filter((r) => hasBankMemoNoise(r[descIdx])).length
      : 0;
  if (noisyMemoCount > 0 && !state.options.cleanBankMemo) {
    fixNeeded.push(`${noisyMemoCount} bank memo line${noisyMemoCount === 1 ? '' : 's'} with POS/ACH/card noise`);
  }
  if (bkCols.debit >= 0 && bkCols.credit >= 0 && !state.options.mergeDebitCredit) {
    fixNeeded.push('separate Debit & Credit columns ready to combine');
  }
  if (s.invalidEmailTotal > 0) {
    parts.push(`${s.invalidEmailTotal} malformed email${s.invalidEmailTotal === 1 ? '' : 's'} to review`);
  }

  if (!fixNeeded.length && !parts.length) {
    els.smartDetectBanner.hidden = true;
    return;
  }

  const segments = [];
  if (fixNeeded.length) segments.push(`Found ${fixNeeded.join(', ')}`);
  if (parts.length) segments.push(`${fixNeeded.length ? 'Also ' : 'Auto-cleaned: '}${parts.join(', ')}`);

  els.smartDetectMessage.textContent = `${segments.join('. ')}.`;
  els.smartFixBtn.hidden = fixNeeded.length === 0;
  els.smartDetectBanner.hidden = false;
}

function setActiveGoal(btn) {
  [els.goalBankBtn, els.goalExcelBtn, els.goalContactsBtn, els.goalMoneyBtn, els.goalAiSafeBtn].forEach((b) => {
    if (b) b.classList.toggle('is-active', b === btn);
  });
}

function loadSample(sampleName, fileName, content, scroll = false) {
  state.loadedFileName = fileName;
  els.dataInput.value = content;
  processInput();
  if (scroll) {
    document.getElementById('tool')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  showToast(`Loaded ${sampleName}`);
}

function bindEvents() {
  els.themeToggle.addEventListener('click', toggleTheme);

  els.dataInput.addEventListener('input', () => {
    state.loadedFileName = '';
    scheduleProcess();
  });

  els.sampleBankBtn.addEventListener('click', () =>
    loadSample('Messy Bank Statement sample', 'bank_statement_messy.csv', SAMPLE_BANK_CSV)
  );
  els.sampleFinanceBtn.addEventListener('click', () =>
    loadSample('Messy Finance & Contacts sample', 'finance_contacts_messy.csv', SAMPLE_FINANCE_CSV)
  );
  els.sampleCsvBtn.addEventListener('click', () =>
    loadSample('messy CSV sample', 'orders_messy.csv', SAMPLE_CSV)
  );
  els.sampleJsonBtn.addEventListener('click', () =>
    loadSample('nested JSON sample', 'users_nested.json', SAMPLE_JSON)
  );
  els.heroBankBtn.addEventListener('click', () =>
    loadSample('Messy Bank Statement sample', 'bank_statement_messy.csv', SAMPLE_BANK_CSV, true)
  );
  els.heroFinanceBtn.addEventListener('click', () =>
    loadSample('Messy Finance & Contacts sample', 'finance_contacts_messy.csv', SAMPLE_FINANCE_CSV, true)
  );
  els.heroCsvBtn.addEventListener('click', () =>
    loadSample('messy CSV sample', 'orders_messy.csv', SAMPLE_CSV, true)
  );
  els.heroJsonBtn.addEventListener('click', () =>
    loadSample('nested JSON sample', 'users_nested.json', SAMPLE_JSON, true)
  );

  // Plain-English 1-Click Goal Bar
  els.goalBankBtn.addEventListener('click', () => {
    setActiveGoal(els.goalBankBtn);
    state.options.cleanBankMemo = true;
    state.options.mergeDebitCredit = true;
    state.options.splitSignedAmount = false;
    state.options.cleanNumbers = true;
    state.options.normalizeAccountingNumbers = true;
    state.options.normalizeDates = 'iso-mdy';
    state.options.trimWhitespace = true;
    state.options.removeEmptyRows = true;
    state.options.deduplicate = true;
    state.options.standardizeLineEndings = true;
    state.options.includeBom = true;
    state.outputFormat = 'quickbooks';
    syncControlsFromState();
    processInput();
    showToast('Bank CSV ready for QuickBooks / Xero import');
  });

  els.goalExcelBtn.addEventListener('click', () => {
    setActiveGoal(els.goalExcelBtn);
    state.options.includeBom = true;
    state.options.excelSafeIds = true;
    state.options.trimWhitespace = true;
    state.options.removeEmptyRows = true;
    state.options.standardizeLineEndings = true;
    state.outputFormat = 'csv';
    syncControlsFromState();
    processInput();
    showToast('Ready for Excel: UTF-8 accents + leading 0s protected');
  });

  els.goalContactsBtn.addEventListener('click', () => {
    setActiveGoal(els.goalContactsBtn);
    state.options.trimWhitespace = true;
    state.options.deduplicate = true;
    state.options.removeEmptyRows = true;
    state.options.standardizeLineEndings = true;
    state.options.headerStyle = 'Title Case';
    syncControlsFromState();
    processInput();
    showToast('Contact list cleaned: deduped, trimmed, Title Case headers');
  });

  els.goalMoneyBtn.addEventListener('click', () => {
    setActiveGoal(els.goalMoneyBtn);
    state.options.cleanNumbers = true;
    state.options.normalizeAccountingNumbers = true;
    state.options.normalizeDates = 'iso-mdy';
    state.options.removeEmptyRows = true;
    state.options.trimWhitespace = true;
    state.options.standardizeLineEndings = true;
    syncControlsFromState();
    processInput();
    showToast('Sales/money sheet cleaned: (250) → -250 & ISO dates');
  });

  els.goalAiSafeBtn.addEventListener('click', () => {
    if (!isProActive()) {
      openProModal('Safe for AI / ChatGPT (PII Redaction)');
      return;
    }
    setActiveGoal(els.goalAiSafeBtn);
    const hasPii = state.pipeline.some((r) => r.type === 'maskPii' && r.enabled !== false);
    if (!hasPii) {
      state.pipeline.push({
        type: 'maskPii',
        enabled: true,
        column: '',
        maskEmails: true,
        maskPhones: true,
        maskCards: true,
      });
    }
    renderPipelineRules();
    processInput();
    showToast('Safe for AI: emails, phones & card-like digits masked');
  });

  els.smartFixBtn.addEventListener('click', () => {
    const s = state.lastProfile?.summary;
    if (!s) return;
    if (s.leadingZeroTotal > 0 || s.longIdTotal > 0) {
      state.options.excelSafeIds = true;
      state.options.includeBom = true;
    }
    if (s.accountingNegTotal > 0) {
      state.options.cleanNumbers = true;
      state.options.normalizeAccountingNumbers = true;
    }
    if (state.lastDataset) {
      const bkCols = detectBookkeepingColumns(state.lastDataset.headers);
      if (bkCols.debit >= 0 && bkCols.credit >= 0) {
        state.options.mergeDebitCredit = true;
        state.options.splitSignedAmount = false;
      }
      const descIdx = bkCols.description >= 0 ? bkCols.description : bkCols.payee;
      if (descIdx >= 0 && state.lastDataset.rows.some((r) => hasBankMemoNoise(r[descIdx]))) {
        state.options.cleanBankMemo = true;
      }
    }
    state.options.trimWhitespace = true;
    state.options.removeEmptyRows = true;
    state.options.deduplicate = true;
    state.options.standardizeLineEndings = true;
    syncControlsFromState();
    processInput();
    showToast('Applied recommended fixes');
  });

  els.heroFileInput.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (file) {
      loadFile(file);
      document.getElementById('tool')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
    els.heroFileInput.value = '';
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
    state.options = {
      ...DEFAULT_OPTIONS,
      normalizeDates: 'off',
      cleanBankMemo: false,
      mergeDebitCredit: false,
      splitSignedAmount: false,
    };
    setActiveGoal(null);
    syncControlsFromState();
    processInput();
    showToast('Cleaning options reset');
  });

  els.fileInput.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (file) loadFile(file);
    els.fileInput.value = '';
  });

  // Keyboard shortcuts
  document.addEventListener('keydown', (e) => {
    const target = e.target;
    const isTyping =
      target instanceof HTMLElement &&
      (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable);

    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      state.outputView = 'table';
      updateOutputView();
      els.previewSearch.focus();
      els.previewSearch.select();
      return;
    }
    if (e.key === '/' && !isTyping && !e.metaKey && !e.ctrlKey && !e.altKey) {
      e.preventDefault();
      state.outputView = 'table';
      updateOutputView();
      els.previewSearch.focus();
      return;
    }
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && state.lastOutput) {
      e.preventDefault();
      copyOutput();
    }
  });

  // Drag & drop
  let dragDepth = 0;
  els.dropzone.addEventListener('dragenter', (e) => {
    e.preventDefault();
    dragDepth += 1;
    els.dropzone.classList.add('is-dragover');
  });
  els.dropzone.addEventListener('dragover', (e) => e.preventDefault());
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
    els.optIncludeBom,
    els.optExcelSafeIds,
    els.optCleanBankMemo,
    els.optMergeDebitCredit,
    els.optSplitSignedAmount,
  ];
  for (const el of optionEls) {
    el.addEventListener('change', () => {
      if (el === els.optMergeDebitCredit && els.optMergeDebitCredit.checked) {
        els.optSplitSignedAmount.checked = false;
      } else if (el === els.optSplitSignedAmount && els.optSplitSignedAmount.checked) {
        els.optMergeDebitCredit.checked = false;
      }
      readOptionsFromControls();
      if (el === els.optIncludeBom || el === els.optExcelSafeIds) {
        updateOutputView();
      } else {
        processInput();
      }
    });
  }

  for (const tab of els.viewTabs) {
    tab.addEventListener('click', () => {
      state.outputView = tab.dataset.view;
      updateOutputView();
    });
  }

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

  // Pipeline Drawer events
  els.pipelineToggleBtn.addEventListener('click', () => {
    const expanded = els.pipelineToggleBtn.getAttribute('aria-expanded') === 'true';
    els.pipelineToggleBtn.setAttribute('aria-expanded', String(!expanded));
    els.pipelineBody.hidden = expanded;
  });

  els.ruleTypeSelect.addEventListener('change', renderRuleBuilderFields);

  els.quickPiiBtn.addEventListener('click', () => {
    if (!isProActive()) {
      openProModal('PII Redaction (emails, phones, card-like digits)');
      return;
    }
    state.pipeline.push({
      type: 'maskPii',
      enabled: true,
      column: '',
      maskEmails: true,
      maskPhones: true,
      maskCards: true,
    });
    renderPipelineRules();
    processInput();
    showToast('Added Mask PII step to pipeline');
  });

  els.pipelineClearBtn.addEventListener('click', () => {
    state.pipeline = [];
    renderPipelineRules();
    processInput();
    showToast('Cleared pipeline steps');
  });

  els.pipelineAddForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const type = els.ruleTypeSelect.value;

    if (type === 'maskPii' && !isProActive()) {
      openProModal('PII Redaction (emails, phones, card-like digits)');
      return;
    }

    const activeRules = state.pipeline.filter((r) => r.enabled !== false).length;
    if (!isProActive() && activeRules >= FREE_PIPELINE_LIMIT) {
      openProModal('Unlimited Transform Pipeline rules');
      return;
    }

    const fd = new FormData(els.pipelineAddForm);
    let rule = null;

    if (type === 'replace') {
      const find = String(fd.get('find') ?? '');
      if (!find) return showToast('Enter text or regex to find');
      rule = {
        type,
        enabled: true,
        column: String(fd.get('column') ?? ''),
        find,
        replace: String(fd.get('replace') ?? ''),
        isRegex: fd.get('isRegex') === 'on',
        caseInsensitive: fd.get('caseInsensitive') === 'on',
      };
    } else if (type === 'rename') {
      const col = String(fd.get('column') ?? '');
      const to = String(fd.get('to') ?? '').trim();
      if (!col || !to) return showToast('Choose a column and enter a new name');
      rule = { type, enabled: true, column: col, to };
    } else if (type === 'drop' || type === 'keep') {
      const cols = String(fd.get('columns') ?? '').split(',').map((s) => s.trim()).filter(Boolean);
      if (!cols.length) return showToast('Enter one or more comma-separated column names');
      rule = { type, enabled: true, columns: cols };
    } else if (type === 'fillDown') {
      const col = String(fd.get('column') ?? '');
      if (!col) return showToast('Select a column to fill down');
      rule = { type, enabled: true, column: col };
    } else if (type === 'split') {
      const col = String(fd.get('column') ?? '');
      if (!col) return showToast('Select a column to split');
      rule = {
        type,
        enabled: true,
        column: col,
        delimiter: String(fd.get('delimiter') ?? ' ') || ' ',
        into: [
          String(fd.get('into1') ?? '').trim() || `${col}_1`,
          String(fd.get('into2') ?? '').trim() || `${col}_2`,
        ],
      };
    } else if (type === 'merge') {
      const cols = String(fd.get('columns') ?? '').split(',').map((s) => s.trim()).filter(Boolean);
      if (cols.length < 2) return showToast('Enter at least 2 comma-separated column names');
      rule = {
        type,
        enabled: true,
        columns: cols,
        separator: String(fd.get('separator') ?? ' '),
        into: String(fd.get('into') ?? '').trim() || `${cols[0]}_${cols[1]}`,
      };
    } else if (type === 'filter') {
      rule = {
        type,
        enabled: true,
        mode: String(fd.get('mode') ?? 'keep'),
        column: String(fd.get('column') ?? ''),
        op: String(fd.get('op') ?? 'contains'),
        value: String(fd.get('value') ?? ''),
      };
    } else if (type === 'maskPii') {
      rule = {
        type,
        enabled: true,
        column: String(fd.get('column') ?? ''),
        maskEmails: fd.get('maskEmails') === 'on',
        maskPhones: fd.get('maskPhones') === 'on',
        maskCards: fd.get('maskCards') === 'on',
      };
    }

    if (rule) {
      state.pipeline.push(rule);
      renderPipelineRules();
      processInput();
      showToast(`Added ${PIPELINE_RULE_META[type].label} step`);
    }
  });

  // Pro license & gated feature hooks
  els.proStatusBtn.addEventListener('click', () => openProModal(''));
  els.openLicenseModalBtn.addEventListener('click', () => openProModal(''));
  els.licenseForm.addEventListener('submit', handleLicenseSubmit);
  els.removeLicenseBtn.addEventListener('click', handleRemoveLicense);

  els.presetsBtn.addEventListener('click', () => {
    if (!isProActive()) {
      openProModal('Reusable Cleaning Recipes (Save / Export / Import JSON)');
      return;
    }
    renderPresetsList();
    if (typeof els.presetsModal.showModal === 'function') els.presetsModal.showModal();
  });

  els.presetSaveForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const name = els.presetNameInput.value.trim();
    if (!name) return;
    state.presets.push({
      name,
      options: { ...state.options },
      pipeline: state.pipeline.map((r) => ({ ...r })),
      savedAt: new Date().toISOString(),
    });
    savePresetsToStorage();
    els.presetNameInput.value = '';
    renderPresetsList();
    showToast(`Saved recipe "${name}"`);
  });

  els.exportRecipeBtn.addEventListener('click', exportCurrentRecipe);

  els.importRecipeInput.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    els.importRecipeInput.value = '';
    if (!file) return;
    try {
      const text = await readFileAsText(file);
      const recipe = parseRecipeJson(text);
      state.options = { ...DEFAULT_OPTIONS, ...recipe.options };
      state.pipeline = recipe.pipeline;
      state.presets.push({ ...recipe, savedAt: new Date().toISOString() });
      savePresetsToStorage();
      syncControlsFromState();
      renderPipelineRules();
      renderPresetsList();
      processInput();
      showToast(`Imported recipe "${recipe.name}"`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Invalid recipe JSON');
    }
  });

  els.closePresetsModal.addEventListener('click', () => {
    if (els.presetsModal.open) els.presetsModal.close();
  });
  els.presetsCloseBtn.addEventListener('click', () => {
    if (els.presetsModal.open) els.presetsModal.close();
  });
  els.presetsModal.addEventListener('click', (e) => {
    if (e.target === els.presetsModal) els.presetsModal.close();
  });

  els.batchFilesBtn.addEventListener('click', () => {
    if (!isProActive()) {
      openProModal('Batch multi-file cleaning & merged export');
      return;
    }
    const meta = FORMAT_META[state.outputFormat];
    els.batchDownloadBtn.textContent = `Download Merged ${meta.label}`;
    if (typeof els.batchModal.showModal === 'function') els.batchModal.showModal();
  });

  els.batchFileInput.addEventListener('change', (e) => {
    if (e.target.files?.length) handleBatchFiles(e.target.files);
    els.batchFileInput.value = '';
  });

  els.batchLoadEditorBtn.addEventListener('click', () => {
    if (!state.batchDataset) return;
    state.loadedFileName = 'batch_merged.csv';
    state.options.format = 'auto';
    state.options.delimiter = 'auto';
    state.options.hasHeader = true;
    syncControlsFromState();
    els.dataInput.value = toCSV(state.batchDataset.headers, state.batchDataset.rows);
    processInput();
    if (els.batchModal.open) els.batchModal.close();
    showToast('Loaded merged batch dataset into editor');
  });

  els.batchDownloadBtn.addEventListener('click', () => {
    if (!state.batchDataset) return;
    const meta = FORMAT_META[state.outputFormat];
    const formatted = formatDatasetByChoice(state.batchDataset, state.outputFormat);
    const fileName = `tidydata-batch-${meta.suffix || 'merged'}.${meta.ext}`;
    downloadBlob(formatted, fileName, meta.mime);
    showToast(`Downloaded ${fileName}`);
  });

  els.closeBatchModal.addEventListener('click', () => {
    if (els.batchModal.open) els.batchModal.close();
  });
  els.batchCloseBtn.addEventListener('click', () => {
    if (els.batchModal.open) els.batchModal.close();
  });
  els.batchModal.addEventListener('click', (e) => {
    if (e.target === els.batchModal) els.batchModal.close();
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
state.license = loadStoredLicense();
state.presets = loadPresetsFromStorage();
initTheme();
initConfigUI();
updateProUI();
syncControlsFromState();
renderRuleBuilderFields();
renderPipelineRules();
bindEvents();
processInput();

import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanDataset } from '../src/cleaner.js';
import {
  cleanBankDescription,
  cleanBankDescriptions,
  detectBookkeepingColumns,
  exportQuickBooksCsv,
  exportXeroCsv,
  hasBankMemoNoise,
  mergeDebitCredit,
  splitSignedAmount,
} from '../src/finance.js';
import { SAMPLE_BANK_CSV } from '../src/samples.js';

test('detectBookkeepingColumns matches varied Bank/Stripe/Amazon headers', () => {
  const cols = detectBookkeepingColumns([
    'Posting Date',
    'Transaction Description',
    'Merchant',
    'Ref No',
    'Withdrawal',
    'Deposit',
  ]);
  assert.equal(cols.date, 0);
  assert.equal(cols.description, 1);
  assert.equal(cols.payee, 2);
  assert.equal(cols.reference, 3);
  assert.equal(cols.debit, 4);
  assert.equal(cols.credit, 5);
  assert.equal(cols.amount, -1);

  const xeroStyle = detectBookkeepingColumns(['*Date', '*Amount', 'Payee', 'Memo', 'Reference']);
  assert.equal(xeroStyle.date, 0);
  assert.equal(xeroStyle.amount, 1);
  assert.equal(xeroStyle.payee, 2);
  assert.equal(xeroStyle.description, 3);
  assert.equal(xeroStyle.reference, 4);
});

test('cleanBankDescription removes POS/ACH/CHECKCARD/card clutter and never empties a value', () => {
  assert.equal(cleanBankDescription('POS DEBIT STARBUCKS #12345 XXXX9912'), 'STARBUCKS');
  assert.equal(cleanBankDescription('ACH CREDIT STRIPE PAYOUT REF #987654'), 'STRIPE PAYOUT');
  assert.equal(cleanBankDescription('CHECKCARD 4321 PAYPAL *AWS CLOUD'), 'AWS CLOUD');
  assert.equal(
    cleanBankDescription('PURCHASE AUTHORIZED ON 12/20 SQ *BANH MI SAIGON XXXX4401'),
    'BANH MI SAIGON'
  );
  assert.equal(cleanBankDescription('RECURRING PAYMENT TST*NOTION LABS #99881'), 'NOTION LABS');
  assert.equal(cleanBankDescription('ACH DEBIT GUSTO PAYROLL REF #TX-778899'), 'GUSTO PAYROLL');

  // Safety: never returns empty string for non-empty input
  assert.equal(cleanBankDescription('POS DEBIT'), 'POS DEBIT');
  assert.equal(cleanBankDescription('   '), '');

  assert.deepEqual(
    cleanBankDescriptions(['POS DEBIT COFFEE #12345', 'STRIPE *ACME']),
    ['COFFEE', 'ACME']
  );
  assert.equal(hasBankMemoNoise('POS DEBIT STARBUCKS #12345'), true);
  assert.equal(hasBankMemoNoise('Office Supplies'), false);
});

test('mergeDebitCredit handles separate cols, accounting parens, currency, both-populated, and missing cols', () => {
  const headers = ['Date', 'Description', 'Debit', 'Credit'];
  const rows = [
    ['2026-12-28', 'Coffee', '6.75', ''],
    ['2026-12-27', 'Stripe Payout', '', '$1,450.00'],
    ['2026-12-26', 'AWS', '(250.00)', ''],
    ['2026-12-25', 'Ambiguous', '10.00', '5.00'],
    ['2026-12-24', 'Empty', '', ''],
  ];

  const res = mergeDebitCredit(headers, rows);
  assert.equal(res.merged, true);
  assert.deepEqual(res.headers, ['Date', 'Description', 'amount']);
  assert.equal(res.rows[0][2], '-6.75');
  assert.equal(res.rows[1][2], '1450.00');
  assert.equal(res.rows[2][2], '-250.00');
  assert.equal(res.rows[3][2], ''); // both non-zero preserved safely
  assert.equal(res.rows[4][2], '');
  assert.equal(res.warnings.length, 1);

  const missing = mergeDebitCredit(['Date', 'Amount'], [['2026-12-28', '10']]);
  assert.equal(missing.merged, false);
  assert.equal(missing.warnings.length, 1);
});

test('splitSignedAmount splits positive, negative, zero, and handles invalid values safely', () => {
  const headers = ['Date', 'Amount'];
  const rows = [
    ['2026-12-28', '-42.50'],
    ['2026-12-27', '$1,200.00'],
    ['2026-12-26', '0.00'],
    ['2026-12-25', 'pending'],
  ];

  const res = splitSignedAmount(headers, rows);
  assert.equal(res.split, true);
  assert.deepEqual(res.headers, ['Date', 'debit', 'credit']);
  assert.deepEqual(res.rows[0], ['2026-12-28', '42.50', '']);
  assert.deepEqual(res.rows[1], ['2026-12-27', '', '1200.00']);
  assert.deepEqual(res.rows[2], ['2026-12-26', '', '']);
  assert.deepEqual(res.rows[3], ['2026-12-25', '', '']);
  assert.equal(res.warnings.length, 1);
});

test('exportQuickBooksCsv and exportXeroCsv output exact headers, signed decimals, quoting, and optional BOM', () => {
  const ds = cleanDataset(SAMPLE_BANK_CSV);
  assert.equal(ds.stats.emptyRowsRemoved, 1);
  assert.equal(ds.stats.duplicatesRemoved, 1);

  const qb = exportQuickBooksCsv(ds.headers, ds.rows, {
    dateMode: 'iso-mdy',
    cleanDescriptions: true,
    includeBom: true,
  });
  assert.equal(qb.charCodeAt(0), 0xfeff);
  const qbLines = qb.slice(1).split('\n');
  assert.equal(qbLines[0], 'Date,Description,Amount');
  assert.equal(qbLines[1], '2026-12-28,STARBUCKS,-6.75');
  assert.equal(qbLines[2], '2026-12-27,STRIPE PAYOUT,1450.00');
  assert.equal(qbLines[3], '2026-12-26,AWS CLOUD,-250.00');
  assert.equal(qbLines[4], '2026-12-20,BANH MI SAIGON,-12.50');
  assert.equal(qbLines[6], '2026-12-15,GUSTO PAYROLL,-2800.00');

  const xero = exportXeroCsv(ds.headers, ds.rows, {
    dateMode: 'iso-mdy',
    cleanDescriptions: true,
    includeBom: false,
  });
  assert.notEqual(xero.charCodeAt(0), 0xfeff);
  const xeroLines = xero.split('\n');
  assert.equal(xeroLines[0], '*Date,*Amount,Payee,Description,Reference');
  assert.equal(xeroLines[1], '2026-12-28,-6.75,Starbucks,STARBUCKS,REF-1001');
  assert.equal(xeroLines[2], '2026-12-27,1450.00,Stripe,STRIPE PAYOUT,PO-8821');
  assert.equal(xeroLines[3], '2026-12-26,-250.00,AWS,AWS CLOUD,INV-2026-12');

  // Verify CSV quoting on descriptions with commas
  const quoted = exportQuickBooksCsv(
    ['Date', 'Description', 'Amount'],
    [['12/28/2026', 'ACME, INC.', '-15.5']],
    { includeBom: false }
  );
  assert.equal(quoted, 'Date,Description,Amount\n2026-12-28,"ACME, INC.",-15.50');
});

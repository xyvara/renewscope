import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseStatement, parseDate, parseAmount, normalizeMerchant, analyse, buildReport, SAMPLE } from '../src/core.js';

test('parses CSV with debit/credit columns, skips credits', () => {
  const txns = parseStatement(SAMPLE);
  assert.equal(txns.length, 28);
  assert.ok(!txns.some(t => t.amount === 85000));
});
test('parses plain pasted lines', () => {
  const txns = parseStatement('05 Jan 2026 NETFLIX.COM 649.00\n05 Feb 2026 NETFLIX.COM 649.00');
  assert.equal(txns.length, 2);
  assert.equal(txns[0].amount, 649);
});
test('date formats: ISO, day-first, month name', () => {
  assert.equal(parseDate('2026-01-05').getMonth(), 0);
  assert.equal(parseDate('05/01/2026').getDate(), 5);
  assert.equal(parseDate('5 Jan 2026').getFullYear(), 2026);
  assert.equal(parseDate('13/01/2026').getDate(), 13);
});
test('amount parsing strips currency and commas', () => {
  assert.equal(parseAmount('₹1,999.00'), 1999);
  assert.equal(parseAmount('(500.00)'), 500);
  assert.equal(parseAmount(''), null);
});
test('merchant normalisation maps known and cleans unknown', () => {
  assert.equal(normalizeMerchant('UPI/NETFLIX.COM/123').name, 'Netflix');
  assert.equal(normalizeMerchant('OPENAI CHATGPT').name, 'ChatGPT');
  assert.equal(normalizeMerchant('UPI/LOCALBAKERY MUMBAI/99').known, false);
});
test('detects monthly subscription with next due date', () => {
  const r = analyse(parseStatement(SAMPLE), new Date(2026, 11, 20));
  const spotify = r.subs.find(s => s.name === 'Spotify');
  assert.equal(spotify.cadence, 'monthly');
  assert.equal(spotify.monthly, 139);
});
test('flags price hike', () => {
  const r = analyse(parseStatement(SAMPLE), new Date(2026, 11, 20));
  assert.ok(r.subs.find(s => s.name === 'Netflix').flags.some(f => f.type === 'price-hike'));
});
test('flags trial conversion', () => {
  const r = analyse(parseStatement(SAMPLE), new Date(2026, 11, 20));
  assert.ok(r.subs.find(s => s.name === 'ChatGPT').flags.some(f => f.type === 'trial-converted'));
});
test('flags duplicate payment routes', () => {
  const r = analyse(parseStatement(SAMPLE), new Date(2026, 11, 20));
  assert.ok(r.subs.find(s => s.name === 'Netflix').flags.some(f => f.type === 'duplicate-channel'));
});
test('flags dormant subscription and excludes it from burn', () => {
  const r = analyse(parseStatement(SAMPLE), new Date(2026, 11, 20));
  const hotstar = r.subs.find(s => s.name === 'JioHotstar');
  assert.equal(hotstar.dormant, true);
  assert.equal(r.summary.monthlyBurn, 3147);
  assert.equal(r.summary.yearlyBurn, 37764);
});
test('single known charge becomes possible subscription', () => {
  const r = analyse(parseStatement(SAMPLE), new Date(2026, 11, 20));
  assert.ok(r.possible.some(p => p.name === 'Amazon Prime'));
});
test('daily small charges are not subscriptions', () => {
  const lines = Array.from({ length: 10 }, (_, i) => `2026-12-${String(i + 1).padStart(2, '0')},COFFEE SHOP,150,`).join('\n');
  const r = analyse(parseStatement('Date,Description,Debit,Credit\n' + lines));
  assert.equal(r.subs.length, 0);
});
test('weekly cadence converts to monthly equivalent', () => {
  const csv = 'Date,Description,Debit,Credit\n' + [1, 8, 15, 22].map(d =>
    `2026-12-${String(d).padStart(2, '0')},MEAL KIT CO,1000,`).join('\n');
  const r = analyse(parseStatement(csv), new Date(2026, 11, 25));
  assert.equal(r.subs[0].cadence, 'weekly');
  assert.ok(r.subs[0].monthly > 4300 && r.subs[0].monthly < 4400);
});
test('report contains burn, table and cancel checklist', () => {
  const md = buildReport(analyse(parseStatement(SAMPLE), new Date(2026, 11, 20)), '₹');
  assert.match(md, /₹3,147\/month/);
  assert.match(md, /Cancel checklist/);
  assert.match(md, /Netflix/);
});
test('empty input gives empty result, no crash', () => {
  const r = analyse(parseStatement(''));
  assert.equal(r.summary.subscriptions, 0);
});

test('semicolon CSV and european amounts', () => {
  const txns = parseStatement('Date;Description;Debit\n2026-01-05;NETFLIX;1.999,00\n2026-02-05;NETFLIX;1.999,00');
  assert.equal(txns.length, 2); assert.equal(txns[0].amount, 1999);
});
test('plain line picks charge not balance', () => {
  const txns = parseStatement('05 Jan 2026 NETFLIX.COM 649.00 Dr 45210.55');
  assert.equal(txns[0].amount, 649);
});
test('double charge within 3 days flagged', () => {
  const csv = 'Date,Description,Debit,Credit\n2026-10-05,NETFLIX,649,\n2026-11-05,NETFLIX,649,\n2026-11-06,NETFLIX,649,\n2026-12-05,NETFLIX,649,';
  const r = analyse(parseStatement(csv), new Date(2026, 11, 10));
  assert.ok(r.subs[0].flags.some(f => f.type === 'double-charge'));
});
test('renews soon flagged', () => {
  const csv = 'Date,Description,Debit,Credit\n2026-11-05,SPOTIFY,139,\n2026-12-05,SPOTIFY,139,';
  const r = analyse(parseStatement(csv), new Date(2027, 0, 2));
  assert.ok(r.subs[0].flags.some(f => f.type === 'renews-soon'));
});
test('amount with Dr suffix', () => { assert.equal(parseAmount('649.00 Dr'), 649); });

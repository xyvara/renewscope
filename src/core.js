// RenewScope core — statement parsing + recurring-charge detection.
// Pure functions, no network, no storage. Runs in the browser and in Node.

export const KNOWN_MERCHANTS = [
  // [pattern, canonical name, category, cancel hint]
  [/netflix/i, 'Netflix', 'Streaming', 'netflix.com/account → Cancel Membership'],
  [/spotify/i, 'Spotify', 'Music', 'spotify.com/account → Manage your plan'],
  [/hotstar|jiohotstar/i, 'JioHotstar', 'Streaming', 'App → Profile → My Account → Cancel plan'],
  [/zee5/i, 'ZEE5', 'Streaming', 'zee5.com → My Account → Subscription'],
  [/sonyliv|sony liv/i, 'SonyLIV', 'Streaming', 'sonyliv.com → Profile → Subscription'],
  [/prime video|amazon prime|amzn prime/i, 'Amazon Prime', 'Streaming', 'amazon.in → Account → Prime membership'],
  [/youtube|google.*premium|yt premium/i, 'YouTube Premium', 'Streaming', 'youtube.com/paid_memberships'],
  [/apple\.com\/bill|itunes|icloud|apple services/i, 'Apple Services', 'App Store', 'iPhone Settings → your name → Subscriptions'],
  [/google play|play store/i, 'Google Play', 'App Store', 'Play Store → profile → Payments & subscriptions'],
  [/openai|chatgpt/i, 'ChatGPT', 'AI', 'chatgpt.com → Settings → Subscription'],
  [/anthropic|claude\.ai/i, 'Claude', 'AI', 'claude.ai → Settings → Billing'],
  [/github/i, 'GitHub', 'Developer', 'github.com/settings/billing'],
  [/vercel/i, 'Vercel', 'Developer', 'vercel.com → Settings → Billing'],
  [/notion/i, 'Notion', 'Productivity', 'notion.so → Settings → Billing'],
  [/adobe/i, 'Adobe', 'Creative', 'account.adobe.com → Plans'],
  [/microsoft|office 365|m365/i, 'Microsoft 365', 'Productivity', 'account.microsoft.com/services'],
  [/dropbox/i, 'Dropbox', 'Storage', 'dropbox.com/account/plan'],
  [/google one|google storage/i, 'Google One', 'Storage', 'one.google.com → Settings'],
  [/linkedin/i, 'LinkedIn Premium', 'Career', 'linkedin.com → Me → Premium settings'],
  [/audible/i, 'Audible', 'Audiobooks', 'audible.in → Account details'],
  [/kindle/i, 'Kindle Unlimited', 'Reading', 'amazon.in → Memberships & subscriptions'],
  [/cult\.?fit|curefit/i, 'Cult.fit', 'Fitness', 'Cult app → Profile → Membership'],
  [/gym|fitness|anytime fitness|gold'?s/i, 'Gym', 'Fitness', 'Ask the front desk — gyms often need written notice'],
  [/airtel/i, 'Airtel', 'Telecom', 'Airtel Thanks app → Manage plan'],
  [/jio(?!hotstar)/i, 'Jio', 'Telecom', 'MyJio app → My plans'],
  [/vi |vodafone|idea/i, 'Vi', 'Telecom', 'Vi app → My account'],
  [/swiggy one|zomato gold|eternal/i, 'Food membership', 'Food', 'App → Profile → Membership'],
  [/cred/i, 'CRED', 'Finance', 'CRED app → Profile → Settings'],
  [/insurance|lic |hdfc life|icici pru|max life/i, 'Insurance premium', 'Insurance', 'Do not cancel blindly — check cover first'],
  [/sip|mutual fund|zerodha|groww|kuvera/i, 'Investment SIP', 'Investing', 'This is investing, not a leak — keep unless you mean to stop'],
  [/loan|emi|finance ltd/i, 'Loan EMI', 'Debt', 'EMI — cannot cancel; prepay or refinance instead'],
  [/rent|landlord|housing/i, 'Rent', 'Housing', 'Rent — recurring by design'],
];

const MONTHS = { jan:0, feb:1, mar:2, apr:3, may:4, jun:5, jul:6, aug:7, sep:8, oct:9, nov:10, dec:11 };

export function parseDate(s) {
  if (!s) return null;
  s = String(s).trim();
  let m = s.match(/(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return new Date(+m[1], +m[2] - 1, +m[3]);
  m = s.match(/(\d{1,2})[\/\-. ]([A-Za-z]{3,9})[\/\-. ](\d{2,4})/);
  if (m && MONTHS[m[2].slice(0, 3).toLowerCase()] !== undefined) {
    let y = +m[3]; if (y < 100) y += 2000;
    return new Date(y, MONTHS[m[2].slice(0, 3).toLowerCase()], +m[1]);
  }
  m = s.match(/([A-Za-z]{3,9})\.? (\d{1,2}),? (\d{4})/);
  if (m && MONTHS[m[1].slice(0, 3).toLowerCase()] !== undefined)
    return new Date(+m[3], MONTHS[m[1].slice(0, 3).toLowerCase()], +m[2]);
  m = s.match(/(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})/);
  if (m) { // day-first (India / most of the world); swap only if impossible
    let a = +m[1], b = +m[2], y = +m[3]; if (y < 100) y += 2000;
    if (a > 12 && b <= 12) return new Date(y, b - 1, a);
    if (b > 12 && a <= 12) return new Date(y, a - 1, b);
    return new Date(y, b - 1, a);
  }
  return null;
}

export function parseAmount(s) {
  if (s === null || s === undefined) return null;
  s = String(s).trim().replace(/\b(dr|cr)\.?$/i, '').replace(/[₹$€£\s]/g, '').replace(/^\((.*)\)$/, '-$1');
  if (/^-?\d{1,3}(\.\d{3})+,\d{2}$/.test(s)) s = s.replace(/\./g, '').replace(',', '.'); // 1.999,00
  else s = s.replace(/,/g, '');
  if (!/^-?\d+(\.\d+)?$/.test(s)) return null;
  return Math.abs(parseFloat(s));
}

function splitCsvLine(line, delim) {
  const out = []; let cur = '', q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') { if (q && line[i + 1] === '"') { cur += '"'; i++; } else q = !q; }
    else if (c === delim && !q) { out.push(cur.trim()); cur = ''; }
    else cur += c;
  }
  out.push(cur.trim());
  return out;
}

export function detectCurrency(text) {
  if (/₹|\bINR\b|\bRs\.?\b/i.test(text)) return '₹';
  if (/€|\bEUR\b/.test(text)) return '€';
  if (/£|\bGBP\b/.test(text)) return '£';
  return '$';
}

// Parse a bank/card statement: CSV/TSV with a header row, or plain pasted lines.
export function parseStatement(text) {
  const lines = String(text || '').replace(/^\uFEFF/, '').split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  const txns = [];
  if (!lines.length) return txns;
  const delim = ['\t',';', '|', ','].sort((a,b)=>lines.filter(l=>l.includes(b)).length-lines.filter(l=>l.includes(a)).length)[0];
  const headerIdx = lines.findIndex(l =>
    /date/i.test(l) && /(desc|narrat|particular|merchant|details|transaction|payee|name)/i.test(l));
  if (headerIdx >= 0) {
    const head = splitCsvLine(lines[headerIdx], delim).map(h => h.toLowerCase());
    const col = re => head.findIndex(h => re.test(h));
    const dCol = col(/date/), nCol = col(/desc|narrat|particular|merchant|details|transaction/);
    const debitCol = col(/debit|withdraw|dr\b|paid out|money out|amount \(dr\)/);
    const creditCol = col(/credit|deposit|cr\b|paid in|money in/);
    const amtCol = col(/^amount|amount|value/);
    const typeCol = col(/type|dr\/cr|direction/);
    for (let i = headerIdx + 1; i < lines.length; i++) {
      const cells = splitCsvLine(lines[i], delim);
      const date = parseDate(cells[dCol]);
      const desc = cells[nCol] || '';
      if (!date || !desc) continue;
      let amount = null;
      if (debitCol >= 0) amount = parseAmount(cells[debitCol]);
      if (amount === null && amtCol >= 0) {
        const raw = String(cells[amtCol] || '');
        const isCredit = (typeCol >= 0 && /\bcr|credit|in\b/i.test(cells[typeCol] || '')) ||
          (creditCol >= 0 && parseAmount(cells[creditCol]) !== null);
        amount = isCredit ? null : parseAmount(raw);
      }
      if (amount === null || amount === 0) continue; // credits / empty = not a charge
      txns.push({ date, desc, amount });
    }
    if (txns.length) return txns;
  }
  // Plain lines: "05 Jan 2026  NETFLIX.COM  649.00" / "2026-01-05 UPI/NETFLIX 649 Dr"
  for (const line of lines) {
    const dm = line.match(/(\d{4}-\d{1,2}-\d{1,2}|\d{1,2}[\/\-. ][A-Za-z]{3,9}[\/\-. ]\d{2,4}|\d{1,2}[\/\-.]\d{1,2}[\/\-.]\d{2,4})/);
    if (!dm) continue;
    const date = parseDate(dm[1]);
    const rest = line.replace(dm[1], ' ');
    const amounts = [...rest.matchAll(/(?:₹|Rs\.?|\$|€|£)?\s*([\d,]+\.\d{2}|[\d,]{2,})/g)]
      .map(x => parseAmount(x[1])).filter(a => a !== null && a > 0);
    if (!date || !amounts.length) continue;
    if (/\bcredit|salary|refund|reversal|cashback received\b/i.test(line) && !/\bdebit|\bdr\b/i.test(line)) continue;
    const desc = rest.replace(/(?:₹|Rs\.?|\$|€|£)?\s*[\d,]+(\.\d{2})?/g, ' ')
      .replace(/\b(dr|debit|inr)\b/gi, ' ').replace(/\s+/g, ' ').trim();
    if (desc.length < 2) continue;
    const drM = rest.match(/([\d,]+\.\d{2}|[\d,]{2,})\s*(?:dr|debit)\b/i); txns.push({ date, desc, amount: drM ? parseAmount(drM[1]) : amounts[0] });
  }
  return txns;
}

export function normalizeMerchant(desc) {
  const raw = String(desc || '');
  for (const [re, name, category, hint] of KNOWN_MERCHANTS)
    if (re.test(raw)) return { key: name.toLowerCase(), name, category, hint, known: true };
  let s = raw.toUpperCase()
    .replace(/\b(UPI|ACH|POS|NEFT|IMPS|RTGS|ECOM|TXN|REF|AUTOPAY|AUTO DEBIT|MANDATE|SI|ECS|NACH|CARD|VISA|MASTERCARD|RUPAY)\b/g, ' ')
    .replace(/[@\/\\|:_-]+/g, ' ')
    .replace(/\b\d[\d ]*\b/g, ' ')
    .replace(/\b(COM|IN|IO|CO|PVT|LTD|LIMITED|INDIA|MUMBAI|DELHI|BANGALORE|BENGALURU|HYDERABAD|CHENNAI|PUNE|GURGAON|NOIDA)\b/g, ' ')
    .replace(/\s+/g, ' ').trim();
  const words = s.split(' ').filter(w => w.length > 1).slice(0, 3);
  const name = words.map(w => w[0] + w.slice(1).toLowerCase()).join(' ') || 'Unknown';
  return { key: words.join(' ').toLowerCase(), name, category: 'Other', hint: 'Search the merchant name + "cancel subscription"', known: false };
}

const CADENCES = [
  [6, 8, 'weekly', 52 / 12], [12, 16, 'every 2 weeks', 26 / 12],
  [25, 35, 'monthly', 1], [55, 70, 'every 2 months', 0.5],
  [80, 100, 'quarterly', 1 / 3], [170, 200, 'half-yearly', 1 / 6],
  [340, 395, 'yearly', 1 / 12],
];
function cadenceFor(days) {
  for (const [lo, hi, label, perMonth] of CADENCES)
    if (days >= lo && days <= hi) return { label, perMonth, days };
  return { label: 'irregular', perMonth: 30.44 / Math.max(days, 1), days };
}
const median = a => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
const DAY = 86400000;

export function analyse(txns, now = new Date()) {
  const groups = new Map();
  for (const t of txns) {
    const m = normalizeMerchant(t.desc);
    if (!groups.has(m.key)) groups.set(m.key, { ...m, charges: [], channels: new Set() });
    const g = groups.get(m.key);
    g.charges.push(t);
    g.channels.add((t.desc.match(/\b(UPI|CARD|POS|ACH|AUTOPAY|NACH|ECS|APPLE|GOOGLE PLAY)\b/i)||['direct'])[0].toUpperCase());
  }
  const subs = [], possible = [];
  for (const g of groups.values()) {
    const charges = g.charges.sort((a, b) => a.date - b.date);
    if (charges.length === 1) {
      if (g.known && !['Investing', 'Debt', 'Housing'].includes(g.category))
        possible.push({ name: g.name, category: g.category, hint: g.hint, amount: charges[0].amount, date: charges[0].date });
      continue;
    }
    const gaps = [];
    for (let i = 1; i < charges.length; i++) gaps.push(Math.round((charges[i].date - charges[i - 1].date) / DAY));
    const medGap = median(gaps);
    if (medGap < 5) continue; // daily coffee is not a subscription
    const cad = cadenceFor(medGap);
    const amounts = charges.map(c => c.amount);
    const last = charges[charges.length - 1], first = charges[0];
    const spread = (Math.max(...amounts) - Math.min(...amounts)) / Math.max(...amounts);
    const flags = [];
    if (last.amount > first.amount * 1.05 && charges.length >= 3)
      flags.push({ type: 'price-hike', text: `Price rose ${fmt(first.amount)} → ${fmt(last.amount)} (+${Math.round((last.amount / first.amount - 1) * 100)}%)` });
    if (charges.length >= 2 && amounts[0] <= last.amount / 3 && amounts[0] < last.amount)
      flags.push({ type: 'trial-converted', text: `Started at ${fmt(amounts[0])} (trial/intro), now ${fmt(last.amount)}` });
    if (g.channels.size >= 2 && g.known)
      flags.push({ type: 'duplicate-channel', text: 'Charged through 2+ routes (e.g. app store + card) — check you are not paying twice' });
    for (let i = 1; i < charges.length; i++) {
      const gap = Math.round((charges[i].date - charges[i-1].date) / DAY);
      if (gap <= 3 && charges[i].amount === charges[i-1].amount && medGap >= 12)
        flags.push({ type: 'double-charge', text: `Same amount charged twice within ${gap} day(s) around ${iso(charges[i].date)} — possible double billing` });
    }
    if (last.amount < first.amount * 0.95 && charges.length >= 3)
      flags.push({ type: 'price-drop', text: `Price fell ${fmt(first.amount)} → ${fmt(last.amount)}` });
    if (spread > 0.4 && cad.label !== 'irregular')
      flags.push({ type: 'variable-amount', text: 'Amount changes a lot each time — usage-based bill, not a fixed plan' });
    const nextDue = new Date(last.date.getTime() + medGap * DAY);
    const overdueDays = Math.round((now - nextDue) / DAY);
    const dormant = overdueDays > medGap * 0.8;
    if (dormant) flags.push({ type: 'dormant', text: `No charge since ${iso(last.date)} — may already be cancelled, or billing paused` });
    if (!dormant && overdueDays >= -7 && overdueDays <= 0)
      flags.push({ type: 'renews-soon', text: `Next charge expected ${iso(nextDue)} — cancel before then if you do not want it` });
    if (cad.label === 'yearly') flags.push({ type: 'annual', text: 'Yearly plan — easy to forget, check before it renews' });
    const confidence = Math.min(100, 40 + charges.length * 10 + (spread < 0.05 ? 20 : spread < 0.3 ? 10 : 0) + (cad.label !== 'irregular' ? 10 : 0));
    subs.push({
      name: g.name, category: g.category, hint: g.hint, known: g.known,
      count: charges.length, cadence: cad.label, amount: last.amount,
      monthly: +(last.amount * cad.perMonth).toFixed(2),
      yearly: +(last.amount * cad.perMonth * 12).toFixed(2),
      firstDate: first.date, lastDate: last.date, nextDue, dormant,
      totalPaid: +amounts.reduce((a, b) => a + b, 0).toFixed(2),
      flags, confidence, charges,
    });
  }
  subs.sort((a, b) => b.monthly - a.monthly);
  const active = subs.filter(s => !s.dormant);
  const summary = {
    transactions: txns.length,
    subscriptions: subs.length,
    active: active.length,
    monthlyBurn: +active.reduce((a, s) => a + s.monthly, 0).toFixed(2),
    yearlyBurn: +active.reduce((a, s) => a + s.yearly, 0).toFixed(2),
    totalPaid: +subs.reduce((a, s) => a + s.totalPaid, 0).toFixed(2),
    hikes: subs.filter(s => s.flags.some(f => f.type === 'price-hike')).length,
    duplicates: subs.filter(s => s.flags.some(f => f.type === 'duplicate-channel')).length,
    trials: subs.filter(s => s.flags.some(f => f.type === 'trial-converted')).length,
    doubleCharges: subs.filter(s => s.flags.some(f => f.type === 'double-charge')).length,
    renewsSoon: subs.filter(s => s.flags.some(f => f.type === 'renews-soon')).length,
  };
  return { subs, possible, summary };
}

export const fmt = n => Number(n).toLocaleString('en-IN', { maximumFractionDigits: 2 });
export const iso = d => d.toISOString().slice(0, 10);

export function buildReport(result, currency = '$') {
  const { subs, possible, summary } = result;
  const c = currency;
  let out = `# RenewScope report\n\n`;
  out += `**${summary.active} active subscriptions · ${c}${fmt(summary.monthlyBurn)}/month · ${c}${fmt(summary.yearlyBurn)}/year**\n\n`;
  out += `Scanned ${summary.transactions} charges. Total paid to these merchants in the statement: ${c}${fmt(summary.totalPaid)}.\n\n`;
  out += `| Subscription | Cadence | Charge | Per month | Next expected | Flags |\n|---|---|---|---|---|---|\n`;
  for (const s of subs)
    out += `| ${s.name} | ${s.cadence} | ${c}${fmt(s.amount)} | ${c}${fmt(s.monthly)} | ${s.dormant ? '— (dormant)' : iso(s.nextDue)} | ${s.flags.map(f => f.type).join(', ') || '—'} |\n`;
  out += `\n## Cancel checklist\n\n`;
  for (const s of subs) out += `- [ ] **${s.name}** (${c}${fmt(s.yearly)}/yr) — ${s.hint}\n`;
  if (possible.length) {
    out += `\n## Seen once — possible subscriptions\n\n`;
    for (const p of possible) out += `- ${p.name}: ${c}${fmt(p.amount)} on ${iso(p.date)} — ${p.hint}\n`;
  }
  out += `\n_Generated locally by RenewScope (Xyvara Labs). Your statement never left your device._\n`;
  return out;
}

export const SAMPLE = `Date,Description,Debit (INR),Credit (INR)
2026-07-05,UPI/NETFLIX.COM/482910,649.00,
2026-08-05,UPI/NETFLIX.COM/913884,649.00,
2026-09-05,CARD NETFLIX.COM MUMBAI,649.00,
2026-09-18,APPLE.COM/BILL ICLOUD,75.00,
2026-10-05,UPI/NETFLIX.COM/771203,799.00,
2026-11-05,UPI/NETFLIX.COM/220194,799.00,
2026-12-05,UPI/NETFLIX.COM/664120,799.00,
2026-07-12,SPOTIFY PREMIUM,119.00,
2026-08-12,SPOTIFY PREMIUM,119.00,
2026-09-12,SPOTIFY PREMIUM,119.00,
2026-10-12,SPOTIFY PREMIUM,139.00,
2026-11-12,SPOTIFY PREMIUM,139.00,
2026-12-12,SPOTIFY PREMIUM,139.00,
2026-09-01,OPENAI CHATGPT SUBSCRIPTION,199.00,
2026-10-01,OPENAI CHATGPT SUBSCRIPTION,1999.00,
2026-11-01,OPENAI CHATGPT SUBSCRIPTION,1999.00,
2026-12-01,OPENAI CHATGPT SUBSCRIPTION,1999.00,
2026-07-20,UPI/JIOHOTSTAR/5512,299.00,
2026-08-20,UPI/JIOHOTSTAR/9017,299.00,
2026-09-20,UPI/JIOHOTSTAR/3310,299.00,
2026-01-15,AMAZON PRIME ANNUAL,1499.00,
2026-08-03,GOOGLE ONE STORAGE,210.00,
2026-09-03,GOOGLE ONE STORAGE,210.00,
2026-10-03,GOOGLE ONE STORAGE,210.00,
2026-11-03,GOOGLE ONE STORAGE,210.00,
2026-12-03,GOOGLE ONE STORAGE,210.00,
2026-12-10,UPI/SWIGGY/8812,540.00,
2026-12-11,UPI/ZOMATO/1204,380.00,
2026-12-01,SALARY CREDIT,,85000.00
`;

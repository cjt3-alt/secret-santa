/**
 * Boxing Day Bar Crawl — Secret Santa backend.
 *
 * Paste this whole file into Extensions > Apps Script on a blank Google Sheet,
 * run `setup` once, then Deploy > New deployment > Web app
 * (Execute as: Me, Who has access: Anyone).
 *
 * Tabs:
 *   Participants — timestamp, name, email, wishlist, voteToken, voted
 *   Budget       — amount only. No names, no timestamps, kept sorted so
 *                  row order can't be matched back to sign-up order.
 */

const PEOPLE = 'Participants';
const BUDGET = 'Budget';
const MIN_BUDGET = 20;
const MAX_BUDGET = 150;

/** Run once from the editor. Creates the tabs and an admin key (see Logs). */
function setup() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let p = ss.getSheetByName(PEOPLE);
  if (!p) p = ss.insertSheet(PEOPLE);
  if (p.getLastRow() === 0) {
    p.appendRow(['timestamp', 'name', 'email', 'wishlist', 'voteToken', 'voted']);
    p.setFrozenRows(1);
  }
  let b = ss.getSheetByName(BUDGET);
  if (!b) b = ss.insertSheet(BUDGET);
  if (b.getLastRow() === 0) {
    b.appendRow(['amount']);
    b.setFrozenRows(1);
  }
  const props = PropertiesService.getScriptProperties();
  let key = props.getProperty('ADMIN_KEY');
  if (!key) {
    key = Utilities.getUuid().replace(/-/g, '').slice(0, 20);
    props.setProperty('ADMIN_KEY', key);
  }
  Logger.log('Setup done. Your ADMIN KEY is: ' + key);
}

function doGet(e) {
  const action = (e && e.parameter && e.parameter.action) || 'roster';
  if (action === 'roster') return json(roster());
  return json({ ok: false, error: 'Unknown action' });
}

function doPost(e) {
  let body;
  try {
    body = JSON.parse(e.postData.contents);
  } catch (err) {
    return json({ ok: false, error: 'Bad request' });
  }
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    switch (body.action) {
      case 'signup': return json(signup(body));
      case 'vote':   return json(vote(body));
      case 'admin':  return json(admin(body));
      default:       return json({ ok: false, error: 'Unknown action' });
    }
  } finally {
    lock.releaseLock();
  }
}

// ---------- actions ----------

function roster() {
  const rows = peopleRows();
  return { ok: true, count: rows.length, names: rows.map(r => firstName(r[1])) };
}

function signup(body) {
  const name = clean(body.name, 60);
  const email = clean(body.email, 120).toLowerCase();
  const wishlist = clean(body.wishlist, 500);
  if (!name) return { ok: false, error: 'Put your name down, legend.' };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { ok: false, error: "That email doesn't look right." };

  const sheet = sheetFor(PEOPLE);
  const rows = peopleRows();
  const existing = rows.findIndex(r => String(r[2]).toLowerCase() === email);
  if (existing !== -1) {
    const row = rows[existing];
    if (row[5] === true || row[5] === 'TRUE') {
      return { ok: true, already: true, voted: true, name: row[1] };
    }
    // Signed up but never voted (closed the tab?) — let them finish.
    return { ok: true, already: true, voted: false, token: row[4], name: row[1] };
  }

  const token = Utilities.getUuid();
  sheet.appendRow([new Date(), safe(name), safe(email), safe(wishlist), token, false]);
  return { ok: true, token: token, name: name };
}

function vote(body) {
  const amount = Number(body.amount);
  if (!isFinite(amount) || amount < MIN_BUDGET || amount > MAX_BUDGET || amount % 10 !== 0) {
    return { ok: false, error: 'Pick an amount on the slider.' };
  }
  const sheet = sheetFor(PEOPLE);
  const rows = peopleRows();
  const idx = rows.findIndex(r => r[4] === body.token);
  if (idx === -1) return { ok: false, error: 'Sign up first, then vote.' };
  if (rows[idx][5] === true || rows[idx][5] === 'TRUE') return { ok: false, error: 'You already voted. One drink ticket per guest.' };

  // Mark that this person voted (but not what they voted).
  sheet.getRange(idx + 2, 6).setValue(true);

  // Record the amount on its own, then re-sort so order reveals nothing.
  const b = sheetFor(BUDGET);
  b.appendRow([amount]);
  const n = b.getLastRow() - 1;
  if (n > 1) b.getRange(2, 1, n, 1).sort(1);
  return { ok: true };
}

function admin(body) {
  const key = PropertiesService.getScriptProperties().getProperty('ADMIN_KEY');
  if (!key || body.key !== key) return { ok: false, error: 'Wrong key.' };
  const people = peopleRows().map(r => ({
    name: r[1], email: r[2], wishlist: r[3], voted: r[5] === true || r[5] === 'TRUE',
  }));
  const b = sheetFor(BUDGET);
  const n = b.getLastRow() - 1;
  const amounts = n > 0 ? b.getRange(2, 1, n, 1).getValues().map(r => Number(r[0])).filter(isFinite) : [];
  amounts.sort((a, c) => a - c);
  const sum = amounts.reduce((a, c) => a + c, 0);
  const median = amounts.length
    ? (amounts.length % 2 ? amounts[(amounts.length - 1) / 2]
      : (amounts[amounts.length / 2 - 1] + amounts[amounts.length / 2]) / 2)
    : null;
  return {
    ok: true,
    people: people,
    budget: {
      votes: amounts.length,
      average: amounts.length ? Math.round((sum / amounts.length) * 100) / 100 : null,
      median: median,
      min: amounts.length ? amounts[0] : null,
      max: amounts.length ? amounts[amounts.length - 1] : null,
    },
  };
}

// ---------- helpers ----------

function sheetFor(name) {
  const s = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(name);
  if (!s) throw new Error('Run setup() first.');
  return s;
}

function peopleRows() {
  const s = sheetFor(PEOPLE);
  const n = s.getLastRow() - 1;
  return n > 0 ? s.getRange(2, 1, n, 6).getValues() : [];
}

function clean(v, max) {
  return String(v == null ? '' : v).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max);
}

/** Stop anything typed from being treated as a spreadsheet formula. */
function safe(v) {
  return /^[=+\-@]/.test(v) ? "'" + v : v;
}

function firstName(full) {
  const parts = String(full).trim().split(/\s+/);
  return parts.length > 1 ? parts[0] + ' ' + parts[parts.length - 1][0] + '.' : parts[0];
}

function json(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

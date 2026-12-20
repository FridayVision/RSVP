/**
 * RSVP backend for the Trichy reception page (dna-wedding.vercel.app/trichy).
 *
 * This is a SEPARATE Apps Script from docs/apps-script.gs. It lives in its own Google Sheet, so Trichy
 * replies never mix with the main wedding RSVPs, and the main site's script is never touched.
 *
 * Setup (once):
 *   1. Create a new Google Sheet, e.g. "DnA Trichy Reception RSVPs".
 *   2. In that sheet: Extensions > Apps Script. Delete the sample code, paste this whole file, Save.
 *   3. Deploy > New deployment > type "Web app".
 *      Execute as: "Me". Who has access: "Anyone". Deploy, and allow access when asked.
 *   4. Copy the Web app URL (ends in /exec) and set it as SCRIPT_URL in trichy.html.
 *   Check: opening the /exec URL in a browser should show {"ok":true,"service":"rsvp-trichy"}.
 *
 * Updating later (keeps the same /exec URL):
 *   Deploy > Manage deployments > select the web app > Edit (pencil) > Version: "New version" > Deploy.
 *
 * One reply per WhatsApp number: a number that has already replied gets { ok: false, duplicate: true }.
 *
 * Columns:
 *   A Timestamp | B Name | C Phone | D Attending | E Adults | F Children (under 12)
 */

var SHEET_NAME = 'Trichy RSVPs';
var COLUMNS = ['Timestamp', 'Name', 'Phone', 'Attending', 'Adults', 'Children (under 12)'];

function doPost(e) {
  var lock = LockService.getScriptLock();
  try {
    lock.waitLock(10000);  // two guests submitting at once must not overwrite each other's row
    var data = JSON.parse((e && e.postData && e.postData.contents) || '{}');

    var name = String(data.name || '').trim();
    var phone = String(data.phone || '').trim();
    if (!name || !phone) return reply_({ ok: false, error: 'Name and phone are required.' });

    var attending = data.attending === 'no' ? 'No' : 'Yes';
    var adults = attending === 'Yes' ? count_(data.adults, 1) : 0;
    var children = attending === 'Yes' ? count_(data.children, 0) : 0;

    var sheet = sheet_();
    // Compare digits only, so "+91 98765 43210" and "+919876543210" match
    var digits = phone.replace(/\D/g, '');
    var last = sheet.getLastRow();
    if (digits && last > 1) {
      var existing = sheet.getRange(2, 3, last - 1, 1).getValues();
      for (var i = 0; i < existing.length; i++) {
        if (String(existing[i][0]).replace(/\D/g, '') === digits) return reply_({ ok: false, duplicate: true });
      }
    }
    sheet.appendRow([
      clean_(data.timestamp || new Date().toISOString()),
      clean_(name),
      clean_(phone),
      attending,
      adults,
      children
    ]);
    SpreadsheetApp.flush();  // make sure the row is committed before we say it is
    return reply_({ ok: true, row: sheet.getLastRow() });
  } catch (err) {
    return reply_({ ok: false, error: String(err && err.message || err) });
  } finally {
    try { lock.releaseLock(); } catch (_) {}
  }
}

function doGet() {
  return reply_({ ok: true, service: 'rsvp-trichy' });
}

function sheet_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(SHEET_NAME);
  if (!sh) {
    sh = ss.insertSheet(SHEET_NAME);
    sh.appendRow(COLUMNS);
    sh.setFrozenRows(1);
  }
  return sh;
}

// A whole number between 0 and 10; anything else falls back to the default
function count_(v, fallback) {
  var n = parseInt(v, 10);
  return isNaN(n) || n < 0 || n > 10 ? fallback : n;
}

// Stops a guest's text from being run as a spreadsheet formula (e.g. a name starting with "=")
function clean_(v) {
  var s = v == null ? '' : String(v).trim().slice(0, 500);
  return /^[=+\-@]/.test(s) ? "'" + s : s;
}

function reply_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

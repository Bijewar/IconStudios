const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const home = read("index.html");
const privacy = read("privacy/index.html");
const terms = read("terms/index.html");
const hosting = JSON.parse(read("vercel.json"));

assert.match(privacy, /<title>Privacy Policy \| ICON STUDIOS<\/title>/);
assert.match(terms, /<title>Terms of Service \| ICON STUDIOS<\/title>/);
assert.match(privacy, /name="description"/);
assert.match(terms, /name="description"/);

for (const disclosure of [
  "WhatsApp number",
  "payment screenshot",
  "registration reference",
  "submission timestamp",
  "payment verification status",
  "Google Apps Script",
  "Google Sheets",
  "Google Drive",
  "Google Mail",
  "UPI PIN",
  "Digital Personal Data Protection Act",
  "prakharshrivastava246@gmail.com",
  "+91 9109657525"
]) {
  assert.ok(privacy.toLowerCase().includes(disclosure.toLowerCase()), `privacy disclosure missing: ${disclosure}`);
}

for (const disclosure of [
  "₹99",
  "QR code",
  "payment screenshot",
  "manually",
  "does not automatically confirm payment",
  "Cancellation, refunds, and rescheduling",
  "laws of India",
  "Prakhar Shrivastava",
  "prakharshrivastava246@gmail.com",
  "+91 9109657525"
]) {
  assert.ok(terms.toLowerCase().includes(disclosure.toLowerCase()), `terms disclosure missing: ${disclosure}`);
}

assert.match(home, /href="privacy\/">Privacy Policy/);
assert.match(home, /href="terms\/">Terms of Service/);
assert.match(home, /id="legal-consent"[\s\S]*?type="checkbox"[\s\S]*?required/);
assert.match(home, /validateLegalConsent\(\)/);
assert.match(home, /!hasLegalConsent/);
assert.match(home, /APPS_SCRIPT_URL: "https:\/\/script\.google\.com\/macros\/s\/AKfycby6v03KLL-XxOpVwW0ZsM0BHc0sMk6EyzLYw-lgQlpQtM-pjYyv9MJAVqiwM735INz_\/exec"/);
assert.match(home, /Designed &amp; Developed by\s*<a[\s\S]*?href="https:\/\/www\.instagram\.com\/manas\.bijewar\/"[\s\S]*?target="_blank"[\s\S]*?rel="noopener noreferrer"[\s\S]*?>Manas Bijewar<\/a>/);
assert.match(home, /Want a website like this for your business\?/);
assert.match(home, /class="developer-cta-button"[\s\S]*?href="https:\/\/ig\.me\/m\/manas\.bijewar"[\s\S]*?target="_blank"[\s\S]*?rel="noopener noreferrer"/);
assert.match(home, /Let's Build Something Together[\s\S]*?developer-cta-arrow/);
assert.match(home, /If DMs aren't available, visit my Instagram profile\./);
assert.match(home, /\.developer-cta-button\s*\{[^}]*min-height:\s*44px/s);
assert.match(home, /@media \(min-width: 720px\)\s*\{\s*\.developer-signature/);
assert.match(home, /@media \(max-width: 480px\)\s*\{\s*\.developer-cta-actions/);
assert.match(home, /@media \(prefers-reduced-motion: reduce\)[\s\S]*?\.developer-cta-button/);
assert.ok(fs.existsSync(path.join(root, "privacy/index.html")));
assert.ok(fs.existsSync(path.join(root, "terms/index.html")));
assert.deepEqual(
  hosting.rewrites.map(({ source, destination }) => [source, destination]),
  [
    ["/privacy", "/privacy/index.html"],
    ["/privacy/", "/privacy/index.html"],
    ["/terms", "/terms/index.html"],
    ["/terms/", "/terms/index.html"]
  ]
);
assert.equal(hosting.trailingSlash, true);

console.log("Legal pages, registration endpoint, and developer Instagram links passed.");

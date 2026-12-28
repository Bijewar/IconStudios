const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const source = fs.readFileSync(__dirname + "/Code.gs", "utf8");
const context = {
  console,
  Utilities: {
    base64Decode: (value) => Array.from(Buffer.from(value, "base64"))
  }
};
vm.createContext(context);
vm.runInContext(source, context);

function payload(overrides = {}) {
  return {
    fullName: "Alex Dancer",
    whatsapp: "+919876543210",
    amountInr: 99,
    idempotencyKey: "12345678-1234-4123-8123-123456789abc",
    nonce: "0123456789abcdef0123456789abcdef",
    screenshot: {
      base64: Buffer.from([0xff, 0xd8, 0xff, 0x00]).toString("base64"),
      mimeType: "image/jpeg",
      name: "receipt.jpg"
    },
    timestamp: Date.now(),
    website: "",
    ...overrides
  };
}

assert.equal(context.normalizeWhatsApp_("98765 43210"), "+919876543210");
assert.equal(context.normalizeWhatsApp_("+919876543210"), "+919876543210");
assert.equal(context.normalizeWhatsApp_("1234567890"), null);
assert.equal(context.sanitizeSheetText_("=SUM(A1:A2)"), "'=SUM(A1:A2)");
assert.equal(context.sanitizeSheetText_("+919876543210"), "'+919876543210");
assert.equal(context.sanitizeSheetText_("@TEST"), "'@TEST");
assert.equal(context.sanitizeSheetText_("  Normal name  "), "  Normal name  ");

assert.doesNotThrow(() => context.validatePayload_(payload()));
assert.throws(() => context.validatePayload_(payload({ amountInr: 100 })), /₹99/);
assert.throws(() => context.validatePayload_(payload({ whatsapp: "123" })), /WhatsApp/);
assert.throws(() => context.validatePayload_(payload({ fullName: " " })), /full name/);
assert.throws(() => context.validatePayload_(payload({ website: "bot" })), /Invalid registration/);
assert.throws(() => context.validatePayload_(payload({ idempotencyKey: "short" })), /reference/);

assert.equal(context.decodeScreenshot_(payload().screenshot).extension, "jpg");
assert.throws(
  () => context.decodeScreenshot_({
    base64: Buffer.from("not an image").toString("base64"),
    mimeType: "image/jpeg",
    name: "receipt.jpg"
  }),
  /valid supported image/
);
assert.throws(
  () => context.decodeScreenshot_({
    base64: Buffer.from([0xff, 0xd8, 0xff]).toString("base64"),
    mimeType: "image/svg+xml",
    name: "receipt.svg"
  }),
  /Only JPEG, PNG, or WebP/
);

console.log("Apps Script validation tests passed. Google integrations were not contacted.");

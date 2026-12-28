const REGISTRATION_HEADERS_ = [
  "Created At",
  "Registration Reference",
  "Idempotency Key",
  "Full Name",
  "WhatsApp Number",
  "Amount (INR)",
  "Payment Status",
  "Drive File ID",
  "Screenshot File Name",
  "Organizer Email Status"
];
const MAX_SCREENSHOT_BYTES_ = 5 * 1024 * 1024;
const PAYMENT_STATUS_ = "Pending Verification";
const MAX_PAYLOAD_BYTES_ = 8 * 1024 * 1024;

function doGet() {
  return ContentService
    .createTextOutput(JSON.stringify({
      ok: true,
      service: "ICON STUDIOS Registration",
      status: "deployed",
      paymentStatus: PAYMENT_STATUS_
    }))
    .setMimeType(ContentService.MimeType.JSON);
}

function doPost(event) {
  let nonce = event && event.parameter && typeof event.parameter.nonce === "string"
    ? event.parameter.nonce
    : "";
  try {
    const rawPayload = event && event.parameter && event.parameter.payload;
    if (typeof rawPayload !== "string" || rawPayload.length > MAX_PAYLOAD_BYTES_) {
      throw new RegistrationError_("Invalid registration request.");
    }
    const payload = JSON.parse(rawPayload);
    if (payload.nonce !== nonce) {
      throw new RegistrationError_("Invalid registration request.");
    }
    const result = registerParticipant_(payload);
    return responsePage_(nonce, result);
  } catch (error) {
    console.error(error && error.stack ? error.stack : error);
    const debugMode = PropertiesService.getScriptProperties().getProperty("DEBUG_MODE") === "true";
    let message;
    if (error instanceof RegistrationError_) {
      message = error.message;
    } else if (debugMode) {
      message = "Server error: " + sanitizePublicError_(error);
    } else {
      message = "We could not complete your registration. Your details are preserved; please retry.";
    }
    return responsePage_(nonce, { ok: false, error: message });
  }
}

function sanitizePublicError_(error) {
  const raw = error && error.message ? String(error.message) : String(error || "Unknown server error");
  return raw
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\b[a-zA-Z0-9_-]{20,}\b/g, "[redacted]")
    .slice(0, 500);
}

function registerParticipant_(payload) {
  validatePayload_(payload);
  const config = getConfiguration_();
  enforceEndpointRateLimit_(payload);
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);

  let uploadedFile = null;
  let rowPersisted = false;
  try {
    const sheet = getRegistrationSheet_(config);
    const rows = sheet.getLastRow() > 1
      ? sheet.getRange(2, 1, sheet.getLastRow() - 1, REGISTRATION_HEADERS_.length).getValues()
      : [];
    const existingKeyRow = findRow_(rows, 2, payload.idempotencyKey);
    if (existingKeyRow) {
      return notifyAndResult_(sheet, existingKeyRow, config);
    }

    const existingPhone = rows.find((row) => {
      const saved = String(row[4] || "").replace(/^['"]/, "");
      return normalizeWhatsApp_(saved) === payload.whatsapp ||
        saved === payload.whatsapp;
    });
    if (existingPhone) {
      throw new RegistrationError_(
        "A registration with this WhatsApp number has already been received. Contact the organizer if you need help."
      );
    }

    const screenshot = decodeScreenshot_(payload.screenshot);
    const registrationReference = createRegistrationReference_();
    const fileName = registrationReference + "." + screenshot.extension;
    const folder = DriveApp.getFolderById(config.driveFolderId);
    if (folder.getSharingAccess() !== DriveApp.Access.PRIVATE) {
      throw new RegistrationError_("The configured Drive folder must be private before registration can open.");
    }
    uploadedFile = folder.createFile(
      Utilities.newBlob(screenshot.bytes, screenshot.mimeType, fileName)
    );
    uploadedFile.setDescription("ICON STUDIOS payment screenshot — " + registrationReference);
    uploadedFile.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.NONE);

    const row = [
      new Date(),
      sanitizeSheetText_(registrationReference),
      sanitizeSheetText_(payload.idempotencyKey),
      sanitizeSheetText_(payload.fullName.trim()),
      sanitizeSheetText_(payload.whatsapp),
      99,
      sanitizeSheetText_(PAYMENT_STATUS_),
      uploadedFile.getId(),
      sanitizeSheetText_(fileName),
      "Pending"
    ];
    sheet.appendRow(row);
    rowPersisted = true;
    SpreadsheetApp.flush();
    const savedRow = sheet.getLastRow();
    sheet.getRange(savedRow, 4, 1, 2).setNumberFormat("@");
    sheet.getRange(savedRow, 5).setNumberFormat("@").setValue(payload.whatsapp);
    sheet.getRange(savedRow, 7).setNumberFormat("@");
    row[3] = payload.fullName.trim();
    row[4] = payload.whatsapp;

    return notifyAndResult_(sheet, {
      rowNumber: savedRow,
      values: row
    }, config);
  } catch (error) {
    if (uploadedFile && !rowPersisted) {
      try {
        uploadedFile.setTrashed(true);
      } catch (cleanupError) {
        console.error("Could not remove an unlinked screenshot file: " + cleanupError);
      }
    }
    throw error;
  } finally {
    lock.releaseLock();
  }
}

function validatePayload_(payload) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw new RegistrationError_("Invalid registration request.");
  }
  if (payload.website) {
    throw new RegistrationError_("Invalid registration request.");
  }
  if (typeof payload.fullName !== "string") {
    throw new RegistrationError_("Enter your full name.");
  }
  const fullName = payload.fullName.trim();
  if (fullName.length < 2 || fullName.length > 100 || /[\u0000-\u001f\u007f]/.test(fullName)) {
    throw new RegistrationError_("Enter a valid full name (2–100 characters).");
  }
  if (typeof payload.whatsapp !== "string" || normalizeWhatsApp_(payload.whatsapp) !== payload.whatsapp) {
    throw new RegistrationError_("Enter a valid 10-digit Indian WhatsApp number.");
  }
  if (payload.amountInr !== 99) {
    throw new RegistrationError_("The booking service fee is ₹99.");
  }
  if (typeof payload.idempotencyKey !== "string" ||
      !/^[a-zA-Z0-9_-]{16,128}$/.test(payload.idempotencyKey)) {
    throw new RegistrationError_("Invalid registration reference. Refresh the page and retry.");
  }
  if (typeof payload.nonce !== "string" || !/^[a-f0-9]{32,64}$/i.test(payload.nonce)) {
    throw new RegistrationError_("Invalid registration request.");
  }
  if (typeof payload.timestamp !== "number" ||
      !Number.isFinite(payload.timestamp) ||
      Math.abs(Date.now() - payload.timestamp) > 5 * 60 * 1000) {
    throw new RegistrationError_("The registration request has expired. Refresh the page and retry.");
  }
  if (!payload.screenshot ||
      typeof payload.screenshot.base64 !== "string" ||
      typeof payload.screenshot.mimeType !== "string" ||
      typeof payload.screenshot.name !== "string") {
    throw new RegistrationError_("Upload a payment screenshot.");
  }
}

function normalizeWhatsApp_(raw) {
  const cleaned = String(raw).replace(/[\s\-().]/g, "");
  if (/^[6-9]\d{9}$/.test(cleaned)) return "+91" + cleaned;
  if (/^0[6-9]\d{9}$/.test(cleaned)) return "+91" + cleaned.slice(1);
  if (/^91[6-9]\d{9}$/.test(cleaned)) return "+" + cleaned;
  if (/^\+91[6-9]\d{9}$/.test(cleaned)) return cleaned;
  return null;
}

function sanitizeSheetText_(value) {
  let text = String(value == null ? "" : value);
  text = text.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "");
  if (/^[=+\-@\t\r]/.test(text)) {
    text = "'" + text;
  }
  return text;
}

function enforceEndpointRateLimit_(payload) {
  const phoneDigest = Utilities.computeDigest(
    Utilities.DigestAlgorithm.SHA_256,
    payload.whatsapp,
    Utilities.Charset.UTF_8
  ).map((byte) => ("0" + (byte & 0xff).toString(16)).slice(-2)).join("").slice(0, 16);
  const key = "icon-rate-" + phoneDigest;
  const cache = CacheService.getScriptCache();
  const count = Number(cache.get(key) || "0");
  if (count >= 5) {
    throw new RegistrationError_("Too many registration attempts for this WhatsApp number. Please wait 10 minutes and retry.");
  }
  cache.put(key, String(count + 1), 600);
}

function decodeScreenshot_(screenshot) {
  const supportedTypes = {
    "image/jpeg": { extension: "jpg", signature: [0xff, 0xd8, 0xff] },
    "image/png": { extension: "png", signature: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] },
    "image/webp": { extension: "webp", signature: [0x52, 0x49, 0x46, 0x46] }
  };
  const type = supportedTypes[screenshot.mimeType];
  if (!type || screenshot.base64.length > Math.ceil(MAX_SCREENSHOT_BYTES_ * 4 / 3) + 8) {
    throw new RegistrationError_("Only JPEG, PNG, or WebP screenshots up to 5 MB are accepted.");
  }
  let bytes;
  try {
    bytes = Utilities.base64Decode(screenshot.base64);
  } catch (error) {
    throw new RegistrationError_("The payment screenshot could not be read. Choose it again and retry.");
  }
  if (!bytes.length || bytes.length > MAX_SCREENSHOT_BYTES_ ||
      !type.signature.every((byte, index) => (bytes[index] & 0xff) === byte)) {
    throw new RegistrationError_("The selected file is not a valid supported image or exceeds 5 MB.");
  }
  if (screenshot.mimeType === "image/webp" &&
      String.fromCharCode.apply(null, bytes.slice(8, 12)) !== "WEBP") {
    throw new RegistrationError_("The selected WebP image is invalid.");
  }
  return {
    bytes: bytes,
    mimeType: screenshot.mimeType,
    extension: type.extension
  };
}

function getConfiguration_() {
  const properties = PropertiesService.getScriptProperties();
  const config = {
    spreadsheetId: properties.getProperty("SPREADSHEET_ID"),
    sheetName: properties.getProperty("SHEET_NAME") || "Workshop Registrations",
    driveFolderId: properties.getProperty("DRIVE_FOLDER_ID"),
    organizerEmail: properties.getProperty("ORGANIZER_EMAIL")
  };
  if (!config.spreadsheetId || !config.driveFolderId ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(config.organizerEmail || "")) {
    throw new RegistrationError_("Registration is unavailable until the organizer finishes backend setup.");
  }
  return config;
}

function getRegistrationSheet_(config) {
  const spreadsheet = SpreadsheetApp.openById(config.spreadsheetId);
  const sheet = spreadsheet.getSheetByName(config.sheetName) || spreadsheet.insertSheet(config.sheetName);
  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, REGISTRATION_HEADERS_.length).setValues([REGISTRATION_HEADERS_]);
    sheet.setFrozenRows(1);
  } else {
    const currentHeaders = sheet.getRange(1, 1, 1, REGISTRATION_HEADERS_.length).getValues()[0];
    if (REGISTRATION_HEADERS_.some((header, index) => currentHeaders[index] !== header)) {
      throw new RegistrationError_("The registration sheet columns do not match the expected setup.");
    }
  }
  return sheet;
}

function findRow_(rows, columnIndex, value) {
  const index = rows.findIndex((row) => row[columnIndex] === value);
  return index < 0 ? null : { rowNumber: index + 2, values: rows[index] };
}

function notifyAndResult_(sheet, savedRow, config) {
  const values = savedRow.values;
  const reference = values[1];
  if (values[9] !== "Sent") {
    try {
      const file = DriveApp.getFileById(values[7]);
      const subject = "ICON STUDIOS workshop registration — " + reference;
      const participantName = String(values[3] || "").replace(/^['"]/, "");
      const participantWhatsApp = String(values[4] || "").replace(/^['"]/, "");
      const body = [
        "A workshop registration has been received.",
        "",
        "Reference: " + reference,
        "Name: " + participantName,
        "WhatsApp: " + participantWhatsApp,
        "Service fee: ₹" + values[5],
        "Payment status: " + PAYMENT_STATUS_,
        "",
        "The attached screenshot is for manual payment verification."
      ].join("\n");
      MailApp.sendEmail({
        to: config.organizerEmail,
        subject: subject,
        body: body,
        attachments: [file.getBlob()]
      });
      sheet.getRange(savedRow.rowNumber, 10).setValue("Sent");
      SpreadsheetApp.flush();
    } catch (error) {
      console.error("Organizer notification failed for " + reference + ": " + error);
      sheet.getRange(savedRow.rowNumber, 10).setValue("Failed — retry pending");
      SpreadsheetApp.flush();
      return {
        ok: false,
        error: "Your registration was saved, but the organizer notification could not be sent. Please retry; your details are preserved."
      };
    }
  }
  return {
    ok: true,
    registrationId: reference,
    paymentStatus: PAYMENT_STATUS_
  };
}

function createRegistrationReference_() {
  const stamp = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "yyyyMMdd-HHmmss");
  return "ICON-" + stamp + "-" + Utilities.getUuid().replace(/-/g, "").toUpperCase();
}

function responsePage_(nonce, result) {
  const safeNonce = /^[a-f0-9]{32,64}$/i.test(nonce) ? nonce : "";
  const message = JSON.stringify({
    source: "icon-studios-registration",
    nonce: safeNonce,
    ok: result.ok === true,
    registrationId: result.registrationId || "",
    paymentStatus: result.paymentStatus || "",
    error: result.error || ""
  }).replace(/</g, "\\u003c");
  return HtmlService.createHtmlOutput(
    "<!doctype html><meta charset=\"utf-8\"><script>" +
    "window.top.postMessage(" + message + ",\"*\");" +
    "</script><p>Registration response received. You may close this window.</p>"
  ).setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

function RegistrationError_(message) {
  this.name = "RegistrationError";
  this.message = message;
}
RegistrationError_.prototype = Object.create(Error.prototype);
RegistrationError_.prototype.constructor = RegistrationError_;

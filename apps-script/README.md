# ICON STUDIOS registration backend

The repository did not contain the previously mentioned Apps Script deployment,
Sheet ID, Drive folder ID, or organizer email. This backend is ready to deploy,
but registration intentionally stays unavailable until the organizer configures
and deploys it.

## Exact Google account-owner setup

The owner of the Google account that owns the supplied Sheet and private Drive
folder must perform these steps. The Sheet ID, Drive folder ID, and organizer
email are private values: do not commit them or place them in `index.html`.

1. Open [script.google.com](https://script.google.com) and select
   **New project**.
2. Rename the project to **ICON STUDIOS Registration**.
3. Replace the contents of `Code.gs` with
   [`Code.gs`](./Code.gs).
4. Open **Project Settings** in the left sidebar.
5. Enable **Show "appsscript.json" manifest file in editor**.
6. Return to the editor, open `appsscript.json`, and replace its contents with
   [`appsscript.json`](./appsscript.json).
7. Return to **Project Settings → Script properties**.
8. Add these properties exactly:
   - `SPREADSHEET_ID` — ID between `/d/` and `/edit` in the supplied Google
     Sheet URL.
   - `SHEET_NAME` — `Workshop Registrations` for a new tab, or the exact name
     of the supplied registration tab.
   - `DRIVE_FOLDER_ID` — ID between `/folders/` and `?` (or the end) in the
     supplied private Drive folder URL.
   - `ORGANIZER_EMAIL` — the organizer mailbox that should receive the
     registration notification and screenshot.
9. Save all four Script Properties. Do not add these values to GitHub or
   `index.html`.
10. Open `Code.gs`, select `doPost`, and choose **Run** once to initialize
    authorization prompts. In an editor prompt, choose the Google account,
    select **Advanced → Go to ICON STUDIOS Registration (unsafe)** if Google
    shows an unverified-project warning, and choose **Allow**.
11. Review the requested permissions. The project needs Google Sheets, private
    Google Drive file access, and Mail.
12. Select **Deploy → New deployment**.
13. Choose the gear icon → **Web app**.
14. Set **Execute as** to **Me**.
15. Set **Who has access** to **Anyone**; for some Google interfaces this
    appears as **Anyone, including anonymous users**.
16. Select **Deploy**, complete any remaining authorization screen, and copy
    the deployment URL ending in `/exec`.
17. Do not replace `APPS_SCRIPT_URL` in the frontend until an end-to-end test
    has succeeded. This repository deliberately keeps it blank.
18. Send only the `/exec` URL to the developer. Do not send credentials or
    Sheet/Drive IDs.
19. After each backend code change, use **Deploy → Manage deployments**,
    select **Edit** on the active deployment, change **Version** to
    **New version**, and **Deploy**.

## Diagnose a generic server error

If a valid test receives `We could not complete your registration`, add an
optional Script Property named `DEBUG_MODE` with the value `true`, then deploy
a New version and retry once. The response will include a redacted server
exception; no Sheet, Drive, or email credentials are included. After diagnosis,
set `DEBUG_MODE` to `false` or remove the property and deploy a final New
version. Leaving debug mode enabled is not recommended.

## Deploy this reviewed code

The reviewed source now adds `doGet` health reporting, timestamp/nonce
validation, formula-safe text writes, WhatsApp text-column handling, endpoint
rate limiting, private-Drive checks, duplicate handling, and server-side
validation. Replace the deployed `Code.gs` with this repository's
`apps-script/Code.gs` and deploy a **New version** before live testing.

Do not change the frontend `APPS_SCRIPT_URL` to the live deployment URL until
the owner verifies all of the following in a real test record:

1. A valid `/exec` response includes a new registration reference.
2. One row appears in the Sheet with `Payment Status = Pending Verification`.
3. The screenshot appears in the private Drive folder and is not public.
4. The organizer email arrives with the screenshot attached.
5. Re-submitting the same idempotency key creates no duplicate row or file.
6. Invalid MIME types and files over 5 MB create no row or file.
7. The test row and Drive file are deleted after verification.

The repository stores the deployed URL as `DEPLOYED_APPS_SCRIPT_URL` but keeps
`APPS_SCRIPT_URL` empty until verification passes.

Do not put Sheet IDs, Drive IDs, email credentials, or other private settings in
the public page. The script reads them from Script Properties. Keep the Drive
folder private and limit Sheet access to the organizer. The web app is public by
necessity; it validates all submitted fields and file bytes, deduplicates
idempotency keys, rejects duplicate WhatsApp numbers, and rejects the hidden
honeypot field.

The website submits to the web app in a hidden iframe because Apps Script web
apps do not provide a dependable cross-origin `fetch` response to static sites.
The success message is shown only after the web app has written the Sheet row,
stored the screenshot, and sent the organizer email. If email delivery fails
after persistence, the page reports the partial failure and a retry with the
same idempotency key retries notification rather than creating a second row.
As with any non-transactional email API, an ambiguous email timeout can result
in a duplicate notification on retry; registration rows and files remain
idempotent.

Automated local checks cover validation and malformed screenshot rejection.
They do not replace the live Google integration test above.

## Local validation

Run `node apps-script/Code.test.js` from the repository root.

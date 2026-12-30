# Wealth

A private, installable view of a wealth spreadsheet kept in Google Sheets. This repository holds the program only. It must never contain financial data, names or file ids.

## How it works

- `src/core/google.ts` is the only code that talks to Google. `assertAllowed` blocks every change except to files the app made and single-cell edits to the chosen sheet, and read-only sharing of one copy of the plans.
- `src/core/edit.ts` builds every edit: which cells, what they held when read, and what they will hold. `writeChange` in `google.ts` reads those cells again, stops if anything differs, writes them with their Change Log rows in one request, and reads them back. Formulas are never overwritten.
- `src/core/sheet.ts` reads the tabs by their headings. `src/core/wealth.ts` holds every calculation, so tools cannot disagree.
- `src/core/tax.ts` holds the tax figures as data, with the date they were checked. `src/core/rules.ts` states each rule in words with its GOV.UK link, and help topics cite rules by id. Check both after each Budget and each 6 April. `src/core/annuity.ts` holds example annuity rates with their date and source. `src/core/plan.ts` runs a plan year by year from today to the second death.
- `src/core/pay.ts` reads the payslips and works out the pension allowance. `basisOf` finds the payments to compare against, including when the payslips or the sheet show cash instead of pension. `src/core/ways.ts` lists other ways to pay less tax.
- `src/core/market.ts` tests a plan over many market paths, with the figures it relies on and their source.
- `src/core/learn.ts` holds the rules that turn use into suggestions. It records views and days, never amounts, and nothing changes without a yes.
- `src/core/vault.ts` encrypts the copy kept on the device (PBKDF2, AES-GCM). The passphrase is never stored.
- `src/core/appdata.ts` describes the app's own Drive file. When its shape changes, raise `SCHEMA` and add a step to `steps`.
- Someone with view access to the sheet gets a read-only app. `choicesOf` in `store.ts` gives them the owner's plans from the shared copy, and any change they try stays in memory. They get no backups.
- `src/tools/widgets.tsx` lists the Overview widgets. A new one is one entry there. Mark it `extra` so it waits in the library instead of appearing by itself. Its `wide` is the narrowest and widest it may be made, and lists and charts set their own height limits with `useFit`.
- A line in a widget that names something opens it: `actions.openAt` says where and what (`Aim` in `store.ts`), and the view brings it into sight with `useArrive`. It is used once and never recorded.
- `src/core/help.ts` holds all the help text. `<Title help="…">` puts a question mark beside a heading, and the panel in `src/tools/help.tsx` shows it. A new widget will not compile until it has help.
- `src/tools/fold.tsx` holds `Reach`, the label that says how far a change goes: one plan, every plan, or only that section or screen. Give one to any new section in Planning or Tax that can be changed. What belongs to one plan goes in `src/tools/options.tsx`, which Retirement and Inheritance both show. What every plan shares goes in `src/tools/details.tsx`.
- `src/tools/registry.ts` lists the tools. A new tool is one file plus one line there.
- Raise `version` in `package.json` for each release. The first refresh on a new version makes a backup.

## Google project

`public/config.json` needs three values from one Google Cloud project. All three are visible to anyone who opens the app, which is how Google intends browser apps to work.

- `clientId`: an OAuth client of type Web application, with this site as an authorised JavaScript origin.
- `apiKey`: an API key limited to this site and `https://docs.google.com/*`, and to the Google Picker API.
- `projectNumber`: the number of the same project.

Turn on the Google Sheets, Google Drive and Google Picker APIs. The app asks for the `drive.file` permission only.

## Commands

`npm run dev`, `npm test`, `npm run build`

`npm run browsers` (after a build) walks the whole app with made-up figures at iPhone and Mac sizes and saves pictures in `browser-pictures`. It needs Safari's engine: `npx playwright-core install webkit`. The Check workflow runs it for every pull request, on Linux and on a Mac, so do not merge until it passes. If the Mac job says it was “not acquired”, GitHub had no Mac free and nothing was tested there: run it again. A new screen needs a step in `scripts/browsers.mjs`. Signing in to Google and Add to Home Screen can only be tested on a real iPhone.

Test edits against a mocked sheet or a copy, never the real one.

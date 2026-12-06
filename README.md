# Quote Generator

**A free, browser-only quote and estimate maker for freelancers and small businesses — no signup, no account, no backend. Your data never leaves your device.**

Live demo: **https://virabuilds.github.io/quote-generator/**

![Quote Generator live demo](https://api.microlink.io?url=https%3A%2F%2Fvirabuilds.github.io%2Fquote-generator%2F&screenshot=true&meta=false&embed=screenshot.url)


## What it does

Quote Generator builds a clean, professional quote document right in your browser, with all the maths done live: line items, discounts, tax/VAT, deposits and totals. When it looks right, print it or save it as a PDF, or copy a read-only share link to send to your client.

It replaces the estimate/quote features that FreshBooks, QuickBooks and HoneyBook keep behind paid subscriptions — the whole thing is a handful of static files you can run from a double-click, host for free on GitHub Pages, and audit in an afternoon.

## Who it is for

Freelancers, studios, tradespeople, consultants, tutors — anyone who needs to send a client a price for work *before* invoicing for it. If you already use [Invoice Generator](https://github.com/ViraBuilds/invoice-generator), this is the front half of the same workflow: quote first, invoice after acceptance.

## Features

- Business details (name, email, phone, address) and client details (name, email, address).
- Quote number auto-generated and editable; issue date defaults to today; valid-until date with quick **+14 days** / **+30 days** buttons and a visible "valid until" line.
- If the expiry date has passed, the preview honestly says **"This quote has expired"**.
- Line items with add / edit / delete / reorder (up and down buttons), live per-line totals.
- Live money maths: subtotal, discount (percent **or** fixed amount), tax/VAT percent, grand total, plus an optional deposit percent showing **due now** and **balance on completion**. Empty or invalid input is treated as zero — you will never see `NaN`.
- Currency selector: £, $, €, ¥, ₹, A$, C$, CHF — correct symbols and thousands separators (¥ gets whole-yen formatting, no decimals).
- Notes/terms field and an "accepting this quote" note, plus signature lines for business and client on the document.
- Print-to-PDF: a dedicated A4 print stylesheet — the editor hides itself and only the quote document prints.
- Shareable read-only link: the entire quote is encoded into the URL hash, Unicode-safe (accents, CJK, emoji all survive) with a checksum. Invalid or corrupted links show a friendly error card instead of a broken page.
- localStorage autosave, a one-click sample quote, clear/reset with a confirmation dialog, and JSON export/import for backups.
- Fully responsive down to 390 px with no horizontal overflow, labelled inputs, visible focus states, and real `<button>` elements throughout.

## How to run

**Locally** — just open `index.html` in any modern browser (double-click it). Or serve the folder if you prefer a URL:

```bash
python3 -m http.server 8080
# or
npx serve .
```

Then visit the printed localhost address. There is no build step and no dependency to install.

**Deploy on GitHub Pages**

1. Push the files (all six of them) to the root of a GitHub repository.
2. In the repo, open **Settings → Pages**.
3. Under "Build and deployment", choose **Deploy from a branch**, pick `main` and `/ (root)`, and save.
4. Your quote maker is live at `https://<your-username>.github.io/<your-repo>/`.

## How the share link works

The "Copy share link" button serializes the whole quote to JSON, encodes it as UTF-8 bytes, base64-encodes it in a URL-safe alphabet, and prefixes it with an FNV-1a checksum. The result rides in the URL fragment: `...index.html#q=<checksum>.<payload>`.

- Opening that link renders a clean read-only quote — no editor, no fields to poke.
- Because the fragment never travels to a server, the quote itself never leaves the two browsers (sender and reader). There is no analytics, no cookies, no network requests.
- If the link is corrupted, truncated or hand-edited, the checksum or JSON check fails and you get a friendly "this share link looks broken" card.

**Warning: the quote lives inside the link.** The payload is encoded, not encrypted — anyone holding the link can decode and read the quote data. Treat a share link exactly like the quote document itself: send it to the client, but do not paste it into public places.

Very long quotes make very long URLs. Some chat apps truncate long links; if that bites you, use **Export** (JSON) and send the file instead.

## Autosave

Your quote autosaves to your browser's localStorage (key `quote-generator:v1`) about half a second after you stop typing. Nothing is sent anywhere — the data exists only on your device. Private/incognito windows and hardened browser profiles may block localStorage; the app detects that and tells you, and **Export** always works as a manual backup. Clearing your browser's site data deletes the saved quote.

## Honest limits

- **Not a legally binding e-signature.** The signature lines are designed for printing and wet-ink (or image) signing; nothing here constitutes an electronic signature law-wise.
- **It does not send email, take payments, or track acceptance.** It makes the document; delivery and money are your job.
- **Data lives only in your browser.** There is no account and no server copy. Export JSON regularly if the quote matters.
- **Anyone with a share link can read the quote data encoded inside it.**
- **Print-to-PDF depends on your browser.** Use the print dialog's "Save as PDF"; switch headers/footers off for the cleanest result. Colour fidelity varies slightly between browsers.
- Currency amounts use western-style thousands grouping (e.g. `1,234.56`) and the interface is English-only.

## Pair it with Invoice Generator

When the client says yes, turn the accepted quote into an invoice without retyping anything: [Invoice Generator](https://github.com/ViraBuilds/invoice-generator). Quote → acceptance → invoice, one workflow, same zero-backend philosophy.

## License

MIT — see [LICENSE](LICENSE). Copyright © 2026 ViraBuilds.

## Donate

If Quote Generator replaced a subscription for you, a small donation keeps the free tools coming:

- **TON:** `UQAdlJHWw-2wkhmYEQDVb-bfsNdwKEFfF5T4MtuBSw5GJrdD`
- **EVM:** `0xf38cAF0757B611fD625cA2c392b24D79025D62c9`

Please double-check the coin and network in your wallet before sending — on-chain transfers cannot be reversed.

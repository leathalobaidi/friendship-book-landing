# All My Friends

Public landing page: https://allmyfriendsalbum.com/

Buildless HTML/CSS/JavaScript. Preview with `python3 -m http.server 8765` and open http://localhost:8765/. No dependencies or build needed. The live default is **sign-ups**, with no active payment link or published price, order deadline or dispatch date.

## Current edition

All My Friends has 80 illustrated interior pages: 20 owner/about-me pages, 26 complete two-page friend entries, a birthday calendar and memories. The planned format is a 203 × 254 mm portrait hardback with 170 gsm uncoated interior paper. Friend entries repeat in four colour layouts; they are not 26 unique designs. No price, stock availability or batch dates are promised yet.

The hero uses the actual portrait front cover, `cover-front-v4.webp` (1015 × 1270). The wide social image is `cover-spread-v4.webp` (1200 × 709). Six current V4 interior spreads (1800 × 1126) are in the gallery: yellow, pink, blue and green friend entries, about-me and birthday calendar. They were exported from the approved V4 print PDFs. Pastel accents and Patrick Hand reflect the book. Font OFL licences are in assets/.

## Sign-ups and forms

Adults can join the next print-run list with their name and email. No child details, delivery address or payment are requested at sign-up. Parents will receive price and delivery details when orders open, then books will be printed together and delivered.

Both forms preserve the original Web3Forms endpoint, public form key, botcheck, same-domain no-JavaScript redirect URLs and contact email. Enhanced submissions send JSON without the redirect field and require both HTTP OK and `success === true`. A 15-second timeout covers the request and response body; failures keep inputs and explain that submission could not be confirmed. Only confirmed submissions reset a form. Opening a return URL hash shows a neutral static note and cannot claim a successful registration. No production form was submitted during development; inbox delivery remains untested.

## Enable a future paid print run

`order-config.js` loads before `script.js`. It contains public display settings only; never add API keys or other secrets. Leave `stage: 'signup'` and every other value empty until a real batch is ready.

Before opening paid preorders:

1. Set up and verify a production **provider-hosted HTTPS checkout**. The provider must collect order quantity and delivery address, handle payment securely and issue the customer a receipt. Arrange batch order records, printing, fulfilment and customer support separately. This static site has no card handling, order backend or fulfilment system.
2. Confirm the batch name, full price description, delivery charges/coverage, order closing date and estimated dispatch information. Ensure the provider checkout matches these details and stops taking orders when the batch closes.
3. In `order-config.js`, set `checkoutUrl` to the verified hosted checkout, fill `batchName`, `priceLabel`, `deliveryLabel`, `orderClosesAt` and `dispatchEstimate`, then set `stage: 'preorder'`. Use plain text labels. `orderClosesAt` must be a future ISO timestamp with seconds and an explicit zone (`YYYY-MM-DDTHH:mm:ssZ` or `YYYY-MM-DDTHH:mm:ss+HH:mm`; fractional seconds are optional).
4. Run the checks below and preview the page before publishing. Verify price, delivery, deadline and dispatch text against the provider checkout. Keep the sign-up form available for parents who only want updates.

Normalization fails closed to sign-ups unless every required field is nonempty, the checkout uses a valid HTTPS domain without credentials or a custom port, and the timestamp is valid and in the future. Localhost, IP addresses and reserved example/test/invalid/local domains are rejected. URL validation checks syntax and reserved hosts; it cannot verify that a provider account or checkout is operational. A correctly configured batch reveals its details and payment link, changes the explicitly marked hero/navigation links to “Preorder the next print run”, and updates availability/FAQ copy. Labels render through `textContent`. When the deadline passes, the page restores sign-up links, including after returning to a background tab. With JavaScript unavailable, sign-ups remain the default. To close ordering manually, set `stage: 'signup'` and publish.

## Local checks

Use Node 18 or later (the bundled Node is `/Users/leath/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin/node`):

```sh
node --check order-config.js
node --check script.js
node --test tests/site.test.js
git diff --check
```

Tests use local form/DOM/timer mocks and never call the production API. They cover fail-closed configuration, unsafe text rendering, expiry, HTTP/provider failures, malformed JSON, network errors, timeout, input retention and confirmed success. Browser review should also check the portrait cover, all six spreads, mobile layout, keyboard gallery/modal controls and neutral return hashes. Do not submit production forms as a test.

## Domain continuity

Keep the printed QR destination `/friendship-book-landing/` working permanently. The .com is the custom GitHub Pages domain; Squarespace forwards .co.uk and www.co.uk permanently to it. The existing QR URL redirects automatically through GitHub Pages. DNSSEC remains enabled; the domain uses GitHub’s four A records and a www CNAME to leathalobaidi.github.io. Do not change canonical, social or form redirect URLs independently of a verified domain migration.

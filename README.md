# All My Friends

[Public site](https://allmyfriendsalbum.com/)

Static HTML, CSS and JavaScript on GitHub Pages. Preview with `python3 -m http.server 8765` and open http://localhost:8765/. No build step.

## Current edition

A 203 × 254 mm hardback for ages 7–10, with 84 interior pages and two pages each for up to 28 friends. Seven spreads show Yellow, Purple, Blue, Green, About me, School and Birthdays. The new cover and sample pages come from the 84-page edition. The two-page A4 activity is a personal-use sample. Keep the PDF URL stable for parents sharing it. The social card is `assets/share-84.jpg`. Font licences are in assets/.

## Interest list

The default is free sign-up with an indicative £20 target including UK delivery. There is no reservation, charge or promised delivery date. If the target changes, update the HTML and the sign-up text in script.js together.

Adults submit their email through Web3Forms. No child information is needed. The PDF works without an email. Optional `?via=pta#try` and `?via=whatsapp#try` links show which link led to a sign-up. Other recognised sources are parent, school, printable, instagram and email. Source labels only appear with submissions. The page does not count visits. The inbox owner needs to manage the list, send updates and handle opt-outs.

Both forms retain the public form key, botcheck and same-domain fallback redirects. The enhanced forms only clear after a successful response from the provider. Test runs use mocks. Keep actual service checks separate and use only an authorised inbox.

## Opening a paid print run

1. Approve the physical proof, print quote, tax treatment, delivery areas, timing, minimum and returns/refund arrangements. Publish seller and customer terms. Agree how to handle a shortfall before taking any money.
2. Set up and test a live hosted HTTPS checkout that handles UK shipping addresses, customer confirmations and payments. Verify price, quantity limits, closing time and funding or refund rules there. The website has no order database, payment processing, automatic minimum, refund or fulfilment service.
3. In `order-config.js` fill `checkoutUrl`, `termsUrl`, `batchName`, `priceLabel`, `deliveryLabel`, `dispatchEstimate`, `arrivalEstimate` and `batchTerms`. Include the full cost and explain what happens if the minimum is missed. Give `orderClosesAt` a future ISO timestamp including seconds and a zone, such as YYYY-MM-DDTHH:mm:ssZ. Set `stage` to `preorder` only once everything is verified. Keep secrets out of the public repository. Bump the config query string in index.html when publishing changes.
4. Check the displayed offer against the actual checkout on desktop and mobile. Incomplete, invalid or expired settings revert the page to sign-ups. The link checks cannot verify the external merchant. Close the hosted link at the provider too. Switch back to `signup` and clear the fields when the run ends.

## Checks

```sh
node --check script.js
node --check order-config.js
node --test tests/site.test.js
git diff --check
```

Check the seven previews, zoom controls, printable download, share options, sign-up feedback, privacy details, keyboard operation and mobile layout after content changes.

## Domain continuity

Keep the printed QR destination `/friendship-book-landing/` working permanently. The .com is the custom GitHub Pages domain; Squarespace forwards .co.uk and www.co.uk permanently to it. The existing QR URL redirects automatically through GitHub Pages. DNSSEC remains enabled; the domain uses GitHub’s four A records and a www CNAME to leathalobaidi.github.io. Do not change canonical, social or form redirect URLs independently of a verified domain migration.

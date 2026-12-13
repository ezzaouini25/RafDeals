# Legal pages and stored text: what to fix in admin

The legal text is stored in the database. The code does not change it. Edit it in the admin
area (**Legal Pages**), save, and open the public page to check the result.

Replace `[OPERATOR]` and `[COUNTRY]` with the real values before you publish. Do not add a
home address or other private details unless the law where you are requires it.

Where an item below says "check", it means the stored text was not read while preparing this
list: open the page and see whether it is already there.

## 1. The six pages

The footer and `/legal` now link to all six. Each one must exist in admin with exactly this
address (slug) and be **published**, or its link leads to a "not found" page.

| Page | Address |
|---|---|
| About RafDeals | `/legal/about-rafdeals` |
| Affiliate Disclosure | `/legal/affiliate-disclosure` |
| Privacy Policy | `/legal/privacy-policy` |
| Cookie Policy | `/legal/cookie-policy` |
| Terms of Service | `/legal/terms-of-service` |
| Financial and Insurance Disclaimer | `/legal/financial-disclaimer` |

## 2. Text problems to fix

1. **Broken link** in the Financial and Insurance Disclaimer: `/lega/affiliate-disclosure`
   must be `/legal/affiliate-disclosure`. Google reports this address as "not found".
2. **Contact email** (check every page): `contact@rafdeals.com`. Replace any
   `support@` or other address that no longer works.
3. **Who runs the site** (check About, Privacy, Terms): "RafDeals is operated by
   `[OPERATOR]`, based in `[COUNTRY]`."
4. **Provider names** (check Privacy and Cookie policies):
   - Google Analytics (Google): visit statistics, only after the visitor accepts.
   - Advertising: name each advertising network or partner whose code you add in admin.
     Today's examples of partner networks named on the site are Impact and ClickBank.
   - Vercel (hosting, plus Vercel Analytics and Speed Insights, which set no cookies).
   - Cloudflare (traffic protection), Aiven (database), Vercel Blob (uploaded images).
5. **How long data is kept** (check Privacy Policy): state a period for each of: reviews,
   comments and testimonials; payment proof images; newsletter addresses; contact messages;
   the IP address and device fingerprint kept for spam protection. The site does not delete
   any of these automatically, so choose periods you will really follow.
6. **Governing law** (check Terms of Service): "These terms are governed by the law of
   `[COUNTRY]`."
7. **"Last updated"**: the page shows the date stored with it. After saving, check that the
   date moved to today. If you only fix a typo, the date still changes; that is normal.

## 3. Make the Cookie and Privacy policies match what the site now does

- Nothing from Google and no advertising script loads until the visitor presses
  **Accept All**. **Reject All** has the same size and weight.
- The choice is kept in the visitor's browser (an entry named `cookie-consent`) for about
  six months, then the banner asks again. **Cookie settings** in the footer reopens it.
- A record that a choice was made is stored without IP address or browser details.
- Pop-up and view counting use browser storage on the visitor's device.
- When someone sends a review, comment, testimonial or newsletter sign-up, the site stores
  what they typed plus their IP address and a device fingerprint, for spam protection.
- A payment proof image sent with a testimonial is not shown on the site, but it is stored
  at a hard-to-guess web address.
- Comments on articles appear at once. Reviews and testimonials wait for approval.

## 4. What "Verified" means

Use this one definition if you mention it anywhere:

> We checked that the offer page and the stated terms were available on the date shown. We do
> not guarantee the result.

The About page adds it under your text automatically. If your own About text already says
"we do not guarantee the result", the automatic paragraph is not added.

## 5. Wording stored in the database

The code was cleaned, but text typed in admin is shown as typed. Search offers, deals,
articles, authors, categories, ads and legal pages for:

- `RAFDeals` or `Rafdeals`: the name is written **RafDeals**.
- `EarnMoney`, "earn money", "money-making": the old site name and positioning.
- "guaranteed", "scam-free", "100% safe", "risk-free", "instant payout": remove unless you
  can prove it.
- "verified" in titles or descriptions: use it only for what was really checked.
- "exclusive", "best", "number 1", "trusted by thousands": keep only if it is provably true.
- Member counts, "total paid" and similar figures typed into text: remove unless they come
  from real records.

Also check: offers and deals that have ended (set an end date, or switch them off), and
titles longer than about 60 characters (search results cut them).

# RafDeals: steps to publish branch phase-5c-content

Written for the site owner. Do the steps in this order. Claude Code never pushes, deploys or
touches Vercel, Cloudflare, Aiven or DNS: you do all of that.

Commands are for Git Bash unless the heading says PowerShell. `rafdeals.com` is the live site.

What is already done in the real database (by you, with my scripts, with backups):
the Phase 3 and Phase 5B columns exist, and content batches 001 to 006 are applied. The roles
migration is NOT run. The two AFTER-DEPLOY batches are NOT run.

---

## 1. Before you push

1. **Change the admin password.** The old sign-in values are in the git history and on the live
   site until you deploy. Change it in the admin (Settings) if the old one still works anywhere.
   Use a password you have never used elsewhere.

2. **Set the environment variables in Vercel** (Project, Settings, Environment Variables, for
   Production). Names only here; you know the values.

   | Name | Needed? | If it is missing |
   |---|---|---|
   | `SESSION_SECRET` | **Required.** At least 32 random characters. | Nobody can sign in to the admin and every admin session is refused. The public site still works. |
   | `DB_HOST` | **Required** | Falls back to `localhost`. Every page that reads data fails. |
   | `DB_PORT` | **Required** (the Aiven port is not 3306) | Falls back to 3306 and the connection fails. |
   | `DB_USER` | **Required.** There is no built-in user name. | The database refuses the connection. |
   | `DB_PASSWORD` | **Required** | Empty password: the database refuses the connection. |
   | `DB_NAME` | **Required** | Falls back to `web_project_db`: wrong database, errors. |
   | `DB_SSL` | **Required for Aiven** (set it to `true`) | The connection is made without encryption and Aiven refuses it. |
   | `DB_SSL_STRICT` and `DB_CA_CERT` | Optional. `true` plus the CA certificate text makes the connection check the server certificate. | Without them, with `DB_SSL=true`, the connection is encrypted but the certificate is not checked (unless `certs/aiven-ca.pem` is present). |
   | `BLOB_READ_WRITE_TOKEN` | **Required for image upload and delete** (Vercel adds it when the Blob store is connected to the project; the Blob library reads it by itself) | Uploading or deleting images in the admin fails. Images already stored still show. |
   | `BLOB_STORE_HOST` | **Required** (the host name of your Blob store) | Deleting images is skipped with a warning, and payment proof images cannot be matched or deleted. Images in pages use a built-in host name in `next.config.ts`, so they still show if your store is that one. |
   | `NODE_ENV` | Set by Vercel by itself | Not for you to set. |
   | `NEXT_PHASE` | Set by Next.js while it builds | Not for you to set. |
   | `ANALYZE`, `DISABLE_HMR` | Development only | Leave unset. |

   Make a good `SESSION_SECRET` in PowerShell:

   ```powershell
   node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
   ```

   Changing it signs everyone out.

3. **Install packages with the network on, and commit the lock file** (PowerShell, in the
   project folder, on branch `phase-5c-content`):

   ```powershell
   pnpm install
   git status
   ```

   If `pnpm-lock.yaml` is listed as changed, commit only that file:

   ```powershell
   git add pnpm-lock.yaml
   git commit -m "Update pnpm-lock.yaml"
   ```

   If nothing changed, do nothing. Never use `git add .` or `git add -A`: the folder holds
   private files (`.claude/`, `docs/gsc/`, `reports/`, `backups/`).

4. **Cloudflare: allow /admin only from your IP.** In Cloudflare, Security, WAF, Custom rules:
   block when the path starts with `/admin` and the IP address is not yours.
5. **Keep the existing Cloudflare block on `/api/admin/*` until you have confirmed the deploy**
   (section 3). It protects the old live code until the new code is running.
6. Make sure the Aiven backup is fresh (you made a full export on 11 Dec 2026; the content
   batches were applied after it, and their old values are in `backups/db-edits/`).

## 2. Publish the branch (you run these)

`main` is an ancestor of `phase-5c-content`, and so is every earlier phase branch, so the
branch contains all the work. Replace nothing; run them as they are.

```bash
cd /c/Users/Admin/Desktop/last_version
git status
git log --oneline -5
git push -u origin phase-5c-content
```

Then make it live in the way you usually do. Two ways:

- On GitHub, open a pull request from `phase-5c-content` into `main`, look at the Vercel
  preview, and merge it; or
- from the command line, move `main` forward (no merge commit is needed):

  ```bash
  git switch main
  git merge --ff-only phase-5c-content
  git push origin main
  ```

In the Vercel build log check: the install ran without an error, the line `Next.js 15.5.29`
appears, and the build finished. Then purge the whole Cloudflare cache.

## 3. Right after the deploy: checks (read-only)

Run from an address that Cloudflare allows. The `/api/admin/` lines answer `403` while the
Cloudflare block is on, and `401` after you remove it.

```bash
# the main pages
curl -sI https://rafdeals.com/ | head -1                              # 200
curl -sI https://rafdeals.com/offers | head -1                        # 200
curl -sI https://rafdeals.com/deals | head -1                         # 200
curl -sI https://rafdeals.com/blog | head -1                          # 200
curl -sI https://rafdeals.com/legal/privacy-policy | head -1          # 200
curl -sI https://rafdeals.com/legal/affiliate-disclosure | head -1    # 200

# redirects
curl -sI https://rafdeals.com/about | grep -iE "^HTTP|^location"                      # 301 to /legal/about-rafdeals
curl -sI https://rafdeals.com/blog/category/guides | grep -iE "^HTTP|^location"       # 301 to /blog
curl -sI http://www.rafdeals.com/ | grep -iE "^HTTP|^location"                        # 308 to https://rafdeals.com/
curl -sI https://www.rafdeals.com/offers | grep -iE "^HTTP|^location"                 # 308 to https://rafdeals.com/offers

# the Rakuten duplicate: the 301 is live, but the offer page is still switched off
curl -sI https://rafdeals.com/deals/rakuten-100-cashback-bonus-2026-step-by-step-new-member-guide | grep -iE "^HTTP|^location"   # 301 to /offers/ + same slug
curl -sI https://rafdeals.com/offers/rakuten-100-cashback-bonus-2026-step-by-step-new-member-guide | head -1                      # 404 until section 4 is done

# search engine files
curl -s https://rafdeals.com/robots.txt        # Disallow: /admin, /api/admin, /search and a Sitemap line
curl -sI https://rafdeals.com/sitemap.xml | head -1    # 200

# security headers on the home page
curl -sI https://rafdeals.com/ | grep -iE "content-security-policy|permissions-policy|referrer-policy|x-content-type-options|x-powered-by"
# expect the first four, and no x-powered-by; the policy must not contain unsafe-eval

# the admin without a sign-in
curl -sI https://rafdeals.com/admin | grep -iE "^HTTP|^location"          # 307 to your domain /admin/login
curl -sI https://rafdeals.com/admin/login | grep -iE "^HTTP|x-robots-tag" # 200 and noindex
curl -s -o /dev/null -w "%{http_code}\n" https://rafdeals.com/api/admin/users       # 401 (403 while Cloudflare blocks)
curl -s -o /dev/null -w "%{http_code}\n" https://rafdeals.com/api/admin/offers      # 401 (403 while Cloudflare blocks)
curl -s -o /dev/null -w "%{http_code}\n" https://rafdeals.com/api/admin/settings    # 401 (403 while Cloudflare blocks)
```

Then sign in once, open the dashboard and one edit screen. When all of this passes, you may
remove the Cloudflare block on `/api/admin/*` (keep the `/admin` rule for your IP).

Also check in a browser (private window): the cookie banner appears; after **Reject All**
nothing from Google loads; the offer, deal and blog pages show no console errors.

If the `www` lines answer `301` and then `302`, or two steps, set the redirect in one place only
(a Cloudflare redirect rule from `www.rafdeals.com` to `https://rafdeals.com`, keeping path and
query, status 308, or the Vercel domain settings).

## 4. AFTER-DEPLOY batches (only after you have confirmed the deploy)

These two batches depend on the new code. The script refuses to apply them unless you add
`--deployed`. Do the Rakuten one **first and at once**: until it runs, the 301 above points to an
offer page that is switched off.

Each command first shows the changes. Read them. Then it asks you to type `yes`:

```bash
cd /c/Users/Admin/Desktop/last_version

# 1. Rakuten: the deal copy goes off, the offer page goes on
node --env-file=.env.local scripts/db-edit.mjs docs/db-edits/AFTER-DEPLOY-rakuten-duplicate.json
node --env-file=.env.local scripts/db-edit.mjs docs/db-edits/AFTER-DEPLOY-rakuten-duplicate.json --apply --deployed

# wait one minute, then:
# 2. Hide the empty Guides category (its address already redirects to /blog)
node --env-file=.env.local scripts/db-edit.mjs docs/db-edits/AFTER-DEPLOY-hide-guides.json
node --env-file=.env.local scripts/db-edit.mjs docs/db-edits/AFTER-DEPLOY-hide-guides.json --apply --deployed
```

The first line of each pair is a dry run (nothing is written). The second asks for the typed
`yes`. Then check:

```bash
curl -sI https://rafdeals.com/offers/rakuten-100-cashback-bonus-2026-step-by-step-new-member-guide | head -1   # 200
curl -sI https://rafdeals.com/deals/rakuten-100-cashback-bonus-2026-step-by-step-new-member-guide | grep -iE "^HTTP|^location"   # 301
```

Optional, waiting for your "yes": `docs/db-edits/007-categories-seed.json` renames five
categories (slugs stay) and adds four new ones. Run its dry run, read it, then apply the same
way (without `--deployed`).

## 5. The roles migration (Phase 5A) — DO NOT RUN FROM CLAUDE CODE

You run this yourself, after the new code is live and checked. It adds owner, admin and editor
roles, the review queue and the activity log. Claude Code and `scripts/db-edit.mjs` refuse to
run it.

1. The new code is deployed and section 3 passed.
2. **Back up the production database** (a fresh export).
3. **Test it on a local copy first.** Restore that backup into a local MySQL (see
   `docs/local-database.md`) and run `docs/migrations/2026-12-roles-audit-stats.sql` there, one
   statement at a time. Read the results of the check queries at the end of the file.
4. Run the same file on the production database (MySQL Workbench: open the file and run it one
   statement at a time).
5. **Redeploy at once** (Vercel, Deployments, the latest one, Redeploy). Until you do, ask
   editors not to create anything: it would be saved unpublished but would not show in the
   review queue.
6. **Sign in again.** Your badge must say OWNER.
7. **Change your password** in Settings.
8. Create the **Admin** and **Editor** accounts under Users. Give each person their first
   password privately. They must change it at the first sign-in.
9. Check `/api/admin/users`, `/api/admin/activity`, `/api/admin/review-queue` and
   `/api/admin/dashboard` answer `401` without a sign-in.

To undo it: back up, run `docs/migrations/2026-12-roles-audit-stats.rollback.sql` **first**, then
redeploy the older code. Editor accounts can publish and delete again after that.

## 6. Google Search Console

1. Submit the sitemap: `https://rafdeals.com/sitemap.xml`.
2. Use **URL Inspection** on the home page and five key pages (`/offers`, `/deals`, `/blog`,
   `/legal/about-rafdeals` and your best article). **Do not request indexing in bulk.**
3. After the Rakuten batch, inspect `/deals/rakuten-100-cashback-bonus-2026-step-by-step-new-member-guide`
   (it should show as redirected) and the offer page.
4. Check the **Pages** (coverage) report again after 2 to 4 weeks.
5. Look at **Rich results** and **Manual actions**.

## 7. If something goes wrong

**Go back to the previous version of the site.** Vercel, Deployments, open the last good
deployment, Promote to Production. Warning: the old code has the security holes that this
release closed. Put the Cloudflare block on `/api/admin/*` back first. Sessions: people who
signed in with the new password format cannot sign in to the old version; set their passwords
again.

**Roll back a migration file.** Back up first. Then run the rollback file next to it. They drop
the columns, so anything typed into them is lost.

| Migration | Rollback file |
|---|---|
| Phase 3 fields | `docs/migrations/2026-12-offer-deal-fields.rollback.sql` |
| Phase 5B reward fields | `docs/migrations/2026-12-reward-payment-fields.rollback.sql` |
| Roles (if you ran it) | `docs/migrations/2026-12-roles-audit-stats.rollback.sql` (run it **before** redeploying older code) |

**Restore content batches from `backups/db-edits/`.** Each applied batch saved the old values.
Undo in the reverse order (newest first). Every command shows the changes first and asks you to
type `yes`:

| Batch | Backup file |
|---|---|
| 006 utm, article 27 again | `backups/db-edits/2026-12-12T20-09-39-520Z.json` |
| 005 image alt text | `backups/db-edits/2026-12-12T20-07-54-389Z.json` |
| 004 meta titles and descriptions | `backups/db-edits/2026-12-12T20-06-35-262Z.json` |
| 003 utm parameters | `backups/db-edits/2026-12-12T20-05-18-740Z.json` |
| 002 risky wording | `backups/db-edits/2026-12-12T20-04-07-804Z.json` |
| 001 legal quick fixes | `backups/db-edits/2026-12-12T20-02-54-814Z.json` |

```bash
node --env-file=.env.local scripts/db-edit.mjs --rollback backups/db-edits/2026-12-12T20-09-39-520Z.json
node --env-file=.env.local scripts/db-edit.mjs --rollback backups/db-edits/2026-12-12T20-09-39-520Z.json --apply
```

Rolling back a batch you applied later, after another batch changed the same text, puts back the
text as it was before that batch. If in doubt, use your full export of 11 Dec 2026 from MySQL
Workbench for the table concerned.

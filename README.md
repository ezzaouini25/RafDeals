# RafDeals

RafDeals is a website that lists money-making offers and deals, with a blog. It also has an
admin panel at `/admin` to manage the content (offers, deals, articles, categories, authors,
legal pages, sponsors and ads, comments, reviews and testimonials).

It is built with Next.js 15 (App Router), React 19 and TypeScript. Data is in MySQL. Uploaded
images are stored in Vercel Blob.

## Run it on your computer

You need Node.js, pnpm and a **local** MySQL database. Never point your computer at the live
database. See [docs/local-database.md](docs/local-database.md) to make a local copy. The
database structure is not in this repository, so you need that copy.

1. Install the packages:

   ```
   pnpm install
   ```

2. Create a file named `.env.local` in the project folder. Git ignores it. Do not commit it.

   | Variable | What to put |
   | --- | --- |
   | `DB_HOST` | `127.0.0.1` |
   | `DB_PORT` | `3306` |
   | `DB_USER` | your local MySQL user |
   | `DB_PASSWORD` | that user's password |
   | `DB_NAME` | the name of your local database |
   | `DB_SSL` | leave it out for a local database |
   | `SESSION_SECRET` | any long random text, different from the live one |

   Only if you need them:

   | Variable | What it does |
   | --- | --- |
   | `BLOB_READ_WRITE_TOKEN` | needed to upload images. Use a test store, never the live token. |
   | `BLOB_STORE_HOST` | the host name of the image store |
   | `APP_URL` | the site address used in the sitemap |

3. Start it:

   ```
   pnpm dev
   ```

   Then open http://localhost:3000.

## Checks

```
pnpm lint
pnpm exec tsc --noEmit
node --test scripts/tests/*.test.mjs
node scripts/check-admin-auth.mjs
pnpm build
```

The tests use fake databases and need no MySQL.

## Main folders

| Folder | Content |
| --- | --- |
| `app/` | pages, server actions (`app/actions/`) and API routes (`app/api/`) |
| `app/admin/` | the admin panel pages |
| `components/` | React components: page sections, layout, admin parts and small UI parts |
| `lib/` | database access, queries, sign-in checks, cache refresh and image upload |
| `types/` | shared TypeScript types |
| `public/` | static files |
| `scripts/` | tests and the check that every admin API route asks for a sign-in |
| `docs/` | how-to notes |

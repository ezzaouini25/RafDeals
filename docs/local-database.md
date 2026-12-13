# Run a local copy of the database

With a local copy you can run and test the site on your computer without touching the live
database.

The commands below are examples. Replace the words in `<...>` with your own values.

## Before you start

- The export holds real data: email addresses, messages and admin password hashes. Keep it on
  your computer only. Do not send it, upload it or commit it.
- Keep the export **outside** the project folder, for example in `C:\rafdeals-dump\`.
- You need the MySQL 8 command line tools (`mysqldump` and `mysql`), and either MySQL 8 or
  Docker on your computer.

## 1. Export from Aiven (read only)

In the Aiven console, open your MySQL service. Copy the host, port, user and database name,
and download the CA certificate (`ca.pem`) into `C:\rafdeals-dump\`.

Run this as one line:

```
mysqldump --host=<aiven-host> --port=<aiven-port> --user=<aiven-user> --password --ssl-mode=VERIFY_CA --ssl-ca=C:/rafdeals-dump/ca.pem --single-transaction --skip-lock-tables --no-tablespaces --set-gtid-purged=OFF --result-file=C:/rafdeals-dump/dump.sql <database-name>
```

- It asks for the password. Do not write the password in the command.
- `mysqldump` only reads. `--single-transaction` and `--skip-lock-tables` stop it from locking
  the tables while the site is in use.
- If you can, run it at a quiet time of day.

## 2. Import it

Use **one** of the two ways.

### A. MySQL installed on your computer

```
mysql --user=root --password --execute="CREATE DATABASE rafdeals_local CHARACTER SET utf8mb4"
mysql --user=root --password rafdeals_local --execute="source C:/rafdeals-dump/dump.sql"
```

### B. Docker

```
docker run --name rafdeals-mysql -e MYSQL_ROOT_PASSWORD=<local-password> -e MYSQL_DATABASE=rafdeals_local -p 127.0.0.1:3306:3306 -d mysql:8
```

Wait about 30 seconds for MySQL to start, then:

```
docker cp C:/rafdeals-dump/dump.sql rafdeals-mysql:/tmp/dump.sql
docker exec -it rafdeals-mysql mysql --user=root --password rafdeals_local --execute="source /tmp/dump.sql"
docker exec rafdeals-mysql rm /tmp/dump.sql
```

`127.0.0.1:` in the first command means only your computer can reach this database.

## 3. Point the project at the local copy

Create `.env.local` in the project folder. Git ignores it.

```
DB_HOST=127.0.0.1
DB_PORT=3306
DB_USER=root
DB_PASSWORD=<local-password>
DB_NAME=rafdeals_local
SESSION_SECRET=<any long random text, not the live one>
```

Do not add `DB_SSL`.

Before you start the site, check that nothing else points at the live database:

- Next.js also reads other `.env` files. `.env.development.local` and `.env.production.local`
  win over `.env.local`. If you have one of them, make sure it has no live database values.
- Variables already set in your terminal win over every file.

Then run `pnpm dev` and open http://localhost:3000. Your usual admin password works, because
the copy has the same users.

**Images:** pictures still load from the live image store. Do not put the live
`BLOB_READ_WRITE_TOKEN` in `.env.local`: deleting an image in your local admin panel would then
delete the live one.

## 4. When you are done

- Delete `C:\rafdeals-dump\dump.sql`.
- Never commit an export. `.gitignore` already skips `dump.sql`, `*.sql` and `*.sql.gz`, but
  check `git status` before you commit.

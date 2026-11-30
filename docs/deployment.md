# Development, build and deployment

Follow the [local setup](../README.md#локальний-запуск) to install each package
with npm, start PostgreSQL, configure the API and run Vite. The API package
supports Node.js 22.12+ in the 22 line or Node.js 24. CI uses 24 for the API.
The web package pins Node.js 22 via [`.nvmrc`](../wishlist-web/.nvmrc) and its
[setup guide](../wishlist-web/README.md#prerequisites) specifies 22.22.2 or
newer in that line for tests.

## Environment and Compose

[Compose](../docker-compose.yml) starts PostgreSQL 16 with a named volume and
takes initialization values from the root environment. Start the API and
frontend separately. Preserve credential and database settings for existing
volumes. When the API starts from its own directory, process variables take
precedence over `.env.${NODE_ENV ?? "local"}`, then `.env` and `../.env`.
Use the [root template](../.env.example) and the
[web template](../wishlist-web/.env.example) for local configuration.

Leave `DATABASE_URL` empty to use `DB_HOST`, `DB_PORT`, `DB_USERNAME`,
`DB_PASSWORD` and `DB_NAME`. A non-empty `DATABASE_URL` takes precedence over
all five variables.

Vite proxies `/api` to `http://localhost:3000` and removes the prefix in
development. Frontend overrides belong in `wishlist-web/.env.local`.

## Builds and verification

| App | Build and local execution | CI |
| --- | --- | --- |
| API | `npm run build`, then `npm run start:prod`. Startup applies registered migrations. | Install with `npm ci`, run ESLint, Jest with coverage, build and PostgreSQL E2E. |
| Web | `npm run build` produces `dist/`. Use `npm run preview` for local preview. | Install with `npm ci`, then typecheck, lint, test and build. |

See the [CI workflow](../.github/workflows/ci.yml) for exact commands and
the [README](../README.md#перевірки) for test database and smoke setup. Keep
API and web CI checks independent and use each package’s lockfile and Node
version when changing a job.

## Manual cloud deployment

Deploy the same revision of `Divaks/Wishlist` to Render and Cloudflare Pages.
Start with a fresh database. For existing Wishlist data, follow the
[backup and migration procedure](../README.md#міграція-зі-старої-партнерської-схеми)
before starting the API against that data. For Render, select the target
database in `DATABASE_URL`.

### 1. Create the Neon database

Create a Free project with PostgreSQL **16** in a region close to the Render
region you plan to use. In the **Connect** dialog, select the database and its
owner role and turn off connection pooling. The role needs permission to
create or alter the schema objects used by the startup migration.
[Neon project settings](https://neon.com/docs/manage/projects) ·
[Neon connection security](https://neon.com/docs/connect/connect-securely)

Use the direct hostname from Neon, which has no `-pooler` suffix. Change the
supplied `sslmode` value to `verify-full` and keep all other parameters,
including `channel_binding=require` when supplied. Keep credentials
percent-encoded as in the URL copied from Neon.

```text
postgresql://ROLE:URL_ENCODED_PASSWORD@DIRECT_NEON_HOST:5432/DATABASE?sslmode=verify-full&channel_binding=require
```

TypeORM 0.3.31 passes the URL to pg 8.18.0 as its connection string.
pg merges the parsed URL over its pool settings, so URL-derived TLS options
take precedence over a separate `ssl` option. With pg-connection-string 2.14.1,
`verify-full` enables TLS with Node's certificate and hostname verification.
The API also enables pg's SCRAM channel binding option when the URL requests
it. The locked pg client uses channel binding when the server offers it.

### 2. Create the Render API

Create a **Web Service** from the Git repository. Choose the branch containing
these changes and set the following values.
[Render web services](https://render.com/docs/web-services) ·
[Node.js version](https://render.com/docs/node-version) ·
[Health checks](https://render.com/docs/health-checks)

| Setting | Value |
| --- | --- |
| Runtime and instance type | Node, Free |
| Region | Close to the Neon project |
| Root Directory | `couple-wishlist-api` |
| Build Command | `npm ci --include=dev && npm run build` |
| Start Command | `npm run start:prod` |
| Health Check Path | `/health` |
| `NODE_VERSION` | `24.22.1` |
| `DATABASE_URL` | Direct Neon URL from step 1 |
| `JWT_SECRET` | A unique secret generated with `openssl rand -hex 32` |
| `CORS_ORIGIN` | Exact Pages origin, for example `https://wishlist-web.pages.dev` |

For photo uploads, configure the private S3 bucket and credentials in
[Wish photo storage](#wish-photo-storage). You can deploy the rest of the app
with both storage variables unset.

Render supplies `PORT`. The API binds that port on `0.0.0.0` and runs migrations
before serving traffic. Record the assigned Render origin, for example
`https://wishlist-api.onrender.com`. Open that origin's `/health` endpoint
and expect HTTP 200 with a `status` of `ok`. Free web services spin down after
15 minutes without inbound traffic and usually take about a minute to wake on
the next request. [Render Free services](https://render.com/docs/free)

On startup, the frontend calls `/health` and shows a wake-up screen while the
API starts. It retries temporary errors for up to two minutes, then offers
**Try again** and a link to **API connection**. Login and registration are
available as soon as the API reports ready.

### 3. Create the Cloudflare Pages frontend

Create a **Pages** project using Git integration. Choose the branch containing
these changes as the production branch.
[Pages build configuration](https://developers.cloudflare.com/pages/configuration/build-configuration/) ·
[Pages build image](https://developers.cloudflare.com/pages/configuration/build-image/)

| Setting | Value |
| --- | --- |
| Framework preset | None |
| Root directory | `wishlist-web` |
| Build command | `npm ci --include=dev && npm run build` |
| Build output directory | `dist` |
| `NODE_VERSION` | `22.22.2` or a newer supported 22.x release |
| `SKIP_DEPENDENCY_INSTALL` | `true` |
| `VITE_API_URL` | Exact Render HTTPS origin, for example `https://wishlist-api.onrender.com` |

Use scheme and hostname only for both origins. Exclude trailing slashes,
paths, and the local `/api` prefix. If Pages assigns a different hostname
from the one configured on Render, update `CORS_ORIGIN` and redeploy the API.
Additional intended origins, such as a custom domain, can be added as
comma-separated exact origins with no spaces. Keep `DATABASE_URL` and
`JWT_SECRET` on Render only. `VITE_API_URL` is public and baked into the
frontend bundle, so rebuild Pages when it changes.

The build produces `dist/index.html` with no top-level `404.html`. Pages
serves the SPA for direct requests to routes such as `/connection` and
`/wishlist`. [Pages SPA serving behavior](https://developers.cloudflare.com/pages/configuration/serving-pages/)

### 4. Verify the live deployment

1. Confirm Render reports a healthy deploy and the public `/health` URL
   returns HTTP 200. In Neon's SQL Editor, check
   `SHOW server_version;` and `SELECT name FROM migrations;` for PostgreSQL 16
   and the migrations `WishlistSchema1795300000000`,
   `WishPhotos1795300000001`, and `WishCurrency1795300000002`.
2. Open **API connection** on Pages and confirm it reports a healthy API. In
   the browser network panel, check that the health request reaches the Render
   HTTPS origin with no `/api` prefix and succeeds without a CORS error.
3. After the Free API has been idle for at least 15 minutes, open the Pages
   home URL in a private browser window. Confirm the wake-up screen appears,
   then advances to `/login` once the API responds. Open `/register` directly
   and confirm it loads after the readiness check.
4. Register a test account on the fresh deployment and sign in. On **My
   wishes**, create a wish and reload the page. Confirm the signed-in
   session and saved wish are still present.
5. If S3 is configured, create a wish with a photo, reload the page, and
   verify the photo is still visible. Replace and remove the photo from the
   wish detail page to check upload and cleanup.

## Wish photo storage

Set `WISH_PHOTO_BUCKET` to a private S3 bucket name and `WISH_PHOTO_REGION`
to its AWS region in the API environment. Both values are required for
uploads and the cleanup worker. The API uses the AWS SDK v3 default Node.js
credential provider chain. Use a workload IAM role or a local AWS profile
with credentials resolved by that chain. Keep S3 public access blocked.
On Render, configure `AWS_ACCESS_KEY_ID` and `AWS_SECRET_ACCESS_KEY` as
API environment secrets for a dedicated IAM identity scoped to the bucket
permissions below. If using temporary credentials, also set
`AWS_SESSION_TOKEN` and refresh the credentials before expiration. Keep all
AWS credentials on Render. The app stores photos in S3 and photo metadata in
PostgreSQL, so photo uploads work with Render Free's ephemeral filesystem.
[Render environment variables](https://render.com/docs/configure-environment-variables) ·
[Render Free service limits](https://render.com/docs/free)

Use a bucket with versioning disabled for permanent removal through normal
cleanup. For a versioned bucket, configure a lifecycle rule for noncurrent
versions under `wish-photos/`.

Grant the API identity `s3:PutObject`, `s3:GetObject` and `s3:DeleteObject`
on `arn:aws:s3:::YOUR_BUCKET/wish-photos/*`. If the bucket uses a
customer-managed KMS key, allow `kms:GenerateDataKey` for upload and
`kms:Decrypt` for reads. A frontend content security policy must allow the
bucket endpoint for images and `blob:` for local previews. A reverse proxy must
allow a multipart body of at least 5 MiB plus 64 KiB on the upload route.
The API polls for committed cleanup entries every 30 seconds and reschedules
a failed S3 deletion after one minute. Monitor recurring cleanup warnings and
the age of due entries in `wish_photo_cleanup`.

With PostgreSQL, the API and Vite running locally, open **My wishes**, select
a JPEG, PNG or WebP and create a wish. Confirm the detail and personal card
show the photo. As an accepted member in another browser session, verify the
group card shows it. As the owner, replace and remove the photo from the
detail page and reload the list. To exercise create-then-upload retry, start
the API without the storage settings, create a wish with a file, then restart
with the settings and use **Retry photo upload** on the same page. Automated
coverage runs with S3 mocked using `npm run test:e2e -- --runInBand` in the
API directory and `npm test` in the web directory.

See the [AWS SDK credential provider chain](https://docs.aws.amazon.com/sdk-for-javascript/v3/developer-guide/setting-credentials-node.html)
and [S3 signing package](https://docs.aws.amazon.com/AWSJavaScriptSDK/v3/latest/Package/-aws-sdk-s3-request-presigner/).

# Production deployment

This profile deploys the React app and n8n behind Caddy. Caddy obtains and renews public TLS certificates for both hostnames and redirects HTTP to HTTPS. Public DNS records and inbound ports 80/443 must reach this host before Caddy can issue certificates. See [Caddy automatic HTTPS](https://caddyserver.com/docs/automatic-https) and [n8n reverse proxy settings](https://docs.n8n.io/hosting/configuration/configuration-examples/webhook-url/).

## Host requirements

- A Linux VM or server with Docker Engine and the Compose plugin.
- Two DNS names, for example `hr.example.com` and `automation.example.com`, pointing to the server.
- Firewall access to TCP 80/443 (and optionally UDP 443 for HTTP/3). Keep MongoDB, the API, and n8n's direct port private.
- Enough encrypted disk for MongoDB, uploaded resumes, n8n state, and backups. Plan and test off-host backups before accepting real resumes.

## Configure and launch

1. Copy `.env.production.example` to `.env.production` on the server. Set restrictive file permissions with `chmod 600 .env.production`. Do not commit the production file or copy local development credentials into it.
2. Set the app hostname, n8n hostname, and ACME contact email. Point both DNS names to this host before startup.
3. Set a unique admin email/password, Gemini API key, JWT secret, automation secret, MongoDB credentials, and n8n encryption key. Generate random hex values on the server with `openssl rand -hex 32`. Use the same MongoDB password in `MONGO_INITDB_ROOT_PASSWORD` and `MONGODB_URI_DOCKER`. Keep the n8n encryption key stable; n8n cannot decrypt saved credentials if this key is changed.
4. Set `CORS_ORIGIN_DOCKER` to exactly `https://<APP_DOMAIN>`. Keep `APP_BIND_ADDRESS=127.0.0.1`; Caddy reaches the app over the private Compose network.
5. Validate the merged Compose configuration, then build and start it:

   ```sh
   docker compose --env-file .env.production -f docker-compose.yml -f docker-compose.prod.yml config -q
   docker compose --env-file .env.production -f docker-compose.yml -f docker-compose.prod.yml up --build -d
   docker compose --env-file .env.production -f docker-compose.yml -f docker-compose.prod.yml ps
   ```

6. Visit `https://<APP_DOMAIN>` and `https://<N8N_DOMAIN>`. Sign in with the production admin values and create the n8n owner account if this is a fresh n8n data volume. Do not expose ports 4000, 5678, 8000, or 27017 through the host firewall.

The production overlay tells Express to trust the two internal hops (Caddy and the frontend Nginx proxy), turns on n8n's secure cookies, and sets n8n's public editor and webhook URLs. Keep Caddy as the only public entry point. If you insert a CDN or another proxy before Caddy, review trusted-proxy configuration before enabling it.

## n8n production setup

The imported workflow JSON contains no credentials. On a fresh n8n instance:

1. Import `n8n/daily-shortlist-email.json` using the command in [n8n/README.md](../n8n/README.md).
2. Create an HTTP Header Auth credential with header `X-Automation-Secret` and the exact `N8N_SHORTLIST_SECRET` from `.env.production`. Attach it to **Fetch ranked shortlist**. Its URL must be `http://backend:4000/api/automation/daily-shortlist` on the Compose network.
3. Create an SMTP credential in n8n, set a sender and HR recipient in **Email HR shortlist**, then manually run the workflow and verify the email.
4. Publish the workflow. It runs daily at 8:00 AM Asia/Kolkata.

If migrating the existing n8n database and credential volume, migrate them together and retain the exact old `N8N_ENCRYPTION_KEY`. After migration, update **Fetch ranked shortlist** to the internal Compose URL above, save, and verify the workflow before relying on its schedule. The development workflow URL is not a production public URL.

## Data, backups, and updates

- MongoDB data, uploaded resumes, and n8n state are named Docker volumes. They survive container recreation but are not a backup.
- Back up the MongoDB database, `resume_uploads`, `n8n_data`, and Caddy's `/data` volume on a schedule. Stop n8n before taking a raw volume snapshot so its SQLite state is consistent. Encrypt backups, store them off-host, restrict access, and test restores.
- Keep `N8N_ENCRYPTION_KEY` with the protected backups; without it, encrypted n8n credentials cannot be restored.
- Apply OS and container image updates on a maintenance schedule. Before updating n8n or MongoDB, take a verified backup and review the version's migration notes.
- Monitor `docker compose ... ps` and service logs. Alert on unhealthy containers, failed backups, disk pressure, and TLS renewal failures.
- Establish retention and deletion procedures for candidate records, original resumes, extracted text, and backups. Tell applicants that resume text is sent to the configured Gemini service when HR requests an evaluation.

For a basic MongoDB archive on the Linux host, use a protected backup directory and encrypt the resulting archive before moving it off-host:

```sh
umask 077
mkdir -p backups
docker compose --env-file .env.production -f docker-compose.yml -f docker-compose.prod.yml \
  exec -T mongo sh -c 'mongodump --username "$MONGO_INITDB_ROOT_USERNAME" --password "$MONGO_INITDB_ROOT_PASSWORD" --authenticationDatabase admin --archive --gzip' \
  > "backups/mongo-$(date -u +%Y%m%dT%H%M%SZ).archive.gz"
```

Also back up the resume and n8n volumes. Do not place unencrypted candidate data in public object storage or source control.

## Remaining host-specific values

This repository now contains the production Compose overlay and TLS proxy configuration. A public deployment still needs your actual domain names, a reachable Linux host, DNS records, firewall rules, and production secrets. The `.env.production.example` values are deliberately placeholders and are not deployable as-is.

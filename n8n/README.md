# Daily shortlist email workflow

`daily-shortlist-email.json` is an importable n8n workflow. It runs every day at 8:00 AM India time, fetches the top 10 evaluated candidates for each open job, formats an HTML digest, and sends one email to HR. It does not update candidate decisions or send candidate emails. Docker Compose starts a persistent n8n instance at `http://127.0.0.1:5678`; its encryption key and state use the local ignored `.env` and named `n8n_data` volume.

## 1. Configure the API secret

The backend requires `N8N_SHORTLIST_SECRET` in the root `.env`. Generate a fresh secret and keep the same value in the n8n credential store. For example, from the project root in PowerShell:

```powershell
$bytes = New-Object byte[] 48
$rng = [Security.Cryptography.RandomNumberGenerator]::Create()
$rng.GetBytes($bytes)
$secret = [Convert]::ToBase64String($bytes)
$lines = @(Get-Content .env | Where-Object { $_ -notmatch '^N8N_SHORTLIST_SECRET=' })
$lines += "N8N_SHORTLIST_SECRET=$secret"
Set-Content -Path .env -Value $lines -Encoding utf8
```

Restart the backend after changing `.env`. Do not commit `.env` or paste the secret into workflow JSON.

In n8n, create an **HTTP Header Auth** credential:

- Header name: `X-Automation-Secret`
- Header value: the exact value of `N8N_SHORTLIST_SECRET`

Attach that credential to **Fetch ranked shortlist**. The API rejects requests with a missing or incorrect secret.

## 2. Set up n8n and import the workflow

1. Open `http://127.0.0.1:5678` and sign in. For this local instance, the owner email and generated password are stored as `N8N_OWNER_EMAIL` and `N8N_OWNER_PASSWORD` in the ignored root `.env`.
2. From the project root, import the workflow into the Compose n8n database:

   ```powershell
   docker compose exec -u node n8n n8n import:workflow --input=/home/node/workflows/daily-shortlist-email.json
   ```

   n8n imports it inactive. The workflow JSON is mounted read-only from this project.
3. The current local instance has the **Resume Screening API (local)** HTTP Header Auth credential attached to **Fetch ranked shortlist**. For a fresh n8n instance, create an **HTTP Header Auth** credential with header name `X-Automation-Secret` and the exact `N8N_SHORTLIST_SECRET` value, then attach it to that node. The workflow uses the Compose service URL `http://backend:4000/api/automation/daily-shortlist`; for native n8n use `http://127.0.0.1:4000/api/automation/daily-shortlist`, and for a remote n8n use a private HTTPS URL.
4. The current local instance has a Gmail SMTP credential attached to **Email HR shortlist**, with the verified sender and HR recipient configured. For a fresh n8n instance, add an SMTP credential and set a sender permitted by that account plus the HR recipient address.
5. The current workflow was manually executed successfully and is active. On a fresh n8n instance, test the workflow and verify the email, then publish it to enable its daily schedule.

The Schedule Trigger runs at 8:00 AM in `Asia/Kolkata`. n8n uses the workflow timezone for its schedule; the daily schedule and workflow must be active for it to run automatically.

## API response

`GET /api/automation/daily-shortlist` returns open jobs that have at least one scored candidate. Each job includes the top 10 candidates sorted by score, total applicant/scored counts, score, evidence coverage, HR decision, and evaluation summary. Candidates without a numeric evaluation score are excluded. The API is read-only and the email reminds HR that AI scores are advisory.

The API credential grants access to candidate contact details in the digest. Store it as an n8n credential, restrict access to the workflow, and use HTTPS when the backend is not on the same machine. This local n8n instance binds to loopback and uses HTTP for development; do not expose port 5678 publicly without a TLS reverse proxy.

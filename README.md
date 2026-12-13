# AI Resume Screening System

Full-stack recruitment screening workspace. Services are separated so the React client, Express API, and Python resume-processing service can be developed and run independently.

## Project layout

- `frontend/` — React + Vite application
- `backend/` — Express API, MongoDB driver/model layer, and Gemini integration dependencies
- `ai-service/` — FastAPI service and PDF/DOCX parsing dependencies
- `.env.example` — local configuration template; copy to `.env` and fill values as needed

## Prerequisites

- Node.js 20 or newer and npm
- Python 3.10 or newer
- MongoDB Community Server or a MongoDB connection string

## Run the services

In separate terminals:

```powershell
cd frontend
npm run dev
```

```powershell
cd backend
npm run dev
```

```powershell
cd ai-service
python -m uvicorn app.main:app --reload --port 8000
```

The frontend is at `http://localhost:5173`, the API health endpoint at `http://localhost:4000/health`, and Python health endpoint at `http://localhost:8000/health`.

### Resume text extraction

The Python service accepts `multipart/form-data` uploads at `POST http://localhost:8000/parse` using the field name `file`. It accepts PDF and DOCX files up to 10 MB, returns extracted text and parser metadata, and does not persist uploads. PDFs are limited to 100 pages; scanned PDFs without selectable text return a warning because OCR is not included. This service extracts text only and does not score candidates.

### AI resume evaluation

Set `GEMINI_API_KEY` in the root `.env`; `GEMINI_MODEL` defaults to `gemini-3.8-flash`. An authenticated HR user can request `POST /api/candidates/:candidateId/evaluate` after a candidate has extracted resume text and the linked job has at least one criterion. The service stores per-criterion status, score, exact resume evidence, missing information, criterion coverage, the model identifier, and the weighted overall score.

Scoring weights are required skills 50%, preferred skills 20%, experience 20%, and location 10%. The score is a weighted mean of criteria with verifiable evidence; weights for categories without verifiable evidence are redistributed across the remaining scored categories. Unknown criteria have no score and reduce the reported coverage, not the overall score. The endpoint never changes the candidate’s HR decision. Resume text is redacted before it is sent to Gemini, and evaluation is only run when HR calls the endpoint. The resume text sent for evaluation is processed by Google’s Gemini API; configure an API key and project approved for this data.

### Admin API sign-in

Set `ADMIN_EMAIL`, `ADMIN_PASSWORD`, and a unique `JWT_SECRET` in `.env` before signing in. The backend exposes `POST /api/auth/login`; use the returned bearer token for protected `/api/jobs`, `/api/candidates`, and `/api/dashboard/summary` routes. CORS origins can be configured with `CORS_ORIGIN` as a comma-separated list.

The API stores jobs and candidates in MongoDB. If MongoDB is not reachable at startup, the API remains available for health checks and sign-in, reports a degraded health state, and retries the database connection every 10 seconds. Database-backed endpoints return `503` until MongoDB is connected.

### Candidate applications and HR review

Once an admin creates an open job in the dashboard, use **Copy application link** to share its public `/apply/:jobId` form. Candidates provide contact details and one PDF or DOCX resume (up to 10 MB). The Express API validates the file type and signature, sends the file to the Python parser, then saves the extracted text and candidate record in MongoDB. The original file is stored under `backend/uploads/` using a generated filename; that directory is excluded from version control.

The dashboard's Overview shows at most the 10 highest-scoring candidates for the selected job. Candidates without an AI evaluation are not ranked. HR can browse all applicants, open a profile, inspect criterion scores and quoted evidence, see unknown or missing information, open the original resume, request an AI evaluation, and save a decision and review note. AI evaluation is an explicit HR action; it never changes the HR decision. Resume files and extracted resume text are omitted from candidate list and profile API responses; the original resume route requires an authenticated admin token.

To verify the flow locally, start MongoDB, the backend, and the Python service; sign in to the dashboard, create an open job, and copy its application link. Submit a PDF or DOCX from that link, then return to the dashboard and open the candidate. Configure a valid `GEMINI_API_KEY` in the root `.env` before requesting a live Gemini evaluation. Without a key, evaluation returns a clear `AI_NOT_CONFIGURED` response; application intake, candidate review, and HR decisions remain available.

### n8n daily shortlist email

An importable daily workflow is available at `n8n/daily-shortlist-email.json`; setup steps and credential configuration are in `n8n/README.md`. The backend exposes `GET /api/automation/daily-shortlist`, protected with the `X-Automation-Secret` header, for n8n to retrieve the top 10 evaluated candidates per open job. The production workflow needs an HTTP Header Auth credential containing `N8N_SHORTLIST_SECRET` and an SMTP credential configured with the verified sender and HR recipient. Credentials are stored in n8n and are not embedded in workflow JSON.

## Configuration

Copy `.env.example` to `.env`. Never put secrets in frontend variables. Vite-exposed variables are public to browsers, so credentials such as the Gemini API key belong only in the backend environment.

### Job application windows

New jobs require an application opening date-time and closing date-time. The browser date-time picker uses the recruiter’s local time and sends an ISO timestamp with its timezone; the API validates the pair and stores both as MongoDB `Date` values. Applications are accepted starting at the opening instant and rejected at or after the closing instant using backend server time. Public application links remain available to show Upcoming, Active, or Expired status. Existing jobs without stored dates remain active for backward compatibility.

Verify the window boundaries with `npm test --prefix backend`. This covers future openings, the inclusive opening instant, the exclusive closing instant, legacy jobs, and timezone parsing.

### Container deployment preparation

The Docker Compose setup runs MongoDB, the FastAPI parser, the Express API, the production React frontend, and n8n. It keeps MongoDB data, uploaded resumes, and n8n state in named volumes. Its MongoDB volume is separate from any MongoDB service already installed on your computer; the compose stack does not modify or import that existing database.

1. Install Docker Desktop with Compose support for local use, or install Docker Engine and the Compose plugin on a Linux host for deployment.
2. Copy `.env.example` to `.env` if you do not already have a configured `.env`. Set unique values for `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `JWT_SECRET`, `N8N_SHORTLIST_SECRET`, `N8N_ENCRYPTION_KEY`, and the three Docker MongoDB settings (`MONGO_INITDB_ROOT_USERNAME`, `MONGO_INITDB_ROOT_PASSWORD`, `MONGODB_URI_DOCKER`). The MongoDB URI password must match the root password; use URL-safe hex characters or percent-encode special characters.
3. Stop any local development backend using port 4000, then from the project root run `docker compose up --build -d`.
4. Open the HR app at `http://127.0.0.1:8080` and n8n at `http://127.0.0.1:5678`. Check `http://127.0.0.1:4000/health` for the backend and run `docker compose ps` to inspect service health.
5. Use `docker compose logs -f backend ai-service mongo` to inspect startup logs. Stop with `docker compose down`; named data volumes remain. `docker compose down -v` deletes the compose MongoDB and resume-upload data.

For internet hosting, use the production overlay and HTTPS reverse proxy instructions in [`deploy/DEPLOYMENT.md`](deploy/DEPLOYMENT.md). The app services keep their direct ports on loopback; Caddy publishes ports 80 and 443 and proxies the app and n8n on separate hostnames. Configure production domains, CORS, and unique secrets before launching. MongoDB is not published publicly. The local stack was previously verified end to end, including a manually executed shortlist email workflow. The last live Gemini request returned a temporary provider 503; the backend reports provider outages as a retryable service-unavailable response.

Run the repeatable, read-only local integration check with `powershell -ExecutionPolicy Bypass -File scripts/verify-local.ps1`. It checks frontend/API/parser health, MongoDB-backed admin reads, and the shortlist endpoint's secret and top-10 behavior. For Compose, pass `-FrontendUrl http://127.0.0.1:8080 -ParserUrl none -N8nUrl http://127.0.0.1:5678`; internal service health is also visible with `docker compose ps`.

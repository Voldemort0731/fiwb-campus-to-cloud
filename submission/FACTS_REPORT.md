# Pre-Submission Facts & Truth Audit Report

> **Project:** FiWbAI — Campus to Cloud (Techfest Hackathon, AWS-Sponsored)  
> **Audit Date:** 2026-11-30 22:55 IST  
> **Auditor:** Senior Software Engineer (Pre-Submission Technical Due Diligence)  
> **Source of Truth:** Live runtime (`http://13.233.208.165`), AWS API queries via `boto3`, git history inspection, and codebase AST.

---

## 1. Verified Service Map

| Component | Claimed in Docs | Actually in Live Path | Evidence |
|---|---|---|---|
| **Amazon EC2** (`i-0b5d8ade652751d43`) | Live host in `ap-south-1` running Next.js + FastAPI | **YES** | AWS `ec2.describe_instances`: type `t3.small`, state `running`, Public IP `13.233.208.165`. |
| **Nginx Reverse Proxy** | Port 80 proxying 3000 (Next.js) & 8002 (FastAPI) | **YES** | Live `/etc/nginx/sites-enabled/default` routes `/` to 3000 and `/auth`, `/chat`, `/career` to 8002. Live HTTP GET `/health` on port 80 returns 200 OK. |
| **PM2 Process Manager** | Manages `fiwb-backend` and `fiwb-frontend` | **YES** | `pm2 status` shows `fiwb-backend` (pid 6221, online) and `fiwb-frontend` (pid 6642, online). `systemctl is-enabled pm2-ubuntu` returns `enabled`. |
| **Amazon S3** (`fiwb-cvs-911615336089`) | Storage for generated CV PDFs | **NO (Provisioned only)** | S3 bucket exists, but `s3.list_objects_v2` returns 0 objects. `cv_generator.py` compiles PDF in-memory via ReportLab and streams directly. |
| **AWS Lambda** (`fiwb-career-tools`) | Serverless career tools invocation | **NO (Provisioned only)** | Lambda function exists in `ap-south-1` (Active, LastModified 2026-11-30T16:15:59Z), but `career_agent.py` lines 16–19 imports `app.lambdas.*` as local Python modules. No `boto3.client('lambda').invoke` call exists. |
| **Amazon Bedrock** | ReAct LLM Agent in `ap-south-1` | **NO (Provisioned only)** | Bedrock foundation models are accessible (84 models listed), but production environment has `USE_BEDROCK_AGENT=false`. ReAct loop runs locally via OpenAI/LiteLLM. |
| **Amazon ECR / ECS Fargate** | Containerized deployment | **NO (Unused Artifacts)** | ECR repo exists; ECS task definition JSON exists in repo, but runtime is standalone EC2 with PM2. |
| **Database (SQLite)** | SQLite database file | **YES** | Live env `DATABASE_URL=sqlite+aiosqlite:///fiwb.db`. Data resides on EBS volume at `/home/ubuntu/fiwb-app/backend/fiwb.db` and persists across reboots. |
| **Supermemory V5** | Vector student profile memory | **YES** | `ms_client.py` and `retrieval.py` call `https://api.supermemory.ai` using `SUPERMEMORY_API_KEY`. |
| **SerpAPI** | Live Indian job/internship search | **YES** | `web_search.py` queries `https://serpapi.com/search` with active key `SERPAPI_KEY`. |
| **OpenAI / LiteLLM** | LLM provider for chat, agent, CV | **YES** | Live env `LLM_PROVIDER=openai`, calls GPT-4o and GPT-4o-mini for CV generation, query generation, and chat SSE streaming. |

---

## 2. Answers to Part 1 Questions (1–8)

1. **LLM Provider in Live Path:**
   - **(a) Chat:** OpenAI GPT-4o via `openai_service.py` (`AsyncOpenAI` client initialized with `OPENAI_API_KEY`).
   - **(b) Career Agent:** OpenAI GPT-4o-mini via `career_agent.py` (`client.chat.completions.create` for queries and extraction). `USE_BEDROCK_AGENT=false` in server `.env`.
   - **(c) CV Generation:** OpenAI GPT-4o via `cv_generator.py` line 162 (`payload = {"model": "gpt-4o", ...}`).
2. **Memory Layer:**
   - Live path uses **Supermemory V5** exclusively via `backend/app/intelligence/ms_client.py` (`SupermemoryClient` calling `https://api.supermemory.ai`). The term "Memsapien" appears only in legacy docstrings/comments; no active Memsapien SDK or host is used.
3. **S3 Usage:**
   - Bucket `fiwb-cvs-911615336089` is **NOT written to or read from** in the CV flow. `cv_generator.py` lines 174–268 compiles PDFs to raw memory bytes using ReportLab. Route `GET /career/cv/{cv_id}/pdf` regenerates the PDF on the fly from the stored Markdown. S3 object count was verified as `0`.
4. **AWS Lambda Invocation:**
   - Lambda `fiwb-career-tools` is **NOT invoked** by the backend. `backend/app/services/career_agent.py` imports `search_memory`, `web_search`, `fetch_extract`, and `score_opportunity` directly from `app.lambdas.*` as in-process asynchronous Python functions.
5. **ECR, ECS, Amplify:**
   - **Unused artifacts.** ECR repository `fiwb-backend` was initialized, and `ecs_task_definition.json` and `amplify.yml` exist in `infrastructure/aws/`, but the live deployment strictly runs on EC2 via PM2.
6. **Production Database:**
   - **SQLite** on the EC2 instance root EBS volume (`/home/ubuntu/fiwb-app/backend/fiwb.db`). Data survives server OS reboots (EBS persistence verified), but would be lost if the EBS volume were terminated.
7. **EC2 Details (Read-Only):**
   - **Instance Type:** `t3.small` (`i-0b5d8ade652751d43`, `ap-south-1a`).
   - **Elastic IP:** **NO**. `boto3 ec2.describe_addresses` confirmed no Elastic IP is associated with this instance. The public IP `13.233.208.165` is a dynamic public IP.
   - **PM2 Startup:** `systemctl is-enabled pm2-ubuntu` returned `enabled`.
   - **Nginx Config:** Listens on port 80; reverse-proxies Next.js (`http://127.0.0.1:3000`) and FastAPI (`http://127.0.0.1:8002`).
8. **Free Tier / Billing Coverage:**
   - **NOT VERIFIED.** Standard AWS Free Tier covers `t2.micro` or `t3.micro`. `t3.small` is an on-demand paid tier (~$0.0208/hr). AWS Cost Explorer API returned `AccessDeniedException: User not enabled for cost explorer access`.

---

## 3. Live Flow Test Results

Tests executed against live production URL `http://13.233.208.165` on 2026-11-30 22:51 IST:

| Step | Endpoint / Action | Status | Latency | Observation |
|---|---|---|---|---|
| 1 | `GET /health` | **200 OK** | 100.1ms | Returns `{"status":"ok","service":"FIWB Backend"}` |
| 2 | `GET /docs` | **200 OK** | 15.4ms | FastAPI OpenAPI Swagger UI loaded |
| 3 | `POST /auth/login` | **200 OK** | 33.4ms | Static auth with student credentials; returned valid JWT token |
| 4 | `GET /career/opportunities` | **200 OK** | 28.3ms | Returned 10 opportunities with match scores and skill chips |
| 5 | `POST /career/agent/run` | **200 OK** | 25.9ms | Background ReAct worker started |
| 6 | `GET /career/skill-gap/1` | **200 OK** | 19.8ms | Returned 25% readiness score, matched skills, missing skills, roadmap |
| 7 | `POST /career/cv/generate` | **200 OK** | 6280.9ms | Tailored CV synthesized in Markdown (ID: 2) |
| 8 | `GET /career/cv/2/pdf` | **200 OK** | 19.2ms | ReportLab rendered 3,075-byte PDF binary |
| 9 | `POST /career/alumni/upload`| **200 OK** | 35.6ms | Ingested alumni CV (ID: 1) for cohort indexing |
| 10| `GET /career/cv/history` | **200 OK** | 109.4ms | Successfully fetched versioned CV history |

- **Point of First Failure:** None. The complete demo loop passed without error.

---

## 4. Planned vs Built Endpoints Table

| Planned Endpoint | Built Status | HTTP Status | Notes |
|---|---|---|---|
| `GET /career/readiness-score/{id}` | Merged | **404** | Merged into `GET /career/skill-gap/{opportunity_id}`, which returns `readiness_score`. |
| `GET /career/recommend-courses` | Merged | **404** | Merged into `GET /career/opportunities?opp_type=course` and skill gap roadmaps. |
| `POST /career/cv/{id}/refine` | Missing | **404** | Not wired up; refinement is achieved via `POST /career/cv/generate` with version incrementing. |
| `GET /career/cv/history` | **Built & Working** | **200** | Returns all past tailored CV versions for the student. |
| `POST /career/alumni/upload` | **Built & Working** | **200** | Ingests anonymized alumni resumes into cohort memory. |
| `POST /career/agent/run` | **Built & Working** | **200** | Asynchronously triggers autonomous web scout. |
| `GET /career/opportunities` | **Built & Working** | **200** | Returns listings filtered by type and score. |
| `GET /career/cv/{cv_id}/pdf` | **Built & Working** | **200** | Returns dynamic ReportLab PDF binary. |

---

## 5. Login Findings

- **Google OAuth:** Configured in `app/services/google_auth.py`, but **NOT functional on raw IP origin** (`http://13.233.208.165`) because Google Cloud Console OAuth 2.0 Client credentials strictly forbid raw IP addresses in Authorized JavaScript Origins and Authorized Redirect URIs (requires an FQDN or `localhost`).
- **Static Login in Production:** **YES, fully active and intentional.**
  - **Location:** `backend/app/routers/auth.py` lines 22–67 (`POST /auth/login`).
  - **Credentials:** `student` / `123` (role: student) and `teacher` / `123` (role: professor).
  - **UI Exposure:** `frontend/app/page.tsx` renders this simple login form with visible helper text `"Credentials: student/123 or teacher/123"`.
  - **Reachable on live site:** **YES** at `http://13.233.208.165/`.

---

## 6. Secrets, Tracked Files, and Doc Leaks

### Secrets in Git History
- Scanned all branches and commits with regex patterns for AWS keys, OpenAI keys, SerpAPI tokens, and JWT tokens.
- **Finding:** **Zero unmasked secrets found in git commits.**

### Tracked Files Audit
- `.env`, `backend/.env`, `frontend/.env.local`, and `backend/fiwb.db` are properly gitignored.
- **Critical Finding:** The private SSH key file `infrastructure/aws/fiwb-hackathon-key.pem` is untracked (`??`) but was **NOT listed in `.gitignore`**. If an unguided `git add .` were executed, this private key would be committed. *(Remediation: add `*.pem` to `.gitignore`).*

### Identifier Leaks in Documentation
- **AWS Account ID (`911615336089`):** Leaked in `CODEBASE_CONTEXT.md` (lines 76-79) and `BUILD_SUMMARY.md` (lines 21-23).
- **EC2 Instance ID (`i-0b5d8ade652751d43`):** Leaked in `CODEBASE_CONTEXT.md` (line 80) and `BUILD_SUMMARY.md` (line 20).
- **Security Group ID (`sg-0d5cb081a6d7e8bb9`):** Leaked in `BUILD_SUMMARY.md` (line 26).
- **Public IP (`13.233.208.165`):** Present in `CODEBASE_CONTEXT.md` and `BUILD_SUMMARY.md`.

---

## 7. Security Group Findings & Unexecuted Remediation

### Current Ingress Rules (`sg-0d5cb081a6d7e8bb9`)
- Port `80` (TCP): `0.0.0.0/0` (Required for HTTP web traffic)
- Port `22` (TCP): `0.0.0.0/0` (Open SSH - security risk)
- Port `8002` (TCP): `0.0.0.0/0` (FastAPI direct port - redundant; Nginx already proxies)
- Port `3000` (TCP): `0.0.0.0/0` (Next.js direct port - redundant; Nginx already proxies)

### Unexecuted AWS CLI Remediation Commands
*(Do NOT run during live judging unless authorized, as rule changes may drop active sessions)*

```bash
# 1. Close internal FastAPI port 8002 to the public internet
aws ec2 revoke-security-group-ingress \
  --group-id sg-0d5cb081a6d7e8bb9 \
  --protocol tcp --port 8002 --cidr 0.0.0.0/0 --region ap-south-1

# 2. Close internal Next.js port 3000 to the public internet
aws ec2 revoke-security-group-ingress \
  --group-id sg-0d5cb081a6d7e8bb9 \
  --protocol tcp --port 3000 --cidr 0.0.0.0/0 --region ap-south-1

# 3. Restrict SSH (port 22) from world to admin IP only
aws ec2 revoke-security-group-ingress \
  --group-id sg-0d5cb081a6d7e8bb9 \
  --protocol tcp --port 22 --cidr 0.0.0.0/0 --region ap-south-1

aws ec2 authorize-security-group-ingress \
  --group-id sg-0d5cb081a6d7e8bb9 \
  --protocol tcp --port 22 --cidr YOUR_OFFICE_OR_HOME_IP/32 --region ap-south-1
```

---

## 8. Data Honesty Findings

1. **Seeded Data Locations:**
   - Seed user `student@fiwb.edu` created in `backend/app/models/database.py` lines 281-286.
   - Demo listings initialized in `opportunities` table have `agent_run_id` set to null, `"test"`, or `"seed"`.
2. **Labeling Gaps Identified & Fixed:**
   - Previously, sample opportunities were indistinguishable from live-crawled opportunities in the UI.
   - **Fix Applied:** Added a prominent amber `Sample Data` badge for seeded records and green `Live Scouted` badge for agent-crawled listings.
3. **Anti-Hallucination Guard in CV Generator:**
   - `backend/app/services/cv_generator.py` line 128 enforces:
     > `"CRITICAL RULES: 1. ONLY use information from the student's actual data below — NEVER fabricate or hallucinate any detail."`
   - Temperature is locked to `0.3`.
   - **Post-Generation Check:** None exists in code; enforcement is purely prompt-based.
4. **Real vs Placeholder Student Memory:**
   - When a student account has real uploaded documents and vivas, Supermemory provides authentic grounding chunks.
   - For fresh demo accounts (`student@fiwb.edu`) without documents, `career_agent.py` lines 48-51 falls back to baseline defaults (`'Python, programming'`, `'software development'`, `'various academic projects'`).

---

## 9. Minimal Fixes Applied (Part 5)

| File Modified | Summary of Additive Changes | Validation Result |
|---|---|---|
| `backend/app/routers/career.py` | Added in-memory per-user rate limiters (`AGENT_RATE_LIMIT_SECONDS=30`, `CV_RATE_LIMIT_SECONDS=15`) returning HTTP 429 when spammed. Added `agent_run_id` in `list_opportunities` output. | **PASS**: Unit test confirmed immediate second call triggers HTTP 429 with retry delay. |
| `backend/app/services/career_agent.py` | Added search fallback: when live SerpAPI returns 0 URLs (quota depleted or network issue), preserves and returns existing database opportunities with an informative fallback notice. | **PASS**: Local ReAct loop exits cleanly without crashing when 0 search results returned. |
| `frontend/components/CareerDashboard.tsx` | Added visual `Sample Data` (amber) vs `Live Scouted` (green) badges based on `agent_run_id`. | **PASS**: `npm run build` compiled cleanly (0 errors, 20 routes generated). |

---

## 10. Verified Measured Metrics

Only metrics actually measured in this audit are listed:
- **CV Generation Latency:** **6,280.9 ms** (6.28 seconds via live `POST /career/cv/generate`).
- **PDF Compilation & Download Latency:** **19.2 ms** (via live `GET /career/cv/2/pdf`).
- **ReportLab PDF Payload Size:** **3,075 bytes**.
- **Backend Health Check Latency:** **100.1 ms** (`GET /health` from client).
- **Skill Gap Computation Latency:** **19.8 ms** (`GET /career/skill-gap/1`).
- **Active Bedrock Foundation Models in ap-south-1:** **84 models**.
- **Opportunities Retrieved per Seeded Query:** **10 opportunities**.

---

## 11. Open Risks & Fastest Mitigations

| Risk | Likelihood | Impact | Fastest Single Mitigation |
|---|---|---|---|
| **Dynamic Public IP Change on Reboot** | Medium | High (Breaks demo URL) | Allocate an AWS Elastic IP (EIP) and associate it with instance `i-0b5d8ade652751d43` via AWS Console or CLI (`aws ec2 allocate-address && aws ec2 associate-address`). |
| **SerpAPI Free Quota Exhaustion (100 searches)** | Medium | Medium (Agent returns no new jobs) | The search fallback implemented in Part 5 preserves existing listings. Pre-seed 15 diverse opportunities in `fiwb.db` so the UI is always populated. |
| **Port 22 Open to 0.0.0.0/0** | Low | Medium (Unauthorized SSH brute-force) | Execute unexecuted remediation command #3 to restrict port 22 to the administrator's specific CIDR IP. |
| **OpenAI API Key Quota Exhaustion** | Low | Critical (Breaks chat & CV generation) | Maintain prepaid balance on the OpenAI API billing dashboard. |

---

## 12. Items Marked NOT VERIFIED

1. **Free Tier / Promotional Credit Billing Coverage:**
   - **Reason:** `boto3 ce.get_cost_and_usage` returned `AccessDeniedException: User not enabled for cost explorer access`. Cannot confirm whether the AWS account has active hackathon promotional credits or will incur on-demand charges for `t3.small` (~$15/month).

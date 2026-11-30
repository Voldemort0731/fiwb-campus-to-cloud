# FIWB — Full Codebase Context File
> **READ THIS FIRST** — Any agent/model taking over this project must read this file before making any changes. It contains the full architecture, current state, and the hackathon goal.

---

## 🎯 Project Mission (Hackathon: Campus to Cloud — AWS)

**FiWbAI** is being pivoted to solve **youth employability in India**. The core idea:
> Give every college student a personalized AI career co-pilot that grows with them across their entire college life — learning who they are, what they know, what they want — and autonomously finding, evaluating, and preparing them for jobs, internships, and upskilling opportunities.

The three pillars:
1. **Personalized Education** — AI tutor grounded in the student's own documents and learning history
2. **Career Intelligence Agent** — autonomous web-crawling agent that finds jobs/internships/courses matched to the student's profile
3. **CV Generator** — AI that builds a custom, role-specific CV using the student's real history + inspiration from past successful alumni CVs

---

## 🗂 Project Structure

```
anthropic-hack-deployment/
├── backend/                        ← FastAPI (Python 3.12)
│   ├── app/
│   │   ├── main.py                 ← FastAPI app entry, CORS, router registration
│   │   ├── api_logger.py           ← Logs all Supermemory API calls to api_logs.json
│   │   ├── intelligence/
│   │   │   ├── ms_client.py        ← SupermemoryClient (V5 API wrapper)
│   │   │   ├── retrieval.py        ← RetrievalOrchestrator (hybrid search + local grounding)
│   │   │   └── prompt_architect.py ← PromptArchitect (builds LLM messages from context chunks)
│   │   ├── models/
│   │   │   └── database.py         ← SQLAlchemy async models (SQLite locally, Postgres on prod)
│   │   ├── routers/
│   │   │   ├── auth.py             ← Google OAuth2 login/logout, token exchange
│   │   │   ├── chat.py             ← Chat threads, messages, streaming SSE, Viva assessments
│   │   │   ├── integrations.py     ← Google Classroom, Google Drive sync, Gmail sync, Moodle
│   │   │   ├── profile.py          ← Digital Twin, materials, courses, mastery graph, PDF proxy
│   │   │   ├── mindmap.py          ← AI mind map generation and editing
│   │   │   └── professor.py        ← Professor dashboard, analytics, viva result reports
│   │   ├── services/
│   │   │   ├── drive_sync.py       ← Google Drive file ingestion → Supermemory
│   │   │   ├── google_auth.py      ← Google credential helpers (build, refresh)
│   │   │   ├── mindmap_service.py  ← Mind map generation logic
│   │   │   └── openai_service.py   ← OpenAI/LiteLLM client, triage, contextualize, stream
│   │   └── utils/
│   │       ├── auth.py             ← JWT token creation/validation
│   │       ├── dependencies.py     ← FastAPI dependency: get_current_user
│   │       ├── locks.py            ← Global async lock for Drive API rate limiting
│   │       └── viva_evaluator.py   ← Scores Viva sessions, writes VivaResult to DB
│   ├── venv_312/                   ← Python 3.12 virtualenv (USE THIS, not system python)
│   ├── fiwb.db                     ← Local SQLite database
│   ├── requirements.txt
│   └── .env                        ← All secrets (see below)
│
├── frontend/                       ← Next.js 16.2 (React 19, TypeScript, Tailwind v4)
│   ├── app/                        ← Next.js App Router pages
│   ├── components/                 ← UI components (DocumentViewer, ChatUI, etc.)
│   ├── node_modules/
│   └── .env.local                  ← NEXT_PUBLIC_API_URL=http://localhost:8002
│
├── .env                            ← Root env (mirrors backend/.env)
├── CODEBASE_CONTEXT.md             ← THIS FILE
├── HACKATHON_PLAN.md               ← Detailed feature plan for hackathon additions
├── run_locally.bat                 ← Windows: starts both servers (use this for quick start)
└── DEPLOYMENT.md
```

---

## 🌐 Live AWS Cloud Deployment (Production URL)

- **Production Frontend:** **http://13.233.208.165**
- **Career Dashboard:** **http://13.233.208.165/career**
- **Production API & Health:** **http://13.233.208.165/health**
- **Swagger API Docs:** **http://13.233.208.165/docs**
- **AWS Region:** `ap-south-1` (Mumbai)
- **AWS Account:** `911615336089`
- **S3 Bucket:** `fiwb-cvs-911615336089`
- **Lambda Function:** `arn:aws:lambda:ap-south-1:911615336089:function:fiwb-career-tools`
- **ECR Repository:** `911615336089.dkr.ecr.ap-south-1.amazonaws.com/fiwb-backend`
- **EC2 Instance:** `i-0b5d8ade652751d43` (`t3.small`, Ubuntu 24.04, PM2 supervised)

---

## ⚙️ How to Run Locally

**Backend** (FastAPI, port 8002):
```powershell
Set-Location "d:\FIWB DEMO\anthropic-hack-deployment\backend"
.\venv_312\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8002 --reload
```

**Frontend** (Next.js, port 3000):
```powershell
Set-Location "d:\FIWB DEMO\anthropic-hack-deployment\frontend"
npm run dev
```

> ⚠️ Always use `BypassSandbox: true` when starting servers so the browser can reach them.

**URLs:**
- App: http://localhost:3000
- API: http://localhost:8002
- Swagger: http://localhost:8002/docs
- Health: http://localhost:8002/health

---

## 🗄️ Database Models (SQLite / Postgres)

| Model | Purpose |
|-------|---------|
| `User` | Student/professor account; Google OAuth tokens; usage stats; role |
| `ChatThread` | Conversation threads; supports `general` and `viva` types; folder organization |
| `ChatMessage` | Individual messages; supports attachments, images, citations |
| `Course` | Academic courses (from Google Classroom, Moodle, or manual) |
| `Material` | Documents, files, assignments, announcements; linked to Supermemory via `indexed_in_memsapien` |
| `Enrollment` | Many-to-many: students ↔ courses |
| `MindMap` | AI-generated mind maps per document; has undo history stack |
| `VivaAssessment` | AI oral exam config (created by professor or student) |
| `VivaResult` | Scored outcome of a Viva session |
| `PerformanceMetric` | Per-concept mastery scores over time |
| `EngagementHit` | Tracks which material chunks are retrieved (engagement analytics) |

---

## 🧠 Memory Architecture (Supermemory V5)

**Key principle: Every user has their own isolated namespace.**
- Namespace = sanitized email: `student@college.edu` → `student_college_edu`
- All documents, notes, chat memories stored in this namespace
- AI search is scoped 100% to the student's own namespace (no data leakage)

**What goes into Supermemory:**
- Google Drive files (PDF, Docs, Slides, Sheets) — uploaded as binary or text chunks
- Google Classroom materials and announcements
- Chat interactions and summaries
- Student profile data (learning style, strengths, interests)

**Key client:** `backend/app/intelligence/ms_client.py` → `SupermemoryClient`
- `add_document()` — push text content
- `upload_file()` — push raw binary (PDF, DOCX etc.)
- `search()` — hybrid semantic search within namespace
- `get_profile()` — retrieve synthesized student profile

---

## 🤖 AI Pipeline (Chat Flow)

```
User message
    ↓
chat.py /chat/send
    ↓
RetrievalOrchestrator.retrieve_context()
    → Supermemory hybrid search (user namespace)
    → Local DB dual-grounding (keyword match on materials)
    ↓
PromptArchitect.build_messages()
    → Assembles system prompt with:
       - Academic Vault (retrieved doc chunks)
       - Student Digital Twin (profile + memories)
       - Mastery data (concept scores)
    ↓
openai_service.stream_llm_response()
    → LiteLLM → OpenAI GPT-4o (or Gemini via GEMINI_API_KEY)
    → SSE streaming back to frontend
    ↓
Citation parsing + save to DB
```

**Three chat modes:**
1. `general_chat` — warm companion mode (greetings, general questions)
2. `academic_question` — Socratic tutor with citations
3. `viva` — strict oral exam evaluator (no scaffolding, Socratic probing)

---

## 🔑 Environment Variables (.env)

| Variable | Purpose |
|----------|---------|
| `SUPERMEMORY_API_KEY` | Supermemory V5 API key |
| `SUPERMEMORY_URL` | Supermemory base URL |
| `OPENAI_API_KEY` | OpenAI API key (GPT-4o) |
| `GEMINI_API_KEY` | Gemini API key (alternative LLM) |
| `SERPAPI_KEY` | SerpAPI key for live career web searches |
| `LLM_PROVIDER` | `openai` or `gemini` |
| `GOOGLE_CLIENT_ID` | Google OAuth client ID |
| `GOOGLE_CLIENT_SECRET` | Google OAuth client secret |
| `GOOGLE_PICKER_API_KEY` | Google Drive file picker |
| `DATABASE_URL` | `sqlite+aiosqlite:///./fiwb.db` (local) |
| `BACKEND_URL` | `http://localhost:8002` |
| `FRONTEND_URL` | `http://localhost:3000` |
| `USE_BEDROCK_AGENT` | `false` locally, `true` in AWS |
| `AWS_REGION` | e.g. `ap-south-1` |
| `BEDROCK_AGENT_ID` | Set when deploying Bedrock Agent |
| `BEDROCK_AGENT_ALIAS_ID` | Bedrock Agent alias |

---

## 🧩 Key Existing Features

1. **Google OAuth Login** — students/professors sign in with Google
2. **Google Classroom Sync** — pulls courses, assignments, materials
3. **Google Drive Sync** — file picker → uploads to Supermemory + local DB
4. **Socratic AI Chat** — RAG-powered tutor with citations and bridge questions
5. **Viva Assessments** — professor-set or self-created oral exams; AI evaluates and scores
6. **Digital Twin Profile** — Supermemory-synthesized student personality/learning profile
7. **Mastery Graph** — React Flow knowledge graph showing concept mastery over time
8. **Mind Maps** — AI-generated interactive mind maps from any document
9. **Professor Dashboard** — analytics, student performance, viva results
10. **PDF Proxy** — secure signed-token streaming of Drive files to the in-app viewer
11. **Career Intelligence & Co-Pilot** — `/career` page:
    - Background autonomous career agent (ReAct loop in `career_agent.py` or AWS Bedrock)
    - Live web search via SerpAPI across Internshala, Unstop, LinkedIn, Coursera
    - Opportunity scoring & skill-gap analyzer (`score_opportunity.py`)
    - Role-tailored CV Generator using student real memory + alumni inspiration (`cv_generator.py`)
    - ReportLab PDF export of custom CVs (`/career/cv/{id}/pdf`)

---

## 🚀 Hackathon Architecture & New Modules (BUILT & LIVE)

1. **Database Tables Added (`backend/app/models/database.py`)**:
   - `Opportunity`: Stores fetched jobs/internships/courses/hackathons with matched/missing skills and fit score.
   - `GeneratedCV`: Stores student's generated CVs with versioning and target company/role.
   - `AlumniCV`: Ingests anonymized successful alumni CVs indexed into Supermemory namespace `alumni_<domain>`.

2. **Backend Services & Lambdas**:
   - `backend/app/lambdas/`: 5 modular tools (`search_memory.py`, `web_search.py`, `fetch_extract.py`, `score_opportunity.py`, `store_results.py`).
   - `backend/app/services/career_agent.py`: Autonomous agent orchestrating student profile extraction, search query generation, web search, extraction, scoring, and DB persistence.
   - `backend/app/services/cv_generator.py`: Tailors CVs to specific job descriptions with PAR format and ReportLab PDF compilation.
   - `backend/app/routers/career.py`: Registered in `main.py` at `/career`.

3. **Frontend Dashboard (`frontend/app/career/`)**:
   - `frontend/app/career/layout.tsx`: Sidebar wrapper layout matching `/dashboard/layout.tsx`.
   - `frontend/app/career/page.tsx`: 2-tab interface (Opportunities & CV Builder) styled with warm Claude aesthetic (`var(--bg-primary)`, `var(--text-primary)`, `glass`, `btn-primary`, terracotta `#D97706` / `#B45309`). Supports cross-tab CV tailoring from any opportunity card.
   - `frontend/components/sidebar/Sidebar.tsx`: Added "Career & Jobs" (`/career`) to standard navigation items.
   - `frontend/app/dashboard/progress/page.tsx`: Added "Employability & Career Scout" AI-matched banner card with direct 1-click navigation to `/career`.
   - `frontend/components/CareerDashboard.tsx`: Grid with fit score progress bars, skill chips, expandable gap breakdown, "Tailor CV for this Role" primary action, and "Learn Skills in Chat" tutoring button.
   - `frontend/components/CVBuilder.tsx`: Accepts prefilled opportunity data (role, company, JD, opp ID), displays active tailoring banner, and connects generated CV directly to the opportunity record.

4. **Chat & Career Intelligence Bridge**:
   - `backend/app/routers/chat.py` automatically injects the student's scouted `Opportunity` records and skill gap roadmaps into the prompt pipeline.
   - `backend/app/intelligence/prompt_architect.py` structures this into `# [CAREER & EMPLOYABILITY INTELLIGENCE (SCOUTED OPPORTUNITIES)]` and directs the Socratic AI to tutor the student on their exact missing skills (e.g. Docker, AWS, React, etc.) so they can qualify for target roles.

4. **AWS Infrastructure Artifacts (`infrastructure/aws/`)**:
   - `bedrock_agent_config.json` & `bedrock_api_schema.json`: Bedrock Agent Claude 3.5 Sonnet setup.
   - `ecs_task_definition.json`: Fargate deployment definition.
   - `amplify.yml`: Amplify build pipeline for Next.js.
   - `deploy.sh` & `README_AWS_DEPLOY.md`: Automated AWS deployment scripts.

---

## 📦 Tech Stack Summary

| Layer | Tech |
|-------|------|
| Frontend | Next.js 16.2, React 19, TypeScript, Tailwind v4, Zustand, Recharts, XyFlow |
| Backend | FastAPI, Python 3.12, SQLAlchemy async, Uvicorn |
| Database | SQLite (local) / PostgreSQL (production) |
| Memory | Supermemory V5 (per-user namespace, hybrid search) |
| LLM | OpenAI GPT-4o via LiteLLM (Gemini as fallback) |
| Auth | Google OAuth2 + JWT |
| File Storage | Google Drive (proxied) + raw bytes in SQLite |
| Streaming | Server-Sent Events (SSE) for chat |

---

## ⚠️ Important Notes for Any Agent Taking Over

1. **Never use `&&` in PowerShell** — use `;` or separate commands
2. **Always run servers with `BypassSandbox: true`** — otherwise browser can't reach them
3. **The venv is at `backend/venv_312/`** — always use `.\venv_312\Scripts\python.exe`
4. **Don't touch existing routes** — only add new ones for hackathon features
5. **Supermemory namespace = sanitized email** — never hardcode container tags
6. **LiteLLM is used** — not direct OpenAI SDK calls (see `openai_service.py`)
7. **SSE streaming** — chat responses use Server-Sent Events, not WebSockets
8. **SQLite in dev** — `fiwb.db` is at `backend/fiwb.db`; wipe and restart to reset schema

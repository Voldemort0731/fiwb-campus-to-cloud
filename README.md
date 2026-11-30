# FiWbAI — Personalized Learning & Autonomous Career Co-Pilot

> **Techfest "Campus to Cloud" Hackathon Submission**
> Live Demo: [http://13.233.208.165](http://13.233.208.165)

---

## 📌 Project Purpose

India graduates over 1.5 million engineers each year, yet industry employability surveys consistently report that over 75% lack industry-demanded competencies. Most career counseling is retrospective, generic, and disconnected from coursework.

**FiWbAI** bridges classroom academics and cloud-scale employability. It pairs continuous academic Socratic tutoring with an **Autonomous Career Intelligence Agent** that:
1. Grounding in the student's longitudinal 4-year learning memory (course notes, assignment vivas, demonstrated mastery).
2. Autonomously scouts the internet for live Indian internships, entry-level jobs, hackathons, and certified upskilling courses.
3. Performs automated **Skill Gap Analysis** comparing job requirements against demonstrated skills.
4. Generates **Role-Specific, Alumni-Inspired CVs** in Markdown and ATS-formatted PDF using verified student data.
5. Directly connects skill gap findings back to the Socratic AI Chat for targeted technical upskilling.

---

## 🏛️ System Architecture

```mermaid
flowchart TD
    subgraph Client["Student & Judge Client"]
        Browser["Next.js 16 Web App\n(Port 3000 / Reverse Proxied)"]
    end

    subgraph AWS["AWS Cloud Infrastructure (ap-south-1)"]
        subgraph EC2["Amazon EC2 (Ubuntu 24.04 LTS)"]
            Nginx["Nginx Reverse Proxy\n(Port 80)"]
            PM2["PM2 Process Manager"]
            NextApp["Next.js SSR & React 19 Frontend\n(Port 3000)"]
            FastAPI["FastAPI Backend Service\n(Port 8002)"]
            SQLite[("SQLite Local DB\n(fiwb.db on EBS)")]
        end

        subgraph ProvisionedAWS["Provisioned AWS Cloud Services"]
            LambdaFn["AWS Lambda\n(fiwb-career-tools)"]
            S3Bucket["Amazon S3\n(CV PDFs & Alumni Resumes)"]
            ECR["Amazon ECR Registry"]
            Bedrock["Amazon Bedrock (ap-south-1)"]
        end
    end

    subgraph External["External Cloud Intelligence"]
        Supermemory["Supermemory V5 API\n(Hybrid Vector Memory)"]
        SerpAPI["SerpAPI Engine\n(Live Indian Job Search)"]
        LLM["LiteLLM / OpenAI API\n(GPT-4o & GPT-4o-mini)"]
    end

    Browser -->|HTTP Port 80| Nginx
    Nginx -->|/ & /career| NextApp
    Nginx -->|/auth, /chat, /career/api| FastAPI
    PM2 --> NextApp
    PM2 --> FastAPI
    FastAPI --> SQLite

    FastAPI -->|Student Profile Retrieval| Supermemory
    FastAPI -->|Live Opportunity Crawl| SerpAPI
    FastAPI -->|Inference & Scoring| LLM
```

---

## ⚖️ Hackathon Scope & Pre-Existing Work Disclosure

In accordance with hackathon rules and engineering honesty:
- **Pre-Existing Platform (from earlier hackathon / MVP work):** The foundational Socratic study tutor, Viva Voce assessment engine, course document viewer, Mind Map visualizer, and Google Drive ingestion pipeline were developed in earlier iterations.
- **New Modules Built Specifically for Campus to Cloud Hackathon:**
  1. **Autonomous Career Intelligence Agent (`career_agent.py`):** Multi-stage ReAct loop executing profile synthesis, live search query generation, web extraction, and student fit scoring.
  2. **Skill Gap Analyzer (`/career/skill-gap/{id}`):** Algorithmic diff between JD requirements and student memory chunks.
  3. **Role-Specific CV Architect (`cv_generator.py`):** Prompt-guarded CV synthesis using student memory and alumni CV patterns, exported via ReportLab to PDF.
  4. **Chat-to-Career Intelligence Bridge (`chat.py` & `prompt_architect.py`):** Injects live opportunities and skill gaps into the Socratic chat pipeline for interactive coaching.
  5. **AWS Deployment:** Amazon EC2 instance provisioning, Nginx dual reverse-proxy configuration, systemd/PM2 supervision, and AWS Lambda/S3 infrastructure setup.

---

## ☁️ Verified AWS Services & Usage

| AWS Service | Deployment Role | Why It Is Used |
|-------------|-----------------|----------------|
| **Amazon EC2** (`ap-south-1`) | Live Web & API Host (`t3.small`) | Runs Next.js SSR and FastAPI under Nginx on standard port 80 to avoid campus firewall port blocks. Supervised by PM2 with systemd persistence across reboots. |
| **AWS Lambda** | Modular Tool Packaging (`fiwb-career-tools`) | Deployed serverless package containing memory search, web search, HTML parsing, and scoring logic. |
| **Amazon S3** | Object Storage (`fiwb-cvs-...`) | Provisioned bucket for persistent CV PDF storage and anonymized alumni resumes. |
| **Amazon Bedrock** | Foundation Models (`ap-south-1`) | Cloud LLM foundation endpoint in the Mumbai region for high-security student data processing. |
| **Amazon ECR** | Container Registry (`fiwb-backend`) | Container registry for Dockerized backend microservices. |

---

## 🛠️ Environment Variables Reference (Names Only)

The application requires the following environment variables. **No secret values are stored in documentation.**

### Backend (`backend/.env`)
- `DATABASE_URL` — Database connection string (e.g. SQLite or Postgres)
- `OPENAI_API_KEY` — API key for OpenAI / LiteLLM provider
- `LLM_PROVIDER` — Active LLM provider (`openai` or `bedrock`)
- `USE_BEDROCK_AGENT` — Toggle for Bedrock agent delegation (`true`/`false`)
- `AWS_ACCESS_KEY_ID` — AWS IAM access key ID
- `AWS_SECRET_ACCESS_KEY` — AWS IAM secret access key
- `AWS_REGION` — Target AWS region (e.g. `ap-south-1`)
- `SERPAPI_KEY` — API key for Google search scraping
- `SUPERMEMORY_URL` — Supermemory V5 API base URL
- `SUPERMEMORY_API_KEY` — Authentication key for Supermemory
- `JWT_SECRET` — Symmetric secret for session tokens
- `CAREER_AGENT_RATE_LIMIT_SEC` — Rate limit window for agent runs
- `CV_GENERATE_RATE_LIMIT_SEC` — Rate limit window for CV creation

### Frontend (`frontend/.env.local`)
- `NEXT_PUBLIC_API_URL` — Base HTTP URL of the backend API

---

## 💻 Local Development Setup

### 1. Prerequisites
- Python 3.12+
- Node.js 18+ and npm
- Git

### 2. Backend Setup
```bash
cd backend
python -m venv venv_312
# Windows:
.\venv_312\Scripts\activate
# Linux/macOS:
source venv_312/bin/activate

pip install -r requirements.txt
cp .env.example .env  # fill in variable values
python -m uvicorn app.main:app --host 127.0.0.1 --port 8002 --reload
```

### 3. Frontend Setup
```bash
cd frontend
npm install
cp .env.example .env.local  # NEXT_PUBLIC_API_URL=http://localhost:8002
npm run dev
```

Visit `http://localhost:3000` to test locally.

---

## ⚠️ Known Limitations & Sample Data Disclosure

1. **Sample Data Disclosure:** Opportunities labeled with `Sample Data` in the UI are pre-populated records used to ensure instantaneous evaluation without consuming third-party search quotas during live judging. Live agent runs query live Indian listings via SerpAPI.
2. **Dynamic Public IP:** The EC2 instance currently uses a standard public IP (`13.233.208.165`). An Elastic IP (EIP) is recommended for long-term production.
3. **In-Memory Rate Limiting:** Rate limiting on agent runs and CV generations is enforced in-memory per worker process.

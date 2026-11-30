# Public Build Summary — FiWbAI

> **Hackathon: Techfest Campus to Cloud (AWS-Sponsored)**  
> This document details the production runtime architecture, separating verified live-path services from provisioned supporting infrastructure.

---

## 1. AWS Services in the Live Request Path

| AWS Service | Region | Status | Function in Live Runtime |
|-------------|--------|--------|--------------------------|
| **Amazon EC2** | `ap-south-1` (Mumbai) | **Live & Active** | Hosts Next.js frontend (port 3000) and FastAPI backend (port 8002) supervised by PM2 with systemd boot persistence, reverse-proxied via Nginx on standard port 80. |
| **Amazon EBS** | `ap-south-1` (Mumbai) | **Live & Active** | High-performance SSD volume hosting the OS, PM2 configuration, and application SQLite database file (`fiwb.db`), ensuring data survives server reboots. |
| **AWS IAM** | Global | **Live & Active** | Least-privilege IAM credentials for programmatic access to AWS resource endpoints. |

---

## 2. AWS Services Provisioned (Supporting Infrastructure)

| AWS Service | Region | Status | Notes |
|-------------|--------|--------|-------|
| **AWS Lambda** | `ap-south-1` | **Provisioned** | Packaged standalone serverless function containing the modular career tools (`search_memory`, `web_search`, `fetch_extract`, `score_opportunity`). In the live server path, these modules are currently executed as asynchronous in-process Python workers on EC2. |
| **Amazon S3** | `ap-south-1` | **Provisioned** | Provisioned AES-256 encrypted object store. In the current build, CV PDFs are compiled dynamically via ReportLab and streamed directly to clients. |
| **Amazon Bedrock** | `ap-south-1` | **Provisioned / Accessible** | Account has access to Mumbai region foundation models. The agent ReAct loop includes a toggle (`USE_BEDROCK_AGENT`) to switch from local ReAct execution to Bedrock invocation. |
| **Amazon ECR** | `ap-south-1` | **Provisioned** | Container registry initialized for containerized ECS/Fargate deployment definitions. |

---

## 3. Non-AWS Components Disclosure

To ensure complete transparency regarding third-party external services:

- **Supermemory V5 API:** Cloud vector memory service used for student profile semantic search and long-term memory retrieval.
- **SerpAPI:** Web search scraping provider used by the Career Agent to query live Indian internship listings from Internshala, Unstop, and LinkedIn.
- **OpenAI / LiteLLM:** LLM inference provider for query generation, JD parsing, fit score calculation, and Socratic chat streaming.
- **Local SQLite (`aiosqlite`):** File-backed database on EBS volume storing users, opportunities, and CV records.

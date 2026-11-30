# 🎯 HACKATHON PLAN — FiWbAI Career Intelligence System
## "Making Young India Employable"
> Campus to Cloud Hackathon — AWS  
> Status: **PLANNING PHASE** — Do not build until plan is approved

---

## The Big Idea

> Every college student in India has a personalized AI career co-pilot that grows with them across **4 years of college**. It knows what they've studied, what they're good at, what they want to do — and autonomously finds, evaluates, and prepares them for every opportunity that fits their unique profile.

**Three modules. One unified career layer built on top of the existing FiWbAI memory architecture.**

---

## What We're Building on Top of

FiWbAI already has:
- ✅ **Per-student Supermemory namespace** — 4 years of docs, notes, assignments
- ✅ **Digital Twin profile** — synthesized personality, learning style, strengths
- ✅ **Mastery graph** — concept-level competency scores
- ✅ **Google Drive sync** — all study materials already indexed
- ✅ **LLM pipeline** — streaming GPT-4o with RAG

**We're adding a career layer that reads from all of this.**

---

## Module 1 — Career Intelligence Agent (The Crawler)

### What it does
An autonomous background agent that periodically crawls the web for opportunities — jobs, internships, online courses, hackathons, scholarships — and stores them, tagged to student interests.

### How it works

```
Trigger (manual or scheduled)
    ↓
Read student profile from Supermemory
    → interests, skills, courses taken, career goals
    ↓
Generate targeted search queries via LLM
    → "Python internship Bangalore 2024 for CSE students"
    → "Machine Learning online course for beginners"
    → "AWS hackathon India 2024"
    ↓
Web crawl (via search APIs or scraping)
    → LinkedIn Jobs, Internshala, Unstop, Coursera, Udemy
    → Naukri, AngelList, Glassdoor, government job portals
    ↓
Parse and extract structured opportunity data
    → title, company, role type, skills required, deadline, link
    ↓
Score & rank by student fit (LLM or vector similarity)
    ↓
Store in DB + push summary to Supermemory namespace
    ↓
Notify student via dashboard
```

### Data Model (new table: `Opportunity`)
```python
class Opportunity(Base):
    __tablename__ = "opportunities"
    id: int (PK)
    user_id: int (FK → users)
    title: str
    company: str
    type: str  # "job", "internship", "course", "hackathon", "scholarship"
    source_url: str
    description: str
    skills_required: str  # JSON list
    location: str
    deadline: datetime (nullable)
    stipend_or_salary: str (nullable)
    relevance_score: float  # 0-1, how well it fits this student
    skill_gap_summary: str  # What skills the student is missing
    is_saved: bool
    is_applied: bool
    fetched_at: datetime
```

### API Endpoints (new: `backend/app/routers/career.py`)
```
POST /career/agent/run          → trigger agent manually for current user
GET  /career/opportunities      → list all fetched opportunities (paginated, filterable)
POST /career/opportunities/{id}/save    → save/unsave
POST /career/opportunities/{id}/apply   → mark as applied
GET  /career/skill-gap/{opportunity_id} → get detailed skill gap analysis for one opportunity
```

### Web Crawling Strategy
- **Phase 1 (Hackathon MVP):** Use SerpAPI / Google Custom Search JSON API + LLM to extract structured data
- **Phase 2:** Direct scraping with Playwright/httpx for Internshala, Unstop, LinkedIn
- **Data sources priority:** Internshala (internships) → Unstop (hackathons) → Coursera/Udemy (courses) → LinkedIn (jobs)

---

## Module 2 — Skill Gap Analyzer & Opportunity Recommender

### What it does
For any opportunity the student looks at, the agent cross-references the **job requirements** against the student's **Supermemory knowledge base** and **mastery scores** to produce:
1. What skills/knowledge the student already has ✅
2. What skills are missing ❌
3. A concrete upskilling roadmap 📚

### How it works
```
Student views Opportunity
    ↓
Extract required skills from opportunity description (LLM)
    ↓
Search student's Supermemory namespace for each skill
    → "Does this student know React?" → search their docs/notes
    → Check mastery scores (PerformanceMetric table)
    ↓
LLM compares: skills_required vs skills_found
    ↓
Output:
    - matched_skills: ["Python", "SQL", "Data Analysis"]
    - missing_skills: ["Tableau", "PowerBI", "Spark"]
    - gap_score: 0.6 (60% ready)
    - recommended_courses: [
        { title: "Tableau for Beginners", url: "...", platform: "Coursera", hours: 8 },
        { title: "PySpark Fundamentals", url: "...", platform: "Udemy", hours: 12 }
      ]
    - estimated_readiness_time: "3 weeks"
```

### API Endpoints
```
GET  /career/skill-gap/{opportunity_id}     → full skill gap report
GET  /career/readiness-score/{opportunity_id} → 0-100 readiness percentage
POST /career/recommend-courses              → get course recommendations for a skill gap
```

---

## Module 3 — Smart CV Generator

### What it does
Generates a **role-specific, accurate, tailored CV** for the student by:
1. Reading everything from the student's Supermemory (projects, courses, skills, achievements)
2. Analyzing the job description to know what to emphasize
3. Learning from past alumni CVs of people who got similar roles *(the killer feature)*

### The Alumni CV System (Key Differentiator)
```
Institution uploads anonymized alumni CVs → stored in Supermemory
    under a shared "alumni" namespace (not student-specific)
    tagged by: role, company, year, outcome (got the job or not)

When student generates CV for "Data Analyst at Swiggy":
    → Search alumni namespace: "Data Analyst CVs that got hired"
    → Extract: what sections/skills/projects they emphasized
    → Use as "inspiration template" for structure and emphasis
    → Fill in with this student's actual real data
    → Never fabricate — only use verified student data from memory
```

### CV Generation Pipeline
```
Student selects: Job Description + Role
    ↓
Step 1: Extract JD requirements (LLM)
    → key skills, years of experience, keywords to include
    ↓
Step 2: Search alumni namespace (Supermemory)
    → "Show me CVs of people who got Data Analyst roles"
    → Extract structural patterns: what sections they had, what they emphasized
    ↓
Step 3: Search student namespace (Supermemory)
    → "What projects has this student done?"
    → "What courses? What achievements? What skills demonstrated?"
    → Cross-reference with mastery scores and engagement history
    ↓
Step 4: LLM assembles the CV
    → Uses alumni CV structure as template
    → Fills with student's real, verified data
    → Emphasizes items that match JD keywords
    → Writes professional bullet points (PAR format: Problem-Action-Result)
    ↓
Step 5: Output as PDF (using ReportLab — already in backend)
    → Student can download and iterate
    → "Make my ML project more prominent" → regenerate section
```

### CV Data Model
```python
class AlumniCV(Base):
    __tablename__ = "alumni_cvs"
    id: int (PK)
    institution_id: int
    role_type: str         # "data_analyst", "swe", "product_manager"
    company_tier: str      # "startup", "mid", "bigtech", "mnc"
    outcome: str           # "hired", "rejected", "unknown"
    cv_text: str           # full anonymized CV text
    indexed_in_sm: bool    # pushed to alumni namespace in Supermemory
    uploaded_at: datetime

class GeneratedCV(Base):
    __tablename__ = "generated_cvs"
    id: int (PK)
    user_id: int (FK → users)
    opportunity_id: int (FK → opportunities, nullable)
    target_role: str
    target_company: str
    jd_text: str           # the job description used
    cv_markdown: str       # generated CV in markdown
    cv_pdf_bytes: bytes    # rendered PDF
    version: int           # supports iteration
    created_at: datetime
```

### API Endpoints
```
POST /career/cv/generate        → generate CV for a role (body: jd_text, target_role, opportunity_id?)
GET  /career/cv/{cv_id}         → get a generated CV
GET  /career/cv/{cv_id}/pdf     → download as PDF
POST /career/cv/{cv_id}/refine  → refine a section ("make my project section stronger")
GET  /career/cv/history         → all CVs generated by student
POST /career/alumni/upload      → (admin) upload anonymized alumni CV
```

---

## Frontend — Career Dashboard Page

### New route: `/career`

**Layout (3-panel dashboard):**

```
┌─────────────────────────────────────────────────────────┐
│  🎯 Career Intelligence Dashboard                        │
│  "Based on your profile: ML Engineer, Product Manager"   │
├──────────────┬──────────────┬────────────────────────────┤
│              │              │                             │
│  🔍 Find     │  📊 Skill    │  📄 CV Builder              │
│  Opportunities│  Gap Report  │                             │
│              │              │  Target Role: [__________]  │
│  [Filter by  │  Readiness:  │  Paste JD:   [__________]  │
│   type/loc]  │  ████░░ 67%  │                             │
│              │              │  [Generate My CV]           │
│  ┌─────────┐ │  ✅ Python   │                             │
│  │Internship│ │  ✅ SQL     │  ┌────────────────────────┐ │
│  │Swiggy   │ │  ✅ Pandas  │  │ ROHAN SHARMA            │ │
│  │₹25k/mo  │ │  ❌ Spark   │  │ rohan@email.com        │ │
│  │67% fit  │ │  ❌ Tableau │  │                         │ │
│  │[Details]│ │             │  │ EXPERIENCE              │ │
│  └─────────┘ │  Recommended:│  │ • Project 1 (PAR fmt)  │ │
│              │  - PySpark  │  │ • Project 2             │ │
│  ┌─────────┐ │    (8 hrs)  │  └────────────────────────┘ │
│  │Hackathon│ │  - Tableau  │                             │
│  │Unstop   │ │    (6 hrs)  │  [Download PDF] [Refine]    │
│  │₹1L prize│ │             │                             │
│  │82% fit  │ │             │                             │
│  └─────────┘ │             │                             │
└──────────────┴──────────────┴────────────────────────────┘
```

---

## Implementation Order (Hackathon Sprint)

### Phase 1 — Foundation (2-3 hours)
- [ ] Create `Opportunity`, `GeneratedCV`, `AlumniCV` DB models
- [ ] Create `backend/app/routers/career.py` with skeleton routes
- [ ] Register router in `main.py`
- [ ] Create basic frontend `/career` page with placeholder UI

### Phase 2 — Opportunity Agent (3-4 hours)
- [ ] `career_agent.py`: profile extraction from Supermemory
- [ ] LLM-driven search query generation
- [ ] SerpAPI integration for web search
- [ ] Opportunity parsing and structured extraction
- [ ] Relevance scoring using student profile

### Phase 3 — Skill Gap (2 hours)
- [ ] Skill extraction from opportunity description
- [ ] Supermemory search for student skills
- [ ] LLM comparison and gap report generation
- [ ] Course recommendation (Coursera/Udemy search)

### Phase 4 — CV Generator (3-4 hours)
- [ ] JD keyword extraction
- [ ] Alumni namespace setup + sample CVs ingested
- [ ] Student data extraction from Supermemory
- [ ] LLM CV assembly with PAR bullet points
- [ ] ReportLab PDF rendering (already in backend!)
- [ ] Frontend CV preview component

### Phase 5 — Polish (1-2 hours)
- [ ] Connect all 3 panels in Career Dashboard UI
- [ ] Demo flow: sign in → sync Drive → go to Career → find internship → check gap → generate CV
- [ ] Ensure demo data is loaded (seed a few opportunities and alumni CVs)

---

## Demo Script (Hackathon Presentation)

1. **"Meet Priya, a 3rd year CSE student at BITS Pilani"**
   - Log in with Google
   - Her 3 years of notes and assignments are already in her memory

2. **"Let's find her an internship"**
   - Go to Career tab → Click "Find Opportunities"
   - Agent runs → shows 5-7 internships/hackathons sorted by fit
   - Click on "Data Science Intern @ Swiggy" → 72% match

3. **"What does she need to learn?"**
   - Skill Gap tab → shows she has Python ✅, Pandas ✅, missing Spark ❌, Tableau ❌
   - Shows recommended courses with estimated time

4. **"Let's make her CV for this role"**
   - CV Builder → paste Swiggy JD → click Generate
   - CV appears in 10-15 seconds, tailored to role
   - "Inspired by 3 alumni CVs from people who got Data Science roles"
   - Student's real projects, grades, skills — accurately filled in
   - Download PDF

5. **"And this memory grows for 4 years"**
   - Every project she does, every course she takes → goes into memory
   - Gets smarter every semester
   - Alumni CVs from past batches train it further

---

## Technical Notes

- **Web crawling:** Use SerpAPI (has free tier) or Google Custom Search API for hackathon MVP
- **Supermemory alumni namespace:** Use `alumni_<institution_id>` as the namespace for alumni CVs
- **CV generation LLM:** Use GPT-4o (already configured) with a specific CV-generation system prompt
- **PDF generation:** `ReportLab` is already installed in the backend (`_generate_pdf_bytes` exists in `profile.py`) — reuse it
- **Don't fabricate:** CV must only use data found in student's Supermemory namespace — LLM must be instructed to never hallucinate credentials
- **Rate limiting:** Opportunity agent should respect crawl limits — batch process, don't hammer APIs

---

## Files to Create

| File | Purpose |
|------|---------|
| `backend/app/routers/career.py` | New FastAPI router for all career endpoints |
| `backend/app/services/career_agent.py` | Web crawl, opportunity parsing, relevance scoring |
| `backend/app/services/cv_generator.py` | CV generation pipeline (JD analysis → alumni search → student data → LLM → PDF) |
| `frontend/app/career/page.tsx` | Career dashboard page |
| `frontend/components/CareerDashboard.tsx` | Main 3-panel layout |
| `frontend/components/OpportunityCard.tsx` | Single opportunity card UI |
| `frontend/components/SkillGapReport.tsx` | Skill gap visualization |
| `frontend/components/CVBuilder.tsx` | CV generation UI with live preview |

---

## What NOT to Change

- ❌ Don't modify existing chat/viva/integrations routers
- ❌ Don't change the Supermemory client architecture
- ❌ Don't change the existing DB models (only ADD new ones)
- ❌ Don't change authentication flow
- ❌ Don't change the streaming chat pipeline

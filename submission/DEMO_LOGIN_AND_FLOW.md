# Demo Login & Evaluation Walkthrough

> **Evaluation Base URL:** `http://13.233.208.165`  
> *Note: Nginx runs on standard port 80, accessible from any university or corporate Wi-Fi without firewall port blocking.*

---

## 🔑 1. How to Sign In

1. Open your browser and navigate to: **`http://13.233.208.165/`**
2. You will be greeted by the **Simple Login** portal.
3. Enter the test credentials:
   - **Username:** `<DEMO_STUDENT_USERNAME>` *(e.g. `student`)*
   - **Password:** `<DEMO_STUDENT_PASSWORD>` *(e.g. `123`)*
4. Click **Sign In**.
5. You will be logged in and redirected into the student workspace.

---

## 🧭 2. Step-by-Step Demo Flow

### Step A: View Scouted Opportunities & Skill Gaps
1. From the left sidebar, click on **"Career & Jobs"** (or visit `http://13.233.208.165/career`).
2. You will see the **Career & Employability Scout** dashboard:
   - Top metrics: Verified Skills, Automated Skill Gap Radar, Alumni Inspiration.
   - Filter pills: All, Internships, Jobs, Hackathons, Courses.
   - Opportunity Cards:
     - **Role Title & Company**
     - **Student Fit Match Score** (e.g. 85%, color-coded progress bar)
     - **Verified Matched Skills** (green chips, e.g. `✓ Python`, `✓ SQL`)
     - **Missing Skills** (red chips, e.g. `✗ Docker`, `✗ AWS`)
3. Click on **"View skill gap analysis"** on any card to expand the AI readiness report and roadmap.

### Step B: Run the Autonomous Career Agent (Optional)
1. In the upper right corner, click **"Run Career Agent"**.
2. A status alert will indicate the agent is scanning Indian job portals (Internshala, Unstop, LinkedIn) based on the student's profile.
3. *Note: If third-party search quota is exhausted, the agent gracefully preserves all existing opportunities and reports cached results.*

### Step C: 1-Click Role-Specific CV Tailoring
1. On any opportunity card, click the primary button: **`📄 Tailor CV for this Role`**.
2. The view switches to the **Role-Specific CV Architect** tab:
   - Notice the banner: **`✨ Tailoring for: [Role] at [Company]`**.
   - Notice the Target Role, Company, and Job Description/Requirements are automatically pre-populated!
3. Review the inputs and click **"Generate Tailored CV"** (takes ~6-8 seconds).
4. **Expected Result:**
   - A clean, ATS-compliant, single-page CV rendered in Markdown.
   - Uses PAR (Problem-Action-Result) format.
   - Grounded strictly in verified student data and inspired by alumni structure.
5. Click **"Download PDF"** to receive the formatted ReportLab PDF document.

### Step D: Socratic Upskilling via AI Chat
1. Return to the Opportunity cards on `/career` and click **`✨ Learn Skills in Chat →`** on any card.
2. The browser navigates directly to `/chat/new` with a pre-configured prompt asking the Socratic mentor to tutor you on the missing skills for that specific role.
3. **Expected Result:**
   - The AI Mentor immediately recognizes the role and target company from your Career vault.
   - Begins Socratic coaching on the missing technologies (e.g. Docker containerization, AWS IAM), giving intuitive explanations and practice challenges.

---

## ⚡ 3. Known Quirks & Notes

1. **First-Load Latency:** The initial load of the Next.js page over mobile data may take ~1-2 seconds as assets are cached.
2. **Third-Party Search Quota:** SerpAPI operates on a free trial tier (100 searches). If quota is depleted, the UI displays pre-scouted opportunities with clear `Sample Data` and `Live Scouted` badges.
3. **PDF Download on Mobile:** Some mobile browser PDF viewers require opening downloaded files from the device download manager.

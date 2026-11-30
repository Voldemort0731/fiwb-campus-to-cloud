"""
CV Generator Service
Generates role-specific, tailored CVs for students.

Pipeline:
  1. Extract JD keywords (LLM)
  2. Search alumni namespace in Supermemory for inspiration
  3. Search student namespace for real data
  4. LLM assembles CV (PAR bullet points, alumni structure)
  5. ReportLab renders PDF
"""
import os
import json
import logging
import re
from typing import Optional
import httpx

logger = logging.getLogger("uvicorn.error")

SUPERMEMORY_URL = os.getenv("SUPERMEMORY_URL", "https://api.supermemory.ai")
SUPERMEMORY_API_KEY = os.getenv("SUPERMEMORY_API_KEY", "")
OPENAI_API_KEY = os.getenv("OPENAI_API_KEY", "")
OPENAI_URL = "https://api.openai.com/v1/chat/completions"


def _sanitize_namespace(email: str) -> str:
    return re.sub(r"[^a-zA-Z0-9\-_]", "_", email) if email else "default"


async def _sm_search(namespace: str, query: str, limit: int = 5) -> list[str]:
    """Search a Supermemory namespace and return text chunks."""
    url = f"{SUPERMEMORY_URL}/ns/{namespace}/search"
    headers = {"Authorization": f"Bearer {SUPERMEMORY_API_KEY}", "Content-Type": "application/json"}
    async with httpx.AsyncClient(timeout=20) as client:
        resp = await client.post(url, json={"query": query, "limit": limit, "searchMode": "hybrid"}, headers=headers)
        if resp.status_code != 200:
            return []
        data = resp.json()
        chunks = []
        for item in data.get("results", []):
            if "chunks" in item:
                for c in item["chunks"][:2]:
                    if c.get("content"):
                        chunks.append(c["content"])
            elif item.get("memory") or item.get("content"):
                chunks.append(item.get("memory") or item.get("content", ""))
        return chunks[:limit]


async def extract_jd_requirements(jd_text: str) -> dict:
    """Extract structured requirements from a job description."""
    prompt = f"""Extract key requirements from this job description:

{jd_text[:3000]}

Return ONLY JSON:
{{
  "role_title": "exact role name",
  "company": "company name if mentioned",
  "required_skills": ["skill1", "skill2"],
  "preferred_skills": ["skill3"],
  "keywords": ["important words to include in CV"],
  "experience_level": "fresher|0-1 years|1-3 years",
  "key_responsibilities": ["responsibility1", "responsibility2"]
}}"""
    headers = {"Authorization": f"Bearer {OPENAI_API_KEY}", "Content-Type": "application/json"}
    payload = {"model": "gpt-4o-mini", "messages": [{"role": "user", "content": prompt}], "response_format": {"type": "json_object"}, "max_tokens": 400}
    async with httpx.AsyncClient(timeout=20) as client:
        resp = await client.post(OPENAI_URL, json=payload, headers=headers)
        if resp.status_code == 200:
            try:
                return json.loads(resp.json()["choices"][0]["message"]["content"])
            except Exception:
                pass
    return {"role_title": "Software Developer", "required_skills": [], "keywords": [], "key_responsibilities": []}


async def get_alumni_inspiration(role_type: str, institution_domain: str) -> str:
    """Search alumni Supermemory namespace for CVs that got similar roles."""
    ns = f"alumni_{_sanitize_namespace(institution_domain)}"
    chunks = await _sm_search(ns, f"{role_type} hired successful CV resume", limit=5)
    if not chunks:
        # Try generic alumni namespace
        chunks = await _sm_search("alumni_default", f"{role_type} CV structure", limit=3)
    if not chunks:
        return "No alumni CV data available. Use standard CV structure with: Summary, Skills, Projects, Education, Experience sections."
    return "\n\n---\n\n".join(chunks[:3])


async def get_student_data(user_email: str) -> dict:
    """Extract student's real data from Supermemory namespace."""
    ns = _sanitize_namespace(user_email)
    import asyncio
    
    queries = {
        "projects": "projects built created developed",
        "skills": "skills tools programming languages frameworks",
        "education": "degree college university GPA marks courses",
        "achievements": "achievements awards certifications competitions",
        "experience": "internship work experience job worked at",
        "extracurricular": "clubs societies volunteer leadership",
    }
    
    results = await asyncio.gather(*[
        _sm_search(ns, q, limit=4) for q in queries.values()
    ])
    
    data = {}
    for key, chunks in zip(queries.keys(), results):
        data[key] = " | ".join(chunks[:3]) if chunks else ""
    return data


async def generate_cv_markdown(
    student_data: dict,
    jd_requirements: dict,
    alumni_inspiration: str,
    target_role: str,
    target_company: str,
    user_name: str,
    user_email: str,
) -> str:
    """Use LLM to assemble a tailored CV in Markdown."""
    prompt = f"""You are an expert CV writer. Create a tailored, professional CV for this student.

CRITICAL RULES:
1. ONLY use information from the student's actual data below — NEVER fabricate or hallucinate any detail
2. Use PAR (Problem-Action-Result) format for bullet points where possible
3. Mirror the structure and style from alumni CVs that got hired
4. Emphasize skills and keywords from the job description
5. Keep it to 1 page worth of content (concise, impactful)

TARGET ROLE: {target_role} at {target_company}

JOB REQUIREMENTS:
- Required Skills: {jd_requirements.get('required_skills', [])}
- Keywords to include: {jd_requirements.get('keywords', [])}
- Key Responsibilities: {jd_requirements.get('key_responsibilities', [])}

STUDENT'S REAL DATA (use ONLY this):
- Projects: {student_data.get('projects', 'No project data available')}
- Technical Skills: {student_data.get('skills', 'No skills data available')}
- Education: {student_data.get('education', 'No education data available')}
- Achievements: {student_data.get('achievements', 'No achievements data available')}
- Experience: {student_data.get('experience', 'No experience data available')}
- Extracurricular: {student_data.get('extracurricular', 'No data available')}

ALUMNI CV INSPIRATION (structure and emphasis to follow):
{alumni_inspiration[:2000]}

STUDENT INFO:
- Name: {user_name}
- Email: {user_email}

Generate a complete, professional CV in Markdown format.
Structure: Name/Contact → Professional Summary (2 lines) → Technical Skills → Projects → Experience (if any) → Education → Achievements
Use ## for sections, **bold** for key terms, bullet points for items."""

    headers = {"Authorization": f"Bearer {OPENAI_API_KEY}", "Content-Type": "application/json"}
    payload = {
        "model": "gpt-4o",
        "messages": [{"role": "user", "content": prompt}],
        "max_tokens": 1500,
        "temperature": 0.3,
    }
    async with httpx.AsyncClient(timeout=60) as client:
        resp = await client.post(OPENAI_URL, json=payload, headers=headers)
        if resp.status_code == 200:
            return resp.json()["choices"][0]["message"]["content"]
    return f"# {user_name}\n{user_email}\n\n## Error\nCV generation failed. Please try again."


def render_cv_pdf(cv_markdown: str, user_name: str, target_role: str) -> bytes:
    """Render CV markdown as PDF using ReportLab."""
    import io
    import html as html_lib
    from reportlab.lib.pagesizes import letter
    from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, HRFlowable
    from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
    from reportlab.lib import colors
    from reportlab.lib.units import inch

    buffer = io.BytesIO()
    doc = SimpleDocTemplate(buffer, pagesize=letter, leftMargin=0.6*inch, rightMargin=0.6*inch, topMargin=0.5*inch, bottomMargin=0.5*inch)
    styles = getSampleStyleSheet()
    
    name_style = ParagraphStyle('Name', parent=styles['Heading1'], fontSize=20, textColor=colors.HexColor('#1a1a2e'), spaceAfter=4)
    section_style = ParagraphStyle('Section', parent=styles['Heading2'], fontSize=12, textColor=colors.HexColor('#16213e'), spaceBefore=10, spaceAfter=4, borderPad=0)
    body_style = ParagraphStyle('Body', parent=styles['Normal'], fontSize=9.5, leading=13, textColor=colors.HexColor('#374151'), spaceAfter=3)
    bullet_style = ParagraphStyle('Bullet', parent=body_style, leftIndent=12, firstLineIndent=-8)

    story = []
    lines = cv_markdown.split('\n')
    
    for line in lines:
        line_stripped = line.strip()
        if not line_stripped:
            story.append(Spacer(1, 4))
            continue
        
        safe = html_lib.escape(line_stripped)
        # Bold: replace **text** with <b>text</b>
        safe = re.sub(r'\*\*(.+?)\*\*', r'<b>\1</b>', safe)
        
        if line_stripped.startswith('# '):
            story.append(Paragraph(safe[2:], name_style))
        elif line_stripped.startswith('## '):
            story.append(HRFlowable(width="100%", thickness=0.5, color=colors.HexColor('#16213e'), spaceAfter=3))
            story.append(Paragraph(safe[3:].upper(), section_style))
        elif line_stripped.startswith('- ') or line_stripped.startswith('• '):
            story.append(Paragraph(f"• {safe[2:]}", bullet_style))
        elif line_stripped.startswith('**') and line_stripped.endswith('**'):
            story.append(Paragraph(safe, ParagraphStyle('Bold', parent=body_style, fontName='Helvetica-Bold')))
        else:
            story.append(Paragraph(safe, body_style))

    doc.build(story)
    return buffer.getvalue()


async def generate_cv(
    user_email: str,
    user_name: str,
    target_role: str,
    target_company: str,
    jd_text: str,
    institution_domain: str = "default",
) -> dict:
    """
    Full CV generation pipeline.
    Returns: { cv_markdown, cv_pdf_bytes, jd_requirements, alumni_used }
    """
    import asyncio
    
    logger.info(f"[CVGen] Generating CV for {user_email} → {target_role} at {target_company}")
    
    # Run JD analysis and data fetching in parallel
    jd_reqs, alumni_text, student_data = await asyncio.gather(
        extract_jd_requirements(jd_text),
        get_alumni_inspiration(target_role, institution_domain),
        get_student_data(user_email),
    )
    
    logger.info(f"[CVGen] JD: {jd_reqs.get('required_skills')}, Alumni: {len(alumni_text)} chars, Student data keys: {list(student_data.keys())}")
    
    # Generate CV text
    cv_markdown = await generate_cv_markdown(
        student_data=student_data,
        jd_requirements=jd_reqs,
        alumni_inspiration=alumni_text,
        target_role=target_role,
        target_company=target_company,
        user_name=user_name,
        user_email=user_email,
    )
    
    # Render PDF
    pdf_bytes = render_cv_pdf(cv_markdown, user_name, target_role)
    logger.info(f"[CVGen] CV generated: {len(cv_markdown)} chars markdown, {len(pdf_bytes)} bytes PDF")
    
    return {
        "cv_markdown": cv_markdown,
        "cv_pdf_bytes": pdf_bytes,
        "jd_requirements": jd_reqs,
        "alumni_inspiration_length": len(alumni_text),
        "student_data_keys": list(student_data.keys()),
    }

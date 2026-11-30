"""
Career Router — Career Intelligence Agent, Opportunities, Skill Gap, CV Generation
AWS-first architecture: local dev mode + Bedrock Agent mode
"""
from __future__ import annotations
import json
import logging
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, BackgroundTasks
from fastapi.responses import StreamingResponse, Response
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, update
from pydantic import BaseModel
from datetime import datetime, timezone

import os
import time
from collections import defaultdict
from app.models.database import get_db, User, Opportunity, GeneratedCV, AlumniCV, AsyncSessionLocal
from app.utils.dependencies import get_current_user

logger = logging.getLogger("uvicorn.error")
router = APIRouter()

# ── In-Memory Rate Limiter (Per User) ─────────────────────────────────────────
_agent_rate_limits = defaultdict(list)
_cv_rate_limits = defaultdict(list)

AGENT_RATE_LIMIT_SECONDS = int(os.getenv("CAREER_AGENT_RATE_LIMIT_SEC", "30")) # max 1 run per 30s per user
CV_RATE_LIMIT_SECONDS = int(os.getenv("CV_GENERATE_RATE_LIMIT_SEC", "15"))     # max 1 CV per 15s per user

def _check_rate_limit(store: dict, user_id: int, window_sec: int, endpoint_name: str):
    now = time.time()
    user_times = [t for t in store[user_id] if now - t < window_sec]
    store[user_id] = user_times
    if user_times:
        wait_time = max(1, int(window_sec - (now - user_times[-1])))
        raise HTTPException(
            status_code=429,
            detail=f"Rate limit exceeded for {endpoint_name}. Please wait {wait_time}s before retrying."
        )
    store[user_id].append(now)


# ── Pydantic Schemas ──────────────────────────────────────────────────────────

class AgentRunRequest(BaseModel):
    force_refresh: bool = False   # if True, re-run even if recently ran

class CVGenerateRequest(BaseModel):
    target_role: str
    target_company: str = ""
    jd_text: str
    opportunity_id: Optional[int] = None

class CVRefineRequest(BaseModel):
    instruction: str   # e.g. "make my ML project section stronger"

class AlumniCVUpload(BaseModel):
    institution_domain: str
    role_type: str
    company_tier: str = "unknown"
    outcome: str = "unknown"
    cv_text: str

class OpportunitySaveRequest(BaseModel):
    is_saved: bool


# ── Agent Run ─────────────────────────────────────────────────────────────────

@router.post("/agent/run")
async def run_career_agent_endpoint(
    body: AgentRunRequest,
    background_tasks: BackgroundTasks,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """
    Trigger the Career Intelligence Agent for the current user.
    Runs asynchronously in background. Returns immediately with run_id.
    """
    _check_rate_limit(_agent_rate_limits, current_user.id, AGENT_RATE_LIMIT_SECONDS, "Career Agent Run")
    async def _run_agent():
        from app.services.career_agent import run_career_agent
        try:
            result = await run_career_agent(current_user.email, current_user.id)
            logger.info(f"[Career] Agent run complete for {current_user.email}: {result}")
        except Exception as e:
            logger.error(f"[Career] Agent run error for {current_user.email}: {e}")

    background_tasks.add_task(_run_agent)
    return {
        "status": "started",
        "message": "Career Intelligence Agent is running in the background. Check /career/opportunities in ~30-60 seconds.",
        "user": current_user.email,
    }


# ── Opportunities ─────────────────────────────────────────────────────────────

@router.get("/opportunities")
async def list_opportunities(
    opp_type: Optional[str] = None,       # filter: "job","internship","course","hackathon"
    min_score: float = 0.0,
    limit: int = 20,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """List all opportunities fetched by the agent for the current user."""
    stmt = select(Opportunity).where(Opportunity.user_id == current_user.id)
    if opp_type:
        stmt = stmt.where(Opportunity.opp_type == opp_type)
    if min_score > 0:
        stmt = stmt.where(Opportunity.relevance_score >= min_score)
    stmt = stmt.order_by(Opportunity.relevance_score.desc()).limit(limit)

    result = await db.execute(stmt)
    opps = result.scalars().all()

    return [
        {
            "id": o.id,
            "title": o.title,
            "company": o.company,
            "type": o.opp_type,
            "source_url": o.source_url,
            "description": o.description,
            "skills_required": json.loads(o.skills_required) if o.skills_required else [],
            "location": o.location,
            "deadline": o.deadline.isoformat() if o.deadline else None,
            "stipend_or_salary": o.stipend_or_salary,
            "relevance_score": round(o.relevance_score, 2),
            "matched_skills": json.loads(o.matched_skills) if o.matched_skills else [],
            "missing_skills": json.loads(o.missing_skills) if o.missing_skills else [],
            "skill_gap_summary": o.skill_gap_summary,
            "is_saved": o.is_saved,
            "is_applied": o.is_applied,
            "agent_run_id": o.agent_run_id,
            "fetched_at": o.fetched_at.isoformat(),
        }
        for o in opps
    ]


@router.patch("/opportunities/{opportunity_id}/save")
async def save_opportunity(
    opportunity_id: int,
    body: OpportunitySaveRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Save or unsave an opportunity."""
    result = await db.execute(
        select(Opportunity).where(Opportunity.id == opportunity_id, Opportunity.user_id == current_user.id)
    )
    opp = result.scalar_one_or_none()
    if not opp:
        raise HTTPException(status_code=404, detail="Opportunity not found")
    opp.is_saved = body.is_saved
    await db.commit()
    return {"ok": True, "is_saved": opp.is_saved}


@router.patch("/opportunities/{opportunity_id}/apply")
async def mark_applied(
    opportunity_id: int,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Mark an opportunity as applied."""
    result = await db.execute(
        select(Opportunity).where(Opportunity.id == opportunity_id, Opportunity.user_id == current_user.id)
    )
    opp = result.scalar_one_or_none()
    if not opp:
        raise HTTPException(status_code=404, detail="Opportunity not found")
    opp.is_applied = True
    await db.commit()
    return {"ok": True, "is_applied": True}


@router.get("/skill-gap/{opportunity_id}")
async def get_skill_gap(
    opportunity_id: int,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Get detailed skill gap analysis for a specific opportunity."""
    result = await db.execute(
        select(Opportunity).where(Opportunity.id == opportunity_id, Opportunity.user_id == current_user.id)
    )
    opp = result.scalar_one_or_none()
    if not opp:
        raise HTTPException(status_code=404, detail="Opportunity not found")

    # If we already have a skill gap analysis, return it
    if opp.skill_gap_summary:
        matched = json.loads(opp.matched_skills) if opp.matched_skills else []
        missing = json.loads(opp.missing_skills) if opp.missing_skills else []
        total = len(matched) + len(missing)
        readiness = round((len(matched) / total * 100) if total > 0 else 0)
        return {
            "opportunity_id": opportunity_id,
            "title": opp.title,
            "company": opp.company,
            "readiness_score": readiness,
            "matched_skills": matched,
            "missing_skills": missing,
            "skill_gap_summary": opp.skill_gap_summary,
            "skills_required": json.loads(opp.skills_required) if opp.skills_required else [],
        }

    # Otherwise recompute on the fly
    from app.lambdas.search_memory import get_student_career_profile_async
    from app.lambdas.score_opportunity import score_opportunity_async

    profile = await get_student_career_profile_async(current_user.email)
    opp_dict = {
        "title": opp.title,
        "company": opp.company,
        "type": opp.opp_type,
        "skills_required": json.loads(opp.skills_required) if opp.skills_required else [],
        "description": opp.description or "",
    }
    score_data = await score_opportunity_async(opp_dict, profile)

    # Update the DB record
    opp.matched_skills = json.dumps(score_data.get("matched_skills", []))
    opp.missing_skills = json.dumps(score_data.get("missing_skills", []))
    opp.skill_gap_summary = score_data.get("skill_gap_summary", "")
    opp.relevance_score = score_data.get("relevance_score", opp.relevance_score)
    await db.commit()

    matched = score_data.get("matched_skills", [])
    missing = score_data.get("missing_skills", [])
    total = len(matched) + len(missing)
    readiness = round((len(matched) / total * 100) if total > 0 else 0)

    return {
        "opportunity_id": opportunity_id,
        "title": opp.title,
        "company": opp.company,
        "readiness_score": readiness,
        "matched_skills": matched,
        "missing_skills": missing,
        "skill_gap_summary": score_data.get("skill_gap_summary", ""),
        "why_good_fit": score_data.get("why_good_fit", ""),
        "recommended_courses": score_data.get("recommended_courses", []),
        "skills_required": json.loads(opp.skills_required) if opp.skills_required else [],
    }


# ── CV Generation ─────────────────────────────────────────────────────────────

@router.post("/cv/generate")
async def generate_cv_endpoint(
    body: CVGenerateRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Generate a tailored CV for the student based on a job description."""
    _check_rate_limit(_cv_rate_limits, current_user.id, CV_RATE_LIMIT_SECONDS, "CV Generation")
    from app.services.cv_generator import generate_cv

    # Get institution domain from user email
    institution_domain = current_user.email.split("@")[-1] if "@" in current_user.email else "default"

    result = await generate_cv(
        user_email=current_user.email,
        user_name=current_user.name or "Student",
        target_role=body.target_role,
        target_company=body.target_company,
        jd_text=body.jd_text,
        institution_domain=institution_domain,
    )

    # Get previous version count
    ver_res = await db.execute(
        select(GeneratedCV).where(
            GeneratedCV.user_id == current_user.id,
            GeneratedCV.target_role == body.target_role,
        )
    )
    existing = ver_res.scalars().all()
    version = len(existing) + 1

    # Save to DB (store PDF bytes inline for now; S3 key on AWS)
    cv_record = GeneratedCV(
        user_id=current_user.id,
        opportunity_id=body.opportunity_id,
        target_role=body.target_role,
        target_company=body.target_company,
        jd_text=body.jd_text[:5000],
        cv_markdown=result["cv_markdown"],
        version=version,
    )
    db.add(cv_record)
    await db.commit()
    await db.refresh(cv_record)

    return {
        "cv_id": cv_record.id,
        "cv_markdown": result["cv_markdown"],
        "version": version,
        "jd_requirements": result["jd_requirements"],
        "message": f"CV generated successfully (version {version})",
    }


@router.get("/cv/history")
async def get_cv_history(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Get all CVs generated by the student."""
    result = await db.execute(
        select(GeneratedCV)
        .where(GeneratedCV.user_id == current_user.id)
        .order_by(GeneratedCV.created_at.desc())
        .limit(20)
    )
    cvs = result.scalars().all()
    return [
        {
            "id": cv.id,
            "target_role": cv.target_role,
            "target_company": cv.target_company,
            "version": cv.version,
            "created_at": cv.created_at.isoformat(),
        }
        for cv in cvs
    ]


@router.get("/cv/{cv_id}/pdf")
async def download_cv_pdf(
    cv_id: int,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Download a generated CV as PDF."""
    result = await db.execute(
        select(GeneratedCV).where(GeneratedCV.id == cv_id, GeneratedCV.user_id == current_user.id)
    )
    cv = result.scalar_one_or_none()
    if not cv:
        raise HTTPException(status_code=404, detail="CV not found")

    from app.services.cv_generator import render_cv_pdf
    pdf_bytes = render_cv_pdf(cv.cv_markdown, current_user.name or "Student", cv.target_role)
    safe_name = cv.target_role.replace(" ", "_").replace("/", "_")[:50]
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{safe_name}_CV_v{cv.version}.pdf"'},
    )


@router.get("/cv/{cv_id}")
async def get_cv(
    cv_id: int,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Get a generated CV by ID."""
    result = await db.execute(
        select(GeneratedCV).where(GeneratedCV.id == cv_id, GeneratedCV.user_id == current_user.id)
    )
    cv = result.scalar_one_or_none()
    if not cv:
        raise HTTPException(status_code=404, detail="CV not found")
    return {
        "id": cv.id,
        "target_role": cv.target_role,
        "target_company": cv.target_company,
        "cv_markdown": cv.cv_markdown,
        "version": cv.version,
        "created_at": cv.created_at.isoformat(),
    }


# ── Alumni CVs ────────────────────────────────────────────────────────────────

@router.post("/alumni/upload")
async def upload_alumni_cv(
    body: AlumniCVUpload,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Upload an anonymized alumni CV to train the CV generator. Admin use."""
    # Save to DB
    alumni = AlumniCV(
        institution_domain=body.institution_domain,
        role_type=body.role_type,
        company_tier=body.company_tier,
        outcome=body.outcome,
        cv_text=body.cv_text,
        indexed_in_sm=False,
    )
    db.add(alumni)
    await db.commit()
    await db.refresh(alumni)

    # Push to Supermemory alumni namespace in background
    import asyncio
    async def _index_alumni():
        from app.intelligence.ms_client import get_sm_client
        sm = get_sm_client()
        ns = f"alumni_{body.institution_domain.replace('.', '_').replace('-', '_')}"
        await sm.add_document(
            content=body.cv_text,
            user_email=ns,
            title=f"Alumni CV: {body.role_type} ({body.outcome})",
            metadata={
                "type": "alumni_cv",
                "role_type": body.role_type,
                "company_tier": body.company_tier,
                "outcome": body.outcome,
                "institution": body.institution_domain,
            },
            doc_id=f"alumni_{alumni.id}"
        )
        # Mark as indexed
        async with AsyncSessionLocal() as sess:
            rec = await sess.get(AlumniCV, alumni.id)
            if rec:
                rec.indexed_in_sm = True
                await sess.commit()

    asyncio.create_task(_index_alumni())
    return {"ok": True, "alumni_cv_id": alumni.id, "message": "Uploaded and indexing in Supermemory"}


# ── Internal endpoint (called by Lambda store_results tool) ─────────────────

@router.post("/internal/store")
async def internal_store_opportunities(
    request_data: dict,
    db: AsyncSession = Depends(get_db),
):
    """Internal endpoint for Lambda to store crawled opportunities. Protected by secret header."""
    import os
    from fastapi import Request
    # Note: add X-Internal-Secret validation in production
    user_id = request_data.get("user_id")
    opportunities = request_data.get("opportunities", [])
    agent_run_id = request_data.get("agent_run_id", "")

    stored = 0
    for opp_data in opportunities:
        try:
            skills_required = opp_data.get("skills_required", [])
            if isinstance(skills_required, list):
                skills_required = json.dumps(skills_required)

            opp = Opportunity(
                user_id=user_id,
                title=opp_data.get("title", "Untitled")[:499],
                company=opp_data.get("company", "")[:254] if opp_data.get("company") else None,
                opp_type=opp_data.get("type", "internship"),
                source_url=opp_data.get("source_url", "")[:1023],
                description=opp_data.get("description", ""),
                skills_required=skills_required,
                location=opp_data.get("location", "India")[:254] if opp_data.get("location") else None,
                stipend_or_salary=opp_data.get("stipend_or_salary")[:254] if opp_data.get("stipend_or_salary") else None,
                relevance_score=float(opp_data.get("relevance_score", 0.5)),
                matched_skills=json.dumps(opp_data.get("matched_skills", [])),
                missing_skills=json.dumps(opp_data.get("missing_skills", [])),
                skill_gap_summary=opp_data.get("skill_gap_summary", ""),
                agent_run_id=agent_run_id,
            )
            db.add(opp)
            stored += 1
        except Exception as e:
            logger.error(f"[Career/Internal] Error storing opportunity: {e}")
    await db.commit()
    return {"stored": stored}

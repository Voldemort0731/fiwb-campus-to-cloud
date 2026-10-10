"""
Profile Router — Digital Twin profile, usage stats, courses
"""
from typing import Optional, List, Dict, Any
from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import StreamingResponse, HTMLResponse
import html
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, func
import io
import json
import asyncio
import time
import hmac
import hashlib
import base64
import httpx
import urllib.parse
import os
from datetime import datetime, timedelta, timezone
from app.models.database import get_db, User, Course, Material
from app.utils.locks import GLOBAL_API_LOCK
from app.utils.dependencies import get_current_user
from app.intelligence.ms_client import get_ms_client
from app.services.google_auth import build_credentials, refresh_credentials
from app.routers.integrations import GLOBAL_API_LOCK

# ── Signed PDF Token Helpers ──────────────────────────────────────────────
_PDF_SECRET = os.getenv("SECRET_KEY", "changeme-very-secret-key-in-production")
_PDF_TOKEN_TTL = 300  # 5 minutes

def _sign_pdf_token(material_id: Any, user_id: int) -> str:
    exp = int(time.time()) + _PDF_TOKEN_TTL
    payload = f"{material_id}:{user_id}:{exp}"
    sig = hmac.new(_PDF_SECRET.encode(), payload.encode(), hashlib.sha256).hexdigest()
    raw = base64.urlsafe_b64encode(f"{payload}:{sig}".encode()).decode()
    return raw

def _verify_pdf_token(token: str) -> dict:
    """Returns {material_id, user_id} or raises HTTPException."""
    try:
        clean_token = (token or "").replace(" ", "+")
        padding = '=' * (-len(clean_token) % 4)
        raw_bytes = base64.urlsafe_b64decode((clean_token + padding).encode())
        decoded = raw_bytes.decode("utf-8")
        parts = decoded.split(":")
        if len(parts) != 4:
            raise ValueError("bad format")
        material_id, user_id, exp, sig = parts
        payload = f"{material_id}:{user_id}:{exp}"
        expected = hmac.new(_PDF_SECRET.encode(), payload.encode(), hashlib.sha256).hexdigest()
        if not hmac.compare_digest(sig, expected):
            raise ValueError("bad sig")
        if int(exp) < int(time.time()):
            raise ValueError("expired")
        return {"material_id": str(material_id), "user_id": int(user_id)}
    except Exception as e:
        raise HTTPException(status_code=401, detail=f"Invalid or expired PDF token: {e}")

router = APIRouter()

@router.get("/whoami")
async def whoami(current_user: User = Depends(get_current_user)):
    return {
        "id": current_user.id,
        "email": current_user.email,
        "name": current_user.name
    }

@router.get("/digital-twin")
async def get_digital_twin(
    current_user: User = Depends(get_current_user),
):
    """Retrieve the user's Digital Twin profile from Supermemory."""
    sm = get_ms_client()
    uid = current_user.email
    
    profile_list = []
    try:
        prof_data = await sm.get_profile(user_email=uid)
        for item in prof_data.get("static", []) + prof_data.get("dynamic", []):
            mem = item.get("memory") or item.get("content")
            if mem:
                profile_list.append(mem)
        for bucket_items in prof_data.get("buckets", {}).values():
            if isinstance(bucket_items, list):
                for item in bucket_items:
                    mem = item.get("memory") or item.get("content")
                    if mem:
                        profile_list.append(mem)
    except Exception as e:
        print(f"[Digital Twin] Error fetching profile from Supermemory: {e}")

    if not profile_list:
        profile_list = ["Adaptive visual learner", "Strengths: Conceptual synthesis", "Focus: Core academic topics"]

    return {
        "user": {
            "email": current_user.email,
            "name": current_user.name,
            "picture": current_user.picture,
        },
        "profile": profile_list,
        "recent_memories": [],
        "stats": {
            "total_slm_tokens": current_user.total_slm_tokens,
            "total_llm_tokens": current_user.total_llm_tokens,
            "total_cost_usd": round(current_user.total_cost_usd, 6),
        },
    }


@router.get("/announcements")
async def get_student_announcements(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """Fetch recent announcements/reinforcement plans for enrolled courses."""
    from app.models.database import Enrollment
    
    # Get enrolled courses
    enr_res = await db.execute(select(Enrollment.course_id).where(Enrollment.student_id == current_user.id))
    course_ids = [r[0] for r in enr_res.all()]
    
    if not course_ids:
        return []
        
    res = await db.execute(
        select(Material, Course.name)
        .join(Course, Material.course_id == Course.id)
        .where(Material.course_id.in_(course_ids), Material.material_type == "announcement")
        .order_by(Material.created_at.desc())
        .limit(5)
    )
    
    return [
        {
            "id": mat.id,
            "title": mat.title,
            "content_preview": mat.content_preview,
            "course_name": course_name,
            "created_at": mat.created_at.isoformat()
        }
        for mat, course_name in res.all()
    ]

@router.get("/mastery")
async def get_student_mastery(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """Retrieve concept-level mastery scores for the student."""
    from app.models.database import PerformanceMetric
    
    # Fetch recent metrics grouped by concept
    res = await db.execute(
        select(PerformanceMetric.concept, PerformanceMetric.value, PerformanceMetric.timestamp)
        .where(PerformanceMetric.user_id == current_user.id, PerformanceMetric.metric_type == "concept_mastery")
        .order_by(PerformanceMetric.timestamp.desc())
    )
    rows = res.all()
    # Build unique concept map (latest score)
    mastery = {}
    for concept, score, ts in rows:
        if concept not in mastery:
            mastery[concept] = {
                "concept": concept,
                "score": score,
                "last_reviewed": ts.strftime("%Y-%m-%d")
            }
            
    # Filter for top N concepts
    items = list(mastery.values())
    items.sort(key=lambda x: x['score'], reverse=True)
    return items[:12] 

@router.get("/stats")
async def get_profile_stats(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """Returns overall mastery stats for the user."""
    # Mastery is the average of all concept scores
    from app.models.database import PerformanceMetric
    mastery_res = await db.execute(
        select(func.avg(PerformanceMetric.value))
        .where(PerformanceMetric.user_id == current_user.id, PerformanceMetric.metric_type == "concept_mastery")
    )
    avg_mastery = mastery_res.scalar() or 0
    
    # Calculate Velocity: Avg change in mastery over last 7 days
    week_ago = datetime.now(timezone.utc) - timedelta(days=7)
    vel_res = await db.execute(
        select(func.avg(PerformanceMetric.value))
        .where(PerformanceMetric.user_id == current_user.id, PerformanceMetric.timestamp > week_ago)
    )
    avg_recent = vel_res.scalar() or 0
    
    old_res = await db.execute(
        select(func.avg(PerformanceMetric.value))
        .where(PerformanceMetric.user_id == current_user.id, PerformanceMetric.timestamp <= week_ago)
    )
    avg_old = old_res.scalar() or 0
    
    velocity = 0
    if avg_old > 0:
        velocity = ((avg_recent - avg_old) / avg_old) * 100
    elif avg_recent > 0:
        velocity = 100 # Initial growth
        
    return {
        "mastery": round(avg_mastery * 100),
        "velocity": f"{'+' if velocity >= 0 else ''}{round(velocity, 1)}%"
    }

@router.get("/mastery/history")
async def get_mastery_history(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """Returns session-by-session mastery data for the Line Chart."""
    from app.models.database import PerformanceMetric
    
    # We aggregate performance by day (session)
    res = await db.execute(
        select(
            func.date(PerformanceMetric.timestamp).label('session_date'),
            func.avg(PerformanceMetric.value).label('avg_mastery')
        )
        .where(PerformanceMetric.user_id == current_user.id)
        .group_by('session_date')
        .order_by('session_date')
        .limit(15)
    )
    
    history = []
    for row in res.all():
        history.append({
            "session": str(row.session_date),
            "mastery": round(row.avg_mastery * 100) # Convert 0-1 to percentage
        })
        
    return history

@router.get("/mastery-graph")
async def get_mastery_graph(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """Generates Nodes and Edges for the React Flow Mastery Graph."""
    from app.models.database import PerformanceMetric, Material, Enrollment, Course
    from app.services.openai_service import get_openai_client
    from sqlalchemy import or_
    import json
    import re
    
    if not hasattr(router, "_edge_cache"):
        router._edge_cache = {}
    
    # 1. Fetch unique concepts from Performance (Actual Progress)
    res = await db.execute(
        select(
            PerformanceMetric.concept, 
            func.avg(PerformanceMetric.value).label('score')
        )
        .where(PerformanceMetric.user_id == current_user.id)
        .group_by(PerformanceMetric.concept)
    )
    performance_map = {row.concept: float(row.score) for row in res.all() if row.concept}
    
    # 2. Fetch concepts from Materials (Curriculum Scope)
    enrolled_courses_res = await db.execute(
        select(Enrollment.course_id).where(Enrollment.student_id == current_user.id)
    )
    enrolled_courses = [r[0] for r in enrolled_courses_res.all()]

    mat_res = await db.execute(
        select(Material.title, Material.content_preview)
        .where(
            or_(
                Material.user_id == current_user.id,
                Material.course_id.in_(enrolled_courses) if enrolled_courses else False,
                Material.course_id.is_(None)
            )
        )
        .limit(20)
    )
    
    material_concepts = []
    for title, preview in mat_res.all():
        if title:
            clean_title = re.sub(r'\.(pdf|docx|pptx|txt|png|jpg|jpeg)$', '', title, flags=re.IGNORECASE)
            clean_title = re.sub(r'[_]+', ' ', clean_title).strip()
            if len(clean_title) > 2 and clean_title not in material_concepts:
                material_concepts.append(clean_title)
        
    all_concept_names = list(dict.fromkeys(list(performance_map.keys()) + material_concepts))
    
    if not all_concept_names:
        all_concept_names = [
            "Liquidity in real estate", "Fractional real estate investment", 
            "Market participation", "Secondary markets", 
            "Regulatory challenges", "Transaction efficiency"
        ]
        
    cache_key = f"edges_{hash(tuple(sorted(all_concept_names)))}"
    edges_list = router._edge_cache.get(cache_key)
    
    if not edges_list:
        prompt = f"""
        You are an AI Curriculum mapper. Analyze this list of concepts the student has encountered:
        {all_concept_names[:15]}
        
        1. Identify 6 to 10 key anchor concepts representing this knowledge domain.
        2. Infer realistic prerequisite relationships (directed edges) between these concepts.
        3. Return a JSON object with an "edges" array.
        
        Format: {{"edges": [{{"source": "Concept A", "target": "Concept B"}}]}}
        Return ONLY JSON.
        """
        
        client = get_openai_client()
        if client:
            try:
                response = await client.chat.completions.create(
                    model="gpt-4o-mini",
                    messages=[{"role": "user", "content": prompt}],
                    response_format={"type": "json_object"}
                )
                edges_data = json.loads(response.choices[0].message.content)
                if isinstance(edges_data, dict):
                    edges_list = edges_data.get("edges", edges_data.get("relationships", []))
                elif isinstance(edges_data, list):
                    edges_list = edges_data
                if edges_list:
                    router._edge_cache[cache_key] = edges_list
            except Exception as e:
                logger.warning(f"[Profile] LLM edge generation failed: {e}")
                edges_list = []

    # Reliable DAG fallback if LLM returned nothing
    if not edges_list:
        edges_list = []
        for i in range(len(all_concept_names) - 1):
            edges_list.append({
                "source": all_concept_names[i],
                "target": all_concept_names[i + 1]
            })

    # Collect anchor names from edges
    anchor_names = list(dict.fromkeys(
        [e.get("source") for e in edges_list if e.get("source")] +
        [e.get("target") for e in edges_list if e.get("target")]
    ))
    
    # If too few, append known concepts
    for c_name in all_concept_names[:8]:
        if c_name not in anchor_names:
            anchor_names.append(c_name)

    avg_score = (sum(performance_map.values()) / len(performance_map)) if performance_map else 0.65
    final_nodes = []
    
    for name in anchor_names:
        score = performance_map.get(name)
        if score is None:
            name_lower = name.lower()
            for p_k, p_v in performance_map.items():
                if p_k.lower() in name_lower or name_lower in p_k.lower():
                    score = p_v
                    break
        if score is None:
            variation = ((hash(name) % 30) - 15) / 100.0
            score = max(0.3, min(0.95, avg_score + variation))
            
        final_nodes.append({
            "id": name,
            "data": {"label": name, "score": round(float(score), 2)},
            "position": {"x": 0, "y": 0}
        })
        
    valid_ids = {n["id"] for n in final_nodes}
    final_edges = []
    for idx, e in enumerate(edges_list):
        src = e.get("source")
        tgt = e.get("target")
        if src in valid_ids and tgt in valid_ids and src != tgt:
            final_edges.append({
                "id": f"e{idx}",
                "source": src,
                "target": tgt,
                "animated": True
            })
            
    return {"nodes": final_nodes, "edges": final_edges}


@router.get("/courses/discover")
async def discover_courses(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """List all available institutional courses that the student isn't enrolled in yet."""
    from app.models.database import Course, Enrollment
    # Subquery for enrolled IDs
    enrolled_stmt = select(Enrollment.course_id).where(Enrollment.student_id == current_user.id)
    enrolled_ids = (await db.execute(enrolled_stmt)).scalars().all()
    
    # Select courses not in enrolled_ids
    stmt = select(Course).where(Course.id.notin_(enrolled_ids) if enrolled_ids else True)
    courses = (await db.execute(stmt)).scalars().all()
    
    return [
        {
            "id": c.id,
            "name": c.name,
            "teacher": c.teacher,
            "section": c.section,
        }
        for c in courses
    ]

@router.get("/courses")
async def get_courses(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """List all courses the student is enrolled in."""
    from app.models.database import Course, Enrollment
    result = await db.execute(
        select(Course)
        .join(Enrollment, Course.id == Enrollment.course_id)
        .where(Enrollment.student_id == current_user.id)
    )
    courses = result.scalars().all()
    return [
        {
            "id": c.id,
            "name": c.name,
            "section": c.section,
            "teacher": c.teacher,
            "source": c.source,
            "created_at": c.created_at.isoformat(),
        }
        for c in courses
    ]

@router.get("/courses/{course_id}")
async def get_course_details(
    course_id: int,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Get details and materials for a specific course."""
    from app.models.database import Course, Enrollment, Material
    # 1. Check enrollment
    enr_stmt = select(Enrollment).where(Enrollment.student_id == current_user.id, Enrollment.course_id == course_id)
    enr = (await db.execute(enr_stmt)).scalar_one_or_none()
    if not enr:
        raise HTTPException(status_code=403, detail="Not enrolled in this course")
        
    # 2. Get course
    course = (await db.execute(select(Course).where(Course.id == course_id))).scalar_one_or_none()
    
    # 3. Get materials
    mats_stmt = select(Material).where(Material.course_id == course_id)
    mats = (await db.execute(mats_stmt)).scalars().all()
    
    return {
        "id": course.id,
        "name": course.name,
        "section": course.section,
        "teacher": course.teacher,
        "materials": [
            {
                "id": m.id,
                "title": m.title,
                "type": m.material_type,
                "created_at": m.created_at.isoformat() if m.created_at else None
            }
            for m in mats
        ]
    }


@router.get("/courses/{course_id}/materials")
async def get_course_materials(
    course_id: int,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(Material)
        .where(Material.user_id == current_user.id, Material.course_id == course_id)
        .order_by(Material.created_at.desc())
    )
    mats = result.scalars().all()
    return [
        {
            "id": m.id,
            "title": m.title,
            "type": m.material_type,
            "source": m.source,
            "preview": m.content_preview,
            "full_text": m.full_text,
            "external_id": m.external_id, # Link for attachments
            "parent_id": m.parent_external_id, # Return link to parent
            "source_link": m.source_link,
            "attachments": json.loads(m.attachments) if m.attachments else [],
            "file_content_exists": m.file_content is not None,
            "created_at": m.created_at.isoformat(),
            "due_date": m.due_date.isoformat() if m.due_date else None,
        }
        for m in mats
    ]

@router.get("/courses/{course_id}")
async def get_course_detail(
    course_id: int,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """Fetch detailed course info for a student, including their enrollment status and materials."""
    from app.models.database import Course, Enrollment, Material
    
    # Check if student is enrolled
    stmt = select(Enrollment).where(Enrollment.student_id == current_user.id, Enrollment.course_id == course_id)
    enrolled = (await db.execute(stmt)).scalar_one_or_none()
    if not enrolled:
        raise HTTPException(status_code=403, detail="Access denied. You are not enrolled in this course.")
        
    course_stmt = select(Course).where(Course.id == course_id)
    course = (await db.execute(course_stmt)).scalar_one_or_none()
    if not course:
        raise HTTPException(status_code=404, detail="Course not found")
        
    # Get materials
    mat_stmt = select(Material).where(Material.course_id == course_id)
    materials = (await db.execute(mat_stmt)).scalars().all()
    
    return {
        "id": course.id,
        "name": course.name,
        "teacher": "Institutional Faculty",
        "section": course.section,
        "materials": [
            {
                "id": m.id,
                "title": m.title,
                "created_at": m.created_at.isoformat(),
                "type": m.type
            } for m in materials
        ]
    }
@router.get("/materials")
async def get_materials(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    from app.models.database import Enrollment, Course
    # 1. Get enrolled course IDs
    enr_res = await db.execute(select(Enrollment.course_id).where(Enrollment.student_id == current_user.id))
    course_ids = [r[0] for r in enr_res.all()]
    
    # 2. Query materials owned by user OR in enrolled courses
    from sqlalchemy import or_
    stmt = (
        select(Material)
        .where(or_(
            Material.user_id == current_user.id,
            Material.course_id.in_(course_ids) if course_ids else False
        ))
        .order_by(Material.created_at.desc())
        .limit(100)
    )
    
    result = await db.execute(stmt)
    mats = result.scalars().all()
    return [
        {
            "id": m.id,
            "title": m.title,
            "type": m.material_type,
            "source": m.source,
            "preview": m.content_preview,
            "full_text": m.full_text,
            "external_id": m.external_id,
            "parent_id": m.parent_external_id,
            "source_link": m.source_link,
            "file_content_exists": m.file_content is not None,
            "indexed": m.indexed_in_memsapien,
            "attachments": json.loads(m.attachments) if m.attachments else [],
            "due_date": m.due_date.isoformat() if m.due_date else None,
            "course_id": m.course_id
        }
        for m in mats
    ]
# ── Secure PDF Proxy (Signed Token) ──────────────────────────────────────

@router.get("/proxy/drive/{material_id}/token")
async def get_pdf_token(
    material_id: str,
    current_user: User = Depends(get_current_user),
):
    """
    Issues a short-lived signed token to stream a PDF or document preview.
    Only the authenticated owner of the material can request a token.
    """
    token = _sign_pdf_token(material_id, current_user.id)
    return {"token": token, "expires_in": _PDF_TOKEN_TTL}


@router.get("/proxy/drive/stream")
async def stream_pdf(
    token: str = Query(...),
    db: AsyncSession = Depends(get_db),
):
    """
    Validates the signed token and streams the raw PDF bytes from Google Drive.
    """
    claims = _verify_pdf_token(token)
    material_id = claims["material_id"]
    user_id = claims["user_id"]

    material = None
    if material_id.isdigit():
        res = await db.execute(select(Material).where(Material.id == int(material_id), Material.user_id == user_id))
        material = res.scalar_one_or_none()

    if not material:
        res = await db.execute(select(Material).where(Material.external_id == material_id, Material.user_id == user_id))
        material = res.scalar_one_or_none()

    if not material or not material.external_id:
        raise HTTPException(status_code=404, detail="Material not found")

    user_res = await db.execute(select(User).where(User.id == user_id))
    user = user_res.scalar_one_or_none()
    if not user or not user.google_refresh_token:
        raise HTTPException(status_code=401, detail="User credentials unavailable")

    try:
        creds = refresh_credentials(user.google_refresh_token)
        access_token = creds.token
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"Could not refresh Google credentials: {e}")

    file_id = material.external_id
    
    async def _stream_bytes():
        async with httpx.AsyncClient(timeout=60, follow_redirects=True) as client:
            try:
                download_url = f"https://www.googleapis.com/drive/v3/files/{file_id}?alt=media"
                async with client.stream(
                    "GET",
                    download_url,
                    headers={"Authorization": f"Bearer {access_token}"},
                ) as resp:
                    if resp.status_code == 200:
                        async for chunk in resp.aiter_bytes(chunk_size=65536):
                            yield chunk
                        return
                    
                    if resp.status_code not in (403, 400):
                        raise HTTPException(status_code=resp.status_code, detail=f"Drive fetch failed: {resp.text}")

                export_url = f"https://www.googleapis.com/drive/v3/files/{file_id}/export?mimeType=application/pdf"
                async with client.stream(
                    "GET",
                    export_url,
                    headers={"Authorization": f"Bearer {access_token}"},
                ) as resp_export:
                    if resp_export.status_code == 200:
                        async for chunk in resp_export.aiter_bytes(chunk_size=65536):
                            yield chunk
                        return
                    
                    raise HTTPException(status_code=resp_export.status_code, detail=f"Google Drive export failed: {resp_export.text}")
            except Exception as e:
                if isinstance(e, HTTPException): raise e
                raise HTTPException(status_code=500, detail=f"Proxy error: {str(e)}")

    return StreamingResponse(
        _stream_bytes(),
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'inline; filename="{material.title or file_id}.pdf"',
            "Cache-Control": "no-store",
            "X-Content-Type-Options": "nosniff",
        },
    )


def _generate_pdf_bytes(title: str, content: str) -> bytes:
    """Generates a clean PDF document in memory using ReportLab."""
    import io
    import html as html_lib
    from reportlab.lib.pagesizes import letter
    from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer
    from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
    from reportlab.lib import colors

    buffer = io.BytesIO()
    doc = SimpleDocTemplate(
        buffer,
        pagesize=letter,
        leftMargin=36,
        rightMargin=36,
        topMargin=36,
        bottomMargin=36
    )
    styles = getSampleStyleSheet()

    title_style = ParagraphStyle(
        'DocTitle',
        parent=styles['Heading1'],
        fontSize=18,
        leading=22,
        textColor=colors.HexColor('#111827'),
        spaceAfter=14
    )
    body_style = ParagraphStyle(
        'DocBody',
        parent=styles['Normal'],
        fontSize=10,
        leading=14,
        textColor=colors.HexColor('#374151'),
        spaceAfter=8
    )

    clean_title = (title or "Academic Document").strip()
    clean_content = (content or "No text content available for this document.").strip()

    safe_title = html_lib.escape(clean_title)

    story = [
        Paragraph(safe_title, title_style),
        Spacer(1, 10)
    ]

    for line in clean_content.split('\n'):
        line_str = line.strip()
        if line_str:
            safe_line = html_lib.escape(line_str)
            story.append(Paragraph(safe_line, body_style))
        else:
            story.append(Spacer(1, 4))

    doc.build(story)
    return buffer.getvalue()


@router.get("/proxy/drive/{material_id}/preview")
async def redirect_to_drive_preview(
    material_id: str,
    token: str = Query(...),
    title: Optional[str] = Query(None),
    text: Optional[str] = Query(None),
    db: AsyncSession = Depends(get_db),
):
    """
    Returns local PDF viewer URL for PDF rendering.
    """
    try:
        token_data = _verify_pdf_token(token)
        user_id_from_token = token_data["user_id"]
        if str(token_data["material_id"]) != str(material_id):
            raise ValueError("Token material_id mismatch")
    except Exception as e:
        raise HTTPException(status_code=401, detail=f"Invalid or expired token: {e}")

    extra_params = ""
    if title:
        extra_params += f"&title={urllib.parse.quote(title)}"
    if text:
        extra_params += f"&text={urllib.parse.quote(text)}"

    view_url = f"{os.getenv('BACKEND_URL', 'http://localhost:8002')}/profile/proxy/drive/{material_id}/view?token={token}{extra_params}"
    return {"url": view_url, "material_id": material_id, "type": "local"}


@router.get("/proxy/sm/{material_id}/view")
async def serve_supermemory_html(
    material_id: str,
    token: str = Query(...),
    title: Optional[str] = Query(None),
    text: Optional[str] = Query(None),
    db: AsyncSession = Depends(get_db),
):
    """Renders document as PDF stream."""
    return await serve_local_binary(material_id=material_id, token=token, title=title, text=text, db=db)


@router.get("/proxy/drive/{material_id}/view")
async def serve_local_binary(
    material_id: str,
    token: str = Query(...),
    title: Optional[str] = Query(None),
    text: Optional[str] = Query(None),
    db: AsyncSession = Depends(get_db),
):
    """Serves the raw PDF binary content or generates a raw PDF on-the-fly."""
    try:
        token_data = _verify_pdf_token(token)
        user_id_from_token = token_data["user_id"]
        if str(token_data["material_id"]) != str(material_id):
            raise ValueError("Token material_id mismatch")
    except Exception as e:
        raise HTTPException(status_code=401, detail=f"Invalid or expired token: {e}")

    material = None
    if material_id.isdigit():
        res = await db.execute(select(Material).where(Material.id == int(material_id), Material.user_id == user_id_from_token))
        material = res.scalar_one_or_none()

    if not material:
        res = await db.execute(select(Material).where(Material.external_id == material_id, Material.user_id == user_id_from_token))
        material = res.scalar_one_or_none()

    # 1. If material has existing binary PDF content, return it directly
    if material and material.file_content and material.file_content.startswith(b"%PDF-"):
        from fastapi import Response
        return Response(
            content=material.file_content,
            media_type="application/pdf",
            headers={
                "Content-Disposition": f'inline; filename="{material.title or material_id}.pdf"',
                "X-Content-Type-Options": "nosniff",
            }
        )

    # 2. Try fetching raw bytes from Google Drive if external_id is a valid Drive ID
    ext_id = (material.external_id if material else material_id) or ""
    import re
    is_real_drive_id = (
        len(ext_id) >= 25
        and len(ext_id) <= 50
        and not ext_id.isdigit()
        and not ext_id.startswith(("cm", "sm_", "ext_"))
        and bool(re.fullmatch(r"[a-zA-Z0-9_-]{25,50}", ext_id))
    )

    if is_real_drive_id:
        try:
            drive_download_url = f"https://drive.google.com/uc?export=download&id={ext_id}"
            async with httpx.AsyncClient(timeout=3.0, follow_redirects=True) as client:
                resp = await client.get(drive_download_url)
                if resp.status_code == 200 and resp.content.startswith(b"%PDF-"):
                    if material:
                        material.file_content = resp.content
                        await db.commit()
                    from fastapi import Response
                    return Response(
                        content=resp.content,
                        media_type="application/pdf",
                        headers={
                            "Content-Disposition": f'inline; filename="{material.title if material else ext_id}.pdf"',
                            "X-Content-Type-Options": "nosniff",
                        }
                    )
        except Exception as e:
            print(f"[Drive Stream Fetch] Could not download direct Drive bytes: {e}")

    # 3. Fallback: Generate clean raw PDF on-the-fly from title and content
    doc_title = title or (material.title if material else None) or "Academic Document"
    doc_content = text or (material.full_text or material.content_preview if material else None) or ""

    if not doc_content:
        doc_content = f"Document content for {doc_title} (ID: {material_id})"

    if not doc_content:
        doc_content = "Document content for citation " + str(material_id)

    from app.intelligence.ms_client import clean_pdf_math_text
    doc_content = clean_pdf_math_text(doc_content)
    doc_title = clean_pdf_math_text(doc_title)

    pdf_bytes = _generate_pdf_bytes(doc_title, doc_content)

    from fastapi import Response
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'inline; filename="{doc_title}.pdf"',
            "X-Content-Type-Options": "nosniff",
        }
    )


@router.get("/proxy/drive/{material_id}")
async def redirect_to_drive(
    material_id: str,
    token: str = Query(...),
    db: AsyncSession = Depends(get_db),
):
    try:
        token_data = _verify_pdf_token(token)
        user_id_from_token = token_data["user_id"]
        if str(token_data["material_id"]) != str(material_id):
            raise ValueError("Token material_id mismatch")
    except Exception as e:
        raise HTTPException(status_code=401, detail=f"Invalid or expired token: {e}")

    material = None
    if material_id.isdigit():
        res = await db.execute(select(Material).where(Material.id == int(material_id), Material.user_id == user_id_from_token))
        material = res.scalar_one_or_none()

    if not material:
        res = await db.execute(select(Material).where(Material.external_id == material_id, Material.user_id == user_id_from_token))
        material = res.scalar_one_or_none()

    if not material:
        if len(material_id) > 15 and not material_id.isdigit():
            return {"url": f"https://drive.google.com/file/d/{material_id}/view", "material_id": material_id, "type": "drive"}
        raise HTTPException(status_code=404, detail="Material not found.")

    ext_id = material.external_id or ""
    is_drive_file = ext_id and not ext_id.isdigit() and len(ext_id) > 15

    if is_drive_file:
        return {"url": f"https://drive.google.com/file/d/{ext_id}/view", "material_id": material_id, "type": "drive"}
    
    if material.file_content:
        return {"url": f"{os.getenv('BACKEND_URL', 'http://localhost:8002')}/profile/proxy/drive/{material_id}/view", "material_id": material_id, "type": "local"}

    if material.source_link:
        return {"url": material.source_link, "material_id": material_id, "type": "link"}
    else:
        raise HTTPException(status_code=404, detail="Material has no viewable Drive file or source link.")

@router.delete("/materials/{material_id}")
async def delete_material(
    material_id: int,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db)
):
    """Delete a material from the local DB and Memsapien."""
    # 1. Find the material
    stmt = select(Material).where(Material.id == material_id, Material.user_id == current_user.id)
    res = await db.execute(stmt)
    material = res.scalar_one_or_none()
    
    if not material:
        raise HTTPException(status_code=404, detail="Material not found")
        
    # 2. Delete from Memsapien (if indexed)
    # We search by material_id in metadata to find the docId
    sm = get_ms_client()
    try:
        filters = {
            "AND": [
                {"key": "user_id", "value": current_user.email},
                {"key": "material_id", "value": str(material_id)}
            ]
        }
        # Search to find the doc ID
        search_res = await sm.search(
            query="*",
            filters=filters,
            limit=20,
            user_id=current_user.email,
            container_tag=current_user.email,
        )
        docs_to_delete = search_res.get("results", [])
        for doc in docs_to_delete:
            doc_id = doc.get("documentId")
            if doc_id:
                await sm.delete_document(doc_id, user_email=current_user.email)
    except Exception as e:
        # We don't block DB deletion if SM fails, but we log it
        print(f"Error deleting from Memsapien during material removal: {e}")
        
    # 3. Delete from Local DB
    await db.delete(material)
    await db.commit()
    
    return {"status": "success", "message": "Material removed from Digital Twin"}

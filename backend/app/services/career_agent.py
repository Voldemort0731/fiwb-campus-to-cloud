"""
Career Intelligence Agent Service
Runs the autonomous ReAct agent that finds jobs, internships, courses, and hackathons.

Two modes:
  Local (USE_BEDROCK_AGENT=false): inline async ReAct loop
  AWS   (USE_BEDROCK_AGENT=true):  delegates to AWS Bedrock Agent
"""
import os
import json
import asyncio
import logging
import uuid
from datetime import datetime, timezone
from typing import Optional

logger = logging.getLogger("uvicorn.error")

USE_BEDROCK = os.getenv("USE_BEDROCK_AGENT", "false").lower() == "true"
AWS_REGION = os.getenv("AWS_REGION", "ap-south-1")
BEDROCK_AGENT_ID = os.getenv("BEDROCK_AGENT_ID", "")
BEDROCK_AGENT_ALIAS_ID = os.getenv("BEDROCK_AGENT_ALIAS_ID", "TSTALIASID")


# ── Imports for local tool functions ────────────────────────────────────────
from app.lambdas.search_memory import get_student_career_profile_async, search_student_memory_async
from app.lambdas.web_search import web_search_async
from app.lambdas.fetch_extract import extract_opportunity_async
from app.lambdas.score_opportunity import score_opportunity_async


# ── Query Generator ─────────────────────────────────────────────────────────
async def generate_search_queries(profile: dict) -> list[str]:
    """Use LLM to generate targeted search queries from student profile."""
    from app.services.openai_service import get_openai_client
    client = get_openai_client()
    if not client:
        # Fallback queries
        return [
            "site:internshala.com Python internship 2024",
            "site:unstop.com hackathon India 2024",
            "site:coursera.org machine learning free course",
        ]

    prompt = f"""You are a career advisor for Indian college students.
    
Student profile:
- Interests/Goals: {profile.get('interests', 'software development')}
- Known Skills: {profile.get('skills', 'Python, programming')}
- Projects: {profile.get('projects', 'various academic projects')}
- Education: {profile.get('education', 'engineering student')}

Generate exactly 7 targeted web search queries to find RELEVANT opportunities for this student.
Mix of: internships (internshala.com), hackathons (unstop.com), entry-level jobs, and online courses.
Prefer Indian opportunities. Use site: operator where appropriate.

Return ONLY a JSON array of 7 query strings. No explanation."""

    try:
        response = await client.chat.completions.create(
            model="gpt-4o-mini",
            messages=[{"role": "user", "content": prompt}],
            response_format={"type": "json_object"},
            max_tokens=400,
        )
        content = response.choices[0].message.content
        data = json.loads(content)
        # Handle both {"queries": [...]} and [...]
        if isinstance(data, list):
            return data[:7]
        for key in ["queries", "search_queries", "results"]:
            if key in data and isinstance(data[key], list):
                return data[key][:7]
    except Exception as e:
        logger.error(f"[CareerAgent] Query generation error: {e}")

    return [
        "site:internshala.com internship 2024",
        "site:unstop.com hackathon India 2024",
        "entry level software developer job India 2024",
        "site:coursera.org free course certificate 2024",
    ]


# ── Local ReAct Loop ─────────────────────────────────────────────────────────
async def run_agent_locally(user_email: str, user_id: int) -> dict:
    """
    Full local ReAct agent loop.
    Steps: profile → queries → search → extract → score → store
    """
    run_id = str(uuid.uuid4())[:8]
    logger.info(f"[CareerAgent] Starting local run {run_id} for {user_email}")

    results = {
        "run_id": run_id,
        "opportunities_found": 0,
        "opportunities_stored": 0,
        "errors": [],
    }

    # STEP 1: Get student profile
    logger.info(f"[CareerAgent] STEP 1: Fetching student profile")
    profile = await get_student_career_profile_async(user_email)
    logger.info(f"[CareerAgent] Profile fetched: {list(profile.keys())}")

    # STEP 2: Generate search queries
    logger.info(f"[CareerAgent] STEP 2: Generating search queries")
    queries = await generate_search_queries(profile)
    logger.info(f"[CareerAgent] Generated {len(queries)} queries")

    # STEP 3: Search the web
    logger.info(f"[CareerAgent] STEP 3: Searching the web")
    all_search_results = []
    search_tasks = [web_search_async(q, num_results=3) for q in queries]
    search_batches = await asyncio.gather(*search_tasks, return_exceptions=True)
    for batch in search_batches:
        if isinstance(batch, list):
            all_search_results.extend(batch)
    
    # Deduplicate by URL
    seen_urls = set()
    unique_results = []
    for r in all_search_results:
        url = r.get("url", "")
        if url and url not in seen_urls:
            seen_urls.add(url)
            unique_results.append(r)
    
    logger.info(f"[CareerAgent] Found {len(unique_results)} unique URLs")

    if not unique_results:
        logger.warning(f"[CareerAgent] Search returned 0 URLs (SerpAPI quota exhausted or network issue). Preserving and showing saved opportunities.")
        results["opportunities_found"] = 0
        results["opportunities_stored"] = 0
        results["message"] = "Live search quota reached or network offline. Showing saved opportunities from database."
        results["showing_saved_results"] = True
        return results

    # STEP 4: Extract structured opportunity data (top 10)
    logger.info(f"[CareerAgent] STEP 4: Extracting opportunity data")
    extract_tasks = [
        extract_opportunity_async(r["url"], r.get("title",""), r.get("snippet",""))
        for r in unique_results[:10]
    ]
    extracted = await asyncio.gather(*extract_tasks, return_exceptions=True)
    opportunities = [o for o in extracted if isinstance(o, dict) and o.get("title")]
    results["opportunities_found"] = len(opportunities)
    logger.info(f"[CareerAgent] Extracted {len(opportunities)} opportunities")

    # STEP 5: Score each opportunity
    logger.info(f"[CareerAgent] STEP 5: Scoring opportunities")
    score_tasks = [score_opportunity_async(opp, profile) for opp in opportunities]
    scores = await asyncio.gather(*score_tasks, return_exceptions=True)
    
    scored_opportunities = []
    for opp, score_data in zip(opportunities, scores):
        if isinstance(score_data, dict):
            opp["relevance_score"] = score_data.get("relevance_score", 0.5)
            opp["matched_skills"] = json.dumps(score_data.get("matched_skills", []))
            opp["missing_skills"] = json.dumps(score_data.get("missing_skills", []))
            opp["skill_gap_summary"] = score_data.get("skill_gap_summary", "")
            opp["user_id"] = user_id
            opp["agent_run_id"] = run_id
            scored_opportunities.append(opp)

    # Sort by relevance
    scored_opportunities.sort(key=lambda x: x.get("relevance_score", 0), reverse=True)
    
    # STEP 6: Store in DB
    logger.info(f"[CareerAgent] STEP 6: Storing {len(scored_opportunities)} opportunities")
    stored = await _store_opportunities_local(user_id, scored_opportunities, run_id)
    results["opportunities_stored"] = stored
    
    logger.info(f"[CareerAgent] Run {run_id} complete. Stored {stored} opportunities.")
    return results


async def _store_opportunities_local(user_id: int, opportunities: list[dict], run_id: str) -> int:
    """Store opportunities directly into local SQLite DB."""
    from app.models.database import AsyncSessionLocal, Opportunity
    stored = 0
    async with AsyncSessionLocal() as db:
        for opp_data in opportunities:
            try:
                # Skip dupes by URL
                from sqlalchemy import select
                existing = await db.execute(
                    select(Opportunity).where(
                        Opportunity.user_id == user_id,
                        Opportunity.source_url == opp_data.get("source_url", "")
                    )
                )
                if existing.scalar_one_or_none():
                    continue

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
                    stipend_or_salary=opp_data.get("stipend_or_salary", "")[:254] if opp_data.get("stipend_or_salary") else None,
                    relevance_score=float(opp_data.get("relevance_score", 0.5)),
                    matched_skills=opp_data.get("matched_skills", "[]"),
                    missing_skills=opp_data.get("missing_skills", "[]"),
                    skill_gap_summary=opp_data.get("skill_gap_summary", ""),
                    agent_run_id=run_id,
                )
                db.add(opp)
                stored += 1
            except Exception as e:
                logger.error(f"[CareerAgent] Error storing opportunity: {e}")
        await db.commit()
    return stored


# ── AWS Bedrock Agent Mode ───────────────────────────────────────────────────
async def run_agent_bedrock(user_email: str, user_id: int) -> dict:
    """Invoke AWS Bedrock Agent asynchronously."""
    try:
        import boto3
        client = boto3.client("bedrock-agent-runtime", region_name=AWS_REGION)
        session_id = f"career-{user_id}-{uuid.uuid4().hex[:8]}"
        input_text = f"""Find relevant career opportunities for this student.
Student email (Supermemory namespace): {user_email}
Student user_id (for storing results): {user_id}

Steps:
1. Use search_student_memory to get the student's skills, interests, and goals
2. Generate 6-8 targeted search queries for internships, jobs, hackathons, and courses
3. Use web_search for each query (get top 3 results each)
4. Use fetch_and_extract for each URL to get structured opportunity data
5. Use score_opportunity for each opportunity against the student profile
6. Use store_results to save the top 10 most relevant opportunities
7. Return a summary of what was found."""

        response = await asyncio.to_thread(
            client.invoke_agent,
            agentId=BEDROCK_AGENT_ID,
            agentAliasId=BEDROCK_AGENT_ALIAS_ID,
            sessionId=session_id,
            inputText=input_text,
        )
        # Stream the response
        event_stream = response.get("completion", [])
        full_response = ""
        for event in event_stream:
            if "chunk" in event:
                full_response += event["chunk"]["bytes"].decode("utf-8")
        
        return {"run_id": session_id, "summary": full_response, "mode": "bedrock"}
    except Exception as e:
        logger.error(f"[CareerAgent] Bedrock invocation error: {e}")
        return {"error": str(e), "mode": "bedrock"}


# ── Public Entry Point ────────────────────────────────────────────────────────
async def run_career_agent(user_email: str, user_id: int) -> dict:
    """Main entry point. Routes to Bedrock or local mode."""
    if USE_BEDROCK and BEDROCK_AGENT_ID:
        logger.info(f"[CareerAgent] Using AWS Bedrock Agent for {user_email}")
        return await run_agent_bedrock(user_email, user_id)
    else:
        logger.info(f"[CareerAgent] Using local ReAct loop for {user_email}")
        return await run_agent_locally(user_email, user_id)

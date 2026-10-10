"""
RetrievalOrchestrator - ported from fiwb-mvp reference architecture.
Handles parallel context retrieval from Memsapien for the chatbot.
"""
import asyncio
import logging
from typing import List, Dict, Optional
from openai import AsyncOpenAI
import os
from sqlalchemy import select
from app.models.database import AsyncSessionLocal, User
from app.intelligence.ms_client import get_sm_client
from app.services.openai_service import contextualize_query, get_openai_client

logger = logging.getLogger("uvicorn.error")

from app.services.openai_service import get_openai_client


class RetrievalOrchestrator:
    """
    Parallel retrieval of academic context, memories, and user profile
    from Memsapien. Directly ported from the reference MVP's retrieval.py.
    """

    def __init__(self, user_email: str):
        self.user_email = user_email
        self.sm = get_sm_client()
        self.user_id: Optional[int] = None

    async def _ensure_user_id(self) -> Optional[int]:
        """Fetch the numeric user ID for containerTag isolation."""
        if self.user_id:
            return self.user_id

        try:
            async with AsyncSessionLocal() as db:
                res = await db.execute(select(User).where(User.email == self.user_email))
                user = res.scalar_one_or_none()
                if user:
                    self.user_id = user.id
        except Exception as e:
            logger.error(f"[Retrieval] Error fetching user ID: {e}")

        return self.user_id


    def _merge_raw(self, r1: dict, r2: dict) -> dict:
        """Merge two Memsapien raw result dicts, deduplicating by documentId."""
        seen = set()
        merged = []
        for item in r1.get("results", []) + r2.get("results", []):
            doc_id = item.get("documentId")
            if doc_id and doc_id in seen:
                continue
            if doc_id:
                seen.add(doc_id)
            merged.append(item)
        return {"results": merged}

    async def _get_container_tags(self) -> List[str]:
        """Collect all relevant container tags for this user: user_{id}, email, and courses."""
        tags = []
        uid = await self._ensure_user_id()
        if uid:
            tags.append(f"user_{uid}")
        if self.user_email:
            tags.append(self.user_email)

        try:
            if uid:
                async with AsyncSessionLocal() as db:
                    from app.models.database import Enrollment, Course
                    en_res = await db.execute(select(Enrollment.course_id).where(Enrollment.student_id == uid))
                    for cid in en_res.scalars().all():
                        c_tag = f"course_{cid}"
                        if c_tag not in tags:
                            tags.append(c_tag)
                    
                    c_res = await db.execute(select(Course.id).where(Course.user_id == uid))
                    for cid in c_res.scalars().all():
                        c_tag = f"course_{cid}"
                        if c_tag not in tags:
                            tags.append(c_tag)
        except Exception as e:
            logger.error(f"[Retrieval] Error fetching container tags: {e}")

        return tags

    async def retrieve_context(
        self, query: str, query_type: str = "academic_question", history: List[Dict] = None
    ) -> Dict:
        """
        Searches Supermemory with multi-container scoping (user_{id}, enrolled course_{id}, user_email)
        and provides local grounding for user uploads. Strictly 1 Supermemory search call.
        """
        import re
        from app.models.database import Material

        uid = self.user_email
        search_query = query.strip()
        tags = await self._get_container_tags()

        logger.info(f"[Retrieval] Searching SM for: '{search_query}' with containerTags: {tags}")

        # 1 Supermemory call ONLY
        res = await self.sm.search(query=search_query, limit=10, user_id=uid, container_tags=tags)

        flatten = self.sm.flatten_sm
        chunks = flatten(res)

        # Dual-grounding with local DB materials for user manual uploads and chat uploads
        user_id = await self._ensure_user_id()
        if user_id:
            try:
                async with AsyncSessionLocal() as db:
                    mat_res = await db.execute(
                        select(Material).where(
                            Material.user_id == user_id,
                            Material.source.in_(["manual_upload", "chat_upload", "file"])
                        ).order_by(Material.created_at.desc()).limit(15)
                    )
                    user_mats = mat_res.scalars().all()

                    query_lower = search_query.lower()
                    backend_url = os.getenv("BACKEND_URL", "http://localhost:8002")

                    for mat in user_mats:
                        # Check if SM search already returned chunks for this material
                        already_present = any(
                            str(c.get("metadata", {}).get("material_id")) == str(mat.id)
                            for c in chunks
                        )
                        if already_present:
                            continue

                        # Check if query matches keywords in title or general upload query
                        title_words = [w for w in re.split(r'[\s._\-]+', mat.title.lower()) if len(w) > 2]
                        matches_query = any(w in query_lower for w in title_words) if title_words else False
                        is_upload_intent = any(k in query_lower for k in ["upload", "assignment", "document", "file", "pdf", "my notes", "dashboard", "attached"])

                        if matches_query or (is_upload_intent and len(chunks) < 4):
                            content_text = mat.full_text or mat.content_preview or ""
                            if content_text.strip():
                                chunks.append({
                                    "content": f"User Document: {mat.title}\n\n{content_text[:4000]}",
                                    "metadata": {
                                        "material_id": str(mat.id),
                                        "title": mat.title,
                                        "file_name": mat.title,
                                        "page_number": 1,
                                        "source": mat.source,
                                        "type": "user_upload",
                                        "source_link": mat.source_link or f"{backend_url}/profile/proxy/drive/{mat.id}"
                                    }
                                })
                                logger.info(f"[Retrieval] Added local DB grounding chunk for user material: {mat.title} (ID: {mat.id})")
            except Exception as e:
                logger.error(f"[Retrieval] Local material dual-grounding error: {e}")

        context_data = {
            "course_context":    chunks,
            "assistant_knowledge": [],
            "chat_assets":       [],
            "memories":          [],
            "profile":           [],
            "rewritten_query":   search_query,
            "mastery":           {"recent_metrics": []},
        }

        logger.info(f"[Retrieval] Found {len(chunks)} chunks for: '{search_query}'")
        return context_data

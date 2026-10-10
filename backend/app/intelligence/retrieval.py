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
from app.intelligence.ms_client import get_sm_client, _sanitize_namespace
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
        """Fetch the numeric DB user ID for local material grounding."""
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
        """Return the single user-isolated Supermemory tag: the logged-in email."""
        if self.user_email:
            return [self.user_email]
        return []

    async def retrieve_context(
        self, query: str, query_type: str = "academic_question", history: List[Dict] = None
    ) -> Dict:
        """
        Searches Supermemory only in the logged-in user's email container tag and
        provides local grounding for user uploads. Strictly 1 Supermemory search call.
        """
        import re
        from app.models.database import Material

        uid = self.user_email
        search_query = query.strip()
        tags = await self._get_container_tags()

        logger.info(f"[Retrieval] Searching SM namespace '{_sanitize_namespace(self.user_email)}' for: '{search_query}'")

        # V5: search scoped to user's email namespace
        res = await self.sm.search(
            query=search_query,
            user_email=self.user_email,
            limit=10,
        )

        flatten = self.sm.flatten_sm
        chunks = flatten(res)

        # Dual-grounding with local DB materials for user documents
        user_id = await self._ensure_user_id()
        if user_id:
            try:
                async with AsyncSessionLocal() as db:
                    mat_res = await db.execute(
                        select(Material).where(
                            Material.user_id == user_id
                        ).order_by(Material.created_at.desc()).limit(20)
                    )
                    user_mats = mat_res.scalars().all()

                    query_lower = search_query.lower()
                    backend_url = os.getenv("BACKEND_URL", "http://localhost:8002")

                    stop_words = {
                        "the", "and", "for", "with", "this", "that", "from", "what", "which", 
                        "where", "when", "how", "why", "are", "can", "could", "would", "should", 
                        "about", "explain", "tell", "show", "give", "does", "have", "been", "will"
                    }
                    query_tokens = [
                        w for w in re.split(r'[\s.,;:?!/\\()\-_"\'`]+', query_lower)
                        if len(w) >= 3 and w not in stop_words
                    ]
                    is_upload_intent = any(k in query_lower for k in [
                        "upload", "assignment", "document", "file", "pdf", "my notes", "dashboard", "attached", "manual", "lab"
                    ])

                    local_chunks = []
                    for mat in user_mats:
                        title_lower = mat.title.lower() if mat.title else ""
                        title_words = [w for w in re.split(r'[\s._\-]+', title_lower) if len(w) > 2]
                        title_match = any(t in query_lower for t in title_words) if title_words else False

                        content_text = mat.full_text or mat.content_preview or ""
                        if not content_text.strip():
                            continue

                        # If pages are separated by form feed \x0c
                        if "\x0c" in content_text:
                            pages = content_text.split("\x0c")
                        else:
                            # Split into ~2500 char sections as virtual pages
                            step = 2500
                            pages = [content_text[i:i + step] for i in range(0, len(content_text), step)]

                        scored_pages = []
                        for idx, p_text in enumerate(pages):
                            p_clean = p_text.strip()
                            if not p_clean:
                                continue
                            p_lower = p_clean.lower()
                            # Count matching query tokens in this page
                            match_count = sum(1 for tok in query_tokens if tok in p_lower)
                            scored_pages.append((match_count, idx + 1, p_clean))

                        # Sort pages by relevance score descending
                        scored_pages.sort(key=lambda x: x[0], reverse=True)

                        # Check if SM search already returned chunks for this material
                        already_in_sm = any(
                            str(c.get("metadata", {}).get("material_id")) == str(mat.id)
                            for c in chunks
                        )

                        selected_pages = []
                        if scored_pages:
                            best_score, best_pno, best_txt = scored_pages[0]
                            if best_score > 0:
                                # High token overlap on this page
                                selected_pages.append((best_pno, best_txt))
                                # Also include 2nd best page if strong score
                                if len(scored_pages) > 1 and scored_pages[1][0] >= 2:
                                    selected_pages.append((scored_pages[1][1], scored_pages[1][2]))
                            elif (title_match or is_upload_intent) and not already_in_sm and len(chunks) + len(local_chunks) < 6:
                                # Include first page as default
                                selected_pages.append((scored_pages[0][1], scored_pages[0][2]))

                        for page_no, page_content in selected_pages:
                            # Avoid duplicate chunk
                            chunk_preview = page_content.strip()
                            local_chunks.append({
                                "content": f"Document: {mat.title} (Page {page_no})\n\n{chunk_preview}",
                                "metadata": {
                                    "material_id": str(mat.id),
                                    "title": mat.title,
                                    "file_name": mat.title,
                                    "page_number": page_no,
                                    "source": mat.source,
                                    "type": "academic_material",
                                    "source_link": mat.source_link or f"{backend_url}/profile/proxy/drive/{mat.id}"
                                }
                            })
                            logger.info(f"[Retrieval] Added local DB grounding chunk for {mat.title} (ID: {mat.id}, Page: {page_no})")

                    # Add local chunks up to limit
                    for lc in local_chunks:
                        if len(chunks) < 12:
                            chunks.append(lc)
            except Exception as e:
                logger.error(f"[Retrieval] Local material dual-grounding error: {e}")

        # Resolve accurate page numbers for all document chunks using material text
        try:
            mat_ids_to_fetch = set()
            for c in chunks:
                m_meta = c.get("metadata", {})
                mid = m_meta.get("material_id")
                p_no = m_meta.get("page_number")
                if mid and (p_no is None or p_no == 1):
                    try:
                        mat_ids_to_fetch.add(int(mid))
                    except (ValueError, TypeError):
                        pass

            if mat_ids_to_fetch:
                async with AsyncSessionLocal() as db:
                    m_records = await db.execute(select(Material).where(Material.id.in_(mat_ids_to_fetch)))
                    m_map = {m.id: m for m in m_records.scalars().all()}

                    for c in chunks:
                        m_meta = c.get("metadata", {})
                        mid_raw = m_meta.get("material_id")
                        if not mid_raw:
                            continue
                        try:
                            mid_int = int(mid_raw)
                        except (ValueError, TypeError):
                            continue

                        mat_obj = m_map.get(mid_int)
                        if not mat_obj or not mat_obj.full_text or "\x0c" not in mat_obj.full_text:
                            continue

                        doc_pages = [p.lower() for p in mat_obj.full_text.split("\x0c")]
                        content_txt = c.get("content", "")
                        
                        # 1. Exact phrase/line matching
                        lines = [l.strip().lower() for l in content_txt.split("\n") if len(l.strip()) > 15]
                        matched_page = None
                        for line in lines:
                            search_snippet = line[:35]
                            for p_idx, p_str in enumerate(doc_pages):
                                if search_snippet in p_str:
                                    matched_page = p_idx + 1
                                    break
                            if matched_page:
                                break

                        # 2. Token overlap fallback
                        if not matched_page:
                            tokens = [w for w in re.split(r'\W+', content_txt.lower()) if len(w) > 4]
                            if tokens:
                                scores = [sum(1 for t in tokens if t in p_str) for p_str in doc_pages]
                                best_score = max(scores) if scores else 0
                                if best_score > 3:
                                    matched_page = scores.index(best_score) + 1

                        if matched_page:
                            m_meta["page_number"] = matched_page
                            logger.info(f"[Retrieval] Stamped detected Page {matched_page} for {mat_obj.title} chunk")
        except Exception as pe:
            logger.error(f"[Retrieval] Page resolution error: {pe}")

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

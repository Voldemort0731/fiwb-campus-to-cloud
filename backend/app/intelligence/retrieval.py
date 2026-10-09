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
        self.openai = get_openai_client()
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

    async def retrieve_context(
        self, query: str, query_type: str = "academic_question", history: List[Dict] = None
    ) -> Dict:
        """
        Searches Supermemory using the current query only.
        Searches the entire org (no containerTag filter) so all uploaded docs are found.
        """
        uid = self.user_email
        search_query = query.strip()

        logger.info(f"[Retrieval] Searching SM for: '{search_query}'")

        # Search WITHOUT containerTag so all docs in the org are included
        res = await self.sm.search(query=search_query, limit=5, user_id=uid)

        flatten = self.sm.flatten_sm
        chunks = flatten(res)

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

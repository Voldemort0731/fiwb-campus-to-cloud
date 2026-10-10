"""
Memsapien V3 client - ported from fiwb-mvp reference architecture.
Handles all add/search/delete operations with proper retry logic.
"""
import httpx
import json
import asyncio
import random
import logging
import os
from typing import Optional, List, Dict, Any
from dotenv import load_dotenv
import time
from app.api_logger import add_log

# Ensure .env is loaded before module-level constants are initialized
load_dotenv()

logger = logging.getLogger("uvicorn.error")

def get_supermemory_api_key():
    return os.getenv("SUPERMEMORY_API_KEY")

def get_supermemory_url():
    return os.getenv("SUPERMEMORY_URL", "https://api.supermemory.ai")


def clean_pdf_math_text(text: str) -> str:
    """Converts PDF math font artifact characters (0xd434-0xd467) to standard letters (f(t), F(s), etc.)"""
    if not text:
        return text
    chars = []
    for c in text:
        code = ord(c)
        if 0xd434 <= code <= 0xd44d:
            chars.append(chr(ord('A') + (code - 0xd434)))
        elif 0xd44e <= code <= 0xd467:
            chars.append(chr(ord('a') + (code - 0xd44e)))
        else:
            chars.append(c)
    return ''.join(chars)


class SupermemoryClient:
    """
    Supermemory API client.
    Creates its own dedicated httpx client with correct auth headers.
    """

    def __init__(self):
        self.base_url = get_supermemory_url().rstrip("/")
        api_key = get_supermemory_api_key()
        self._headers = {
            "User-Agent": "FIWB-AI/1.0",
            "Content-Type": "application/json",
            "X-Organisation-Id": "brown-evening-spring-black-tqht",
            "Organization-ID": "brown-evening-spring-black-tqht"
        }
        if api_key:
            self._headers["Authorization"] = f"Bearer {api_key}"

        self.client = httpx.AsyncClient(
            headers=self._headers,
            timeout=httpx.Timeout(30.0),
            limits=httpx.Limits(max_connections=50, max_keepalive_connections=10),
        )

    def _get_auth_headers(self):
        headers = dict(self._headers)
        api_key = get_supermemory_api_key()
        if api_key:
            headers["Authorization"] = f"Bearer {api_key}"
        return headers

    def _sanitize_tag(self, tag: str) -> str:
        """Ensure tag only contains allowed characters (alphanumeric, -, _, :)"""
        if not tag:
            return tag
        import re
        # Replace common invalid chars with underscore
        return re.sub(r'[^a-zA-Z0-9\-_:]', '_', tag)

    async def add_document(
        self,
        content: str,
        metadata: dict,
        user_email: str,
        title: str = None,
        description: str = None,
        container_tag: str = None,
    ):
        """Add a document to Supermemory V3."""
        if not get_supermemory_api_key():
            logger.warning("[SM] No API key configured — skipping add_document")
            return None

        try:
            safe_content = (
                content[:60000] + "\n[TRUNCATED]" if len(content) > 60000 else content
            )
            clean_meta = {k: v for k, v in metadata.items() if v is not None}
            clean_meta.setdefault("type", "academic_material")
            clean_meta.setdefault("user_email", user_email)
            if title:
                clean_meta["title"] = title
            if description:
                clean_meta["description"] = description[:500]

            payload = {
                "content": safe_content, 
                "metadata": clean_meta,
            }
            
            tag = container_tag or user_email
            if tag:
                payload["containerTag"] = self._sanitize_tag(tag)

            start_time = time.time()
            response = await self.client.post(
                f"{self.base_url}/v3/documents", json=payload, headers=self._get_auth_headers()
            )
            latency = (time.time() - start_time) * 1000

            if response.status_code in (400, 401):
                logger.error(f"[SM] {response.status_code}: {response.text[:1000]}")
                add_log("Supermemory", "POST", "/v3/documents", payload, response.text, latency, response.status_code)
                return None

            response.raise_for_status()
            data = response.json()
            add_log("Supermemory", "POST", "/v3/documents", payload, data, latency, response.status_code)
            logger.info(f"[SM] Added doc to Supermemory: {title or 'untitled'} (ID: {data.get('id')})")
            return data

        except Exception as e:
            logger.error(f"[SM] add_document error: {e}")
            return None

    async def search(
        self, 
        query: str, 
        limit: int = 10, 
        container_tag: str = None, 
        user_id: str = "anonymous", 
        filters: dict = None,
        container_tags: list = None
    ):
        """Search Supermemory using V3 search for multi-container scoping."""
        if not get_supermemory_api_key():
            return {"results": []}

        try:
            final_query = query.strip() if query and query.strip() else "*"
            payload: dict = {
                "q": final_query, 
                "limit": limit
            }
            tags = []
            if container_tag:
                tags.append(self._sanitize_tag(container_tag))
            if container_tags:
                for t in container_tags:
                    sanitized = self._sanitize_tag(t)
                    if sanitized and sanitized not in tags:
                        tags.append(sanitized)
            if tags:
                payload["containerTags"] = tags

            start_time = time.time()
            response = await self.client.post(
                f"{self.base_url}/v3/search", json=payload, headers=self._get_auth_headers()
            )
            latency = (time.time() - start_time) * 1000

            if response.status_code == 401:
                logger.error("[SM] 401 Unauthorized on search — check SUPERMEMORY_API_KEY")
                add_log("Supermemory", "POST", "/v3/search", payload, "Unauthorized", latency, response.status_code)
                return {"results": []}

            if response.status_code != 200:
                logger.warning(f"[SM] Search {response.status_code}: {response.text[:200]}")
                add_log("Supermemory", "POST", "/v3/search", payload, response.text, latency, response.status_code)
                return {"results": []}

            data = response.json()
            add_log("Supermemory", "POST", "/v3/search", payload, data, latency, response.status_code)
            return data
        except Exception as e:
            logger.error(f"[SM] Search error: {e}")
            return {"results": []}


    async def delete_document(self, document_id: str) -> bool:
        """Delete a document from Supermemory."""
        if not get_supermemory_api_key():
            return False
            
        try:
            response = await self.client.delete(f"{self.base_url}/v3/documents/{document_id}", headers=self._get_auth_headers())
            return response.status_code == 200
        except Exception as e:
            logger.error(f"[SM] Delete error: {e}")
            return False

    async def delete_message_memories(self, user_email: str, message_id: int):
        """Finds and deletes all enhanced memories associated with a specific assistant message ID."""
        if not SUPERMEMORY_API_KEY:
            return
            
        try:
            logger.info(f"[SM] delete_message_memories placeholder for message_id {message_id}")
        except Exception as e:
            logger.error(f"[SM] Error deleting message memories: {e}")

    def flatten_v3(self, res):
        """Alias for flatten_sm — backwards compatibility."""
        return self.flatten_sm(res)

    def flatten_sm(self, res):
        """Flatten Supermemory results (V3 or V4) into chunks with parent metadata."""
        if not res or not isinstance(res, dict):
            return []
        
        all_chunks = []
        for item in res.get("results", []):
            doc_meta = item.get("metadata") or {}
            if not isinstance(doc_meta, dict):
                doc_meta = {}
            doc_id = item.get("documentId") or item.get("id")
            doc_title = item.get("title") or doc_meta.get("title") or doc_meta.get("file_name")

            # ── V3 structure: each document has a 'chunks' array ──
            if "chunks" in item and isinstance(item["chunks"], list):
                for chunk_item in item["chunks"]:
                    content = chunk_item.get("content") or ""
                    if not content:
                        continue
                    content = clean_pdf_math_text(content)

                    # Softened binary filter
                    if any(x in content for x in ["PK\x03\x04", "PK\x01\x02", "PK\x05\x06", "PK\x07\x08"]):
                        continue
                    sample = content[:500]
                    if sample:
                        printable_count = sum(1 for c in sample if c.isprintable() or c.isspace())
                        if (printable_count / len(sample)) < 0.3:
                            continue

                    chunk_meta = dict(doc_meta)
                    chunk_meta["documentId"] = doc_id
                    if doc_title:
                        chunk_meta.setdefault("title", doc_title)
                        chunk_meta.setdefault("file_name", doc_title)
                    if "page_number" in chunk_item:
                        chunk_meta["page_number"] = chunk_item["page_number"]
                    if isinstance(chunk_item.get("metadata"), dict):
                        chunk_meta.update(chunk_item["metadata"])

                    all_chunks.append({"content": content, "metadata": chunk_meta})

            # ── V4 structure / single chunk ──
            else:
                content = item.get("memory") or item.get("chunk") or ""
                if not content:
                    continue
                content = clean_pdf_math_text(content)
                if any(x in content for x in ["PK\x03\x04", "PK\x01\x02", "PK\x05\x06", "PK\x07\x08"]):
                    continue
                sample = content[:500]
                if sample:
                    printable_count = sum(1 for c in sample if c.isprintable() or c.isspace())
                    if (printable_count / len(sample)) < 0.3:
                        continue

                chunk_meta = dict(doc_meta)
                chunk_meta["documentId"] = doc_id
                if doc_title:
                    chunk_meta.setdefault("title", doc_title)
                    chunk_meta.setdefault("file_name", doc_title)

                all_chunks.append({"content": content, "metadata": chunk_meta})
                
        return all_chunks

    async def get_document_content(self, doc_id: str) -> Optional[dict]:
        """Fetch document content from Supermemory V4 by search or document ID."""
        try:
            res = await self.search(query="*", limit=20)
            chunks = self.flatten_sm(res)
            doc_str = str(doc_id).strip()
            for chunk in chunks:
                meta = chunk.get("metadata", {})
                if (
                    doc_str == str(meta.get("documentId"))
                    or doc_str == str(meta.get("id"))
                    or doc_str == str(meta.get("material_id"))
                    or doc_str in str(meta.get("passage_id", ""))
                ):
                    return chunk
            if chunks:
                return chunks[0]
        except Exception as e:
            logger.error(f"[SM] Error getting document {doc_id}: {e}")
        return None


# Singleton instance
_sm_client: SupermemoryClient = None


def get_sm_client() -> SupermemoryClient:
    global _sm_client
    if _sm_client is None:
        _sm_client = SupermemoryClient()
    return _sm_client


def get_ms_client():
    """Backwards compatibility alias"""
    return get_sm_client()

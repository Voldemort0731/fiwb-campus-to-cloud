"""
Supermemory V5 client.
- Namespace = user email -> strict per-user data isolation
- Add:    POST /ns/{namespace}/document
- Search: POST /ns/{namespace}/search  (hybrid mode by default)
- Profile: POST /ns/{namespace}/profile
"""
import httpx
import re
import json
import logging
import os
import time
from typing import Optional, List
from dotenv import load_dotenv
from app.api_logger import add_log

load_dotenv()

logger = logging.getLogger("uvicorn.error")


def get_supermemory_api_key() -> str:
    return os.getenv("SUPERMEMORY_API_KEY", "")


def get_supermemory_base_url() -> str:
    return os.getenv("SUPERMEMORY_URL", "https://api.supermemory.ai").rstrip("/")


def _sanitize_namespace(email: str) -> str:
    """Convert an email to a valid v5 namespace: student@fiwb.edu -> student_fiwb_edu"""
    if not email:
        return "default"
    return re.sub(r"[^a-zA-Z0-9\-_]", "_", email)


def clean_pdf_math_text(text: str) -> str:
    if not text:
        return text
    chars = []
    for c in text:
        code = ord(c)
        if 0xD434 <= code <= 0xD44D:
            chars.append(chr(ord("A") + (code - 0xD434)))
        elif 0xD44E <= code <= 0xD467:
            chars.append(chr(ord("a") + (code - 0xD44E)))
        else:
            chars.append(c)
    return "".join(chars)


class SupermemoryClient:
    """Supermemory V5 API client. Every call scoped to user email namespace."""

    def __init__(self):
        self.base_url = get_supermemory_base_url()
        self._http = httpx.AsyncClient(
            timeout=httpx.Timeout(60.0),
            limits=httpx.Limits(max_connections=50, max_keepalive_connections=10),
        )

    def _headers(self) -> dict:
        h = {"Content-Type": "application/json", "User-Agent": "FIWB-AI/2.0"}
        api_key = get_supermemory_api_key()
        if api_key:
            h["Authorization"] = f"Bearer {api_key}"
        return h

    def _ns_url(self, user_email: str, path: str) -> str:
        ns = _sanitize_namespace(user_email)
        return f"{self.base_url}/ns/{ns}/{path.lstrip('/')}"

    async def add_document(
        self,
        content: str,
        metadata: dict = None,
        user_email: str = None,
        title: str = None,
        description: str = None,
        container_tag: str = None,  # legacy fallback
        doc_id: str = None,
        dreaming: str = "dynamic",
    ) -> Optional[dict]:
        if not get_supermemory_api_key():
            logger.warning("[SM] No API key -- skipping add_document")
            return None
        metadata = metadata or {}
        user_email = user_email or metadata.get("user_email") or container_tag or "default"
        try:
            clean_meta = {k: v for k, v in metadata.items() if v is not None}
            clean_meta.setdefault("type", "academic_material")
            clean_meta.setdefault("user_email", user_email)
            if title:
                clean_meta["title"] = title
            if description:
                clean_meta["description"] = description[:500]

            payload: dict = {
                "content": content,
                "metadata": clean_meta,
                "dreaming": dreaming,
            }
            if doc_id:
                payload["id"] = str(doc_id)

            url = self._ns_url(user_email, "document")
            start = time.time()
            resp = await self._http.post(url, json=payload, headers=self._headers())
            latency = (time.time() - start) * 1000

            if resp.status_code in (400, 401):
                logger.error(f"[SM] {resp.status_code}: {resp.text[:500]}")
                add_log("Supermemory", "POST", url, payload, resp.text, latency, resp.status_code)
                return None
            resp.raise_for_status()
            data = resp.json()
            add_log("Supermemory", "POST", url, payload, data, latency, resp.status_code)
            logger.info(f"[SM] Added doc ns={_sanitize_namespace(user_email)} title={title or 'untitled'} id={doc_id or data.get('id')}")
            return data
        except Exception as e:
            logger.error(f"[SM] add_document error: {e}")
            return None

    async def upload_file(
        self,
        file_bytes: bytes,
        filename: str,
        user_email: str = None,
        metadata: dict = None,
        title: str = None,
        doc_id: str = None,
        dreaming: str = "dynamic",
    ) -> Optional[dict]:
        """
        Uploads a raw file (PDF, DOCX, PPTX, etc.) directly to Supermemory V5 via:
        POST /ns/{namespace}/document/file (multipart/form-data)
        Supermemory parses, extracts, and indexes all pages automatically up to 50MB.
        """
        if not get_supermemory_api_key():
            logger.warning("[SM] No API key -- skipping upload_file")
            return None
        metadata = metadata or {}
        user_email = user_email or metadata.get("user_email") or "default"
        try:
            clean_meta = {k: v for k, v in metadata.items() if v is not None}
            clean_meta.setdefault("type", "academic_material")
            clean_meta.setdefault("user_email", user_email)
            if title:
                clean_meta["title"] = title

            headers = {"User-Agent": "FIWB-AI/2.0"}
            api_key = get_supermemory_api_key()
            if api_key:
                headers["Authorization"] = f"Bearer {api_key}"

            files = {"file": (filename, file_bytes)}
            data = {
                "metadata": json.dumps(clean_meta),
                "dreaming": dreaming,
            }

            url = self._ns_url(user_email, "document/file")
            start = time.time()
            resp = await self._http.post(url, files=files, data=data, headers=headers)
            latency = (time.time() - start) * 1000

            if resp.status_code in (400, 401):
                logger.error(f"[SM] upload_file {resp.status_code}: {resp.text[:500]}")
                add_log("Supermemory", "POST", url, {"filename": filename, "meta": clean_meta}, resp.text, latency, resp.status_code)
                return None
            resp.raise_for_status()
            res_data = resp.json()
            add_log("Supermemory", "POST", url, {"filename": filename, "meta": clean_meta}, res_data, latency, resp.status_code)
            logger.info(f"[SM] Uploaded file ns={_sanitize_namespace(user_email)} filename={filename} id={res_data.get('id')}")
            return res_data
        except Exception as e:
            logger.error(f"[SM] upload_file error: {e}")
            return None

    async def search(
        self,
        query: str,
        user_email: str = None,
        limit: int = 10,
        search_mode: str = "hybrid",
        container_tag: str = None,   # legacy fallback
        container_tags: list = None, # legacy fallback
        user_id: str = None,         # legacy fallback
        filters: dict = None,        # legacy, ignored
    ) -> dict:
        if not get_supermemory_api_key():
            return {"results": []}
        user_email = user_email or user_id or container_tag or (container_tags[0] if container_tags else None) or "default"
        try:
            final_query = (query or "").strip() or "*"
            payload = {"query": final_query, "limit": limit, "searchMode": search_mode}
            url = self._ns_url(user_email, "search")
            start = time.time()
            resp = await self._http.post(url, json=payload, headers=self._headers())
            latency = (time.time() - start) * 1000

            if resp.status_code == 401:
                logger.error("[SM] 401 Unauthorized -- check SUPERMEMORY_API_KEY")
                add_log("Supermemory", "POST", url, payload, "Unauthorized", latency, 401)
                return {"results": []}
            if resp.status_code != 200:
                logger.warning(f"[SM] Search {resp.status_code}: {resp.text[:200]}")
                add_log("Supermemory", "POST", url, payload, resp.text, latency, resp.status_code)
                return {"results": []}
            data = resp.json()
            add_log("Supermemory", "POST", url, payload, data, latency, resp.status_code)
            return data
        except Exception as e:
            logger.error(f"[SM] search error: {e}")
            return {"results": []}

    async def get_profile(self, user_email: str) -> dict:
        if not get_supermemory_api_key():
            return {}
        try:
            url = self._ns_url(user_email, "profile")
            resp = await self._http.post(url, json={}, headers=self._headers())
            if resp.status_code == 200:
                return resp.json().get("profile", {})
        except Exception as e:
            logger.error(f"[SM] get_profile error: {e}")
        return {}

    async def delete_document(self, document_id: str, user_email: str = None) -> bool:
        if not get_supermemory_api_key() or not user_email:
            return False
        try:
            url = self._ns_url(user_email, "document")
            resp = await self._http.request("DELETE", url, json={"ids": [document_id]}, headers=self._headers())
            return resp.status_code == 200
        except Exception as e:
            logger.error(f"[SM] delete_document error: {e}")
            return False

    def flatten_sm(self, res: dict) -> List[dict]:
        if not res or not isinstance(res, dict):
            return []
        all_chunks = []
        for item in res.get("results", []):
            doc_meta = item.get("metadata") or {}
            if not isinstance(doc_meta, dict):
                doc_meta = {}
            doc_id = item.get("id") or item.get("documentId")
            doc_title = item.get("title") or doc_meta.get("title") or doc_meta.get("file_name")

            if "chunks" in item and isinstance(item["chunks"], list):
                for chunk_item in item["chunks"]:
                    content = chunk_item.get("content") or ""
                    if not content or self._is_binary_noise(content):
                        continue
                    content = clean_pdf_math_text(content)
                    chunk_meta = dict(doc_meta)
                    chunk_meta["documentId"] = doc_id
                    if doc_title:
                        chunk_meta.setdefault("title", doc_title)
                        chunk_meta.setdefault("file_name", doc_title)
                    all_chunks.append({"content": content, "metadata": chunk_meta})
            else:
                content = item.get("memory") or item.get("chunk") or item.get("content") or ""
                if not content or self._is_binary_noise(content):
                    continue
                content = clean_pdf_math_text(content)
                chunk_meta = dict(doc_meta)
                chunk_meta["documentId"] = doc_id
                if doc_title:
                    chunk_meta.setdefault("title", doc_title)
                    chunk_meta.setdefault("file_name", doc_title)
                all_chunks.append({"content": content, "metadata": chunk_meta})
        return all_chunks

    def flatten_v3(self, res: dict) -> List[dict]:
        return self.flatten_sm(res)

    def _is_binary_noise(self, content: str) -> bool:
        if any(x in content for x in ["PK\x03\x04", "PK\x01\x02", "PK\x05\x06", "PK\x07\x08"]):
            return True
        sample = content[:500]
        if sample:
            printable = sum(1 for c in sample if c.isprintable() or c.isspace())
            if (printable / len(sample)) < 0.3:
                return True
        return False

    async def get_document_content(self, doc_id: str, user_email: str = None) -> Optional[dict]:
        try:
            res = await self.search(query="*", user_email=user_email or "default", limit=20)
            chunks = self.flatten_sm(res)
            doc_str = str(doc_id).strip()
            for chunk in chunks:
                meta = chunk.get("metadata", {})
                if doc_str == str(meta.get("documentId")) or doc_str == str(meta.get("material_id")):
                    return chunk
            return chunks[0] if chunks else None
        except Exception as e:
            logger.error(f"[SM] get_document_content error: {e}")
        return None

    async def delete_message_memories(self, user_email: str, message_id: int):
        logger.info(f"[SM] delete_message_memories placeholder for message_id {message_id}")


_sm_client: Optional[SupermemoryClient] = None


def get_sm_client() -> SupermemoryClient:
    global _sm_client
    if _sm_client is None:
        _sm_client = SupermemoryClient()
    return _sm_client


def get_ms_client() -> SupermemoryClient:
    """Backwards-compatibility alias."""
    return get_sm_client()

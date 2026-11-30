"""Lambda Tool: search_student_memory — queries Supermemory for student career profile."""
import os, json, asyncio, re
import httpx

SUPERMEMORY_URL = os.getenv("SUPERMEMORY_URL", "https://api.supermemory.ai")
SUPERMEMORY_API_KEY = os.getenv("SUPERMEMORY_API_KEY", "")

def _sanitize_namespace(email: str) -> str:
    return re.sub(r"[^a-zA-Z0-9\-_]", "_", email) if email else "default"

async def search_student_memory_async(user_email: str, query: str, limit: int = 10) -> dict:
    ns = _sanitize_namespace(user_email)
    url = f"{SUPERMEMORY_URL}/ns/{ns}/search"
    headers = {"Authorization": f"Bearer {SUPERMEMORY_API_KEY}", "Content-Type": "application/json"}
    async with httpx.AsyncClient(timeout=30) as client:
        try:
            resp = await client.post(url, json={"query": query, "limit": limit, "searchMode": "hybrid"}, headers=headers)
            return resp.json() if resp.status_code == 200 else {"results": []}
        except Exception:
            return {"results": []}

async def get_student_career_profile_async(user_email: str) -> dict:
    queries = {
        "interests": "career goals interests preferred domain industry",
        "skills": "programming languages tools frameworks technologies skills",
        "projects": "projects built created developed worked on",
        "education": "courses subjects studied grades achievements certifications",
    }
    results = await asyncio.gather(*[search_student_memory_async(user_email, q, 5) for q in queries.values()])
    profile = {}
    for key, res in zip(queries.keys(), results):
        chunks = []
        for item in res.get("results", []):
            if "chunks" in item:
                chunks.extend([c.get("content", "") for c in item["chunks"][:2]])
            elif item.get("memory") or item.get("content"):
                chunks.append(item.get("memory") or item.get("content", ""))
        profile[key] = " | ".join(chunks[:3]) if chunks else ""
    return profile

def lambda_handler(event, context):
    props = event.get("requestBody", {}).get("content", {}).get("application/json", {}).get("properties", [])
    params = {p["name"]: p["value"] for p in props}
    result = asyncio.run(search_student_memory_async(params.get("user_email", ""), params.get("query", "career")))
    return {"messageVersion": "1.0", "response": {"actionGroup": event.get("actionGroup"), "apiPath": event.get("apiPath"), "httpMethod": event.get("httpMethod"), "httpStatusCode": 200, "responseBody": {"application/json": {"body": json.dumps(result)}}}}

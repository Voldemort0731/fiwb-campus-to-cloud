"""Lambda Tool: web_search — SerpAPI web search for jobs/internships/courses."""
import os, json, asyncio
import httpx

SERPAPI_KEY = os.getenv("SERPAPI_KEY", "")

async def web_search_async(query: str, num_results: int = 5) -> list:
    if not SERPAPI_KEY:
        return [{"title": f"[Demo] Result for: {query}", "url": "https://internshala.com/internships/", "snippet": "Explore internship opportunities tailored to your skills."}]
    async with httpx.AsyncClient(timeout=30) as client:
        try:
            resp = await client.get("https://serpapi.com/search", params={"q": query, "api_key": SERPAPI_KEY, "num": num_results, "gl": "in", "hl": "en"})
            if resp.status_code == 200:
                return [{"title": r.get("title",""), "url": r.get("link",""), "snippet": r.get("snippet","")} for r in resp.json().get("organic_results", [])]
        except Exception:
            pass
    return []

def lambda_handler(event, context):
    props = event.get("requestBody", {}).get("content", {}).get("application/json", {}).get("properties", [])
    params = {p["name"]: p["value"] for p in props}
    results = asyncio.run(web_search_async(params.get("query", ""), int(params.get("num_results", 5))))
    return {"messageVersion": "1.0", "response": {"actionGroup": event.get("actionGroup"), "apiPath": event.get("apiPath"), "httpMethod": event.get("httpMethod"), "httpStatusCode": 200, "responseBody": {"application/json": {"body": json.dumps({"results": results})}}}}

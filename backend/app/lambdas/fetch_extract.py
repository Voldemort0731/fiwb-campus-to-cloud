"""Lambda Tool: fetch_and_extract — fetches a URL and extracts structured opportunity data via LLM."""
import os, json, asyncio, re
import httpx

OPENAI_API_KEY = os.getenv("OPENAI_API_KEY", "")

async def fetch_page_text(url: str) -> str:
    try:
        async with httpx.AsyncClient(timeout=15, follow_redirects=True) as client:
            resp = await client.get(url, headers={"User-Agent": "Mozilla/5.0 (compatible; FiWbAI-Agent/1.0)"})
            if resp.status_code == 200:
                text = re.sub(r'<[^>]+>', ' ', resp.text[:20000])
                return re.sub(r'\s+', ' ', text).strip()[:8000]
    except Exception:
        pass
    return ""

async def extract_opportunity_async(url: str, title: str = "", snippet: str = "") -> dict:
    page_text = await fetch_page_text(url) or snippet
    prompt = f"""Extract structured data from this job/internship/course/hackathon listing.
URL: {url}
Title hint: {title}
Content: {page_text}

Return ONLY valid JSON:
{{"title":"exact title","company":"company name","type":"job|internship|course|hackathon|scholarship","location":"city or remote","skills_required":["skill1"],"stipend_or_salary":"₹25k/mo or null","deadline":"YYYY-MM-DD or null","description":"2-3 sentence summary","source_url":"{url}"}}"""

    if not OPENAI_API_KEY:
        return {"title": title or "Opportunity", "company": "Unknown", "type": "internship", "location": "India", "skills_required": [], "stipend_or_salary": None, "deadline": None, "description": snippet, "source_url": url}

    async with httpx.AsyncClient(timeout=30) as client:
        try:
            resp = await client.post("https://api.openai.com/v1/chat/completions",
                json={"model": "gpt-4o-mini", "messages": [{"role": "user", "content": prompt}], "response_format": {"type": "json_object"}, "max_tokens": 500},
                headers={"Authorization": f"Bearer {OPENAI_API_KEY}", "Content-Type": "application/json"})
            if resp.status_code == 200:
                return json.loads(resp.json()["choices"][0]["message"]["content"])
        except Exception:
            pass
    return {"title": title, "source_url": url, "type": "internship", "skills_required": [], "description": snippet}

def lambda_handler(event, context):
    props = event.get("requestBody", {}).get("content", {}).get("application/json", {}).get("properties", [])
    params = {p["name"]: p["value"] for p in props}
    result = asyncio.run(extract_opportunity_async(params.get("url",""), params.get("title",""), params.get("snippet","")))
    return {"messageVersion": "1.0", "response": {"actionGroup": event.get("actionGroup"), "apiPath": event.get("apiPath"), "httpMethod": event.get("httpMethod"), "httpStatusCode": 200, "responseBody": {"application/json": {"body": json.dumps(result)}}}}

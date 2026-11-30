"""Lambda Tool: score_opportunity — scores opportunity relevance against student profile."""
import os, json, asyncio
import httpx

OPENAI_API_KEY = os.getenv("OPENAI_API_KEY", "")

async def score_opportunity_async(opportunity: dict, student_profile: dict) -> dict:
    prompt = f"""You are a career advisor for Indian college students. Evaluate this opportunity.

STUDENT:
- Interests: {student_profile.get('interests','Not specified')}
- Skills: {student_profile.get('skills','Not specified')}
- Projects: {student_profile.get('projects','Not specified')}
- Education: {student_profile.get('education','Not specified')}

OPPORTUNITY:
- Title: {opportunity.get('title')}
- Company: {opportunity.get('company')}
- Type: {opportunity.get('type')}
- Required Skills: {opportunity.get('skills_required',[])}
- Description: {opportunity.get('description','')}

Return ONLY valid JSON:
{{"relevance_score":0.0,"matched_skills":[],"missing_skills":[],"skill_gap_summary":"2 sentence summary","why_good_fit":"1 sentence","recommended_courses":[{{"skill":"Tableau","course":"Tableau for Beginners","platform":"Coursera","hours":8}}]}}"""

    if not OPENAI_API_KEY:
        return {"relevance_score": 0.65, "matched_skills": [], "missing_skills": [], "skill_gap_summary": "Analysis requires API key.", "why_good_fit": "Potential match based on profile.", "recommended_courses": []}

    async with httpx.AsyncClient(timeout=30) as client:
        try:
            resp = await client.post("https://api.openai.com/v1/chat/completions",
                json={"model": "gpt-4o-mini", "messages": [{"role": "user", "content": prompt}], "response_format": {"type": "json_object"}, "max_tokens": 600},
                headers={"Authorization": f"Bearer {OPENAI_API_KEY}", "Content-Type": "application/json"})
            if resp.status_code == 200:
                return json.loads(resp.json()["choices"][0]["message"]["content"])
        except Exception:
            pass
    return {"relevance_score": 0.5, "matched_skills": [], "missing_skills": [], "skill_gap_summary": "Could not analyze.", "why_good_fit": "", "recommended_courses": []}

def lambda_handler(event, context):
    props = event.get("requestBody", {}).get("content", {}).get("application/json", {}).get("properties", [])
    params = {p["name"]: p["value"] for p in props}
    result = asyncio.run(score_opportunity_async(json.loads(params.get("opportunity","{}")), json.loads(params.get("student_profile","{}"))))
    return {"messageVersion": "1.0", "response": {"actionGroup": event.get("actionGroup"), "apiPath": event.get("apiPath"), "httpMethod": event.get("httpMethod"), "httpStatusCode": 200, "responseBody": {"application/json": {"body": json.dumps(result)}}}}

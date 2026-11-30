"""Lambda Tool: store_results — stores crawled opportunities via FastAPI internal endpoint."""
import os, json, asyncio
import httpx

BACKEND_URL = os.getenv("BACKEND_URL", "http://localhost:8002")
INTERNAL_SECRET = os.getenv("INTERNAL_SECRET", "lambda-internal-secret")

async def store_opportunities_async(user_id: int, opportunities: list, agent_run_id: str = "") -> dict:
    async with httpx.AsyncClient(timeout=30) as client:
        try:
            resp = await client.post(f"{BACKEND_URL}/career/internal/store",
                json={"user_id": user_id, "opportunities": opportunities, "agent_run_id": agent_run_id},
                headers={"X-Internal-Secret": INTERNAL_SECRET})
            return resp.json() if resp.status_code == 200 else {"stored": 0, "error": resp.text}
        except Exception as e:
            return {"stored": 0, "error": str(e)}

def lambda_handler(event, context):
    props = event.get("requestBody", {}).get("content", {}).get("application/json", {}).get("properties", [])
    params = {p["name"]: p["value"] for p in props}
    result = asyncio.run(store_opportunities_async(int(params.get("user_id", 0)), json.loads(params.get("opportunities","[]")), params.get("agent_run_id","")))
    return {"messageVersion": "1.0", "response": {"actionGroup": event.get("actionGroup"), "apiPath": event.get("apiPath"), "httpMethod": event.get("httpMethod"), "httpStatusCode": 200, "responseBody": {"application/json": {"body": json.dumps(result)}}}}

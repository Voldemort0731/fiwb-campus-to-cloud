import time, json, httpx

BASE_URL = "http://13.233.208.165"

print("=== PART 2: LIVE FLOW VERIFICATION ===")

client = httpx.Client(base_url=BASE_URL, timeout=30.0)

# 1. Health and Docs
t0 = time.time()
r_health = client.get("/health")
t_health = (time.time() - t0) * 1000

t0 = time.time()
r_docs = client.get("/docs")
t_docs = (time.time() - t0) * 1000

print(f"GET /health: status={r_health.status_code}, latency={t_health:.1f}ms, body={r_health.text.strip()}")
print(f"GET /docs: status={r_docs.status_code}, latency={t_docs:.1f}ms")

# 2. Login via static auth
t0 = time.time()
r_login = client.post("/auth/login", json={"username": "student", "password": "123"})
t_login = (time.time() - t0) * 1000
print(f"POST /auth/login: status={r_login.status_code}, latency={t_login:.1f}ms")
token = r_login.json().get("token") if r_login.status_code == 200 else None
print(f"Token obtained: {'YES' if token else 'NO'}")

headers = {"Authorization": f"Bearer {token}"} if token else {}

# 3. Test Career Routes
routes_tested = []

# a. GET /career/opportunities
t0 = time.time()
r_opps = client.get("/career/opportunities", headers=headers)
t_opps = (time.time() - t0) * 1000
opps = r_opps.json() if r_opps.status_code == 200 else []
routes_tested.append(("GET", "/career/opportunities", r_opps.status_code, f"{t_opps:.1f}ms", f"Returned {len(opps)} items"))

# b. POST /career/agent/run
t0 = time.time()
r_agent = client.post("/career/agent/run", json={"force_refresh": False}, headers=headers)
t_agent = (time.time() - t0) * 1000
routes_tested.append(("POST", "/career/agent/run", r_agent.status_code, f"{t_agent:.1f}ms", str(r_agent.json())[:80]))

# c. GET /career/cv/history
t0 = time.time()
r_hist = client.get("/career/cv/history", headers=headers)
t_hist = (time.time() - t0) * 1000
routes_tested.append(("GET", "/career/cv/history", r_hist.status_code, f"{t_hist:.1f}ms", f"Returned {len(r_hist.json()) if r_hist.status_code==200 else 0} CVs"))

# d. POST /career/alumni/upload
t0 = time.time()
r_alumni = client.post("/career/alumni/upload", json={
    "institution_domain": "fiwb.edu",
    "role_type": "swe",
    "company_tier": "startup",
    "outcome": "hired",
    "cv_text": "Experienced software engineer with skills in Python, FastAPI, Docker, and React."
}, headers=headers)
t_alumni = (time.time() - t0) * 1000
routes_tested.append(("POST", "/career/alumni/upload", r_alumni.status_code, f"{t_alumni:.1f}ms", str(r_alumni.json())[:80]))

# e. Planned Endpoints Check:
planned = [
    ("GET", "/career/readiness-score/1"),
    ("GET", "/career/recommend-courses"),
    ("POST", "/career/cv/1/refine"),
    ("GET", "/career/cv/history"),
    ("POST", "/career/alumni/upload")
]
print("\n--- Planned Endpoints Status ---")
for m, p in planned:
    t0 = time.time()
    try:
        if m == "GET":
            rp = client.get(p, headers=headers)
        else:
            rp = client.post(p, json={"instruction": "test"} if "refine" in p else {}, headers=headers)
        tp = (time.time() - t0) * 1000
        exists = rp.status_code != 404
        works = rp.status_code in (200, 201)
        print(f"{m} {p}: status={rp.status_code} (exists={exists}, works={works}, {tp:.1f}ms)")
    except Exception as e:
        print(f"{m} {p}: error {e}")

# f. Test Opportunity Skill Gap, CV Generate, PDF Download if an opp exists or seed one
test_opp_id = opps[0]["id"] if opps else None
if not test_opp_id:
    # Use internal store to create one test opportunity
    r_store = client.post("/career/internal/store", json=[{
        "title": "Cloud Systems Engineer Intern",
        "company": "Amazon AWS",
        "opp_type": "internship",
        "description": "Looking for AWS cloud engineering intern with Python, Linux, and CloudFormation.",
        "skills_required": ["Python", "AWS", "Linux", "Docker"],
        "location": "Bengaluru",
        "relevance_score": 0.88,
        "matched_skills": ["Python", "Linux"],
        "missing_skills": ["AWS", "Docker"],
        "skill_gap_summary": "Candidate should learn AWS core services (EC2, S3, IAM) and containerization.",
        "source_url": "https://aws.amazon.com/careers",
        "user_id": 1
    }])
    print("Seeded test opp via internal store:", r_store.status_code)
    # Refetch
    r_opps2 = client.get("/career/opportunities", headers=headers)
    opps2 = r_opps2.json() if r_opps2.status_code == 200 else []
    if opps2: test_opp_id = opps2[0]["id"]

if test_opp_id:
    t0 = time.time()
    r_gap = client.get(f"/career/skill-gap/{test_opp_id}", headers=headers)
    t_gap = (time.time() - t0) * 1000
    routes_tested.append(("GET", f"/career/skill-gap/{test_opp_id}", r_gap.status_code, f"{t_gap:.1f}ms", f"Readiness: {r_gap.json().get('readiness_score')}%"))

    # Test CV generate
    t0 = time.time()
    r_cv = client.post("/career/cv/generate", json={
        "target_role": "Cloud Systems Engineer Intern",
        "target_company": "Amazon AWS",
        "jd_text": "Looking for AWS cloud engineering intern with Python, Linux, and CloudFormation.",
        "opportunity_id": test_opp_id
    }, headers=headers, timeout=60.0)
    t_cv = (time.time() - t0) * 1000
    cv_id = r_cv.json().get("cv_id") if r_cv.status_code == 200 else None
    routes_tested.append(("POST", "/career/cv/generate", r_cv.status_code, f"{t_cv:.1f}ms", f"cv_id={cv_id}"))

    if cv_id:
        t0 = time.time()
        r_pdf = client.get(f"/career/cv/{cv_id}/pdf", headers=headers)
        t_pdf = (time.time() - t0) * 1000
        routes_tested.append(("GET", f"/career/cv/{cv_id}/pdf", r_pdf.status_code, f"{t_pdf:.1f}ms", f"Bytes={len(r_pdf.content)}"))

print("\n--- Tested Routes Summary ---")
for method, path, status, lat, obs in routes_tested:
    print(f"{method} {path} -> Status {status} ({lat}): {obs}")

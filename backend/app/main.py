"""
FIWB Backend - Main FastAPI Application
"""
import os
from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from dotenv import load_dotenv

load_dotenv()

from sqlalchemy import delete, and_, func, select
from app.models.database import init_db, AsyncSessionLocal, Material
from app.routers import auth, chat, integrations, profile, mindmap, professor, career


async def _cleanup_stale_link_records():
    """
    One-time cleanup:
    1. Delete all Link: records stored in local DB (source=classroom, external_id IS NULL,
       title starts with 'Link: ') — these should only live in Memsapien.
    2. Remove duplicate attachment rows, keeping the one with the highest id per
       (user_id, external_id) pair so only one card shows per file.
    """
    async with AsyncSessionLocal() as db:
        # 1. Delete link-only records
        await db.execute(
            delete(Material).where(
                and_(
                    Material.source == "classroom",
                    Material.external_id == None,
                    Material.title.like("Link: %"),
                )
            )
        )

        # 2. Delete duplicate attachment rows — keep highest id per (user_id, external_id)
        dupes_result = await db.execute(
            select(Material.user_id, Material.external_id)
            .where(Material.external_id != None)
            .group_by(Material.user_id, Material.external_id)
            .having(func.count(Material.id) > 1)
        )
        dupe_pairs = dupes_result.all()
        for user_id, ext_id in dupe_pairs:
            rows_result = await db.execute(
                select(Material.id)
                .where(Material.user_id == user_id, Material.external_id == ext_id)
                .order_by(Material.id.desc())
            )
            ids = [r[0] for r in rows_result.all()]
            # Keep the first (highest id), delete the rest
            if len(ids) > 1:
                await db.execute(
                    delete(Material).where(Material.id.in_(ids[1:]))
                )

        await db.commit()


@asynccontextmanager
async def lifespan(app: FastAPI):
    await init_db()
    await _cleanup_stale_link_records()
    yield

app = FastAPI(
    title="FIWB - Institutional Intelligence & Digital Twin",
    version="1.0.0",
    lifespan=lifespan,
)

frontend_url = os.getenv("FRONTEND_URL", "http://localhost:3000")

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        frontend_url,
        # Local development
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        "http://localhost:8888",
        "http://127.0.0.1:8888",
        "http://localhost:3001",
        "http://localhost:3002",
        "http://127.0.0.1:3002",
        # Vercel production & preview deployments
        "https://anthropic-hack-deployment.vercel.app",
        "https://anthropic-hack-deployment-git-main-owaissayyed2007s-projects.vercel.app",
        "https://anthropic-hack-deployment-efjbedkj7-owaissayyed2007s-projects.vercel.app",
    ],
    allow_origin_regex=r"https://.*\.vercel\.app",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router, prefix="/auth", tags=["auth"])
app.include_router(chat.router, prefix="/chat", tags=["chat"])
app.include_router(integrations.router, prefix="/integrations", tags=["integrations"])
app.include_router(profile.router, prefix="/profile", tags=["profile"])
app.include_router(mindmap.router, tags=["mindmap"])
app.include_router(professor.router)
app.include_router(career.router, prefix="/career", tags=["career"])


import time
from app.api_logger import _load_logs, add_log, clear_logs

@app.get("/health")

async def health():
    return {"status": "ok", "service": "FIWB Backend"}

@app.get("/api/logs")
async def get_logs():
    return {"logs": _load_logs()}

@app.delete("/api/logs")
async def delete_logs():
    clear_logs()
    return {"status": "cleared", "logs": []}


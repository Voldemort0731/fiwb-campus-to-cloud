"use client";
import { useEffect, useState, useRef, useCallback } from "react";
import { api } from "@/lib/api";
import Link from "next/link";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { useAuthStore } from "@/lib/auth-store";
import { Trash2, Upload, FileText, Image, File, CheckCircle, XCircle, Loader2 } from "lucide-react";

type UploadStatus = "idle" | "uploading" | "success" | "error";

interface UploadState {
  file: File;
  status: UploadStatus;
  error?: string;
  id?: number;
}

interface DigitalTwin {
  user: { email: string; name: string; picture: string };
  profile: string[];
  recent_memories: string[];
  stats: { total_slm_tokens: number; total_llm_tokens: number; total_cost_usd: number };
}

export default function ProfilePage() {
  const { user } = useAuthStore();
  const [twin, setTwin] = useState<DigitalTwin | null>(null);
  const [courses, setCourses] = useState<any[]>([]);
  const [materials, setMaterials] = useState<any[]>([]);
  const [activeTab, setActiveTab] = useState<"profile" | "courses" | "documents" | "uploads">("profile");
  const [threads, setThreads] = useState<any[]>([]);

  // Upload state
  const [uploads, setUploads] = useState<UploadState[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const fetchMaterials = useCallback(() => {
    api.get("/profile/materials").then((res) => {
      if (Array.isArray(res.data)) setMaterials(res.data);
    }).catch(() => {});
  }, []);

  useEffect(() => {
    api.get("/profile/digital-twin").then((res) => setTwin(res.data)).catch(() => {});
    api.get("/profile/courses").then((res) => {
      if (Array.isArray(res.data)) setCourses(res.data);
    }).catch(() => {});
    api.get("/chat/threads").then((res) => setThreads(res.data)).catch(() => {});
    fetchMaterials();
  }, [fetchMaterials]);

  const handleDeleteMaterial = async (e: React.MouseEvent, matId: number) => {
    e.stopPropagation();
    if (!confirm("Do you want to delete this from your Memory?")) return;
    try {
      await api.delete(`/profile/materials/${matId}`);
      fetchMaterials();
    } catch (err) {
      console.error("Delete failed", err);
    }
  };

  // ── Upload logic ─────────────────────────────────────────────────────────
  const uploadFile = useCallback(async (file: File) => {
    const key = `${file.name}-${Date.now()}`;
    setUploads((prev) => [{ file, status: "uploading" as UploadStatus }, ...prev]);

    const formData = new FormData();
    formData.append("file", file);

    try {
      const token = typeof window !== "undefined" ? localStorage.getItem("auth-token") : null;
      const backendUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8002";
      const res = await fetch(`${backendUrl}/integrations/upload`, {
        method: "POST",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: formData,
      });

      if (!res.ok) {
        const errText = await res.text();
        throw new Error(errText || `HTTP ${res.status}`);
      }

      const data = await res.json();
      setUploads((prev) =>
        prev.map((u, i) =>
          i === 0 && u.file === file ? { ...u, status: "success" as UploadStatus, id: data.id } : u
        )
      );
      fetchMaterials();
    } catch (err: any) {
      setUploads((prev) =>
        prev.map((u, i) =>
          i === 0 && u.file === file
            ? { ...u, status: "error" as UploadStatus, error: err.message || "Upload failed" }
            : u
        )
      );
    }
  }, [fetchMaterials]);

  const handleFiles = useCallback(
    (files: FileList | null) => {
      if (!files) return;
      Array.from(files).forEach(uploadFile);
    },
    [uploadFile]
  );

  const onDragOver = (e: React.DragEvent) => { e.preventDefault(); setIsDragging(true); };
  const onDragLeave = (e: React.DragEvent) => { e.preventDefault(); setIsDragging(false); };
  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    handleFiles(e.dataTransfer.files);
  };

  const getMimeEmoji = (mat: any) => {
    if (mat.mime_type?.startsWith("image/")) return "🖼️";
    const ext = (mat.title || "").split(".").pop()?.toLowerCase();
    if (ext === "pdf") return "📕";
    if (["doc", "docx"].includes(ext || "")) return "📝";
    if (["ppt", "pptx"].includes(ext || "")) return "📊";
    if (["txt", "md"].includes(ext || "")) return "📄";
    return "📁";
  };

  const getFileEmoji = (filename: string) => {
    const ext = filename.split(".").pop()?.toLowerCase();
    if (["jpg", "jpeg", "png", "gif", "webp", "svg"].includes(ext || "")) return "🖼️";
    if (ext === "pdf") return "📕";
    if (["doc", "docx"].includes(ext || "")) return "📝";
    if (["ppt", "pptx"].includes(ext || "")) return "📊";
    if (["txt", "md"].includes(ext || "")) return "📄";
    return "📁";
  };

  const openMaterial = async (mat: any) => {
    if (mat.source === "manual_upload" || mat.file_content_exists || (!mat.external_id && mat.source_link?.includes("/proxy/drive/"))) {
      try {
        const res = await api.get(`/profile/proxy/drive/${mat.id}/token`);
        const { token } = res.data;
        const backendUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8002";
        const viewUrl = `${backendUrl}/profile/proxy/drive/${mat.id}/view?token=${token}`;
        window.open(viewUrl, "_blank", "noopener,noreferrer");
        return;
      } catch (err) {
        console.error("Failed to get view token:", err);
      }
    }

    let url = mat.source_link;
    if (!url && mat.external_id) {
       url = mat.type === "folder"
          ? `https://drive.google.com/drive/folders/${mat.external_id}`
          : `https://drive.google.com/file/d/${mat.external_id}/view`;
    }

    if (!url) return;
    window.open(url, "_blank", "noopener,noreferrer");
  };

  const syncedMaterials = materials.filter(m => m.source !== "manual_upload");
  const manualUploads = materials.filter(m => m.source === "manual_upload");

  const tabs = [
    { id: "profile", label: "Digital Twin" },
    { id: "courses", label: `Courses${courses.length ? ` (${courses.length})` : ""}` },
    { id: "documents", label: `Documents${materials.length ? ` (${materials.length})` : ""}` },
    { id: "uploads", label: `Uploads${manualUploads.length ? ` (${manualUploads.length})` : ""}` },
  ] as const;

  return (
    <div style={{ height: "100%", overflowY: "auto", padding: "40px 48px" }}>
        {/* Profile Header */}
        <div className="fade-in" style={{ display: "flex", alignItems: "center", gap: 20, marginBottom: 32 }}>
          <div style={{ position: "relative" }}>
            <img
              src={user?.picture || "/avatar.png"}
              alt={user?.name}
              style={{ width: 64, height: 64, borderRadius: 99, border: "2px solid var(--border)" }}
            />
            <div style={{ position: "absolute", bottom: -2, right: -2, width: 20, height: 20, borderRadius: 99, background: "linear-gradient(135deg,#8b5cf6,#06b6d4)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 10, border: "2px solid var(--bg-primary)" }}>🧠</div>
          </div>
          <div>
            <h1 style={{ fontSize: 24, fontWeight: 700 }}>{user?.name}</h1>
            <p style={{ color: "var(--text-muted)", fontSize: 13 }}>{user?.email}</p>
            <div style={{ display: "flex", gap: 6, marginTop: 6 }}>
              <span className="tag tag-purple">Digital Twin Active</span>
              <span className="tag tag-cyan">{courses.length} Courses</span>
              <span className="tag tag-amber">{syncedMaterials.length} Syncs</span>
              <span className="tag tag-purple">{manualUploads.length} Uploads</span>
            </div>
          </div>
        </div>

        {/* Tabs Navigation */}
        <div style={{ display: "flex", gap: 32, marginBottom: 40, borderBottom: "1px solid var(--border)" }}>
          {tabs.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id as any)}
              style={{
                background: "none", border: "none", cursor: "pointer",
                padding: "0 0 16px 0", fontSize: 15, fontWeight: 600,
                color: activeTab === tab.id ? "var(--accent)" : "var(--text-muted)",
                borderBottom: activeTab === tab.id ? "2px solid var(--accent)" : "2px solid transparent",
                transition: "all 0.2s",
              }}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Tab Content */}
        {activeTab === "profile" && (
          <div className="fade-in" style={{ maxWidth: 1000 }}>
            <div style={{ marginBottom: 48 }}>
              <h2 style={{ fontSize: 18, fontWeight: 700, marginBottom: 20 }}>Recent Explorations</h2>
              <div style={{ display: "grid", gap: 12 }}>
                {threads.length ? threads.slice(0, 10).map((t) => (
                  <Link key={t.id} href={`/chat/${t.id}`} className="glass hover-lift" style={{ display: "block", textDecoration: "none", padding: "20px 24px" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                      <div>
                        <h3 style={{ fontSize: 16, fontWeight: 600, color: "var(--text-primary)", marginBottom: 4 }}>{t.title}</h3>
                        <p style={{ fontSize: 12, color: "var(--text-muted)" }}>Last active {new Date(t.updated_at).toLocaleDateString()}</p>
                      </div>
                      <span style={{ fontSize: 14, opacity: 0.5 }}>→</span>
                    </div>
                  </Link>
                )) : (
                  <p style={{ color: "var(--text-muted)", fontSize: 14 }}>No recent conversations found.</p>
                )}
              </div>
            </div>

            {twin?.profile && twin.profile.length > 0 && (
              <div style={{ marginBottom: 48 }}>
                <h2 style={{ fontSize: 18, fontWeight: 700, marginBottom: 20 }}>Conceptual Milestones</h2>
                <div style={{ display: "grid", gap: 16 }}>
                  {twin.profile.map((p, i) => (
                    <div key={i} className="glass" style={{ padding: 24, borderLeft: "4px solid var(--accent)" }}>
                      <div className="prose-ai" style={{ fontSize: 14.5 }}>
                        <ReactMarkdown remarkPlugins={[remarkGfm]}>{p}</ReactMarkdown>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Synchronized Curriculum Section */}
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 32 }}>
               <div>
                 <h2 style={{ fontSize: 18, fontWeight: 700, marginBottom: 20 }}>Current Curriculum</h2>
                 <div style={{ display: "grid", gap: 12 }}>
                   {courses.slice(0, 3).map(c => (
                     <Link key={c.id} href={`/dashboard/courses/${c.id}`} className="glass hover-lift" style={{ display: "block", textDecoration: "none", padding: 16 }}>
                        <h4 style={{ fontSize: 14, fontWeight: 700, color: "var(--text-primary)" }}>{c.name}</h4>
                        <p style={{ fontSize: 11, color: "var(--text-muted)" }}>{c.teacher}</p>
                     </Link>
                   ))}
                   {courses.length > 3 && <p style={{ fontSize: 12, color: "var(--accent)", cursor: "pointer" }} onClick={() => setActiveTab("courses")}>+ {courses.length - 3} more courses</p>}
                 </div>
               </div>
               <div>
                 <h2 style={{ fontSize: 18, fontWeight: 700, marginBottom: 20 }}>Neural Knowledge Base</h2>
                 <div style={{ display: "grid", gap: 12 }}>
                   {materials.slice(0, 3).map(m => (
                     <div key={m.id} className="glass" style={{ padding: 16, display: "flex", alignItems: "center", gap: 12 }}>
                        <div style={{ fontSize: 18 }}>{m.type === "folder" ? "📁" : "📄"}</div>
                        <div style={{ minWidth: 0 }}>
                           <h4 style={{ fontSize: 13, fontWeight: 600, color: "var(--text-primary)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{m.title}</h4>
                           <p style={{ fontSize: 10, color: "var(--text-muted)" }}>Synced from {m.source}</p>
                        </div>
                     </div>
                   ))}
                   {materials.length > 3 && <p style={{ fontSize: 12, color: "var(--accent)", cursor: "pointer" }} onClick={() => setActiveTab("documents")}>+ {materials.length - 3} more syncs</p>}
                 </div>
               </div>
            </div>
          </div>
        )}

        {activeTab === "courses" && (
          <div className="fade-in" style={{ maxWidth: 900 }}>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))", gap: 20 }}>
              {courses.map((c) => (
                <Link key={c.id} href={`/dashboard/courses/${c.id}`} style={{ textDecoration: "none", color: "inherit" }}>
                  <div className="glass hover-lift" style={{ padding: 24, height: "100%" }}>
                    <span style={{ fontSize: 24, display: "block", marginBottom: 12 }}>{c.source === "drive" ? "📁" : "🎓"}</span>
                    <h3 style={{ fontSize: 16, fontWeight: 700, marginBottom: 4 }}>{c.name}</h3>
                    <p style={{ fontSize: 12, color: "var(--text-muted)", marginBottom: 12 }}>{c.teacher || "Institutional Course"}</p>
                    <span className={c.source === "drive" ? "tag tag-amber" : "tag tag-cyan"}>{c.source}</span>
                  </div>
                </Link>
              ))}
            </div>
          </div>
        )}

        {activeTab === "documents" && (
          <div className="fade-in" style={{ maxWidth: 1000 }}>
            {materials.length > 0 ? (
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(300px, 1fr))", gap: 16 }}>
                {materials.map((mat: any) => (
                  <div key={mat.id} className="glass hover-lift" onClick={() => openMaterial(mat)} style={{ padding: 20, borderRadius: 12, cursor: "pointer", display: "flex", flexDirection: "column", gap: 10 }}>
                    <div style={{ display: "flex", alignItems: "flex-start", gap: 14 }}>
                      <div style={{ width: 44, height: 44, borderRadius: 10, background: "rgba(6, 182, 212, 0.15)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 22 }}>
                        {getMimeEmoji(mat)}
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 4, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{mat.title}</div>
                        <span className={mat.source === "manual_upload" ? "tag tag-purple" : "tag tag-cyan"} style={{ fontSize: 9 }}>
                          {mat.source === "manual_upload" ? "uploaded" : mat.source}
                        </span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="glass" style={{ padding: "48px 32px", textAlign: "center", borderRadius: 16 }}>
                <p style={{ fontSize: 16, fontWeight: 600, marginBottom: 8 }}>No documents in your Neural Knowledge Base yet</p>
                <p style={{ fontSize: 13, color: "var(--text-muted)", marginBottom: 20 }}>Upload your syllabi, PDFs, or lecture slides to enable deep AI grounding.</p>
                <button onClick={() => setActiveTab("uploads")} className="btn-primary" style={{ padding: "10px 20px" }}>
                  Go to Uploads
                </button>
              </div>
            )}
          </div>
        )}



        {activeTab === "uploads" && (
          <div className="fade-in" style={{ maxWidth: 1000 }}>
            {/* Hidden file input */}
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept="*/*"
              style={{ display: "none" }}
              onChange={(e) => handleFiles(e.target.files)}
            />

            {/* Drop zone */}
            <div
              onDragOver={onDragOver}
              onDragLeave={onDragLeave}
              onDrop={onDrop}
              onClick={() => fileInputRef.current?.click()}
              style={{
                border: `2px dashed ${isDragging ? "var(--accent)" : "var(--border)"}`,
                borderRadius: 16,
                padding: "48px 32px",
                textAlign: "center",
                cursor: "pointer",
                background: isDragging ? "rgba(139, 92, 246, 0.06)" : "var(--bg-secondary)",
                transition: "all 0.2s",
                marginBottom: 32,
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                gap: 12,
              }}
            >
              <div style={{
                width: 64, height: 64, borderRadius: 16,
                background: isDragging ? "rgba(139,92,246,0.2)" : "rgba(139,92,246,0.1)",
                display: "flex", alignItems: "center", justifyContent: "center",
                transition: "all 0.2s",
              }}>
                <Upload size={28} color="var(--accent)" />
              </div>
              <div>
                <p style={{ fontSize: 16, fontWeight: 700, color: "var(--text-primary)", marginBottom: 4 }}>
                  {isDragging ? "Drop files here" : "Upload Documents to Neural Memory"}
                </p>
                <p style={{ fontSize: 13, color: "var(--text-muted)" }}>
                  Drag & drop or <span style={{ color: "var(--accent)", fontWeight: 600 }}>click to browse</span>
                </p>
                <p style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 6 }}>
                  Supports PDF, Word, PowerPoint, Images, Text — any file type
                </p>
              </div>
            </div>

            {/* In-progress upload rows */}
            {uploads.length > 0 && (
              <div style={{ marginBottom: 28, display: "flex", flexDirection: "column", gap: 10 }}>
                <p style={{ fontSize: 11, fontWeight: 700, color: "var(--text-muted)", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 4 }}>
                  Upload Queue
                </p>
                {uploads.map((u, i) => (
                  <div key={i} className="glass" style={{ padding: "12px 16px", borderRadius: 12, display: "flex", alignItems: "center", gap: 14 }}>
                    <div style={{ fontSize: 22, flexShrink: 0 }}>{getFileEmoji(u.file.name)}</div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 13, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {u.file.name}
                      </div>
                      <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 2 }}>
                        {(u.file.size / 1024).toFixed(1)} KB
                        {u.status === "error" && (
                          <span style={{ color: "#ef4444", marginLeft: 8 }}>— {u.error}</span>
                        )}
                        {u.status === "success" && (
                          <span style={{ color: "#22c55e", marginLeft: 8 }}>— Indexed in Neural Memory ✓</span>
                        )}
                      </div>
                    </div>
                    <div style={{ flexShrink: 0 }}>
                      {u.status === "uploading" && (
                        <Loader2 size={18} color="var(--accent)" style={{ animation: "spin 1s linear infinite" }} />
                      )}
                      {u.status === "success" && <CheckCircle size={18} color="#22c55e" />}
                      {u.status === "error" && <XCircle size={18} color="#ef4444" />}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Existing uploads grid */}
            {manualUploads.length > 0 && (
              <>
                <p style={{ fontSize: 11, fontWeight: 700, color: "var(--text-muted)", textTransform: "uppercase", letterSpacing: "0.08em", marginBottom: 12 }}>
                  Your Uploads ({manualUploads.length})
                </p>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(300px, 1fr))", gap: 16 }}>
                  {manualUploads.map((mat: any) => (
                    <div
                      key={mat.id}
                      className="glass hover-lift"
                      onClick={() => openMaterial(mat)}
                      style={{ padding: 20, borderRadius: 12, cursor: "pointer", position: "relative" }}
                    >
                      <button
                        onClick={(e) => handleDeleteMaterial(e, mat.id)}
                        style={{
                          position: "absolute", top: 12, right: 12,
                          background: "rgba(239, 68, 68, 0.1)", border: "none",
                          width: 28, height: 28, borderRadius: 6, color: "#ef4444",
                          cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center",
                        }}
                      >
                        <Trash2 size={13} />
                      </button>
                      <div style={{ display: "flex", alignItems: "flex-start", gap: 14 }}>
                        <div style={{
                          width: 44, height: 44, borderRadius: 10,
                          background: "rgba(139, 92, 246, 0.15)",
                          display: "flex", alignItems: "center", justifyContent: "center", fontSize: 22,
                        }}>
                          {getMimeEmoji(mat)}
                        </div>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 6, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                            {mat.title}
                          </div>
                          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                            <span className="tag tag-purple" style={{ fontSize: 9 }}>manual upload</span>
                            {mat.indexed && <span className="tag tag-cyan" style={{ fontSize: 9 }}>✓ indexed</span>}
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}

            {manualUploads.length === 0 && uploads.length === 0 && (
              <p style={{ textAlign: "center", color: "var(--text-muted)", fontSize: 14, paddingTop: 8 }}>
                No uploads yet — drop a file above to get started.
              </p>
            )}
          </div>
        )}
    </div>
  );
}

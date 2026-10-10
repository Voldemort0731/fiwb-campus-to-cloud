"use client";
import { useState, useEffect, useRef, useCallback } from "react";
import { useRouter } from "next/navigation";
import { useAuthStore } from "@/lib/auth-store";
import { api } from "@/lib/api";
import GoogleDrivePicker from "@/components/GoogleDrivePicker";
import { Upload, FileText, Loader2, CheckCircle2, AlertCircle, ArrowUp, Plus } from "lucide-react";

interface UploadItem {
  name: string;
  size: number;
  status: "uploading" | "success" | "error";
  error?: string;
  id?: number;
}

export default function ChatHome() {
  const { user } = useAuthStore();
  const router = useRouter();
  const [query, setQuery] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadQueue, setUploadQueue] = useState<UploadItem[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const [materials, setMaterials] = useState<any[]>([]);
  const [syncingDrive, setSyncingDrive] = useState(false);

  const fetchMaterials = useCallback(async () => {
    try {
      const res = await api.get("/profile/materials");
      setMaterials(res.data || []);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    fetchMaterials();
  }, [fetchMaterials]);

  const handleNewChat = (customPrompt?: string) => {
    const text = customPrompt !== undefined ? customPrompt : query;
    const trimmed = text.trim();
    if (trimmed) {
      router.push(`/chat/new?prompt=${encodeURIComponent(trimmed)}`);
    } else {
      router.push("/chat/new");
    }
  };

  // ── Unified Document Upload (same mechanism as the dashboard) ──
  const uploadFiles = useCallback(async (files: FileList | File[]) => {
    if (!files || files.length === 0) return;
    const fileList = Array.from(files);
    
    setUploading(true);
    const newItems: UploadItem[] = fileList.map((f) => ({
      name: f.name,
      size: f.size,
      status: "uploading",
    }));
    setUploadQueue((prev) => [...newItems, ...prev]);

    const token = typeof window !== "undefined" ? localStorage.getItem("auth-token") : null;
    const backendUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8002";

    for (const file of fileList) {
      const formData = new FormData();
      formData.append("file", file);

      try {
        const res = await fetch(`${backendUrl}/integrations/upload`, {
          method: "POST",
          headers: token ? { Authorization: `Bearer ${token}` } : {},
          body: formData,
        });

        if (!res.ok) {
          const errorMsg = await res.text();
          throw new Error(errorMsg || `Upload failed (HTTP ${res.status})`);
        }

        const data = await res.json();
        setUploadQueue((prev) =>
          prev.map((item) =>
            item.name === file.name && item.status === "uploading"
              ? { ...item, status: "success", id: data.id || data.material_id }
              : item
          )
        );
      } catch (err: any) {
        console.error("Upload error for", file.name, err);
        setUploadQueue((prev) =>
          prev.map((item) =>
            item.name === file.name && item.status === "uploading"
              ? { ...item, status: "error", error: err.message || "Upload failed" }
              : item
          )
        );
      }
    }

    setUploading(false);
    fetchMaterials();
    if (fileInputRef.current) fileInputRef.current.value = "";
  }, [fetchMaterials]);

  const triggerFileUpload = () => {
    fileInputRef.current?.click();
  };

  // Drag & drop handlers
  const onDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const onDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
  };

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      uploadFiles(e.dataTransfer.files);
    }
  };

  const [heading, setHeading] = useState("How can I help you today?");
  const [placeholder, setPlaceholder] = useState("Message FIWB...");

  const HEADINGS = [
    "What can I help you ace?",
    "Where do we start today?",
    "What shall we figure out?"
  ];

  const PLACEHOLDERS = [
    "Let's Cook",
    "Ask me anything about your courses...",
    "Start with a topic, a doubt, or an uploaded document..."
  ];

  useEffect(() => {
    const hIdx = Math.floor(Math.random() * HEADINGS.length);
    const pIdx = Math.floor(Math.random() * PLACEHOLDERS.length);
    setHeading(HEADINGS[hIdx]);
    setPlaceholder(PLACEHOLDERS[pIdx]);
  }, []);

  const firstName = user?.name?.split(" ")[0] || "there";
  const [announcements, setAnnouncements] = useState<any[]>([]);

  useEffect(() => {
    api.get("/profile/announcements").then((res) => setAnnouncements(res.data)).catch(() => {});
  }, []);

  const getDocIcon = (title: string, mime?: string) => {
    const ext = title.split(".").pop()?.toLowerCase();
    if (ext === "pdf") return "📕";
    if (["doc", "docx"].includes(ext || "")) return "📝";
    if (["ppt", "pptx"].includes(ext || "")) return "📊";
    if (["txt", "md"].includes(ext || "")) return "📄";
    if (mime?.startsWith("image/") || ["jpg", "png", "jpeg"].includes(ext || "")) return "🖼️";
    return "📁";
  };

  return (
    <div 
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
      style={{ 
        height: "100%", 
        overflowY: "auto", 
        display: "flex", 
        flexDirection: "column", 
        alignItems: "center", 
        justifyContent: "center", 
        padding: "48px 24px", 
        background: "transparent",
        position: "relative"
      }}
    >
      {/* Hidden file input supporting multiple files matching the dashboard */}
      <input 
        type="file" 
        multiple
        ref={fileInputRef} 
        onChange={(e) => e.target.files && uploadFiles(e.target.files)} 
        accept=".pdf,.docx,.doc,.pptx,.ppt,.txt,.md,image/*"
        style={{ display: "none" }} 
      />

      {/* Drag & drop visual overlay */}
      {isDragging && (
        <div style={{
          position: "fixed",
          inset: 0,
          background: "rgba(204, 120, 92, 0.12)",
          border: "3px dashed var(--accent)",
          zIndex: 9999,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: 16,
          backdropFilter: "blur(6px)",
          pointerEvents: "none"
        }}>
          <div style={{ width: 80, height: 80, borderRadius: "50%", background: "var(--accent)", color: "#fff", display: "flex", alignItems: "center", justifyContent: "center" }}>
            <Upload size={40} />
          </div>
          <h2 style={{ fontSize: 24, fontWeight: 700, color: "var(--text-primary)" }}>Drop documents to add to Neural Memory</h2>
          <p style={{ fontSize: 14, color: "var(--text-secondary)" }}>Supports PDF, Word, PowerPoint, Images, Text</p>
        </div>
      )}

      {/* AI Spotlight Section */}
      <div className="fade-in" style={{ textAlign: "center", width: "100%", maxWidth: 840 }}>
        <div style={{ marginBottom: 14 }}>
          <h1 className="claude-home-title" style={{ fontSize: 54, fontWeight: 500, letterSpacing: "0.04em", lineHeight: 1.2 }}>{heading}</h1>
        </div>
        <p style={{ color: "var(--text-secondary)", fontSize: 16, marginBottom: 34 }}>
          Search your materials, courses, or upload a document to begin, {firstName}.
        </p>
        
        {/* Main Search Input */}
        <div style={{ maxWidth: 780, margin: "0 auto", position: "relative" }}>
          <div style={{ display: "flex", alignItems: "center", padding: "10px 10px 10px 22px", borderRadius: 24, border: "1px solid rgba(70,54,38,0.11)", background: "#fffdf7", boxShadow: "0 22px 60px rgba(72,54,35,0.11)" }}>
            <input 
              type="text" 
              placeholder={placeholder} 
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") handleNewChat();
              }}
              style={{ flex: 1, background: "none", border: "none", color: "var(--text-primary)", outline: "none", fontSize: 17 }}
            />
            <button 
              onClick={() => handleNewChat()} 
              className="btn-primary" 
              style={{ padding: "12px 18px", borderRadius: 16, display: "flex", alignItems: "center", gap: 8, fontSize: 15 }}
            >
              Start chat <ArrowUp size={16} />
            </button>
          </div>
        </div>

        {/* Live Upload Feedback Banner */}
        {uploadQueue.length > 0 && (
          <div style={{ maxWidth: 780, margin: "20px auto 0", display: "flex", flexDirection: "column", gap: 8, textAlign: "left" }}>
            {uploadQueue.slice(0, 3).map((item, idx) => (
              <div 
                key={idx} 
                className="glass" 
                style={{ 
                  padding: "10px 16px", 
                  borderRadius: 12, 
                  display: "flex", 
                  alignItems: "center", 
                  justifyContent: "space-between",
                  fontSize: 13,
                  borderLeft: item.status === "success" ? "4px solid #22c55e" : item.status === "error" ? "4px solid #ef4444" : "4px solid var(--accent)"
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
                  <span>{getDocIcon(item.name)}</span>
                  <span style={{ fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {item.name}
                  </span>
                  <span style={{ fontSize: 11, color: "var(--text-muted)" }}>
                    ({(item.size / 1024).toFixed(0)} KB)
                  </span>
                </div>
                <div>
                  {item.status === "uploading" && (
                    <span style={{ display: "flex", alignItems: "center", gap: 6, color: "var(--accent)", fontSize: 12, fontWeight: 600 }}>
                      <Loader2 size={14} style={{ animation: "spin 1s linear infinite" }} />
                      Indexing in Neural Memory...
                    </span>
                  )}
                  {item.status === "success" && (
                    <span style={{ display: "flex", alignItems: "center", gap: 6, color: "#22c55e", fontSize: 12, fontWeight: 600 }}>
                      <CheckCircle2 size={14} />
                      Indexed in Neural Knowledge Base ✓
                    </span>
                  )}
                  {item.status === "error" && (
                    <span style={{ display: "flex", alignItems: "center", gap: 6, color: "#ef4444", fontSize: 12 }}>
                      <AlertCircle size={14} />
                      {item.error || "Upload failed"}
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Primary Action Buttons */}
        <div style={{ display: "flex", justifyContent: "center", gap: 12, marginTop: 28, flexWrap: "wrap", alignItems: "center" }}>
          
          {/* 1. Add Documents (Dashboard mechanism: Direct Upload) */}
          <button 
            onClick={triggerFileUpload} 
            disabled={uploading}
            className="glass hover-lift" 
            style={{ 
              padding: "10px 20px", 
              borderRadius: 999, 
              border: "1.5px solid rgba(204, 120, 71, 0.3)", 
              background: "rgba(204, 120, 71, 0.08)",
              cursor: "pointer", 
              color: "var(--text-primary)", 
              fontSize: 14, 
              fontWeight: 600,
              display: "flex", 
              alignItems: "center", 
              gap: 8, 
              boxShadow: "none" 
            }}
          >
            {uploading ? (
              <>
                <Loader2 size={16} style={{ animation: "spin 1s linear infinite" }} />
                <span>Uploading...</span>
              </>
            ) : (
              <>
                <Upload size={16} color="var(--accent)" />
                <span>Add Documents</span>
              </>
            )}
          </button>

          {/* 2. Google Drive Picker (Connected directly via Google Picker if authorized) */}
          <GoogleDrivePicker
            onFilesSelected={async (fileIds) => {
              setSyncingDrive(true);
              try {
                const res = await api.post("/integrations/drive/sync", { file_ids: fileIds });
                alert(res.data?.message || `Successfully synced ${fileIds.length} files from Google Drive!`);
                fetchMaterials();
              } catch (e: any) {
                alert(e.response?.data?.detail || "Google Drive sync failed.");
              } finally {
                setSyncingDrive(false);
              }
            }}
            triggerElement={(openPicker) => (
              <button 
                onClick={openPicker} 
                disabled={syncingDrive}
                className="glass hover-lift" 
                style={{ padding: "10px 18px", borderRadius: 999, border: "1px solid var(--border)", cursor: "pointer", color: "var(--text-primary)", fontSize: 14, display: "flex", alignItems: "center", gap: 8, boxShadow: "none" }}
              >
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none">
                  <path d="M7.7 2L1.5 12.8L4.6 18.2L10.8 7.4H23.9L20.8 2H14.6Z" fill="#00AC47"/>
                  <path d="M20.8 2L14.6 12.8L17.7 18.2L23.9 7.4L20.8 2Z" fill="#EA4335"/>
                  <path d="M4.6 18.2L7.7 23.6H17.7L14.6 18.2H4.6Z" fill="#FFBA00"/>
                  <path d="M7.7 2L1.5 12.8L4.6 18.2L10.8 7.4L7.7 2Z" fill="#0066DA"/>
                </svg>
                {syncingDrive ? "Syncing Drive..." : "Google Drive"}
              </button>
            )}
          />

          {/* 3. Join Course */}
          <button 
            onClick={() => {
              const id = prompt("Enter Course ID to join:");
              if (id) {
                api.post(`/professor/courses/${id}/enroll`)
                  .then(() => alert("Successfully joined course!"))
                  .catch(() => alert("Failed to join course. Check the ID."));
              }
            }} 
            className="glass hover-lift" 
            style={{ padding: "10px 18px", borderRadius: 999, border: "1px solid var(--border)", cursor: "pointer", color: "var(--text-primary)", fontSize: 14, display: "flex", alignItems: "center", gap: 8, boxShadow: "none" }}
          >
            Join Course
          </button>
        </div>

        {/* Neural Knowledge Base Shelf / Quick Documents */}
        {materials.length > 0 && (
          <div style={{ marginTop: 40, textAlign: "left" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
              <span style={{ fontSize: 12, fontWeight: 700, color: "var(--text-muted)", textTransform: "uppercase", letterSpacing: "0.06em" }}>
                Active Knowledge Documents ({materials.length})
              </span>
              <button 
                onClick={triggerFileUpload} 
                style={{ background: "none", border: "none", color: "var(--accent)", fontSize: 12, fontWeight: 600, cursor: "pointer", display: "flex", alignItems: "center", gap: 4 }}
              >
                <Plus size={14} /> Upload another
              </button>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))", gap: 12 }}>
              {materials.slice(0, 4).map((mat) => (
                <div 
                  key={mat.id}
                  onClick={() => {
                    const promptText = `Explain the core concepts and findings in "${mat.title}"`;
                    setQuery(promptText);
                    handleNewChat(promptText);
                  }}
                  className="glass hover-lift"
                  style={{
                    padding: "12px 16px",
                    borderRadius: 14,
                    cursor: "pointer",
                    display: "flex",
                    alignItems: "center",
                    gap: 12,
                    border: "1px solid var(--border)"
                  }}
                  title={`Click to ask FIWB about ${mat.title}`}
                >
                  <div style={{ fontSize: 22, flexShrink: 0 }}>
                    {getDocIcon(mat.title, mat.mime_type)}
                  </div>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ fontSize: 13, fontWeight: 600, color: "var(--text-primary)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {mat.title}
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 2 }}>
                      <span className={mat.source === "manual_upload" ? "tag tag-purple" : "tag tag-cyan"} style={{ fontSize: 9, padding: "1px 6px" }}>
                        {mat.source === "manual_upload" ? "uploaded" : mat.source}
                      </span>
                      <span style={{ fontSize: 10, color: "var(--text-muted)" }}>Ask FIWB →</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Strategic Course Reinforcements */}
        {announcements.length > 0 && (
          <div style={{ marginTop: 48, textAlign: "left" }}>
            <h2 style={{ fontSize: 13, fontWeight: 700, color: "var(--text-muted)", textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: 20 }}>Strategic Course Reinforcements</h2>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: 16 }}>
              {announcements.map((ann) => (
                <div key={ann.id} className="glass" style={{ padding: 20, borderLeft: "4px solid var(--accent-3)" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 8 }}>
                    <span style={{ fontSize: 11, fontWeight: 700, color: "var(--accent-3)" }}>{ann.course_name}</span>
                    <span style={{ fontSize: 10, color: "var(--text-muted)" }}>{new Date(ann.created_at).toLocaleDateString()}</span>
                  </div>
                  <h3 style={{ fontSize: 15, fontWeight: 700, marginBottom: 8 }}>{ann.title}</h3>
                  <p style={{ fontSize: 13, color: "var(--text-secondary)", lineHeight: 1.5, marginBottom: 16 }}>{ann.content_preview}</p>
                  <button 
                    onClick={() => router.push(`/profile/materials/${ann.id}`)}
                    className="btn-ghost" 
                    style={{ fontSize: 12, padding: "6px 12px" }}
                  >
                    View Reinforcement Plan
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

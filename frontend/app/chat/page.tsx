"use client";
import { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { useAuthStore } from "@/lib/auth-store";
import { api } from "@/lib/api";
import GoogleDrivePicker from "@/components/GoogleDrivePicker";

export default function ChatHome() {
  const { user } = useAuthStore();
  const router = useRouter();
  const [syncingDrive, setSyncingDrive] = useState(false);
  const [query, setQuery] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);

  const handleNewChat = () => {
    const trimmed = query.trim();
    if (trimmed) {
      router.push(`/chat/new?prompt=${encodeURIComponent(trimmed)}`);
    } else {
      router.push("/chat/new");
    }
  };

  const handleManualUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploading(true);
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
        const errorMsg = await res.text();
        throw new Error(errorMsg || `Upload failed with status ${res.status}`);
      }

      alert(`Successfully uploaded "${file.name}"! You can find it in your Digital Twin under "Uploads".`);
    } catch (err: any) {
      console.error("Manual upload failed:", err);
      alert(`Failed to upload document: ${err.message || "Please try again."}`);
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };


  const triggerFileUpload = () => {
    fileInputRef.current?.click();
  };

  const handleDriveFilesSelected = async (fileIds: string[]) => {
    if (fileIds.length === 0) return;
    setSyncingDrive(true);
    try {
      await api.post("/integrations/drive/sync", { file_ids: fileIds });
      alert(`Successfully queued ${fileIds.length} files for synchronization! They will appear in your context shortly.`);
    } catch (err) {
      console.error("Drive sync failed:", err);
      alert("Failed to start Drive sync. Please try again.");
    } finally {
      setSyncingDrive(false);
    }
  };

  const [syncingClassroom, setSyncingClassroom] = useState(false);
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
    "Start with a topic, a doubt, or a file..."
  ];

  useEffect(() => {
    const hIdx = Math.floor(Math.random() * HEADINGS.length);
    const pIdx = Math.floor(Math.random() * PLACEHOLDERS.length);
    setHeading(HEADINGS[hIdx]);
    setPlaceholder(PLACEHOLDERS[pIdx]);
  }, []);

  const handleRefreshClassroom = async () => {
    setSyncingClassroom(true);
    try {
      await api.post("/integrations/sync/classroom");
      alert("Classroom synchronization started in the background. Your course materials will be updated shortly.");
    } catch (err) {
      console.error("Classroom sync failed:", err);
      alert("Failed to start Classroom sync. Please ensure your Google account is connected.");
    } finally {
      setSyncingClassroom(false);
    }
  };

  const firstName = user?.name?.split(" ")[0] || "there";
  const [announcements, setAnnouncements] = useState<any[]>([]);

  useEffect(() => {
    // Fetch latest reinforcement plans/announcements from enrolled courses
    api.get("/profile/announcements").then((res) => setAnnouncements(res.data)).catch(() => {});
  }, []);

  return (
    <div style={{ height: "100%", overflowY: "auto", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "48px", background: "transparent" }}>
        {/* Hidden file input */}
        <input 
          type="file" 
          ref={fileInputRef} 
          onChange={handleManualUpload} 
          style={{ display: "none" }} 
        />

        {/* AI Spotlight Section */}
        <div className="fade-in" style={{ textAlign: "center", width: "100%", maxWidth: 800 }}>
          <div style={{ marginBottom: 14 }}>
            <h1 className="claude-home-title" style={{ fontSize: 54, fontWeight: 500, letterSpacing: "0.04em", lineHeight: 1.2 }}>{heading}</h1>
          </div>
          <p style={{ color: "var(--text-secondary)", fontSize: 16, marginBottom: 34 }}>Search your Drive, Classroom, courses, or start a new chat, {firstName}.</p>
          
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
              <button onClick={handleNewChat} className="btn-primary" style={{ padding: "12px 18px", borderRadius: 16, display: "flex", alignItems: "center", gap: 8, fontSize: 15 }}>
                Start chat <span style={{ fontSize: 18 }}>↑</span>
              </button>
            </div>
          </div>

          <div style={{ display: "flex", justifyContent: "center", gap: 12, marginTop: 28, flexWrap: "wrap" }}>
            <GoogleDrivePicker
              onFilesSelected={async (fileIds) => {
                setSyncingDrive(true);
                try {
                  const res = await api.post("/integrations/drive/sync", { file_ids: fileIds });
                  alert(res.data?.message || `Successfully synced ${fileIds.length} files from Google Drive!`);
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
                    <path d="M7.7 2L1.5 12.8L4.6 18.2L10.8 7.4L7.7 2Z" fill="#0066DA"/>
                    <path d="M14.6 2H7.7L10.8 7.4H23.9L20.8 2H14.6Z" fill="#00AC47"/>
                    <path d="M20.8 2L14.6 12.8L17.7 18.2L23.9 7.4L20.8 2Z" fill="#EA4335"/>
                    <path d="M4.6 18.2L7.7 23.6H17.7L14.6 18.2H4.6Z" fill="#FFBA00"/>
                  </svg>
                  {syncingDrive ? "Syncing Drive..." : "Sync Drive"}
                </button>
              )}
            />

            
            <button 
              onClick={() => {
                const id = prompt("Enter Course ID to join:");
                if (id) {
                  api.post(`/professor/courses/${id}/enroll`)
                    .then((res) => alert("Successfully joined course!"))
                    .catch(() => alert("Failed to join course. Check the ID."));
                }
              }} 
              className="glass hover-lift" 
              style={{ padding: "10px 18px", borderRadius: 999, border: "1px solid var(--border)", cursor: "pointer", color: "var(--text-primary)", fontSize: 14, display: "flex", alignItems: "center", gap: 8, boxShadow: "none" }}
            >
              Join Course
            </button>
            
            <button 
              onClick={triggerFileUpload} 
              disabled={uploading}
              className="glass hover-lift" 
              style={{ padding: "10px 18px", borderRadius: 999, border: "1px solid var(--border)", cursor: "pointer", color: "var(--text-primary)", fontSize: 14, display: "flex", alignItems: "center", gap: 8, boxShadow: "none" }}
            >
              {uploading ? "Uploading..." : "Manual Upload"}
            </button>

          </div>

          {announcements.length > 0 && (
            <div style={{ marginTop: 60, textAlign: "left" }}>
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

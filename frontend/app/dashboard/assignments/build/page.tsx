"use client";
import { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/api";
import { 
  ChevronLeft, 
  Sparkles, 
  Target, 
  Settings, 
  BookOpen, 
  UploadCloud, 
  CheckCircle2, 
  FileText, 
  Search, 
  Play, 
  X, 
  Check, 
  GraduationCap, 
  Layers,
  FileCheck2,
  FolderOpen
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";

interface MaterialItem {
  id: number;
  title: string;
  source: string;
  type?: string;
  preview?: string;
  course_id?: number;
}

const OBJECTIVE_PRESETS = [
  {
    label: "🎯 Comprehensive Viva Voce",
    desc: "Evaluate my full understanding of the core theory, key principles, and practical implications."
  },
  {
    label: "⚡ Edge Cases & Deep Reasoning",
    desc: "Probe into counter-intuitive scenarios, boundary conditions, and challenging edge cases."
  },
  {
    label: "🔍 First Principles & Foundations",
    desc: "Focus strictly on foundational definitions, intuitive explanations, and underlying logic."
  },
  {
    label: "📝 Exam Prep & Oral Rigor",
    desc: "Simulate a rigorous university oral examination to prepare for high-stakes assessments."
  }
];

export default function StudentAssessmentMaker() {
  const router = useRouter();

  // Data sources
  const [courses, setCourses] = useState<any[]>([]);
  const [materials, setMaterials] = useState<MaterialItem[]>([]);
  const [loadingData, setLoadingData] = useState(true);

  // Form State
  const [title, setTitle] = useState("");
  const [selectedCourseId, setSelectedCourseId] = useState<number | "">("");
  const [selectedDocIds, setSelectedDocIds] = useState<number[]>([]);
  const [objective, setObjective] = useState("");
  const [config, setConfig] = useState({
    difficulty: "intermediate",
    focus_areas: "",
    max_questions: 5,
  });

  // UI State
  const [activeTab, setActiveTab] = useState<"library" | "upload">("library");
  const [searchQuery, setSearchQuery] = useState("");
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Fetch courses and materials
  useEffect(() => {
    async function loadInitialData() {
      setLoadingData(true);
      try {
        const [coursesRes, materialsRes] = await Promise.all([
          api.get("/profile/courses").catch(() => ({ data: [] })),
          api.get("/profile/materials").catch(() => ({ data: [] })),
        ]);
        setCourses(coursesRes.data || []);
        setMaterials(materialsRes.data || []);
      } catch (err) {
        console.error("Failed to load materials or courses", err);
      } finally {
        setLoadingData(false);
      }
    }
    loadInitialData();
  }, []);

  // Filter materials based on search
  const filteredMaterials = materials.filter((m) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return m.title?.toLowerCase().includes(q) || m.preview?.toLowerCase().includes(q);
  });

  // Toggle selection
  const toggleDocSelection = (id: number) => {
    setSelectedDocIds((prev) => 
      prev.includes(id) ? prev.filter((d) => d !== id) : [...prev, id]
    );
  };

  // Upload handler for new document
  const handleFileUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploading(true);
    setUploadError(null);

    const token = typeof window !== "undefined" ? localStorage.getItem("auth-token") : null;
    const backendUrl = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8002";

    try {
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        const formData = new FormData();
        formData.append("file", file);

        const res = await fetch(`${backendUrl}/integrations/upload`, {
          method: "POST",
          headers: {
            ...(token ? { Authorization: `Bearer ${token}` } : {})
          },
          body: formData
        });

        if (!res.ok) {
          throw new Error(`Failed to upload ${file.name}`);
        }

        const data = await res.json();
        const newMat: MaterialItem = {
          id: data.id,
          title: data.title || file.name,
          source: "manual_upload",
          preview: "Newly uploaded study document"
        };

        // Add to materials list & automatically select it
        setMaterials((prev) => [newMat, ...prev]);
        setSelectedDocIds((prev) => [...prev, newMat.id]);

        // Auto-fill title if empty
        if (!title.trim()) {
          const cleanName = file.name.replace(/\.[^/.]+$/, "").replace(/[_-]/g, " ");
          setTitle(`${cleanName} Viva Assessment`);
        }
      }
    } catch (err: any) {
      console.error("Upload failed", err);
      setUploadError(err.message || "Failed to upload file");
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  // Drag and drop handlers
  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      handleFileUpload(e.dataTransfer.files);
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
  };

  // Handle Assessment Creation & Immediate Launch
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !objective.trim()) return;

    setSubmitting(true);
    try {
      const focusAreasList = config.focus_areas
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);

      const res = await api.post("/chat/assignments/student/create", {
        title: title.trim(),
        objective: objective.trim(),
        course_id: selectedCourseId ? Number(selectedCourseId) : null,
        material_ids: selectedDocIds,
        difficulty: config.difficulty,
        max_questions: config.max_questions,
        focus_areas: focusAreasList
      });

      const { thread_id } = res.data;
      // Immediately navigate to the newly initialized viva chat session!
      router.push(`/chat/${thread_id}`);
    } catch (err) {
      console.error("Failed to create assessment", err);
      alert("Could not start assessment. Please check your connection and try again.");
      setSubmitting(false);
    }
  };

  return (
    <div className="fade-in" style={{ maxWidth: 860, margin: "0 auto", padding: "40px 20px 80px" }}>
      {/* Back button */}
      <button 
        onClick={() => router.push("/dashboard/assignments")}
        style={{ 
          display: "flex", alignItems: "center", gap: 8, 
          background: "none", border: "none", color: "var(--text-muted)",
          fontSize: 14, fontWeight: 600, cursor: "pointer", marginBottom: 28,
          padding: 0
        }}
      >
        <ChevronLeft size={16} /> Back to Assignments
      </button>

      {/* Header */}
      <div style={{ marginBottom: 36 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 8 }}>
          <span className="tag tag-purple" style={{ fontSize: 12 }}>
            <Sparkles size={12} style={{ marginRight: 4 }} /> Student Studio
          </span>
          <span style={{ fontSize: 13, color: "var(--text-muted)" }}>Self-Directed Viva Voce</span>
        </div>
        <h1 style={{ fontSize: 32, fontWeight: 800, color: "var(--text-primary)", letterSpacing: "-0.02em" }}>
          AI Assessment Maker
        </h1>
        <p style={{ color: "var(--text-secondary)", fontSize: 15, marginTop: 6, lineHeight: 1.6 }}>
          Select or upload your study documents, define your assessment goals, and immediately take a customized Socratic Viva exam.
        </p>
      </div>

      <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: 28 }}>
        {/* Step 1: Basics */}
        <div className="glass" style={{ padding: 28 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 20 }}>
            <GraduationCap size={20} color="var(--accent)" />
            <h3 style={{ fontSize: 17, fontWeight: 700 }}>1. Assessment Basics</h3>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1.2fr 0.8fr", gap: 20 }}>
            <div>
              <label style={{ fontSize: 12, fontWeight: 700, color: "var(--text-muted)", marginBottom: 8, display: "block", textTransform: "uppercase" }}>
                Assessment Title *
              </label>
              <input 
                type="text" 
                placeholder="e.g. Distributed Consensus & Raft Viva"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
                style={{ 
                  width: "100%", padding: "13px 16px", borderRadius: 12, 
                  border: "1px solid var(--border)", background: "var(--bg-primary)", 
                  fontSize: 14, color: "var(--text-primary)"
                }}
              />
            </div>

            <div>
              <label style={{ fontSize: 12, fontWeight: 700, color: "var(--text-muted)", marginBottom: 8, display: "block", textTransform: "uppercase" }}>
                Course Context (Optional)
              </label>
              <select 
                value={selectedCourseId}
                onChange={(e) => setSelectedCourseId(e.target.value ? Number(e.target.value) : "")}
                style={{ 
                  width: "100%", padding: "13px 16px", borderRadius: 12, 
                  border: "1px solid var(--border)", background: "var(--bg-primary)", 
                  fontSize: 14, color: "var(--text-primary)"
                }}
              >
                <option value="">General / Self-Directed Study</option>
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* Step 2: Target Study Materials (Select or Upload) */}
        <div className="glass" style={{ padding: 28 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 20 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <Layers size={20} color="var(--accent)" />
              <h3 style={{ fontSize: 17, fontWeight: 700 }}>2. Target Study Materials</h3>
            </div>
            
            {/* Tab buttons */}
            <div style={{ display: "flex", gap: 6, background: "rgba(0,0,0,0.04)", padding: 4, borderRadius: 10 }}>
              <button
                type="button"
                onClick={() => setActiveTab("library")}
                style={{
                  padding: "6px 14px", borderRadius: 8, fontSize: 13, fontWeight: 600,
                  border: "none", cursor: "pointer", transition: "all 0.2s",
                  background: activeTab === "library" ? "var(--bg-card)" : "transparent",
                  color: activeTab === "library" ? "var(--text-primary)" : "var(--text-muted)",
                  boxShadow: activeTab === "library" ? "var(--shadow-sm)" : "none"
                }}
              >
                Select from Library ({materials.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("upload")}
                style={{
                  padding: "6px 14px", borderRadius: 8, fontSize: 13, fontWeight: 600,
                  border: "none", cursor: "pointer", transition: "all 0.2s",
                  background: activeTab === "upload" ? "var(--bg-card)" : "transparent",
                  color: activeTab === "upload" ? "var(--text-primary)" : "var(--text-muted)",
                  boxShadow: activeTab === "upload" ? "var(--shadow-sm)" : "none"
                }}
              >
                Upload New Files
              </button>
            </div>
          </div>

          <p style={{ color: "var(--text-secondary)", fontSize: 13.5, marginBottom: 16 }}>
            The AI Viva mentor will ground its questions, edge cases, and citations in these documents.
          </p>

          {/* Library Tab */}
          {activeTab === "library" && (
            <div>
              {/* Search bar */}
              <div style={{ position: "relative", marginBottom: 16 }}>
                <Search size={16} style={{ position: "absolute", left: 14, top: "50%", transform: "translateY(-50%)", color: "var(--text-muted)" }} />
                <input
                  type="text"
                  placeholder="Search through course documents & uploaded materials..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  style={{
                    width: "100%", padding: "10px 14px 10px 38px", borderRadius: 10,
                    border: "1px solid var(--border)", background: "var(--bg-primary)",
                    fontSize: 13.5, color: "var(--text-primary)"
                  }}
                />
              </div>

              {/* Materials list */}
              <div 
                style={{ 
                  maxHeight: 260, overflowY: "auto", display: "grid", gap: 8, 
                  paddingRight: 4, scrollbarWidth: "thin" 
                }}
              >
                {loadingData ? (
                  <div style={{ padding: 30, textAlign: "center", color: "var(--text-muted)", fontSize: 13 }}>
                    Loading study materials...
                  </div>
                ) : filteredMaterials.length > 0 ? (
                  filteredMaterials.map((mat) => {
                    const isSelected = selectedDocIds.includes(mat.id);
                    return (
                      <div
                        key={mat.id}
                        onClick={() => toggleDocSelection(mat.id)}
                        style={{
                          padding: "12px 16px",
                          borderRadius: 12,
                          border: isSelected ? "1.5px solid var(--accent)" : "1px solid var(--border)",
                          background: isSelected ? "rgba(204, 120, 71, 0.08)" : "var(--bg-card)",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          cursor: "pointer",
                          transition: "all 0.15s ease"
                        }}
                      >
                        <div style={{ display: "flex", alignItems: "center", gap: 12, minWidth: 0 }}>
                          <div style={{ 
                            width: 22, height: 22, borderRadius: 6, 
                            border: isSelected ? "1.5px solid var(--accent)" : "1.5px solid var(--border)",
                            background: isSelected ? "var(--accent)" : "transparent",
                            display: "flex", alignItems: "center", justifyContent: "center",
                            color: "#fff", flexShrink: 0
                          }}>
                            {isSelected && <Check size={14} />}
                          </div>
                          <div style={{ minWidth: 0 }}>
                            <p style={{ fontSize: 14, fontWeight: 600, color: "var(--text-primary)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                              {mat.title}
                            </p>
                            <span style={{ fontSize: 11, color: "var(--text-muted)", textTransform: "capitalize" }}>
                              {mat.source.replace("_", " ")}
                            </span>
                          </div>
                        </div>

                        <span className={`tag ${isSelected ? "tag-purple" : "tag-amber"}`} style={{ fontSize: 11 }}>
                          {isSelected ? "Selected" : "Add to Viva"}
                        </span>
                      </div>
                    );
                  })
                ) : (
                  <div style={{ padding: 30, textAlign: "center", color: "var(--text-muted)", fontSize: 13 }}>
                    No materials found matching "{searchQuery}". You can upload new files in the tab above.
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Upload Tab */}
          {activeTab === "upload" && (
            <div>
              <div 
                onDrop={handleDrop}
                onDragOver={handleDragOver}
                onClick={() => fileInputRef.current?.click()}
                style={{
                  border: "2px dashed var(--border-accent)",
                  borderRadius: 16,
                  padding: "36px 20px",
                  textAlign: "center",
                  cursor: "pointer",
                  background: "rgba(204, 120, 71, 0.03)",
                  transition: "all 0.2s ease"
                }}
              >
                <input 
                  type="file" 
                  ref={fileInputRef} 
                  multiple 
                  accept=".pdf,.docx,.txt,.pptx,image/*"
                  onChange={(e) => handleFileUpload(e.target.files)} 
                  style={{ display: "none" }} 
                />

                <div style={{ width: 52, height: 52, borderRadius: "50%", background: "rgba(204, 120, 71, 0.12)", color: "var(--accent)", display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 14px" }}>
                  <UploadCloud size={28} />
                </div>

                <p style={{ fontSize: 15, fontWeight: 700, color: "var(--text-primary)", marginBottom: 4 }}>
                  {uploading ? "Uploading & Indexing Document..." : "Click or drag documents to upload"}
                </p>
                <p style={{ fontSize: 12.5, color: "var(--text-muted)" }}>
                  Supports PDF, Word Documents (.docx), Slides (.pptx), TXT, and Images
                </p>
              </div>

              {uploadError && (
                <p style={{ color: "var(--danger)", fontSize: 13, marginTop: 10 }}>
                  {uploadError}
                </p>
              )}
            </div>
          )}

          {/* Selected Materials Chips Bar */}
          <div style={{ marginTop: 20, paddingTop: 16, borderTop: "1px solid var(--border)" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
              <span style={{ fontSize: 12, fontWeight: 700, color: "var(--text-muted)", textTransform: "uppercase" }}>
                Selected Documents ({selectedDocIds.length})
              </span>
              {selectedDocIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedDocIds([])}
                  style={{ background: "none", border: "none", color: "var(--text-muted)", fontSize: 12, cursor: "pointer" }}
                >
                  Clear all
                </button>
              )}
            </div>

            {selectedDocIds.length > 0 ? (
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                {selectedDocIds.map((id) => {
                  const item = materials.find((m) => m.id === id);
                  return (
                    <span 
                      key={id} 
                      className="tag tag-purple"
                      style={{ fontSize: 12, padding: "5px 10px", display: "inline-flex", alignItems: "center", gap: 6 }}
                    >
                      <FileCheck2 size={13} />
                      <span style={{ maxWidth: 200, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        {item?.title || `Doc #${id}`}
                      </span>
                      <button
                        type="button"
                        onClick={(e) => { e.stopPropagation(); toggleDocSelection(id); }}
                        style={{ background: "none", border: "none", color: "inherit", cursor: "pointer", padding: 0 }}
                      >
                        <X size={12} />
                      </button>
                    </span>
                  );
                })}
              </div>
            ) : (
              <p style={{ fontSize: 13, color: "var(--text-muted)", fontStyle: "italic" }}>
                No documents selected yet. You can select documents from your library or upload new ones above.
              </p>
            )}
          </div>
        </div>

        {/* Step 3: Objective */}
        <div className="glass" style={{ padding: 28 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 18 }}>
            <Target size={20} color="var(--accent)" />
            <h3 style={{ fontSize: 17, fontWeight: 700 }}>3. Assessment Objective</h3>
          </div>

          <label style={{ fontSize: 12, fontWeight: 700, color: "var(--text-muted)", marginBottom: 8, display: "block", textTransform: "uppercase" }}>
            What should the AI test you on? *
          </label>
          <textarea 
            placeholder="Describe what concepts, edge cases, or problem types the AI Viva examiner should challenge you with..."
            value={objective}
            onChange={(e) => setObjective(e.target.value)}
            required
            style={{ 
              width: "100%", padding: "14px 16px", borderRadius: 12, 
              border: "1px solid var(--border)", background: "var(--bg-primary)", 
              fontSize: 14, minHeight: 110, lineHeight: 1.6, color: "var(--text-primary)" 
            }}
          />

          {/* Quick Presets */}
          <div style={{ marginTop: 14 }}>
            <span style={{ fontSize: 11.5, fontWeight: 700, color: "var(--text-muted)", textTransform: "uppercase", display: "block", marginBottom: 8 }}>
              Quick Presets
            </span>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              {OBJECTIVE_PRESETS.map((p, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setObjective(p.desc)}
                  className="btn-ghost"
                  style={{ fontSize: 12, padding: "6px 12px", borderRadius: 8 }}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Step 4: Viva Configuration */}
        <div className="glass" style={{ padding: 28 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 20 }}>
            <Settings size={20} color="var(--accent)" />
            <h3 style={{ fontSize: 17, fontWeight: 700 }}>4. Viva Configuration</h3>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 20 }}>
            <div>
              <label style={{ fontSize: 12, fontWeight: 700, color: "var(--text-muted)", marginBottom: 8, display: "block", textTransform: "uppercase" }}>
                Difficulty Level
              </label>
              <select 
                value={config.difficulty}
                onChange={(e) => setConfig({ ...config, difficulty: e.target.value })}
                style={{ 
                  width: "100%", padding: "12px 14px", borderRadius: 10, 
                  border: "1px solid var(--border)", background: "var(--bg-primary)",
                  fontSize: 14, color: "var(--text-primary)"
                }}
              >
                <option value="beginner">Beginner (Gentle Probing)</option>
                <option value="intermediate">Intermediate (Standard Viva)</option>
                <option value="advanced">Advanced (Deep Conceptual & Edge Cases)</option>
                <option value="expert">Expert (High Rigor Oral Exam)</option>
              </select>
            </div>

            <div>
              <label style={{ fontSize: 12, fontWeight: 700, color: "var(--text-muted)", marginBottom: 8, display: "block", textTransform: "uppercase" }}>
                Max Evaluation Questions
              </label>
              <input 
                type="number" 
                min={2}
                max={15}
                value={config.max_questions}
                onChange={(e) => setConfig({ ...config, max_questions: Number(e.target.value) })}
                style={{ 
                  width: "100%", padding: "12px 14px", borderRadius: 10, 
                  border: "1px solid var(--border)", background: "var(--bg-primary)",
                  fontSize: 14, color: "var(--text-primary)"
                }}
              />
            </div>

            <div style={{ gridColumn: "1 / -1" }}>
              <label style={{ fontSize: 12, fontWeight: 700, color: "var(--text-muted)", marginBottom: 8, display: "block", textTransform: "uppercase" }}>
                Specific Focus Areas (Optional, Comma separated)
              </label>
              <input 
                type="text" 
                placeholder="e.g. Failure modes, Intuitive proofs, Trade-offs vs Paxos"
                value={config.focus_areas}
                onChange={(e) => setConfig({ ...config, focus_areas: e.target.value })}
                style={{ 
                  width: "100%", padding: "12px 14px", borderRadius: 10, 
                  border: "1px solid var(--border)", background: "var(--bg-primary)",
                  fontSize: 14, color: "var(--text-primary)"
                }}
              />
            </div>
          </div>
        </div>

        {/* Action Button */}
        <div style={{ display: "flex", flexDirection: "column", gap: 12, marginTop: 8 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, color: "var(--text-muted)", fontSize: 13, padding: "0 8px" }}>
            <Sparkles size={16} color="var(--accent)" />
            <span>The AI will conduct an adaptive Viva and generate a graded report once you complete the session.</span>
          </div>

          <button 
            type="submit" 
            disabled={submitting || !title.trim() || !objective.trim()}
            className="btn-primary" 
            style={{ 
              padding: "18px 24px", fontSize: 16, borderRadius: 14, 
              display: "flex", alignItems: "center", justifyContent: "center", gap: 10 
            }}
          >
            {submitting ? (
              <>Preparing Socratic Assessor...</>
            ) : (
              <>
                <Play size={18} /> Start Assessment Now
              </>
            )}
          </button>
        </div>
      </form>
    </div>
  );
}

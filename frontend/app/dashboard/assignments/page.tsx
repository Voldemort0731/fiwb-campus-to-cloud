"use client";
import { useState, useEffect } from "react";
import { api } from "@/lib/api";
import { 
  ClipboardList, 
  Play, 
  CheckCircle, 
  Clock, 
  AlertCircle, 
  ChevronRight, 
  FileText, 
  X, 
  Sparkles, 
  Plus, 
  BookOpen, 
  Layers,
  ArrowRight
} from "lucide-react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";

export default function StudentAssignments() {
  const [assignments, setAssignments] = useState<any[]>([]);
  const [selectedReport, setSelectedReport] = useState<any>(null);
  const [loadingReport, setLoadingReport] = useState(false);
  const [filter, setFilter] = useState<"all" | "self" | "course">("all");
  const router = useRouter();

  const fetchAssignments = () => {
    api.get("/chat/assignments").then((res) => setAssignments(res.data)).catch(() => {});
  };

  useEffect(() => {
    fetchAssignments();
  }, []);

  const startViva = async (id: number) => {
    try {
      const res = await api.post(`/chat/assignments/${id}/start`);
      const { thread_id } = res.data;
      router.push(`/chat/${thread_id}`);
    } catch (err) {
      console.error("Failed to start viva", err);
    }
  };

  const viewReport = async (id: number) => {
    setLoadingReport(true);
    try {
      const res = await api.get(`/chat/assignments/${id}/report`);
      setSelectedReport(res.data);
    } catch (err) {
      console.error("Failed to load report", err);
      alert("Report not ready yet. Please wait for AI analysis to complete.");
    } finally {
      setLoadingReport(false);
    }
  };

  const filteredAssignments = assignments.filter((a) => {
    if (filter === "self") return a.is_self;
    if (filter === "course") return !a.is_self;
    return true;
  });

  return (
    <div className="fade-in" style={{ maxWidth: 840, margin: "0 auto", padding: "40px 20px 80px" }}>
        {/* Header with Call-to-Action to Builder */}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 32, gap: 16 }}>
          <div>
            <h1 style={{ fontSize: 32, fontWeight: 800, marginBottom: 8, color: "var(--text-primary)" }}>
              Assessments & Vivas
            </h1>
            <p style={{ color: "var(--text-secondary)", fontSize: 15 }}>
              Test and certify your understanding through conversational Socratic Viva Voce sessions.
            </p>
          </div>

          <button 
            onClick={() => router.push("/dashboard/assignments/build")}
            className="btn-primary"
            style={{ 
              display: "flex", alignItems: "center", gap: 8, padding: "12px 18px", 
              borderRadius: 12, whiteSpace: "nowrap", flexShrink: 0 
            }}
          >
            <Sparkles size={16} /> Create Custom Assessment
          </button>
        </div>

        {/* Filter Pills */}
        <div style={{ display: "flex", gap: 8, marginBottom: 24 }}>
          <button
            onClick={() => setFilter("all")}
            className="btn-ghost"
            style={{
              padding: "6px 14px", borderRadius: 20, fontSize: 13, fontWeight: 600,
              background: filter === "all" ? "var(--bg-card)" : "transparent",
              color: filter === "all" ? "var(--text-primary)" : "var(--text-muted)",
              borderColor: filter === "all" ? "var(--accent)" : "var(--border)"
            }}
          >
            All ({assignments.length})
          </button>
          <button
            onClick={() => setFilter("self")}
            className="btn-ghost"
            style={{
              padding: "6px 14px", borderRadius: 20, fontSize: 13, fontWeight: 600,
              background: filter === "self" ? "var(--bg-card)" : "transparent",
              color: filter === "self" ? "var(--text-primary)" : "var(--text-muted)",
              borderColor: filter === "self" ? "var(--accent)" : "var(--border)"
            }}
          >
            Self Assessments ({assignments.filter(a => a.is_self).length})
          </button>
          <button
            onClick={() => setFilter("course")}
            className="btn-ghost"
            style={{
              padding: "6px 14px", borderRadius: 20, fontSize: 13, fontWeight: 600,
              background: filter === "course" ? "var(--bg-card)" : "transparent",
              color: filter === "course" ? "var(--text-primary)" : "var(--text-muted)",
              borderColor: filter === "course" ? "var(--accent)" : "var(--border)"
            }}
          >
            Course Assigned ({assignments.filter(a => !a.is_self).length})
          </button>
        </div>

        {/* List of Assessments */}
        <div style={{ display: "grid", gap: 16 }}>
          {filteredAssignments.length > 0 ? filteredAssignments.map((a) => (
            <div key={a.id} className="glass" style={{ padding: 24, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 20 }}>
              <div style={{ display: "flex", gap: 16, alignItems: "flex-start", minWidth: 0 }}>
                <div style={{ width: 44, height: 44, borderRadius: 12, background: "rgba(204, 120, 71, 0.08)", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                  <ClipboardList size={22} color="var(--accent)" />
                </div>
                <div style={{ minWidth: 0 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4, flexWrap: "wrap" }}>
                    <h3 style={{ fontSize: 16, fontWeight: 700, color: "var(--text-primary)" }}>{a.title}</h3>
                    {a.is_self ? (
                      <span className="tag tag-purple" style={{ fontSize: 10.5 }}>Self Created</span>
                    ) : (
                      <span className="tag tag-amber" style={{ fontSize: 10.5 }}>Course Required</span>
                    )}
                    {a.difficulty && (
                      <span className="tag tag-cyan" style={{ fontSize: 10.5, textTransform: "capitalize" }}>{a.difficulty}</span>
                    )}
                  </div>

                  <p style={{ fontSize: 13, color: "var(--text-muted)" }}>
                    {a.course_name} • {a.objectives_count} Objective{a.objectives_count !== 1 ? "s" : ""}
                    {a.doc_titles && a.doc_titles.length > 0 && ` • 📄 ${a.doc_titles.length} Materials`}
                  </p>

                  {a.objective && (
                    <p style={{ fontSize: 12.5, color: "var(--text-secondary)", marginTop: 6, fontStyle: "italic", maxWidth: 500, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      "{a.objective}"
                    </p>
                  )}
                </div>
              </div>
              
              <div style={{ display: "flex", alignItems: "center", gap: 16, flexShrink: 0 }}>
                {a.status === 'completed' ? (
                  <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
                    <div style={{ textAlign: "right" }}>
                      <span className="tag tag-green"><CheckCircle size={10} style={{ marginRight: 4 }} /> Completed</span>
                      <p style={{ fontSize: 12, fontWeight: 700, color: "var(--text-primary)", marginTop: 4 }}>
                        Grade: {a.score}%
                      </p>
                    </div>
                    <button 
                      onClick={() => viewReport(a.id)}
                      className="btn-ghost"
                      style={{ padding: "8px 14px", fontSize: 13, border: "1px solid var(--border)" }}
                    >
                      View Report
                    </button>
                  </div>
                ) : (
                  <button 
                    onClick={() => startViva(a.id)}
                    className="btn-primary" 
                    style={{ display: "flex", alignItems: "center", gap: 8, padding: "10px 18px" }}
                  >
                    <Play size={14} /> Start Viva
                  </button>
                )}
              </div>
            </div>
          )) : (
            <div className="glass" style={{ padding: 48, textAlign: "center", color: "var(--text-muted)" }}>
               <Sparkles size={40} style={{ opacity: 0.25, margin: "0 auto 16px", color: "var(--accent)" }} />
               <h3 style={{ fontSize: 17, fontWeight: 700, color: "var(--text-primary)", marginBottom: 6 }}>
                 No assessments found
               </h3>
               <p style={{ fontSize: 14, color: "var(--text-secondary)", maxWidth: 460, margin: "0 auto 20px" }}>
                 You haven't created any custom assessments yet. Choose your lecture notes or upload a PDF to test your knowledge!
               </p>
               <button
                 onClick={() => router.push("/dashboard/assignments/build")}
                 className="btn-primary"
                 style={{ display: "inline-flex", alignItems: "center", gap: 8 }}
               >
                 <Plus size={16} /> Build Your First Assessment
               </button>
            </div>
          )}
        </div>
        
        {/* Explanation Card */}
        <div style={{ marginTop: 40, padding: 24, background: "rgba(216,163,93,0.05)", borderRadius: 16, border: "1px solid rgba(216,163,93,0.1)", display: "flex", gap: 16 }}>
          <AlertCircle size={20} color="var(--accent-3)" style={{ flexShrink: 0 }} />
          <div>
            <h4 style={{ fontSize: 14, fontWeight: 700, marginBottom: 4 }}>How AI Socratic Viva Works</h4>
            <p style={{ fontSize: 12.5, color: "var(--text-secondary)", lineHeight: 1.6 }}>
              Assessments in FIWB are conversational and rigorous. Instead of static multiple-choice tests, the AI probes your reasoning, 
              pressures edge cases, and verifies citations against your uploaded documents. When you finish, an automated report breaks down your mastery and areas for improvement.
            </p>
          </div>
        </div>

        {/* Report Modal */}
        {selectedReport && (
          <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.6)", backdropFilter: "blur(8px)", zIndex: 1000, display: "flex", alignItems: "center", justifyContent: "center", padding: 40 }}>
             <motion.div 
               initial={{ opacity: 0, scale: 0.9 }}
               animate={{ opacity: 1, scale: 1 }}
               className="glass-strong" 
               style={{ width: "100%", maxWidth: 640, maxHeight: "90vh", overflowY: "auto", padding: 40, position: "relative", borderRadius: 24 }}
             >
                <button onClick={() => setSelectedReport(null)} style={{ position: "absolute", top: 24, right: 24, background: "none", border: "none", color: "var(--text-muted)", cursor: "pointer" }}>
                  <X size={24} />
                </button>
                
                <div style={{ marginBottom: 32 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 12 }}>
                    <span className="tag tag-green">Assessment Complete</span>
                    <span style={{ fontSize: 13, color: "var(--text-muted)" }}>{new Date(selectedReport.created_at).toLocaleDateString()}</span>
                  </div>
                  <h2 style={{ fontSize: 28, fontWeight: 900, marginBottom: 8 }}>{selectedReport.assessment_title}</h2>
                  <div style={{ display: "flex", alignItems: "baseline", gap: 8 }}>
                    <span style={{ fontSize: 40, fontWeight: 900, color: selectedReport.grade >= 70 ? "var(--success)" : "var(--amber)" }}>{selectedReport.grade}%</span>
                    <span style={{ fontSize: 16, color: "var(--text-muted)", fontWeight: 600 }}>Mastery Grade</span>
                  </div>
                </div>

                <div style={{ display: "grid", gap: 24 }}>
                   <div style={{ padding: 24, background: "rgba(139, 92, 246, 0.04)", borderRadius: 16, border: "1px solid rgba(139, 92, 246, 0.1)" }}>
                      <h4 style={{ fontSize: 13, fontWeight: 700, color: "var(--accent)", textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: 16 }}>Key Strengths</h4>
                      <ul style={{ paddingLeft: 16, display: "grid", gap: 10 }}>
                        {selectedReport.report.strengths.map((s: string, i: number) => (
                          <li key={i} style={{ fontSize: 14, color: "var(--text-primary)", lineHeight: 1.5 }}>{s}</li>
                        ))}
                      </ul>
                   </div>

                   <div style={{ padding: 24, background: "rgba(245, 158, 11, 0.04)", borderRadius: 16, border: "1px solid rgba(245, 158, 11, 0.1)" }}>
                      <h4 style={{ fontSize: 13, fontWeight: 700, color: "var(--amber)", textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: 16 }}>Knowledge Gaps</h4>
                      <ul style={{ paddingLeft: 16, display: "grid", gap: 10 }}>
                        {selectedReport.report.gaps.map((g: string, i: number) => (
                          <li key={i} style={{ fontSize: 14, color: "var(--text-primary)", lineHeight: 1.5 }}>{g}</li>
                        ))}
                      </ul>
                   </div>

                   <div style={{ padding: 24, background: "rgba(0,0,0,0.02)", borderRadius: 16 }}>
                      <h4 style={{ fontSize: 13, fontWeight: 700, color: "var(--text-primary)", textTransform: "uppercase", letterSpacing: "0.05em", marginBottom: 12 }}>AI Mentor Feedback</h4>
                      <div className="prose-ai" style={{ fontSize: 14, color: "var(--text-secondary)", fontStyle: "italic", lineHeight: 1.6 }}>
                        <ReactMarkdown remarkPlugins={[remarkGfm]}>{selectedReport.report.grading_note}</ReactMarkdown>
                      </div>
                   </div>
                </div>
                
                <button 
                  onClick={() => setSelectedReport(null)}
                  className="btn-primary" 
                  style={{ width: "100%", marginTop: 32, padding: 14 }}
                >
                  Continue Learning Journey
                </button>
             </motion.div>
          </div>
        )}
      </div>
  );
}

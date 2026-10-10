"use client";
import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/api";
import { 
  ChevronLeft, 
  GraduationCap, 
  Target, 
  Settings, 
  Sparkles,
  CheckCircle2,
  AlertCircle
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";

export default function AssessmentBuilder() {
  const router = useRouter();
  const [courses, setCourses] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState(false);
  
  // Form State
  const [title, setTitle] = useState("");
  const [selectedCourseId, setSelectedCourseId] = useState<number | "">("");
  const [objective, setObjective] = useState("");
  const [config, setConfig] = useState({
    difficulty: "intermediate",
    focus_areas: "",
    duration_minutes: 15,
    max_questions: 5
  });

  useEffect(() => {
    api.get("/professor/courses").then((res) => setCourses(res.data)).catch(console.error);
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCourseId) return;
    
    setLoading(true);
    try {
      await api.post("/professor/assessment", {
        title,
        course_id: selectedCourseId,
        objective,
        config: {
          ...config,
          focus_areas: config.focus_areas.split(",").map(s => s.trim()).filter(Boolean)
        }
      });
      setSuccess(true);
      setTimeout(() => router.push("/professor"), 2000);
    } catch (err) {
      console.error("Failed to create assessment", err);
      alert("Creation failed. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{ maxWidth: 800, margin: "0 auto", padding: "40px 20px" }}>
      <button 
        onClick={() => router.back()}
        style={{ 
          display: "flex", alignItems: "center", gap: 8, 
          background: "none", border: "none", color: "var(--text-muted)",
          fontSize: 14, fontWeight: 600, cursor: "pointer", marginBottom: 32,
          padding: 0
        }}
      >
        <ChevronLeft size={16} /> Back to Dashboard
      </button>

      <div style={{ marginBottom: 40 }}>
        <h1 style={{ fontSize: 32, fontWeight: 900, marginBottom: 12 }}>Build AI Assessment</h1>
        <p style={{ color: "var(--text-secondary)", fontSize: 16 }}>
          Design a high-fidelity Socratic Viva that adapts to student understanding.
        </p>
      </div>

      <AnimatePresence mode="wait">
        {success ? (
          <motion.div 
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            className="glass"
            style={{ padding: 60, textAlign: "center" }}
          >
            <div style={{ 
              width: 64, height: 64, borderRadius: "50%", background: "var(--success)", 
              color: "#fff", display: "flex", alignItems: "center", justifyContent: "center",
              margin: "0 auto 24px"
            }}>
              <CheckCircle2 size={32} />
            </div>
            <h2 style={{ fontSize: 24, fontWeight: 800, marginBottom: 8 }}>Assessment Deployed</h2>
            <p style={{ color: "var(--text-secondary)" }}>Redirecting to dashboard...</p>
          </motion.div>
        ) : (
          <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: 24 }}>
            {/* Step 1: Identity */}
            <div className="glass" style={{ padding: 32 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 24 }}>
                <GraduationCap color="var(--accent)" />
                <h3 style={{ fontSize: 18, fontWeight: 800 }}>Basic Information</h3>
              </div>
              
              <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
                <div>
                  <label style={{ fontSize: 12, fontWeight: 700, color: "var(--text-muted)", marginBottom: 8, display: "block", textTransform: "uppercase" }}>Assessment Title</label>
                  <input 
                    type="text" 
                    placeholder="e.g. Quantum Mechanics Midterm Viva"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    required
                    style={{ width: "100%", padding: "14px 16px", borderRadius: 12, border: "1px solid var(--border)", background: "var(--bg-input)", fontSize: 15 }}
                  />
                </div>
                <div>
                  <label style={{ fontSize: 12, fontWeight: 700, color: "var(--text-muted)", marginBottom: 8, display: "block", textTransform: "uppercase" }}>Target Course</label>
                  <select 
                    value={selectedCourseId}
                    onChange={(e) => setSelectedCourseId(Number(e.target.value))}
                    required
                    style={{ width: "100%", padding: "14px 16px", borderRadius: 12, border: "1px solid var(--border)", background: "var(--bg-input)", fontSize: 15 }}
                  >
                    <option value="">Select a course...</option>
                    {courses.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </select>
                </div>
              </div>
            </div>

            {/* Step 2: Objective */}
            <div className="glass" style={{ padding: 32 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 24 }}>
                <Target color="var(--accent)" />
                <h3 style={{ fontSize: 18, fontWeight: 800 }}>Assessment Objective</h3>
              </div>
              <textarea 
                placeholder="What should the AI specifically test? (e.g. 'Ensure students understand the core differences between Newton's laws and General Relativity...')"
                value={objective}
                onChange={(e) => setObjective(e.target.value)}
                required
                style={{ width: "100%", padding: "16px", borderRadius: 12, border: "1px solid var(--border)", background: "var(--bg-input)", fontSize: 15, minHeight: 120, lineHeight: 1.6 }}
              />
            </div>

            {/* Step 3: AI Configuration */}
            <div className="glass" style={{ padding: 32 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 24 }}>
                <Settings color="var(--accent)" />
                <h3 style={{ fontSize: 18, fontWeight: 800 }}>Viva Configuration</h3>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 24 }}>
                <div>
                  <label style={{ fontSize: 12, fontWeight: 700, color: "var(--text-muted)", marginBottom: 8, display: "block", textTransform: "uppercase" }}>Difficulty Level</label>
                  <select 
                    value={config.difficulty}
                    onChange={(e) => setConfig({...config, difficulty: e.target.value})}
                    style={{ width: "100%", padding: "12px 14px", borderRadius: 10, border: "1px solid var(--border)", background: "var(--bg-input)" }}
                  >
                    <option value="beginner">Beginner</option>
                    <option value="intermediate">Intermediate</option>
                    <option value="advanced">Advanced</option>
                    <option value="expert">Expert (Rigorous)</option>
                  </select>
                </div>
                <div>
                  <label style={{ fontSize: 12, fontWeight: 700, color: "var(--text-muted)", marginBottom: 8, display: "block", textTransform: "uppercase" }}>Max Questions</label>
                  <input 
                    type="number" 
                    value={config.max_questions}
                    onChange={(e) => setConfig({...config, max_questions: Number(e.target.value)})}
                    style={{ width: "100%", padding: "12px 14px", borderRadius: 10, border: "1px solid var(--border)", background: "var(--bg-input)" }}
                  />
                </div>
                <div style={{ gridColumn: "1 / -1" }}>
                  <label style={{ fontSize: 12, fontWeight: 700, color: "var(--text-muted)", marginBottom: 8, display: "block", textTransform: "uppercase" }}>Focus Areas (Comma separated)</label>
                  <input 
                    type="text" 
                    placeholder="e.g. Derivations, Conceptual Logic, Real-world application"
                    value={config.focus_areas}
                    onChange={(e) => setConfig({...config, focus_areas: e.target.value})}
                    style={{ width: "100%", padding: "12px 14px", borderRadius: 10, border: "1px solid var(--border)", background: "var(--bg-input)" }}
                  />
                </div>
              </div>
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: 12, padding: "0 8px", color: "var(--text-muted)", fontSize: 13 }}>
              <Sparkles size={16} color="var(--accent)" />
              <span>AI will use the course's Neural Context to generate dynamic follow-up questions.</span>
            </div>

            <button 
              type="submit" 
              disabled={loading || !title || !selectedCourseId || !objective}
              className="btn-primary" 
              style={{ padding: "18px", fontSize: 16, borderRadius: 14, marginTop: 12 }}
            >
              {loading ? "Deploying Neural Assessment..." : "Deploy Assessment"}
            </button>
          </form>
        )}
      </AnimatePresence>
    </div>
  );
}

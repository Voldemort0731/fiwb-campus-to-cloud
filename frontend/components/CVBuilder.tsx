"use client";
import { useState, useEffect } from "react";
import { FileText, Download, Sparkles, Clock, CheckCircle } from "lucide-react";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8002";

interface CV {
  id: number;
  target_role: string;
  target_company: string;
  version: number;
  created_at: string;
}

export interface OpportunityPrefill {
  id: number;
  title: string;
  company: string;
  description?: string;
  skills_required?: string[];
  skill_gap_summary?: string;
  location?: string;
}

interface CVBuilderProps {
  initialOpportunity?: OpportunityPrefill | null;
  onClearOpportunity?: () => void;
}

export default function CVBuilder({ initialOpportunity, onClearOpportunity }: CVBuilderProps = {}) {
  const [targetRole, setTargetRole] = useState(initialOpportunity?.title || "");
  const [targetCompany, setTargetCompany] = useState(initialOpportunity?.company || "");
  const [opportunityId, setOpportunityId] = useState<number | undefined>(initialOpportunity?.id);
  const [jdText, setJdText] = useState("");
  const [generating, setGenerating] = useState(false);
  const [generatedCV, setGeneratedCV] = useState<{ cv_id: number; cv_markdown: string; version: number } | null>(null);
  const [history, setHistory] = useState<CV[]>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    if (initialOpportunity) {
      setTargetRole(initialOpportunity.title || "");
      setTargetCompany(initialOpportunity.company || "");
      setOpportunityId(initialOpportunity.id);

      if (initialOpportunity.description && initialOpportunity.description.length > 50) {
        setJdText(initialOpportunity.description);
      } else {
        const skillsPart = initialOpportunity.skills_required?.length
          ? `Key Required Skills:\n- ${initialOpportunity.skills_required.join("\n- ")}\n\n`
          : "";
        const gapPart = initialOpportunity.skill_gap_summary
          ? `Requirements & Focus:\n${initialOpportunity.skill_gap_summary}`
          : "";
        setJdText(
          `Position: ${initialOpportunity.title}\nCompany: ${initialOpportunity.company}\nLocation: ${initialOpportunity.location || "Flexible / Remote"}\n\n${skillsPart}${gapPart}`.trim()
        );
      }
    }
  }, [initialOpportunity]);

  useEffect(() => {
    fetch(`${API_URL}/career/cv/history`, { credentials: "include" })
      .then(r => r.ok ? r.json() : [])
      .then(setHistory)
      .catch(() => {});
  }, [generatedCV]);

  const handleGenerate = async () => {
    if (!targetRole.trim() || !jdText.trim()) {
      setError("Please enter a target role and paste the job description.");
      return;
    }
    setError("");
    setGenerating(true);
    setGeneratedCV(null);
    try {
      const res = await fetch(`${API_URL}/career/cv/generate`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          target_role: targetRole,
          target_company: targetCompany,
          jd_text: jdText,
          opportunity_id: opportunityId,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        setGeneratedCV({ cv_id: data.cv_id, cv_markdown: data.cv_markdown, version: data.version });
      } else {
        const err = await res.json();
        setError(err.detail || "CV generation failed.");
      }
    } catch {
      setError("Could not connect to backend.");
    } finally {
      setGenerating(false);
    }
  };

  const handleDownloadPDF = async (cvId: number) => {
    const res = await fetch(`${API_URL}/career/cv/${cvId}/pdf`, { credentials: "include" });
    if (res.ok) {
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${targetRole.replace(/\s+/g, "_")}_Tailored_CV.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    }
  };

  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(360px, 1fr))", gap: 24, alignItems: "start" }}>
      {/* Left Column: Form & History */}
      <div className="glass" style={{ padding: 26, borderRadius: 16 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 6 }}>
          <Sparkles size={20} color="var(--accent)" />
          <h2 style={{ fontSize: 18, fontWeight: 700, color: "var(--text-primary)", margin: 0 }}>
            Role-Specific CV Architect
          </h2>
        </div>
        <p style={{ fontSize: 13, color: "var(--text-secondary)", marginBottom: 20, lineHeight: 1.5 }}>
          Paste any job description. The AI cross-references your 4-year learning memory and borrows structure from hired alumni CVs to create an accurate, ATS-friendly resume.
        </p>

        {initialOpportunity && (
          <div
            style={{
              padding: "12px 16px",
              borderRadius: 12,
              background: "rgba(204, 120, 92, 0.1)",
              border: "1px solid var(--accent)",
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              marginBottom: 18,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 13, color: "var(--text-primary)" }}>
              <Sparkles size={16} color="var(--accent)" />
              <span>
                Tailoring for: <strong>{initialOpportunity.title}</strong> at <strong>{initialOpportunity.company}</strong>
              </span>
            </div>
            {onClearOpportunity && (
              <button
                onClick={() => {
                  onClearOpportunity();
                  setOpportunityId(undefined);
                  setTargetRole("");
                  setTargetCompany("");
                  setJdText("");
                }}
                className="btn-ghost"
                style={{
                  fontSize: 12,
                  padding: "4px 8px",
                  borderRadius: 6,
                  color: "var(--text-muted)",
                  border: "none",
                  cursor: "pointer",
                }}
              >
                Clear
              </button>
            )}
          </div>
        )}

        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <div>
            <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: "var(--text-secondary)", marginBottom: 6 }}>
              Target Role *
            </label>
            <input
              value={targetRole}
              onChange={e => setTargetRole(e.target.value)}
              placeholder="e.g. Data Scientist, Cloud Support Engineer, Full-Stack Intern"
              style={{
                width: "100%",
                padding: "10px 14px",
                borderRadius: 10,
                border: "1px solid var(--border)",
                background: "var(--bg-primary)",
                color: "var(--text-primary)",
                fontSize: 13,
                outline: "none",
              }}
            />
          </div>

          <div>
            <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: "var(--text-secondary)", marginBottom: 6 }}>
              Company / Organization (Optional)
            </label>
            <input
              value={targetCompany}
              onChange={e => setTargetCompany(e.target.value)}
              placeholder="e.g. Amazon, Swiggy, TCS, Startup"
              style={{
                width: "100%",
                padding: "10px 14px",
                borderRadius: 10,
                border: "1px solid var(--border)",
                background: "var(--bg-primary)",
                color: "var(--text-primary)",
                fontSize: 13,
                outline: "none",
              }}
            />
          </div>

          <div>
            <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: "var(--text-secondary)", marginBottom: 6 }}>
              Job Description (JD) *
            </label>
            <textarea
              value={jdText}
              onChange={e => setJdText(e.target.value)}
              placeholder="Paste the full job requirements, skills, and qualifications here..."
              rows={7}
              style={{
                width: "100%",
                padding: "10px 14px",
                borderRadius: 10,
                border: "1px solid var(--border)",
                background: "var(--bg-primary)",
                color: "var(--text-primary)",
                fontSize: 12,
                fontFamily: "inherit",
                outline: "none",
                resize: "vertical",
                lineHeight: 1.5,
              }}
            />
          </div>

          {error && (
            <p style={{ fontSize: 12, padding: "8px 12px", borderRadius: 8, background: "#FCEBEB", color: "#501313", margin: 0 }}>
              {error}
            </p>
          )}

          <button
            onClick={handleGenerate}
            disabled={generating}
            className="btn-primary"
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 8,
              padding: "12px 20px",
              borderRadius: 10,
              fontSize: 14,
              marginTop: 4,
              cursor: generating ? "not-allowed" : "pointer",
              opacity: generating ? 0.7 : 1,
            }}
          >
            <Sparkles size={16} />
            {generating ? "Synthesizing Memory & Building CV..." : "Generate Tailored CV"}
          </button>
        </div>

        {/* Previous CVs History */}
        {history.length > 0 && (
          <div style={{ marginTop: 28, borderTop: "1px solid var(--border)", paddingTop: 18 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 700, color: "var(--text-secondary)", marginBottom: 12 }}>
              <Clock size={14} /> Previous Tailored CVs
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {history.slice(0, 4).map(cv => (
                <div
                  key={cv.id}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    padding: "8px 12px",
                    borderRadius: 8,
                    background: "var(--bg-secondary)",
                    fontSize: 12,
                  }}
                >
                  <div>
                    <span style={{ fontWeight: 600, color: "var(--text-primary)" }}>{cv.target_role}</span>
                    <span style={{ color: "var(--text-muted)", marginLeft: 6 }}>{cv.target_company ? `@ ${cv.target_company}` : ""} (v{cv.version})</span>
                  </div>
                  <button
                    onClick={() => handleDownloadPDF(cv.id)}
                    className="btn-ghost"
                    style={{ fontSize: 11, padding: "4px 8px", display: "flex", alignItems: "center", gap: 4 }}
                    title="Download PDF"
                  >
                    <Download size={13} /> PDF
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Right Column: CV Live Preview */}
      <div className="glass" style={{ padding: 26, borderRadius: 16 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <FileText size={20} color="var(--accent)" />
            <h2 style={{ fontSize: 18, fontWeight: 700, color: "var(--text-primary)", margin: 0 }}>
              Tailored CV Preview
            </h2>
          </div>

          {generatedCV && (
            <button
              onClick={() => handleDownloadPDF(generatedCV.cv_id)}
              className="btn-primary"
              style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, padding: "8px 14px", borderRadius: 8 }}
            >
              <Download size={14} /> Download PDF
            </button>
          )}
        </div>

        {generatedCV ? (
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, color: "#085041", marginBottom: 12, fontWeight: 600 }}>
              <CheckCircle size={15} /> CV Generated (Version {generatedCV.version}) • ReportLab PDF Ready
            </div>
            <div
              style={{
                background: "#ffffff",
                border: "1px solid var(--border)",
                borderRadius: 12,
                padding: "24px 28px",
                maxHeight: 560,
                overflowY: "auto",
                color: "#1a1a1a",
                fontSize: 13,
                lineHeight: 1.6,
                fontFamily: "inherit",
                whiteSpace: "pre-wrap",
                boxShadow: "0 6px 20px rgba(0,0,0,0.04)",
              }}
            >
              {generatedCV.cv_markdown}
            </div>
          </div>
        ) : (
          <div
            style={{
              padding: "60px 20px",
              textAlign: "center",
              borderRadius: 12,
              background: "var(--bg-secondary)",
              border: "1px dashed var(--border)",
            }}
          >
            <FileText size={36} color="var(--text-muted)" style={{ margin: "0 auto 12px" }} />
            <p style={{ fontSize: 15, fontWeight: 600, color: "var(--text-primary)", margin: 0 }}>
              Your generated CV will appear here
            </p>
            <p style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 4 }}>
              Tailored with verified memory facts and inspired by successful alumni resume structures.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

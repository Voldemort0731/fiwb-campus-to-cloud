"use client";
import { useState, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import { MapPin, Clock, DollarSign, ExternalLink, Bookmark, CheckCircle, TrendingUp, ChevronDown, ChevronUp, Briefcase, Sparkles, MessageSquare, FileText } from "lucide-react";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8002";

interface Opportunity {
  id: number;
  title: string;
  company: string;
  type: string;
  source_url: string;
  description: string;
  skills_required: string[];
  location: string;
  deadline: string | null;
  stipend_or_salary: string | null;
  relevance_score: number;
  matched_skills: string[];
  missing_skills: string[];
  skill_gap_summary: string;
  is_saved: boolean;
  is_applied: boolean;
  agent_run_id?: string | null;
  fetched_at: string;
}

const TYPE_BADGES: Record<string, { bg: string; text: string; border: string }> = {
  internship: { bg: "#E6F1FB", text: "#0C447C", border: "#B5D4F4" },
  job: { bg: "#E1F5EE", text: "#085041", border: "#9FE1CB" },
  hackathon: { bg: "#F3E8FF", text: "#6B21A8", border: "#D8B4FE" },
  course: { bg: "#FAEEDA", text: "#633806", border: "#FACB81" },
  scholarship: { bg: "#FCEBEB", text: "#501313", border: "#F7C5C5" },
};

function ScoreBar({ score }: { score: number }) {
  const pct = Math.round(score * 100);
  const color = pct >= 75 ? "#1D9E75" : pct >= 50 ? "#cc785c" : "#e24b4a";
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
      <div style={{ flex: 1, height: 6, background: "var(--bg-secondary)", borderRadius: 99, overflow: "hidden" }}>
        <div style={{ width: `${pct}%`, height: "100%", background: color, borderRadius: 99, transition: "width 0.6s ease" }} />
      </div>
      <span style={{ fontSize: 12, fontWeight: 700, color: "var(--text-secondary)", width: 36, textAlign: "right" }}>{pct}%</span>
    </div>
  );
}

function OpportunityCard({ opp, onSave, onApply, onTailorCV }: {
  opp: Opportunity;
  onSave: (id: number, saved: boolean) => void;
  onApply: (id: number) => void;
  onTailorCV?: (opp: Opportunity) => void;
}) {
  const router = useRouter();
  const [expanded, setExpanded] = useState(false);
  const badge = TYPE_BADGES[opp.type] || { bg: "var(--bg-secondary)", text: "var(--text-secondary)", border: "var(--border)" };
  const isSample = !opp.agent_run_id || opp.agent_run_id === "test" || opp.agent_run_id === "seed" || opp.source_url?.includes("example.com") || opp.title?.includes("[Demo]");

  const handleChatUpskill = () => {
    const missingText = opp.missing_skills.length > 0
      ? opp.missing_skills.join(", ")
      : "key technical competencies";
    const prompt = `I am preparing for the ${opp.title} opportunity at ${opp.company}. My skill gap analysis shows I need to learn: ${missingText}. Can you mentor and tutor me on these missing skills step-by-step and provide practice exercises?`;
    router.push(`/chat/new?prompt=${encodeURIComponent(prompt)}`);
  };

  return (
    <div
      className="glass"
      style={{
        padding: 22,
        borderRadius: 16,
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        border: "1px solid var(--border)",
        transition: "transform 0.2s, box-shadow 0.2s",
      }}
    >
      <div>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, marginBottom: 10 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <span
              style={{
                fontSize: 11,
                padding: "2px 8px",
                borderRadius: 6,
                background: badge.bg,
                color: badge.text,
                border: `1px solid ${badge.border}`,
                fontWeight: 700,
                textTransform: "capitalize",
              }}
            >
              {opp.type}
            </span>
            {isSample ? (
              <span
                style={{
                  fontSize: 10,
                  padding: "2px 7px",
                  borderRadius: 6,
                  background: "#FEF3C7",
                  color: "#92400E",
                  border: "1px solid #FCD34D",
                  fontWeight: 700,
                  letterSpacing: "0.02em",
                }}
              >
                Sample Data
              </span>
            ) : (
              <span
                style={{
                  fontSize: 10,
                  padding: "2px 7px",
                  borderRadius: 6,
                  background: "#E1F5EE",
                  color: "#085041",
                  border: "1px solid #9FE1CB",
                  fontWeight: 700,
                }}
              >
                Live Scouted
              </span>
            )}
            {opp.is_applied && (
              <span style={{ fontSize: 11, padding: "2px 8px", borderRadius: 6, background: "#E1F5EE", color: "#085041", fontWeight: 600 }}>
                Applied ✓
              </span>
            )}
          </div>

          <button
            onClick={() => onSave(opp.id, !opp.is_saved)}
            style={{
              background: "none",
              border: "none",
              cursor: "pointer",
              padding: 4,
              color: opp.is_saved ? "var(--accent)" : "var(--text-muted)",
              transition: "color 0.2s",
            }}
            title={opp.is_saved ? "Saved" : "Save opportunity"}
          >
            <Bookmark size={18} fill={opp.is_saved ? "currentColor" : "none"} />
          </button>
        </div>

        <h3 style={{ fontSize: 16, fontWeight: 700, color: "var(--text-primary)", marginBottom: 4, lineHeight: 1.3 }}>
          {opp.title}
        </h3>
        <p style={{ fontSize: 13, color: "var(--text-secondary)", fontWeight: 500, marginBottom: 12 }}>
          {opp.company || "Independent Opportunity"}
        </p>

        {/* Metadata pills */}
        <div style={{ display: "flex", flexWrap: "wrap", gap: 10, fontSize: 12, color: "var(--text-muted)", marginBottom: 14 }}>
          {opp.location && (
            <span style={{ display: "flex", alignItems: "center", gap: 4 }}>
              <MapPin size={13} /> {opp.location}
            </span>
          )}
          {opp.stipend_or_salary && (
            <span style={{ display: "flex", alignItems: "center", gap: 4, color: "#085041", fontWeight: 600 }}>
              <DollarSign size={13} /> {opp.stipend_or_salary}
            </span>
          )}
          {opp.deadline && (
            <span style={{ display: "flex", alignItems: "center", gap: 4 }}>
              <Clock size={13} /> Due {opp.deadline}
            </span>
          )}
        </div>

        {/* Fit Score */}
        <div style={{ marginBottom: 14 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4, fontSize: 12 }}>
            <span style={{ color: "var(--text-secondary)", display: "flex", alignItems: "center", gap: 4, fontWeight: 600 }}>
              <TrendingUp size={13} color="var(--accent)" /> Student Fit Match
            </span>
          </div>
          <ScoreBar score={opp.relevance_score} />
        </div>

        {/* Skills Radar */}
        {(opp.matched_skills.length > 0 || opp.missing_skills.length > 0) && (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 14 }}>
            {opp.matched_skills.slice(0, 3).map((s) => (
              <span key={s} style={{ fontSize: 11, padding: "2px 7px", borderRadius: 6, background: "#E1F5EE", color: "#085041", border: "1px solid #9FE1CB", fontWeight: 600 }}>
                ✓ {s}
              </span>
            ))}
            {opp.missing_skills.slice(0, 2).map((s) => (
              <span key={s} style={{ fontSize: 11, padding: "2px 7px", borderRadius: 6, background: "#FCEBEB", color: "#501313", border: "1px solid #F7C5C5", fontWeight: 600 }}>
                ✗ {s}
              </span>
            ))}
          </div>
        )}

        {/* Expandable Skill Gap Analysis */}
        {opp.skill_gap_summary && (
          <div style={{ marginBottom: 14 }}>
            <button
              onClick={() => setExpanded(!expanded)}
              style={{
                background: "none",
                border: "none",
                fontSize: 12,
                color: "var(--accent)",
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                gap: 4,
                fontWeight: 600,
                padding: 0,
              }}
            >
              {expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
              {expanded ? "Hide readiness report" : "View skill gap analysis"}
            </button>
            {expanded && (
              <div
                style={{
                  marginTop: 8,
                  padding: "10px 14px",
                  borderRadius: 10,
                  background: "var(--bg-secondary)",
                  border: "1px solid var(--border)",
                  fontSize: 12,
                  color: "var(--text-secondary)",
                  lineHeight: 1.5,
                }}
              >
                {opp.skill_gap_summary}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Card Action Buttons */}
      <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 12 }}>
        {onTailorCV && (
          <button
            onClick={() => onTailorCV(opp)}
            className="btn-primary"
            style={{
              width: "100%",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 6,
              padding: "9px 12px",
              borderRadius: 10,
              fontSize: 13,
              fontWeight: 600,
              cursor: "pointer",
            }}
            title="Generate custom CV tailored to this opportunity"
          >
            <FileText size={14} /> Tailor CV for this Role
          </button>
        )}

        <button
          onClick={handleChatUpskill}
          className="btn-ghost"
          style={{
            width: "100%",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 6,
            padding: "8px 12px",
            borderRadius: 10,
            fontSize: 13,
            fontWeight: 600,
            color: "var(--accent)",
            border: "1px solid var(--accent)",
            background: "rgba(204, 120, 92, 0.08)",
            cursor: "pointer",
          }}
          title="Tutor missing skills for this role in Chat"
        >
          <Sparkles size={14} color="var(--accent)" /> Learn Skills in Chat →
        </button>

        <div style={{ display: "flex", gap: 8 }}>
          <a
            href={opp.source_url}
            target="_blank"
            rel="noopener noreferrer"
            className="btn-ghost"
            style={{
              flex: 1,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 6,
              padding: "8px 12px",
              borderRadius: 10,
              fontSize: 13,
              fontWeight: 600,
              textDecoration: "none",
              border: "1px solid var(--border)",
            }}
          >
            <ExternalLink size={14} /> Source ↗
          </a>

          {!opp.is_applied && (
            <button
              onClick={() => onApply(opp.id)}
              className="btn-primary"
              style={{
                flex: 1,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 6,
                padding: "8px 12px",
                borderRadius: 10,
                fontSize: 13,
              }}
            >
              <CheckCircle size={14} /> Mark Applied
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export default function CareerDashboard({ onTailorCV }: { onTailorCV?: (opp: Opportunity) => void } = {}) {
  const [opportunities, setOpportunities] = useState<Opportunity[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<string>("all");
  const [error, setError] = useState("");

  const fetchOpportunities = useCallback(async () => {
    setLoading(true);
    try {
      const url = filter === "all"
        ? `${API_URL}/career/opportunities?limit=30`
        : `${API_URL}/career/opportunities?opp_type=${filter}&limit=30`;
      const res = await fetch(url, { credentials: "include" });
      if (res.ok) {
        setOpportunities(await res.json());
        setError("");
      } else {
        setError("Failed to load opportunities.");
      }
    } catch {
      setError("Could not connect to backend.");
    } finally {
      setLoading(false);
    }
  }, [filter]);

  useEffect(() => { fetchOpportunities(); }, [fetchOpportunities]);

  const handleSave = async (id: number, saved: boolean) => {
    await fetch(`${API_URL}/career/opportunities/${id}/save`, {
      method: "PATCH",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ is_saved: saved }),
    });
    setOpportunities(prev => prev.map(o => o.id === id ? { ...o, is_saved: saved } : o));
  };

  const handleApply = async (id: number) => {
    await fetch(`${API_URL}/career/opportunities/${id}/apply`, { method: "PATCH", credentials: "include" });
    setOpportunities(prev => prev.map(o => o.id === id ? { ...o, is_applied: true } : o));
  };

  const filters = [
    { id: "all", label: "All Opportunities" },
    { id: "internship", label: "Internships" },
    { id: "job", label: "Jobs" },
    { id: "hackathon", label: "Hackathons" },
    { id: "course", label: "Upskilling Courses" },
  ];

  return (
    <div>
      {/* Filter Bar */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 24, flexWrap: "wrap", gap: 12 }}>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {filters.map(f => (
            <button
              key={f.id}
              onClick={() => setFilter(f.id)}
              className="btn-ghost"
              style={{
                padding: "6px 14px",
                borderRadius: 20,
                fontSize: 13,
                fontWeight: 600,
                background: filter === f.id ? "var(--bg-card)" : "transparent",
                color: filter === f.id ? "var(--text-primary)" : "var(--text-muted)",
                borderColor: filter === f.id ? "var(--accent)" : "var(--border)",
                boxShadow: filter === f.id ? "var(--shadow-sm)" : "none",
              }}
            >
              {f.label}
            </button>
          ))}
        </div>

        <button
          onClick={fetchOpportunities}
          className="btn-ghost"
          style={{ fontSize: 12, padding: "5px 12px", borderRadius: 8, border: "1px solid var(--border)" }}
        >
          Refresh Grid
        </button>
      </div>

      {error && (
        <div style={{ padding: "12px 18px", borderRadius: 10, background: "#FCEBEB", color: "#501313", marginBottom: 20, fontSize: 13 }}>
          {error}
        </div>
      )}

      {loading ? (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(310px, 1fr))", gap: 20 }}>
          {[...Array(6)].map((_, i) => (
            <div key={i} className="glass" style={{ height: 260, borderRadius: 16, opacity: 0.5 }} />
          ))}
        </div>
      ) : opportunities.length === 0 ? (
        <div className="glass" style={{ textAlign: "center", padding: "60px 20px", borderRadius: 16 }}>
          <Briefcase size={36} color="var(--text-muted)" style={{ margin: "0 auto 12px" }} />
          <p style={{ fontSize: 16, fontWeight: 700, color: "var(--text-primary)" }}>No scouted opportunities yet</p>
          <p style={{ fontSize: 13, color: "var(--text-secondary)", marginTop: 4 }}>
            Click &quot;Run Career Agent&quot; above to search live Indian internship and job platforms based on your profile!
          </p>
        </div>
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(310px, 1fr))", gap: 20 }}>
          {opportunities.map(opp => (
            <OpportunityCard key={opp.id} opp={opp} onSave={handleSave} onApply={handleApply} onTailorCV={onTailorCV} />
          ))}
        </div>
      )}
    </div>
  );
}

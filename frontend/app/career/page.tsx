"use client";
import { useState } from "react";
import { Briefcase, FileText, Zap, RefreshCw, Sparkles, TrendingUp, Compass, Award } from "lucide-react";
import CareerDashboard from "@/components/CareerDashboard";
import CVBuilder from "@/components/CVBuilder";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8002";

export default function CareerPage() {
  const [activeTab, setActiveTab] = useState<"opportunities" | "cv">("opportunities");
  const [selectedOpportunity, setSelectedOpportunity] = useState<any>(null);
  const [isAgentRunning, setIsAgentRunning] = useState(false);
  const [agentStatus, setAgentStatus] = useState("");

  const handleTailorCV = (opp: any) => {
    setSelectedOpportunity(opp);
    setActiveTab("cv");
  };

  const handleRunAgent = async () => {
    setIsAgentRunning(true);
    setAgentStatus("AI Agent is scanning Internshala, Unstop & LinkedIn for opportunities...");
    try {
      const res = await fetch(`${API_URL}/career/agent/run`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ force_refresh: false }),
      });
      if (res.ok) {
        setAgentStatus("✅ Agent running in background! Live opportunities will appear below.");
        setTimeout(() => setAgentStatus(""), 8000);
      }
    } catch {
      setAgentStatus("❌ Failed to trigger agent. Please check backend connection.");
    } finally {
      setIsAgentRunning(false);
    }
  };

  return (
    <div className="fade-in" style={{ maxWidth: 1040, margin: "0 auto", padding: "10px 0 60px" }}>
      {/* Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", marginBottom: 36, flexWrap: "wrap", gap: 16 }}>
        <div>
          <div style={{ display: "flex", alignItems: "baseline", gap: 10, marginBottom: 8 }}>
            <h1 style={{ fontSize: 32, fontWeight: 800, color: "var(--text-primary)", letterSpacing: "-0.02em" }}>
              Career & Employability Scout
            </h1>
            <span style={{ fontSize: 11, padding: "3px 9px", borderRadius: 8, background: "#E1F5EE", color: "#085041", fontWeight: 700 }}>
              AI MATCHED
            </span>
          </div>
          <p style={{ color: "var(--text-secondary)", fontSize: 14, maxWidth: 640 }}>
            Personalized career co-pilot that crawls verified internships, jobs, and upskilling courses mapped directly to your 4-year learning memory.
          </p>
        </div>

        <button
          onClick={handleRunAgent}
          disabled={isAgentRunning}
          className="btn-primary"
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            padding: "11px 20px",
            borderRadius: 12,
            fontSize: 14,
            cursor: isAgentRunning ? "not-allowed" : "pointer",
            opacity: isAgentRunning ? 0.7 : 1,
          }}
        >
          {isAgentRunning ? <RefreshCw size={16} className="animate-spin" /> : <Zap size={16} />}
          {isAgentRunning ? "Scouting Web..." : "Run Career Agent"}
        </button>
      </div>

      {agentStatus && (
        <div
          className="glass"
          style={{
            padding: "12px 18px",
            marginBottom: 24,
            borderRadius: 12,
            fontSize: 13,
            color: "var(--text-primary)",
            background: "rgba(204, 120, 92, 0.08)",
            border: "1px solid var(--border-accent)",
          }}
        >
          {agentStatus}
        </div>
      )}

      {/* Top Value Proposition Grid */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 16, marginBottom: 36 }}>
        <div className="glass" style={{ padding: "16px 20px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, color: "var(--text-secondary)", marginBottom: 6 }}>
            <Compass size={16} color="var(--accent)" />
            <span style={{ fontSize: 12, fontWeight: 600 }}>Memory Grounded</span>
          </div>
          <p style={{ fontSize: 20, fontWeight: 700, color: "var(--text-primary)", margin: 0 }}>Verified Skills</p>
          <p style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 4 }}>Derived from course notes & vivas</p>
        </div>

        <div className="glass" style={{ padding: "16px 20px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, color: "var(--text-secondary)", marginBottom: 6 }}>
            <TrendingUp size={16} color="#1D9E75" />
            <span style={{ fontSize: 12, fontWeight: 600 }}>Skill Gap Radar</span>
          </div>
          <p style={{ fontSize: 20, fontWeight: 700, color: "var(--text-primary)", margin: 0 }}>Automated</p>
          <p style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 4 }}>Instant qualification roadmaps</p>
        </div>

        <div className="glass" style={{ padding: "16px 20px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, color: "var(--text-secondary)", marginBottom: 6 }}>
            <Award size={16} color="#378ADD" />
            <span style={{ fontSize: 12, fontWeight: 600 }}>Alumni Inspiration</span>
          </div>
          <p style={{ fontSize: 20, fontWeight: 700, color: "var(--text-primary)", margin: 0 }}>PAR Tailoring</p>
          <p style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 4 }}>Inspired by successful cohort CVs</p>
        </div>
      </div>

      {/* Tab Switcher */}
      <div style={{ display: "flex", gap: 8, marginBottom: 28, borderBottom: "1px solid var(--border)", paddingBottom: 14 }}>
        <button
          onClick={() => setActiveTab("opportunities")}
          className="btn-ghost"
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            padding: "8px 18px",
            borderRadius: 20,
            fontSize: 14,
            fontWeight: 600,
            background: activeTab === "opportunities" ? "var(--bg-card)" : "transparent",
            color: activeTab === "opportunities" ? "var(--text-primary)" : "var(--text-muted)",
            borderColor: activeTab === "opportunities" ? "var(--accent)" : "var(--border)",
            boxShadow: activeTab === "opportunities" ? "var(--shadow-sm)" : "none",
          }}
        >
          <Briefcase size={16} /> Scouted Opportunities
        </button>

        <button
          onClick={() => setActiveTab("cv")}
          className="btn-ghost"
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            padding: "8px 18px",
            borderRadius: 20,
            fontSize: 14,
            fontWeight: 600,
            background: activeTab === "cv" ? "var(--bg-card)" : "transparent",
            color: activeTab === "cv" ? "var(--text-primary)" : "var(--text-muted)",
            borderColor: activeTab === "cv" ? "var(--accent)" : "var(--border)",
            boxShadow: activeTab === "cv" ? "var(--shadow-sm)" : "none",
          }}
        >
          <FileText size={16} /> Role-Specific CV Builder
        </button>
      </div>

      {/* Main Tab Content */}
      <div>
        {activeTab === "opportunities" && <CareerDashboard onTailorCV={handleTailorCV} />}
        {activeTab === "cv" && (
          <CVBuilder
            initialOpportunity={selectedOpportunity}
            onClearOpportunity={() => setSelectedOpportunity(null)}
          />
        )}
      </div>
    </div>
  );
}

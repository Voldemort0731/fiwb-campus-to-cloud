"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuthStore } from "@/lib/auth-store";
import { api } from "@/lib/api";
import { useGoogleLogin } from "@react-oauth/google";

function LoginInner() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [showDemo, setShowDemo] = useState(false);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const { setToken, setUser } = useAuthStore();

  const handleSimpleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError("");
    try {
      const res = await api.post("/auth/login", { username, password });
      setToken(res.data.token);
      setUser(res.data.user);

      const meRes = await api.get("/auth/me");
      const me = meRes.data;
      setUser(me);
      if (me.role === "professor") router.push("/professor");
      else router.push("/chat");
    } catch (err: any) {
      console.error("Login failed:", err);
      setError("Invalid username or password.");
      setLoading(false);
    }
  };

  const loginWithGoogle = useGoogleLogin({
    flow: "auth-code",
    scope: "openid email profile https://www.googleapis.com/auth/classroom.courses.readonly https://www.googleapis.com/auth/classroom.coursework.me.readonly https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/gmail.readonly",
    onSuccess: async (codeResponse) => {
      setLoading(true);
      setError("");
      try {
        const res = await api.post("/auth/google", { code: codeResponse.code });
        setToken(res.data.token);
        setUser(res.data.user);

        const meRes = await api.get("/auth/me");
        const me = meRes.data;
        setUser(me);
        if (me.role === "professor") router.push("/professor");
        else router.push("/chat");
      } catch (err: any) {
        console.error("Google sign-in error:", err);
        setError(err.response?.data?.detail || "Google authentication failed.");
        setLoading(false);
      }
    },
    onError: (errorResponse) => {
      console.error("Google login popup error:", errorResponse);
      setError("Google sign-in was cancelled or encountered an error.");
      setLoading(false);
    },
  });

  return (
    <div style={{ position: "relative", minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", overflow: "hidden", padding: "20px" }}>
      <div className="orb" style={{ width: 500, height: 500, background: "radial-gradient(circle, rgba(139,92,246,0.18) 0%, transparent 70%)", top: "-100px", left: "-100px" }} />
      <div className="orb" style={{ width: 400, height: 400, background: "radial-gradient(circle, rgba(6,182,212,0.12) 0%, transparent 70%)", bottom: "-80px", right: "-80px" }} />

      <div className="glass-strong slide-up" style={{ width: 440, maxWidth: "100%", padding: "40px 36px", textAlign: "center", position: "relative", zIndex: 1, borderRadius: 24, boxShadow: "0 20px 50px rgba(0,0,0,0.15)" }}>
        {/* Brand Header */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 10, marginBottom: 24 }}>
          <div style={{
            width: 48, height: 48, borderRadius: 14,
            background: "linear-gradient(135deg, #8b5cf6, #06b6d4)",
            display: "flex", alignItems: "center", justifyContent: "center",
            fontSize: 22, boxShadow: "0 8px 24px rgba(139,92,246,0.4)"
          }}>🧠</div>
          <span style={{ fontSize: 26, fontWeight: 700 }} className="gradient-text">FIWB</span>
        </div>

        <h1 style={{ fontSize: 22, fontWeight: 700, marginBottom: 8, color: "var(--text-primary)" }}>
          Neural Academic Assistant
        </h1>
        <p style={{ color: "var(--text-secondary)", fontSize: 13, lineHeight: 1.5, marginBottom: 28 }}>
          Sign in with your Google Workspace to sync Classroom & Drive, or use demo credentials.
        </p>

        {/* Primary Google Login Button */}
        <button
          type="button"
          disabled={loading}
          onClick={() => {
            setLoading(true);
            setError("");
            loginWithGoogle();
          }}
          style={{
            width: "100%",
            padding: "13px 18px",
            borderRadius: 14,
            border: "1px solid rgba(0,0,0,0.12)",
            background: "#ffffff",
            color: "#1f2937",
            fontSize: 14,
            fontWeight: 600,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 12,
            cursor: "pointer",
            boxShadow: "0 2px 10px rgba(0,0,0,0.06)",
            transition: "all 0.2s ease",
            opacity: loading ? 0.7 : 1,
          }}
          className="hover:scale-[1.01] active:scale-[0.99]"
        >
          <svg width="18" height="18" viewBox="0 0 24 24">
            <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.8-2.4 3.66v3.05h3.87c2.26-2.09 3.675-5.17 3.675-9.15z"/>
            <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.87-3.05c-1.08.72-2.45 1.16-4.06 1.16-3.13 0-5.78-2.11-6.73-4.96H1.28v3.15C3.26 21.31 7.34 24 12 24z"/>
            <path fill="#FBBC05" d="M5.27 14.24c-.25-.72-.39-1.49-.39-2.24s.14-1.52.39-2.24V6.61H1.28C.46 8.23 0 10.06 0 12s.46 3.77 1.28 5.39l3.99-3.15z"/>
            <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.34 0 3.26 2.69 1.28 6.61l3.99 3.15c.95-2.85 3.6-4.96 6.73-4.96z"/>
          </svg>
          {loading ? "Authenticating with Google…" : "Continue with Google"}
        </button>

        {/* Divider */}
        <div style={{ display: "flex", alignItems: "center", margin: "24px 0", gap: 12 }}>
          <div style={{ flex: 1, height: 1, background: "var(--border)" }} />
          <span style={{ fontSize: 11, color: "var(--text-muted)", textTransform: "uppercase", fontWeight: 600 }}>or demo access</span>
          <div style={{ flex: 1, height: 1, background: "var(--border)" }} />
        </div>

        {/* Demo Login Toggle / Form */}
        {!showDemo ? (
          <button
            type="button"
            onClick={() => setShowDemo(true)}
            style={{
              width: "100%",
              padding: "10px",
              borderRadius: 12,
              background: "rgba(0,0,0,0.04)",
              border: "1px dashed var(--border)",
              color: "var(--text-secondary)",
              fontSize: 13,
              fontWeight: 500,
              cursor: "pointer",
            }}
            className="hover:bg-black/5"
          >
            Sign in with demo credentials (student / teacher)
          </button>
        ) : (
          <form onSubmit={handleSimpleLogin} style={{ display: "flex", flexDirection: "column", gap: 12, textAlign: "left" }}>
            <div>
              <label style={{ fontSize: 11, fontWeight: 600, color: "var(--text-muted)", marginBottom: 4, display: "block", textTransform: "uppercase" }}>Username</label>
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="student or teacher"
                style={{ width: "100%", padding: "10px 14px", borderRadius: 10, background: "var(--bg-input)", border: "1px solid var(--border)", color: "var(--text-primary)", fontSize: 13 }}
                required
              />
            </div>
            <div>
              <label style={{ fontSize: 11, fontWeight: 600, color: "var(--text-muted)", marginBottom: 4, display: "block", textTransform: "uppercase" }}>Password</label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="123"
                style={{ width: "100%", padding: "10px 14px", borderRadius: 10, background: "var(--bg-input)", border: "1px solid var(--border)", color: "var(--text-primary)", fontSize: 13 }}
                required
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="btn-primary"
              style={{ width: "100%", padding: "12px", fontSize: 14, borderRadius: 10, marginTop: 6, opacity: loading ? 0.7 : 1 }}
            >
              {loading ? "Signing in..." : "Demo Sign In"}
            </button>
          </form>
        )}

        {error && (
          <p style={{ color: "#ef4444", fontSize: 12, marginTop: 14, padding: "8px 12px", background: "rgba(239,68,68,0.08)", borderRadius: 8, border: "1px solid rgba(239,68,68,0.2)" }}>
            {error}
          </p>
        )}

        <div style={{ marginTop: 24, paddingTop: 16, borderTop: "1px solid var(--border)" }}>
          <p style={{ fontSize: 11, color: "var(--text-muted)" }}>
            Demo: student/123 or teacher/123 · Google OAuth enabled
          </p>
        </div>
      </div>
    </div>
  );
}

export default function RootPage() {
  const { token, user } = useAuthStore();
  const router = useRouter();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    if (token) {
      if (!user) {
        api.get("/auth/me")
          .then((res) => {
            const u = res.data;
            useAuthStore.getState().setUser(u);
            if (u.role === "professor") router.replace("/professor");
            else router.replace("/chat");
          })
          .catch(() => {
            useAuthStore.getState().logout();
          });
      } else {
        if (user.role === "professor") router.replace("/professor");
        else router.replace("/chat");
      }
    }
  }, [token, user, router]);

  if (!mounted || token) return null;

  return <LoginInner />;
}

"use client";
/**
 * DocumentViewer.tsx
 * Split-panel PDF viewer using PDF.js iframe + postMessage protocol.
 * Architecture: Option B (iframe-based, controlled viewer)
 *
 * Protocol:
 *   Parent → iframe: SCROLL_TO_PASSAGE, CLEAR_HIGHLIGHT
 *   iframe → Parent: VIEWER_READY, PAGE_VISIBLE, PASSAGE_READY, VIEWER_ERROR
 */
import { useEffect, useRef, useCallback } from "react";
import { useViewerStore, CitationData } from "@/lib/viewer-store";
import { api } from "@/lib/api";
import { X, ChevronLeft, ChevronRight, RotateCcw, ExternalLink, ArrowLeftRight, Maximize2 } from "lucide-react";

const VIEWER_ORIGIN =
  typeof window !== "undefined" ? window.location.origin : "";
const BACKEND_URL =
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:8002";
const VIEWER_READY_TIMEOUT_MS = 10_000;

export default function DocumentViewer() {
  const {
    isOpen,
    docId,
    pageNumber,
    activePassageId,
    loadingState,
    errorMessage,
    history,
    viewerWidth,
    toggleViewerPosition,
    closeViewer,
    toggleMaximize,
    isMaximized: isViewerMaximized,
    setLoadingState,
    setPageNumber,
    goBack,
  } = useViewerStore();

  const [urlType, setUrlType] = (typeof window !== 'undefined') ? (function(){
    // Using a local state to track if we're in local (controllable) or drive (readonly) mode
    // eslint-disable-next-line react-hooks/rules-of-hooks
    return [useViewerStore((state) => (state as any).urlType || "local"), (val: string) => useViewerStore.setState({ urlType: val } as any)];
  })() : ["local", () => {}];

  const iframeRef = useRef<HTMLIFrameElement>(null);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Store current citation data so we can send SCROLL_TO_PASSAGE when VIEWER_READY fires
  const pendingCitationRef = useRef<CitationData | null>(null);
  const pdfUrlRef = useRef<string | null>(null);

  // ── Fetch signed document URL (returns {url, type}) ─────────────────
  const fetchDocUrl = useCallback(async (materialId: string, mode: "preview" | "view" = "preview"): Promise<{ url: string; type: string } | null> => {
    try {
      console.log(`[DocumentViewer] Resolving ${mode} URL for material ${materialId}...`);
      
      const activeCit = useViewerStore.getState().activeCitation;
      const titleQuery = activeCit?.label ? `&title=${encodeURIComponent(activeCit.label)}` : "";
      const textQuery = activeCit?.highlightText ? `&text=${encodeURIComponent(activeCit.highlightText)}` : "";

      // 1. Get signed token
      const resToken = await api.get(`/profile/proxy/drive/${materialId}/token`);
      const token = resToken?.data?.token;
      if (!token) throw new Error("Backend returned no access token.");

      // 2. For 'view' mode, we construct the direct binary URL manually
      if (mode === "view") {
        const viewUrl = `${BACKEND_URL}/profile/proxy/drive/${materialId}/view?token=${encodeURIComponent(token)}${titleQuery}${textQuery}`;
        return { url: viewUrl, type: "local" };
      }

      // 3. Resolve 'preview' URL via proxy (returns JSON {url, material_id, type})
      const resUrl = await api.get(`/profile/proxy/drive/${materialId}/preview?token=${encodeURIComponent(token)}${titleQuery}${textQuery}`);
      const data = resUrl?.data;
      
      if (data?.url) {
        console.log(`[DocumentViewer] Resolved (${data.type || "drive"}): ${data.url.substring(0, 60)}...`);
        return { url: data.url, type: data.type || "drive" };
      }

      throw new Error("Backend did not return a valid URL.");
    } catch (e: any) {
      console.error("[DocumentViewer] Failed to resolve document URL:", e);
      return null;
    }
  }, []);

  // ── postMessage listener ───────────────────────────────────────────────
  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      // Security: only accept messages from our own origin
      if (event.origin !== VIEWER_ORIGIN) return;
      const { type, pageNumber: pg, passageId, code, message } = event.data ?? {};

      switch (type) {
        case "VIEWER_READY": {
          if (timeoutRef.current) clearTimeout(timeoutRef.current);
          setLoadingState("ready");
          const cit = pendingCitationRef.current || useViewerStore.getState().activeCitation;
          if (cit && iframeRef.current?.contentWindow) {
            lastScrolledPassageRef.current = cit.passageId;
            iframeRef.current.contentWindow.postMessage(
              {
                type: "SCROLL_TO_PASSAGE",
                passageId: cit.passageId,
                pageNumber: cit.pageNumber || 1,
                highlightText: cit.highlightText || "",
              },
              VIEWER_ORIGIN
            );
          }
          break;
        }
        case "PAGE_VISIBLE": {
          if (typeof pg === "number") setPageNumber(pg);
          break;
        }
        case "PASSAGE_READY": {
          break;
        }
        case "VIEWER_ERROR": {
          if (code === "PASSAGE_NOT_FOUND") {
            console.warn("[DocumentViewer] Passage not found, falling back to page view.");
            setLoadingState("ready");
            return;
          }
          const errMsg =
            code === "DOC_LOAD_FAILED"
              ? "Could not load this document."
              : message ?? "An unknown viewer error occurred.";
          setLoadingState("error", errMsg);
          break;
        }
      }
    };

    window.addEventListener("message", handleMessage);
    return () => window.removeEventListener("message", handleMessage);
  }, [setLoadingState, setPageNumber]);

  // ── Passage Navigation Handler ──
  // Sends the SCROLL_TO_PASSAGE command to the iframe when the doc is ready AND activePassageId changes.
  const lastScrolledPassageRef = useRef<string | null>(null);

  useEffect(() => {
    if (loadingState !== "ready" || !isOpen || !activePassageId) return;

    if (activePassageId === lastScrolledPassageRef.current) return;
    lastScrolledPassageRef.current = activePassageId;

    if (iframeRef.current?.contentWindow) {
      const state = useViewerStore.getState();
      const cit = state.activeCitation;
      const targetPage = cit?.pageNumber || pageNumber || 1;
      const targetText = cit?.highlightText || "";

      console.log(`[DocumentViewer] Scroll to passage: ${activePassageId} (Page ${targetPage})`);
      iframeRef.current.contentWindow.postMessage(
        {
          type: "SCROLL_TO_PASSAGE",
          passageId: activePassageId,
          pageNumber: targetPage,
          highlightText: targetText,
        },
        VIEWER_ORIGIN
      );
    }
  }, [activePassageId, loadingState, isOpen]);



  // ── Load document when docId changes ──────────────────────────────────
  useEffect(() => {
    if (!isOpen || !docId) return;
    let cancelled = false;

    async function load() {
      setLoadingState("loading");

      // Fetch the resolved URL and its type from the backend
      const result = await fetchDocUrl(docId!, "preview");
      
      if (cancelled) return;

      if (!result) {
        console.error(`[DocumentViewer] Resolution failed for material ${docId}`);
        setLoadingState("error", "Could not securely retrieve this document. Please try again.");
        return;
      }

      const { url: previewUrl, type: resolvedType } = result;
      setUrlType(resolvedType);

      // Also get the view URL for the external-link button
      const viewResult = await fetchDocUrl(docId!, "view");
      pdfUrlRef.current = viewResult?.url || previewUrl;

      if (resolvedType === "link") {
        // Non-embeddable link (e.g. Google Classroom assignment) — open in new tab
        console.log("[DocumentViewer] Non-embeddable link, opening in new tab:", previewUrl);
        window.open(previewUrl, "_blank", "noopener,noreferrer");
        setLoadingState("ready");
        return;
      }

      // ── Handle Autonomous Local PDF Viewing ──
      if (iframeRef.current) {
        setLoadingState("loading");
        iframeRef.current.onload = () => {
          if (!cancelled) setLoadingState("ready");
        };
        const targetPage = pageNumber || 1;
        const localViewerUrl = previewUrl.includes("/viewer/viewer.html")
          ? (previewUrl.includes("page=") ? previewUrl : `${previewUrl}&page=${targetPage}`)
          : `/viewer/viewer.html?file=${encodeURIComponent(previewUrl)}&page=${targetPage}#zoom=page-width`;
        console.log("[DocumentViewer] Loading autonomous PDF viewer:", localViewerUrl.substring(0, 100));
        iframeRef.current.src = localViewerUrl;
      }

      // Safety timeout
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
      timeoutRef.current = setTimeout(() => {
        if (!cancelled) setLoadingState("ready");
      }, VIEWER_READY_TIMEOUT_MS);
    }

    load();
    return () => {
      cancelled = true;
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [docId, isOpen]);

  // ── Sync pendingCitationRef for VIEWER_READY handler ──
  useEffect(() => {
    if (!isOpen) return;
    const state = useViewerStore.getState();
    if (state.activeCitation) {
      pendingCitationRef.current = state.activeCitation;
    }
  }, [activePassageId, isOpen]);


  // ── Notify Iframe on Width Change (Handles Zoom Re-calc) ──
  useEffect(() => {
    if (loadingState === "ready" && iframeRef.current?.contentWindow) {
      // Wait for the CSS transition (300ms) to finish before recalculating zoom
      const t = setTimeout(() => {
        iframeRef.current?.contentWindow?.postMessage({ type: "RESIZE_VIEWER" }, VIEWER_ORIGIN);
      }, 350);
      return () => clearTimeout(t);
    }
  }, [viewerWidth, isViewerMaximized, loadingState]);


  const handleClose = useCallback(() => {
    if (iframeRef.current?.contentWindow) {
      iframeRef.current.contentWindow.postMessage({ type: "CLEAR_HIGHLIGHT" }, VIEWER_ORIGIN);
    }
    if (timeoutRef.current) clearTimeout(timeoutRef.current);
    closeViewer();
  }, [closeViewer]);

  const handleRetry = useCallback(() => {
    if (!docId) return;
    setLoadingState("loading");
    if (iframeRef.current) iframeRef.current.src = "";
    fetchDocUrl(docId, "preview").then((result) => {
      if (!result) { setLoadingState("error", "Could not generate secure link."); return; }
      if (result.type === "link") {
        window.open(result.url, "_blank", "noopener,noreferrer");
        setLoadingState("ready");
      } else if (iframeRef.current) {
        iframeRef.current.src = result.url;
        setLoadingState("ready");
      }
    });
  }, [docId, fetchDocUrl, setLoadingState]);

  // ── Manual Zoom Controls ──
  const handleZoom = (type: "in" | "out" | "fit") => {
    iframeRef.current?.contentWindow?.postMessage({ type: "SET_ZOOM", zoomType: type }, VIEWER_ORIGIN);
  };

  if (!isOpen) return null;

  return (
    <div
      id="doc-viewer-panel"
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        background: "var(--bg-secondary, #1a1a1a)",
        position: "relative",
        overflow: "hidden",
      }}
    >
      {/* ── Floating Premium Toolbar ── */}
      <div className="absolute top-4 left-1/2 -translate-x-1/2 z-[60] flex items-center gap-1.5 p-1.5 rounded-2xl bg-white/40 backdrop-blur-xl border border-black/10 shadow-2xl transition-all hover:bg-white/60 group/toolbar">
        {/* Back button */}
        {history?.length > 0 && (
          <button
            onClick={() => goBack()}
            title="Back"
            className="p-1.5 hover:bg-black/10 rounded-xl text-black/50 hover:text-black transition-all active:scale-95"
          >
            <ChevronLeft size={16} />
          </button>
        )}

        {/* Page navigation controls */}
        <div className="px-2 py-1 rounded-xl bg-black/5 border border-black/5 flex items-center gap-1 justify-center">
          {urlType === "local" && (
            <button
              onClick={() => {
                const prev = Math.max(1, (pageNumber || 1) - 1);
                setPageNumber(prev);
                iframeRef.current?.contentWindow?.postMessage(
                  { type: "GO_TO_PAGE", pageNumber: prev },
                  VIEWER_ORIGIN
                );
              }}
              title="Previous Page"
              className="p-1 hover:bg-black/10 rounded-lg text-black/50 hover:text-black transition-all"
            >
              <ChevronLeft size={14} />
            </button>
          )}
          <span className="text-[11px] font-bold tracking-tight text-black/70 uppercase px-1">
            {loadingState === "loading" && "..."}
            {loadingState === "ready" && (urlType === "local" ? (pageNumber ? `PG. ${pageNumber}` : "PG. 1") : "DOC")}
            {loadingState === "error" && "ERROR"}
          </span>
          {urlType === "local" && (
            <button
              onClick={() => {
                const next = (pageNumber || 1) + 1;
                setPageNumber(next);
                iframeRef.current?.contentWindow?.postMessage(
                  { type: "GO_TO_PAGE", pageNumber: next },
                  VIEWER_ORIGIN
                );
              }}
              title="Next Page"
              className="p-1 hover:bg-black/10 rounded-lg text-black/50 hover:text-black transition-all"
            >
              <ChevronRight size={14} />
            </button>
          )}
        </div>

        <div className="w-[1px] h-4 bg-white/10 mx-1" />

        {/* Zoom Controls - only for controllable local viewer */}
        {urlType === "local" && (
          <div className="flex items-center gap-1">
            <button onClick={() => handleZoom("out")} className="p-1.5 hover:bg-black/10 rounded-xl text-black/40 hover:text-black transition-all" title="Zoom Out">-</button>
            <button onClick={() => handleZoom("fit")} className="px-2 py-1.5 hover:bg-purple-500/10 rounded-xl text-[9px] font-black tracking-tighter text-purple-600 hover:text-purple-700 transition-all" title="Fit to Width">FIT</button>
            <button onClick={() => handleZoom("in")} className="p-1.5 hover:bg-black/10 rounded-xl text-black/40 hover:text-black transition-all" title="Zoom In">+</button>
          </div>
        )}

        {/* Maximize / Minimize toggle */}
        <button
          onClick={() => useViewerStore.getState().toggleMaximize()}
          title={isViewerMaximized ? "Minimize focus" : "Maximize focus"}
          className="p-1.5 hover:bg-purple-500/10 rounded-xl text-purple-600 hover:text-purple-700 transition-all"
        >
          {isViewerMaximized ? <Maximize2 size={16} className="rotate-180 scale-75" /> : <Maximize2 size={16} />}
        </button>

        <div className="w-[1px] h-4 bg-white/10 mx-1" />

        {/* Swap sides */}
        <button
          onClick={() => toggleViewerPosition()}
          title="Swap sides"
          className="p-1.5 hover:bg-black/10 rounded-xl text-black/40 hover:text-black transition-all active:rotate-180"
        >
          <ArrowLeftRight size={16} />
        </button>

        {/* Close Viewer */}
        <button
          onClick={handleClose}
          id="doc-viewer-close-btn"
          className="p-1.5 hover:bg-red-500/10 rounded-xl text-black/40 hover:text-red-500 transition-all"
        >
          <X size={16} />
        </button>
      </div>



      {/* ── Error state ── */}
      {loadingState === "error" && (
        <div
          style={{
            position: "absolute",
            top: 50,
            left: 0,
            right: 0,
            margin: "24px 24px 0",
            padding: "16px 20px",
            borderRadius: 12,
            background: "rgba(239,68,68,0.1)",
            border: "1px solid rgba(239,68,68,0.3)",
            color: "#ef4444",
            fontSize: 13,
            zIndex: 10,
            display: "flex",
            gap: 12,
            alignItems: "center",
          }}
        >
          <span style={{ flex: 1 }}>{errorMessage}</span>
          <button
            onClick={handleRetry}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 4,
              fontSize: 12,
              background: "rgba(239,68,68,0.15)",
              border: "1px solid rgba(239,68,68,0.4)",
              borderRadius: 6,
              padding: "4px 10px",
              cursor: "pointer",
              color: "#ef4444",
            }}
          >
            <RotateCcw size={12} /> Retry
          </button>
        </div>
      )}

      {/* ── Loading skeleton ── */}
      {loadingState === "loading" && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            top: 45,
            display: "flex",
            flexDirection: "column",
            gap: 12,
            padding: 24,
            pointerEvents: "none",
            zIndex: 5,
            background: "var(--bg-secondary, #ffffff)",
          }}
        >
          {[80, 100, 60, 90, 75, 55, 100, 70].map((w, i) => (
            <div
              key={i}
              style={{
                height: 14,
                width: `${w}%`,
                borderRadius: 4,
                background: "rgba(0,0,0,0.06)",
                animation: `shimmer 1.5s ${i * 0.1}s infinite`,
              }}
            />
          ))}
        </div>
      )}

      {/* ── PDF.js iframe ── */}
      <iframe
        ref={iframeRef}
        id="doc-viewer-iframe"
        title="Document Viewer"
        style={{
          flex: 1,
          border: "none",
          width: "100%",
          background: "var(--bg-secondary, #ffffff)",
          opacity: loadingState === "ready" ? 1 : 0,
          transition: "opacity 0.3s ease",
        }}
        sandbox="allow-scripts allow-same-origin allow-forms"
      />
    </div>
  );
}

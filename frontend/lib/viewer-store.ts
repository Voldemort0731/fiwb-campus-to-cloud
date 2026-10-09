import { create } from "zustand";

export interface CitationData {
  passageId: string;
  docId: string;
  title: string;
  page: number;
  text: string;
  // Fields used by CitationChip
  label: string;
  pageNumber: number;
  highlightText?: string;
}

interface ViewerState {
  isOpen: boolean;
  docId: string | null;
  activeCitation: CitationData | null;
  viewerWidth: number;
  viewerOnLeft: boolean;
  isMaximized: boolean;
  activePassageId: string | null;
  pageNumber: number;
  loadingState: "idle" | "loading" | "ready" | "error";
  errorMessage: string | null;
  history: CitationData[];

  openViewer: (citation: CitationData) => void;
  closeViewer: () => void;
  openDoc: (docId: string) => void;
  closeDoc: () => void;
  setViewerWidth: (width: number) => void;
  toggleMaximize: () => void;
  setPassage: (passageId: string | null) => void;
  toggleViewerPosition: () => void;
  setLoadingState: (state: "idle" | "loading" | "ready" | "error", message?: string) => void;
  setPageNumber: (page: number) => void;
  goBack: () => void;
}

export const useViewerStore = create<ViewerState>((set) => ({
  isOpen: false,
  docId: null,
  activeCitation: null,
  viewerWidth: 50,
  viewerOnLeft: false,
  isMaximized: false,
  activePassageId: null,
  pageNumber: 1,
  loadingState: "idle",
  errorMessage: null,
  history: [],

  openViewer: (citation) =>
    set((state) => ({
      isOpen: true,
      docId: citation.docId,
      activeCitation: citation,
      activePassageId: citation.passageId,
      pageNumber: citation.pageNumber ?? 1,
      history: state.activeCitation ? [...state.history, state.activeCitation] : state.history,
    })),
  closeViewer: () =>
    set({ isOpen: false, docId: null, activeCitation: null, activePassageId: null, loadingState: "idle", errorMessage: null }),
  openDoc: (docId) => set({ docId, isOpen: true }),
  closeDoc: () => set({ isOpen: false, docId: null }),
  setViewerWidth: (viewerWidth) => set({ viewerWidth }),
  toggleMaximize: () => set((state) => ({ isMaximized: !state.isMaximized })),
  setPassage: (activePassageId) => set({ activePassageId }),
  toggleViewerPosition: () => set((state) => ({ viewerOnLeft: !state.viewerOnLeft })),
  setLoadingState: (loadingState, errorMessage = null) => set({ loadingState, errorMessage }),
  setPageNumber: (pageNumber) => set({ pageNumber }),
  goBack: () =>
    set((state) => {
      if (state.history.length === 0) return state;
      const prev = state.history[state.history.length - 1];
      const newHistory = state.history.slice(0, -1);
      return {
        docId: prev.docId,
        activeCitation: prev,
        activePassageId: prev.passageId,
        pageNumber: prev.pageNumber ?? 1,
        history: newHistory,
      };
    }),
}));

export const getViewerContextSnapshot = () => {
  const state = useViewerStore.getState();
  if (!state.isOpen || !state.docId) return null;
  return {
    docId: state.docId,
    page: state.activeCitation?.pageNumber ?? 1,
  };
};

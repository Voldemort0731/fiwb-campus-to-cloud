'use client';

import React, { useEffect, useState, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import Sidebar from '@/components/sidebar/Sidebar';
import { useAuthStore } from '@/lib/auth-store';
import { 
  Activity, 
  RefreshCw, 
  Trash2, 
  Search, 
  Filter, 
  Pause, 
  Play, 
  CheckCircle2, 
  AlertTriangle, 
  XCircle, 
  Terminal, 
  Copy, 
  Check, 
  Cpu, 
  Zap, 
  Server,
  ArrowLeft
} from 'lucide-react';
import Link from 'next/link';

type LogEntry = {
  timestamp: number;
  service: string;
  method: string;
  url: string;
  request: any;
  response: any;
  status_code: number;
  latency_ms: number;
};

export default function LogsPage() {
  const { token } = useAuthStore();
  const [collapsed, setCollapsed] = useState(false);
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [refreshInterval, setRefreshInterval] = useState(2000);
  const [expandedIndex, setExpandedIndex] = useState<number | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedFilter, setSelectedFilter] = useState<'all' | 'fastapi' | 'openai' | 'memsapien' | 'errors'>('all');
  const [copiedIndex, setCopiedIndex] = useState<string | null>(null);

  const fetchLogs = async () => {
    setIsRefreshing(true);
    try {
      const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8002';
      const res = await fetch(`${apiUrl}/api/logs`);
      if (res.ok) {
        const data = await res.json();
        setLogs(data.logs || []);
      }
    } catch (err) {
      console.error('Failed to fetch logs', err);
    } finally {
      setLoading(false);
      setIsRefreshing(false);
    }
  };

  const handleClearLogs = async () => {
    if (!confirm('Are you sure you want to clear all telemetry logs?')) return;
    try {
      const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8002';
      await fetch(`${apiUrl}/api/logs`, { method: 'DELETE' });
      setLogs([]);
    } catch (err) {
      console.error('Failed to clear logs', err);
    }
  };

  useEffect(() => {
    fetchLogs();
  }, []);

  useEffect(() => {
    if (!autoRefresh) return;
    const interval = setInterval(fetchLogs, refreshInterval);
    return () => clearInterval(interval);
  }, [autoRefresh, refreshInterval]);

  // Derived Statistics
  const stats = useMemo(() => {
    const total = logs.length;
    if (total === 0) return { total: 0, avgLatency: 0, errorRate: 0, servicesCount: 0 };
    
    const sumLatency = logs.reduce((acc, l) => acc + (l.latency_ms || 0), 0);
    const errors = logs.filter(l => l.status_code >= 400).length;
    const services = new Set(logs.map(l => l.service)).size;

    return {
      total,
      avgLatency: Math.round(sumLatency / total),
      errorRate: Math.round((errors / total) * 100),
      servicesCount: services
    };
  }, [logs]);

  // Filtered Logs
  const filteredLogs = useMemo(() => {
    return logs.filter(log => {
      // Filter tab check
      if (selectedFilter === 'fastapi' && log.service?.toLowerCase() !== 'fastapi') return false;
      if (selectedFilter === 'openai' && !log.service?.toLowerCase().includes('openai')) return false;
      if (selectedFilter === 'memsapien' && !log.service?.toLowerCase().includes('supermemory') && !log.service?.toLowerCase().includes('memsapien')) return false;
      if (selectedFilter === 'errors' && log.status_code < 400) return false;

      // Search Query check
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase();
      const serviceStr = (log.service || '').toLowerCase();
      const urlStr = (log.url || '').toLowerCase();
      const methodStr = (log.method || '').toLowerCase();
      const statusStr = (log.status_code || '').toString();
      const reqStr = JSON.stringify(log.request || {}).toLowerCase();
      const resStr = JSON.stringify(log.response || {}).toLowerCase();

      return serviceStr.includes(q) || urlStr.includes(q) || methodStr.includes(q) || statusStr.includes(q) || reqStr.includes(q) || resStr.includes(q);
    });
  }, [logs, selectedFilter, searchQuery]);

  const copyToClipboard = (text: string, id: string) => {
    navigator.clipboard.writeText(text);
    setCopiedIndex(id);
    setTimeout(() => setCopiedIndex(null), 2000);
  };

  const getStatusBadge = (code: number) => {
    if (code >= 200 && code < 300) {
      return {
        color: 'text-emerald-400 bg-emerald-500/10 border-emerald-500/30',
        icon: <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
      };
    }
    if (code >= 300 && code < 400) {
      return {
        color: 'text-blue-400 bg-blue-500/10 border-blue-500/30',
        icon: <Activity className="w-3.5 h-3.5 text-blue-400" />
      };
    }
    if (code >= 400 && code < 500) {
      return {
        color: 'text-amber-400 bg-amber-500/10 border-amber-500/30',
        icon: <AlertTriangle className="w-3.5 h-3.5 text-amber-400" />
      };
    }
    return {
      color: 'text-rose-400 bg-rose-500/10 border-rose-500/30',
      icon: <XCircle className="w-3.5 h-3.5 text-rose-400" />
    };
  };

  const getMethodBadge = (method: string) => {
    const m = (method || 'GET').toUpperCase();
    switch (m) {
      case 'GET': return 'text-sky-400 bg-sky-500/10 border-sky-500/20';
      case 'POST': return 'text-emerald-400 bg-emerald-500/10 border-emerald-500/20';
      case 'PUT': case 'PATCH': return 'text-purple-400 bg-purple-500/10 border-purple-500/20';
      case 'DELETE': return 'text-rose-400 bg-rose-500/10 border-rose-500/20';
      default: return 'text-gray-400 bg-gray-500/10 border-gray-500/20';
    }
  };

  const getServiceBadge = (service: string) => {
    const s = (service || 'FastAPI').toLowerCase();
    if (s.includes('openai') || s.includes('llm')) return 'text-emerald-300 bg-emerald-950/40 border-emerald-700/40';
    if (s.includes('supermemory') || s.includes('memsapien')) return 'text-amber-300 bg-amber-950/40 border-amber-700/40';
    return 'text-indigo-300 bg-indigo-950/40 border-indigo-700/40';
  };

  const content = (
    <div className="min-h-screen bg-[#090a0f] text-gray-100 p-6 md:p-10 font-sans selection:bg-purple-500/30">
      <div className="max-w-7xl mx-auto space-y-8">
        
        {/* Top Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6 pb-6 border-b border-gray-800/80">
          <div className="space-y-1.5">
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-xl bg-purple-500/10 border border-purple-500/20 text-purple-400">
                <Terminal className="w-6 h-6" />
              </div>
              <h1 className="text-3xl font-extrabold tracking-tight bg-clip-text text-transparent bg-gradient-to-r from-blue-400 via-purple-400 to-pink-500">
                Live System Telemetry
              </h1>
              {autoRefresh ? (
                <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
                  <span className="relative flex h-2 w-2">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
                  </span>
                  LIVE STREAM
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-amber-500/10 text-amber-400 border border-amber-500/30">
                  <Pause className="w-3 h-3" />
                  PAUSED
                </span>
              )}
            </div>
            <p className="text-gray-400 text-sm pl-12">
              Real-time API requests, neural engine latency, and LLM telemetry streaming from FastAPI.
            </p>
          </div>

          {/* Action Toolbar */}
          <div className="flex flex-wrap items-center gap-3">
            <button
              onClick={() => setAutoRefresh(!autoRefresh)}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold border transition-all flex items-center gap-2 ${
                autoRefresh 
                  ? 'bg-amber-500/10 border-amber-500/30 text-amber-400 hover:bg-amber-500/20' 
                  : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-400 hover:bg-emerald-500/20'
              }`}
            >
              {autoRefresh ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              {autoRefresh ? 'Pause Stream' : 'Resume Stream'}
            </button>

            <select
              value={refreshInterval}
              onChange={(e) => setRefreshInterval(Number(e.target.value))}
              className="bg-[#131620] text-gray-300 text-xs border border-gray-800 rounded-xl px-3 py-2 outline-none focus:border-purple-500/50 cursor-pointer"
            >
              <option value={1000}>Refresh: 1s</option>
              <option value={2000}>Refresh: 2s</option>
              <option value={5000}>Refresh: 5s</option>
            </select>

            <button
              onClick={fetchLogs}
              disabled={isRefreshing}
              className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-purple-600/20 text-purple-300 border border-purple-500/30 hover:bg-purple-600/30 transition-all flex items-center gap-2 active:scale-95 disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
              Refresh Now
            </button>

            <button
              onClick={handleClearLogs}
              className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-rose-500/10 text-rose-400 border border-rose-500/20 hover:bg-rose-500/20 transition-all flex items-center gap-2 active:scale-95"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Clear Logs
            </button>
          </div>
        </div>

        {/* Metric Cards Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-[#11131c]/90 border border-gray-800/80 rounded-2xl p-5 shadow-lg relative overflow-hidden group hover:border-purple-500/40 transition-all">
            <div className="absolute top-0 right-0 w-24 h-24 bg-blue-500/5 rounded-full blur-2xl group-hover:bg-blue-500/10 transition-all"></div>
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-gray-400 uppercase tracking-wider">Total Captured</span>
              <Activity className="w-4 h-4 text-blue-400" />
            </div>
            <div className="mt-3 text-2xl font-black text-white tracking-tight">
              {stats.total} <span className="text-xs font-normal text-gray-500">requests</span>
            </div>
          </div>

          <div className="bg-[#11131c]/90 border border-gray-800/80 rounded-2xl p-5 shadow-lg relative overflow-hidden group hover:border-purple-500/40 transition-all">
            <div className="absolute top-0 right-0 w-24 h-24 bg-purple-500/5 rounded-full blur-2xl group-hover:bg-purple-500/10 transition-all"></div>
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-gray-400 uppercase tracking-wider">Avg Latency</span>
              <Zap className="w-4 h-4 text-purple-400" />
            </div>
            <div className="mt-3 text-2xl font-black text-white tracking-tight">
              {stats.avgLatency} <span className="text-xs font-normal text-gray-500">ms</span>
            </div>
          </div>

          <div className="bg-[#11131c]/90 border border-gray-800/80 rounded-2xl p-5 shadow-lg relative overflow-hidden group hover:border-purple-500/40 transition-all">
            <div className="absolute top-0 right-0 w-24 h-24 bg-rose-500/5 rounded-full blur-2xl group-hover:bg-rose-500/10 transition-all"></div>
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-gray-400 uppercase tracking-wider">Error Rate</span>
              <AlertTriangle className="w-4 h-4 text-rose-400" />
            </div>
            <div className="mt-3 text-2xl font-black text-white tracking-tight">
              {stats.errorRate}% <span className="text-xs font-normal text-gray-500">failures</span>
            </div>
          </div>

          <div className="bg-[#11131c]/90 border border-gray-800/80 rounded-2xl p-5 shadow-lg relative overflow-hidden group hover:border-purple-500/40 transition-all">
            <div className="absolute top-0 right-0 w-24 h-24 bg-emerald-500/5 rounded-full blur-2xl group-hover:bg-emerald-500/10 transition-all"></div>
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-gray-400 uppercase tracking-wider">Active Services</span>
              <Server className="w-4 h-4 text-emerald-400" />
            </div>
            <div className="mt-3 text-2xl font-black text-white tracking-tight">
              {stats.servicesCount} <span className="text-xs font-normal text-gray-500">services</span>
            </div>
          </div>
        </div>

        {/* Filter Tabs & Search Bar */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4 bg-[#11131c]/60 p-3 rounded-2xl border border-gray-800/80">
          
          {/* Category Tabs */}
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { id: 'all', label: 'All Telemetry' },
              { id: 'fastapi', label: 'FastAPI HTTP' },
              { id: 'openai', label: 'OpenAI / LLM' },
              { id: 'memsapien', label: 'Neural RAG' },
              { id: 'errors', label: 'Errors (4xx/5xx)' },
            ].map(tab => (
              <button
                key={tab.id}
                onClick={() => setSelectedFilter(tab.id as any)}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-all ${
                  selectedFilter === tab.id
                    ? 'bg-purple-600 text-white shadow-lg shadow-purple-600/30'
                    : 'text-gray-400 hover:text-white hover:bg-white/5'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Search Box */}
          <div className="relative min-w-[240px]">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-500" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search logs by keyword, path, status..."
              className="w-full bg-[#090a0f] text-gray-200 placeholder-gray-500 text-xs rounded-xl pl-10 pr-4 py-2 border border-gray-800 outline-none focus:border-purple-500/50 transition-all"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-gray-500 hover:text-white"
              >
                ×
              </button>
            )}
          </div>
        </div>

        {/* Main Log Table Panel */}
        <div className="bg-[#11131c]/90 border border-gray-800/80 rounded-2xl overflow-hidden shadow-2xl backdrop-blur-xl">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#171a26]/80 border-b border-gray-800/80 text-gray-400 text-xs uppercase tracking-wider font-semibold">
                  <th className="py-4 px-6 w-[120px]">Time</th>
                  <th className="py-4 px-6 w-[140px]">Service</th>
                  <th className="py-4 px-6">Endpoint / URL</th>
                  <th className="py-4 px-6 w-[110px]">Status</th>
                  <th className="py-4 px-6 text-right w-[110px]">Latency</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-800/40 text-sm">
                {filteredLogs.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-16 text-center">
                      <div className="flex flex-col items-center justify-center space-y-3">
                        <div className="w-12 h-12 rounded-full bg-gray-800/50 flex items-center justify-center text-gray-500">
                          <Cpu className="w-6 h-6" />
                        </div>
                        <p className="text-gray-400 font-medium">
                          {loading ? 'Connecting to live telemetry feed...' : 'No telemetry logs found matching your criteria.'}
                        </p>
                        <p className="text-xs text-gray-600 max-w-sm">
                          Interact with the AI chat, upload materials, or trigger API calls to watch logs stream in real time.
                        </p>
                      </div>
                    </td>
                  </tr>
                ) : (
                  filteredLogs.map((log, i) => {
                    const badge = getStatusBadge(log.status_code);
                    const isExpanded = expandedIndex === i;
                    const logId = `log-${log.timestamp}-${i}`;

                    return (
                      <React.Fragment key={logId}>
                        <tr 
                          onClick={() => setExpandedIndex(isExpanded ? null : i)}
                          className={`hover:bg-white/[0.03] transition-colors cursor-pointer group ${
                            isExpanded ? 'bg-purple-950/20' : ''
                          }`}
                        >
                          {/* Time */}
                          <td className="py-4 px-6 text-gray-400 font-mono text-xs whitespace-nowrap">
                            {new Date(log.timestamp * 1000).toLocaleTimeString([], { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                          </td>

                          {/* Service */}
                          <td className="py-4 px-6">
                            <span className={`inline-block font-mono text-xs font-semibold px-2.5 py-1 rounded-lg border ${getServiceBadge(log.service)}`}>
                              {log.service || 'FastAPI'}
                            </span>
                          </td>

                          {/* Endpoint & Method */}
                          <td className="py-4 px-6">
                            <div className="flex items-center gap-3">
                              <span className={`font-mono text-[10px] font-bold px-2 py-0.5 rounded border ${getMethodBadge(log.method)}`}>
                                {log.method || 'GET'}
                              </span>
                              <span className="font-mono text-xs text-gray-300 group-hover:text-purple-300 transition-colors truncate max-w-md">
                                {log.url}
                              </span>
                            </div>
                          </td>

                          {/* Status */}
                          <td className="py-4 px-6">
                            <span className={`inline-flex items-center gap-1.5 font-mono text-xs px-2.5 py-1 rounded-lg border font-semibold ${badge.color}`}>
                              {badge.icon}
                              {log.status_code || 200}
                            </span>
                          </td>

                          {/* Latency */}
                          <td className="py-4 px-6 text-right font-mono text-xs font-semibold text-gray-400 whitespace-nowrap">
                            <span className={log.latency_ms > 1000 ? 'text-amber-400' : 'text-emerald-400/90'}>
                              {log.latency_ms} ms
                            </span>
                          </td>
                        </tr>

                        {/* Expanded Payload Section */}
                        <AnimatePresence>
                          {isExpanded && (
                            <motion.tr
                              initial={{ opacity: 0, height: 0 }}
                              animate={{ opacity: 1, height: 'auto' }}
                              exit={{ opacity: 0, height: 0 }}
                            >
                              <td colSpan={5} className="p-0 border-b border-gray-800/60 bg-[#0b0d14]/90">
                                <div className="p-6 grid grid-cols-1 md:grid-cols-2 gap-6">
                                  {/* Request Data */}
                                  <div className="space-y-2">
                                    <div className="flex items-center justify-between">
                                      <span className="text-xs font-bold text-blue-400 uppercase tracking-wider flex items-center gap-1.5">
                                        <span className="w-1.5 h-1.5 rounded-full bg-blue-400"></span>
                                        Request Body
                                      </span>
                                      <button
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          copyToClipboard(JSON.stringify(log.request, null, 2), `${logId}-req`);
                                        }}
                                        className="text-xs text-gray-500 hover:text-gray-300 flex items-center gap-1 transition-colors"
                                      >
                                        {copiedIndex === `${logId}-req` ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                                        {copiedIndex === `${logId}-req` ? 'Copied!' : 'Copy'}
                                      </button>
                                    </div>
                                    <pre className="bg-[#07080c] p-4 rounded-xl overflow-x-auto border border-gray-800 font-mono text-xs text-blue-300/90 max-h-[350px] overflow-y-auto leading-relaxed shadow-inner">
                                      {JSON.stringify(log.request || {}, null, 2)}
                                    </pre>
                                  </div>

                                  {/* Response Data */}
                                  <div className="space-y-2">
                                    <div className="flex items-center justify-between">
                                      <span className="text-xs font-bold text-emerald-400 uppercase tracking-wider flex items-center gap-1.5">
                                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400"></span>
                                        Response Payload
                                      </span>
                                      <button
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          copyToClipboard(JSON.stringify(log.response, null, 2), `${logId}-res`);
                                        }}
                                        className="text-xs text-gray-500 hover:text-gray-300 flex items-center gap-1 transition-colors"
                                      >
                                        {copiedIndex === `${logId}-res` ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                                        {copiedIndex === `${logId}-res` ? 'Copied!' : 'Copy'}
                                      </button>
                                    </div>
                                    <pre className="bg-[#07080c] p-4 rounded-xl overflow-x-auto border border-gray-800 font-mono text-xs text-emerald-300/90 max-h-[350px] overflow-y-auto leading-relaxed shadow-inner">
                                      {JSON.stringify(log.response || {}, null, 2)}
                                    </pre>
                                  </div>
                                </div>
                              </td>
                            </motion.tr>
                          )}
                        </AnimatePresence>
                      </React.Fragment>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

      </div>
    </div>
  );

  // If token is present, wrap in App Sidebar shell
  if (token) {
    return (
      <div className="claude-shell" style={{ display: 'flex', height: '100vh', overflow: 'hidden' }}>
        <Sidebar collapsed={collapsed} setCollapsed={setCollapsed} />
        <main style={{ flex: 1, overflowY: 'auto' }}>
          {content}
        </main>
      </div>
    );
  }

  // Standalone page view if accessed directly
  return content;
}

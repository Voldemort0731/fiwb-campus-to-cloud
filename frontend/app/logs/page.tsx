'use client';

import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';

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
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [expandedIndex, setExpandedIndex] = useState<number | null>(null);

  const fetchLogs = async () => {
    try {
      const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8002';
      const res = await fetch(`${apiUrl}/api/logs`);
      const data = await res.json();
      setLogs(data.logs || []);
    } catch (err) {
      console.error('Failed to fetch logs', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchLogs();
    const interval = setInterval(fetchLogs, 2000);
    return () => clearInterval(interval);
  }, []);

  const getStatusColor = (code: number) => {
    if (code >= 200 && code < 300) return 'text-green-400 bg-green-400/10 border-green-500/20';
    if (code >= 300 && code < 400) return 'text-blue-400 bg-blue-400/10 border-blue-500/20';
    if (code >= 400 && code < 500) return 'text-yellow-400 bg-yellow-400/10 border-yellow-500/20';
    return 'text-red-400 bg-red-400/10 border-red-500/20';
  };

  return (
    <div className="min-h-screen bg-[#0a0a0c] text-white p-8">
      <div className="max-w-7xl mx-auto space-y-6">
        <motion.div 
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="flex justify-between items-end"
        >
          <div>
            <h1 className="text-3xl font-bold bg-clip-text text-transparent bg-gradient-to-r from-blue-400 to-purple-600 mb-2">
              External API Logs
            </h1>
            <p className="text-gray-400">
              Monitoring data transfer for LLM and Supermemory interactions.
            </p>
          </div>
          <button 
            onClick={fetchLogs}
            className="px-4 py-2 bg-blue-600/20 text-blue-400 border border-blue-500/30 rounded-lg hover:bg-blue-600/30 transition-colors flex items-center gap-2"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
            </svg>
            Refresh
          </button>
        </motion.div>

        <motion.div 
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.1 }}
          className="bg-[#12141a] border border-gray-800 rounded-xl overflow-hidden shadow-2xl"
        >
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-gray-800/40 border-b border-gray-800 text-gray-400 text-sm">
                  <th className="py-4 px-6 font-medium w-[120px]">Time</th>
                  <th className="py-4 px-6 font-medium">Service</th>
                  <th className="py-4 px-6 font-medium">Endpoint</th>
                  <th className="py-4 px-6 font-medium w-[100px]">Status</th>
                  <th className="py-4 px-6 font-medium text-right w-[120px]">Latency</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-800/50">
                {logs.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-12 text-center text-gray-500">
                      {loading ? 'Connecting to backend logger...' : 'No external API calls logged yet.'}
                    </td>
                  </tr>
                ) : (
                  logs.map((log, i) => (
                    <React.Fragment key={log.timestamp + i}>
                      <tr 
                        onClick={() => setExpandedIndex(expandedIndex === i ? null : i)}
                        className="hover:bg-white/5 transition-colors cursor-pointer group"
                      >
                        <td className="py-4 px-6 text-gray-400 font-mono text-sm whitespace-nowrap">
                          {new Date(log.timestamp * 1000).toLocaleTimeString()}
                        </td>
                        <td className="py-4 px-6">
                          <span className="font-semibold text-gray-200">
                            {log.service}
                          </span>
                        </td>
                        <td className="py-4 px-6">
                          <div className="flex items-center gap-3">
                            <span className="font-mono text-[11px] font-bold px-2 py-1 bg-gray-800 rounded text-gray-300">
                              {log.method}
                            </span>
                            <span className="font-mono text-sm text-gray-400 group-hover:text-blue-400 transition-colors">
                              {log.url}
                            </span>
                          </div>
                        </td>
                        <td className="py-4 px-6">
                          <span className={`font-mono text-xs px-2.5 py-1 rounded-md border ${getStatusColor(log.status_code)}`}>
                            {log.status_code}
                          </span>
                        </td>
                        <td className="py-4 px-6 text-right font-mono text-sm text-gray-400 whitespace-nowrap">
                          {log.latency_ms} ms
                        </td>
                      </tr>
                      
                      <AnimatePresence>
                        {expandedIndex === i && (
                          <motion.tr
                            initial={{ opacity: 0, height: 0 }}
                            animate={{ opacity: 1, height: 'auto' }}
                            exit={{ opacity: 0, height: 0 }}
                          >
                            <td colSpan={5} className="p-0 border-b border-gray-800/50 bg-[#0f1115]">
                              <div className="p-6 grid grid-cols-2 gap-6">
                                <div className="space-y-2">
                                  <div className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Request Data</div>
                                  <pre className="bg-[#0a0a0c] p-4 rounded-lg overflow-x-auto border border-gray-800/60 font-mono text-xs text-blue-300 shadow-inner max-h-[400px] overflow-y-auto">
                                    {JSON.stringify(log.request, null, 2)}
                                  </pre>
                                </div>
                                <div className="space-y-2">
                                  <div className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Response Data</div>
                                  <pre className="bg-[#0a0a0c] p-4 rounded-lg overflow-x-auto border border-gray-800/60 font-mono text-xs text-green-300 shadow-inner max-h-[400px] overflow-y-auto">
                                    {JSON.stringify(log.response, null, 2)}
                                  </pre>
                                </div>
                              </div>
                            </td>
                          </motion.tr>
                        )}
                      </AnimatePresence>
                    </React.Fragment>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </motion.div>
      </div>
    </div>
  );
}

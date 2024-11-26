// src/components/Statistics/SessionReport.jsx

import React, { useState, useEffect } from 'react';
import { focusService } from '../../services/focusService';
import { analyticsService } from '../../services/analyticsService';
import { formatDuration, calculateProductivityScore } from '../../utils/focusUtils';

const SessionReport = () => {
  const [sessions, setSessions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('week');
  const [sortBy, setSortBy] = useState('date');
  const [sortOrder, setSortOrder] = useState('desc');
  const [summary, setSummary] = useState(null);

  useEffect(() => {
    loadSessions();
  }, [filter]);

  const loadSessions = async () => {
    setLoading(true);
    try {
      const [sessionData, analytics] = await Promise.all([
        focusService.getSessionHistory(),
        analyticsService.getAnalyticsSummary()
      ]);

      const filteredSessions = filterSessions(sessionData);
      setSessions(filteredSessions);
      
      // Calculate summary statistics
      const summaryStats = calculateSummary(filteredSessions, analytics);
      setSummary(summaryStats);
    } catch (error) {
      console.error('Error loading session data:', error);
    } finally {
      setLoading(false);
    }
  };

  const filterSessions = (sessions) => {
    const now = new Date();
    const filterDate = new Date();

    switch (filter) {
      case 'today':
        filterDate.setHours(0, 0, 0, 0);
        break;
      case 'week':
        filterDate.setDate(now.getDate() - 7);
        break;
      case 'month':
        filterDate.setMonth(now.getMonth() - 1);
        break;
      default:
        return sessions;
    }

    return sessions.filter(session => new Date(session.startTime) >= filterDate);
  };

  const calculateSummary = (sessions, analytics) => {
    if (!sessions.length) return null;

    const totalDuration = sessions.reduce((acc, session) => acc + session.duration, 0);
    const completedSessions = sessions.filter(session => session.completed);
    const averageDuration = totalDuration / sessions.length;
    const completionRate = (completedSessions.length / sessions.length) * 100;
    const totalInterruptions = sessions.reduce((acc, session) => 
      acc + (session.interruptions?.length || 0), 0
    );

    return {
      totalSessions: sessions.length,
      totalDuration,
      averageDuration,
      completedSessions: completedSessions.length,
      completionRate,
      totalInterruptions,
      averageProductivity: analytics.daily.productivity.score
    };
  };

  const handleSort = (key) => {
    if (sortBy === key) {
      setSortOrder(sortOrder === 'asc' ? 'desc' : 'asc');
    } else {
      setSortBy(key);
      setSortOrder('desc');
    }
  };

  const getSortedSessions = () => {
    const sorted = [...sessions].sort((a, b) => {
      switch (sortBy) {
        case 'date':
          return sortOrder === 'asc' 
            ? new Date(a.startTime) - new Date(b.startTime)
            : new Date(b.startTime) - new Date(a.startTime);
        case 'duration':
          return sortOrder === 'asc'
            ? a.duration - b.duration
            : b.duration - a.duration;
        case 'productivity':
          return sortOrder === 'asc'
            ? (a.metrics?.productivityScore || 0) - (b.metrics?.productivityScore || 0)
            : (b.metrics?.productivityScore || 0) - (a.metrics?.productivityScore || 0);
        default:
          return 0;
      }
    });
    return sorted;
  };

  return (
    <div className="space-y-6">
      {/* Filter and Controls */}
      <div className="flex justify-between items-center">
        <div className="space-x-2">
          <select
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            className="px-3 py-2 border rounded-lg shadow-sm focus:ring-2 focus:ring-blue-500"
          >
            <option value="today">Today</option>
            <option value="week">Last 7 Days</option>
            <option value="month">Last 30 Days</option>
            <option value="all">All Time</option>
          </select>
        </div>
      </div>

      {/* Summary Cards */}
      {summary && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="bg-white rounded-lg shadow p-4">
            <h4 className="text-sm font-medium text-gray-500">Total Focus Time</h4>
            <p className="text-2xl font-bold">{formatDuration(summary.totalDuration)}</p>
            <p className="text-sm text-gray-500">
              Avg: {formatDuration(summary.averageDuration)} per session
            </p>
          </div>

          <div className="bg-white rounded-lg shadow p-4">
            <h4 className="text-sm font-medium text-gray-500">Completion Rate</h4>
            <p className="text-2xl font-bold">{summary.completionRate.toFixed(1)}%</p>
            <p className="text-sm text-gray-500">
              {summary.completedSessions} of {summary.totalSessions} sessions
            </p>
          </div>

          <div className="bg-white rounded-lg shadow p-4">
            <h4 className="text-sm font-medium text-gray-500">Productivity Score</h4>
            <p className="text-2xl font-bold">{summary.averageProductivity.toFixed(1)}%</p>
            <p className="text-sm text-gray-500">
              {summary.totalInterruptions} interruptions
            </p>
          </div>
        </div>
      )}

      {/* Sessions Table */}
      <div className="bg-white rounded-lg shadow overflow-hidden">
        <table className="w-full">
          <thead>
            <tr className="bg-gray-50">
              <th 
                className="px-4 py-2 text-left cursor-pointer hover:bg-gray-100"
                onClick={() => handleSort('date')}
              >
                Date
                {sortBy === 'date' && (
                  <span className="ml-1">{sortOrder === 'asc' ? '↑' : '↓'}</span>
                )}
              </th>
              <th 
                className="px-4 py-2 text-left cursor-pointer hover:bg-gray-100"
                onClick={() => handleSort('duration')}
              >
                Duration
                {sortBy === 'duration' && (
                  <span className="ml-1">{sortOrder === 'asc' ? '↑' : '↓'}</span>
                )}
              </th>
              <th className="px-4 py-2 text-left">Status</th>
              <th 
                className="px-4 py-2 text-left cursor-pointer hover:bg-gray-100"
                onClick={() => handleSort('productivity')}
              >
                Productivity
                {sortBy === 'productivity' && (
                  <span className="ml-1">{sortOrder === 'asc' ? '↑' : '↓'}</span>
                )}
              </th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan="4" className="px-4 py-8 text-center">
                  <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-500 mx-auto"></div>
                </td>
              </tr>
            ) : getSortedSessions().length === 0 ? (
              <tr>
                <td colSpan="4" className="px-4 py-8 text-center text-gray-500">
                  No sessions found for this period
                </td>
              </tr>
            ) : (
              getSortedSessions().map((session, index) => (
                <tr 
                  key={session.id || index}
                  className="border-t hover:bg-gray-50"
                >
                  <td className="px-4 py-3">
                    {new Date(session.startTime).toLocaleDateString()} {new Date(session.startTime).toLocaleTimeString()}
                  </td>
                  <td className="px-4 py-3">
                    {formatDuration(session.duration)}
                  </td>
                  <td className="px-4 py-3">
                    <span className={`px-2 py-1 rounded-full text-xs ${
                      session.completed
                        ? 'bg-green-100 text-green-800'
                        : 'bg-red-100 text-red-800'
                    }`}>
                      {session.completed ? 'Completed' : 'Interrupted'}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center">
                      <div className="w-16 bg-gray-200 rounded-full h-2 mr-2">
                        <div
                          className="bg-blue-500 rounded-full h-2"
                          style={{ width: `${session.metrics?.productivityScore || 0}%` }}
                        ></div>
                      </div>
                      <span className="text-sm">
                        {(session.metrics?.productivityScore || 0).toFixed(0)}%
                      </span>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export default SessionReport;
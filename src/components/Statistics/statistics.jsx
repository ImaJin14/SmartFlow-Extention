// src/components/Statistics/statistics.jsx

import React, { useState, useEffect, useCallback } from 'react';
import { useQuery } from 'react-query';
import ProductivityChart from './ProductivityChart';
import FocusHeatmap from './FocusHeatmap';
import SessionReport from './SessionReport';
import { analyticsService } from '../../services/analyticsService';
import { focusService } from '../../services/focusService';
import { formatDuration } from '../../utils/focusUtils';

const Statistics = () => {
  const [timeRange, setTimeRange] = useState('week');
  const [activeTab, setActiveTab] = useState('overview');
  const [exportLoading, setExportLoading] = useState(false);
  const [currentSession, setCurrentSession] = useState(null);
  const [settings, setSettings] = useState(null);

  // Fetch statistics data
  const { data: stats, isLoading: statsLoading } = useQuery(
    ['statistics', timeRange],
    () => analyticsService.getAnalyticsSummary(timeRange),
    {
      refetchInterval: 60000, // Refresh every minute
    }
  );

  // Fetch focus history
  const { data: focusHistory, isLoading: historyLoading } = useQuery(
    ['focusHistory', timeRange],
    () => focusService.getSessionHistory(timeRange),
    {
      refetchInterval: 60000,
    }
  );

  const handleExportData = async () => {
    try {
      setExportLoading(true);
      const exportData = {
        timeRange,
        exportDate: new Date().toISOString(),
        statistics: stats,
        focusHistory,
        browserActivity: stats.browserStats,
        version: '1.0'
      };

      const blob = new Blob([JSON.stringify(exportData, null, 2)], {
        type: 'application/json'
      });

      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `focus-statistics-${timeRange}-${new Date().toISOString()}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (error) {
      console.error('Error exporting statistics:', error);
    } finally {
      setExportLoading(false);
    }
  };

  if (statsLoading || historyLoading) {
    return (
      <div className="flex justify-center items-center h-64">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-500"></div>
      </div>
    );
  }

  return (
    <div className="space-y-6 p-4">
      {/* Controls */}
      <div className="flex justify-between items-center">
        <div className="space-x-2">
          <select
            value={timeRange}
            onChange={(e) => setTimeRange(e.target.value)}
            className="px-3 py-2 border rounded-lg shadow-sm focus:ring-2 focus:ring-blue-500"
          >
            <option value="day">Today</option>
            <option value="week">Last 7 Days</option>
            <option value="month">Last 30 Days</option>
            <option value="year">This Year</option>
          </select>

          <button
            onClick={handleExportData}
            disabled={exportLoading}
            className="px-4 py-2 text-blue-500 border border-blue-500 rounded-lg hover:bg-blue-50"
          >
            {exportLoading ? 'Exporting...' : 'Export Data'}
          </button>
        </div>

        <div className="flex space-x-2">
          {['overview', 'sessions', 'patterns', 'browser-activity'].map((tab) => (
            <button
              key={tab}
              onClick={() => setActiveTab(tab)}
              className={`px-4 py-2 rounded-lg capitalize ${
                activeTab === tab
                  ? 'bg-blue-500 text-white'
                  : 'text-gray-600 hover:bg-gray-100'
              }`}
            >
              {tab.replace('-', ' ')}
            </button>
          ))}
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white p-4 rounded-lg shadow">
          <h3 className="text-sm font-medium text-gray-500">Total Focus Time</h3>
          <p className="text-2xl font-bold">
            {formatDuration(stats.totalFocusTime)}
          </p>
          <p className="text-sm text-gray-500">
            {stats.completedSessions} completed sessions
          </p>
        </div>

        <div className="bg-white p-4 rounded-lg shadow">
          <h3 className="text-sm font-medium text-gray-500">Average Productivity</h3>
          <p className="text-2xl font-bold">
            {stats.averageProductivity.toFixed(1)}%
          </p>
          <div className="text-sm">
            <span className={`${
              stats.productivityTrend.direction === 'increasing'
                ? 'text-green-500'
                : stats.productivityTrend.direction === 'decreasing'
                ? 'text-red-500'
                : 'text-gray-500'
            }`}>
              {stats.productivityTrend.direction === 'increasing' ? '↑' :
               stats.productivityTrend.direction === 'decreasing' ? '↓' : '→'}
              {' '}
              {stats.productivityTrend.strength.toFixed(1)}% trend
            </span>
          </div>
        </div>

        <div className="bg-white p-4 rounded-lg shadow">
          <h3 className="text-sm font-medium text-gray-500">Focus Streak</h3>
          <p className="text-2xl font-bold">{stats.streak} days</p>
          <p className="text-sm text-gray-500">
            Best: {stats.bestStreak} days
          </p>
        </div>
      </div>

      {/* Main Content */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          <div className="bg-white p-4 rounded-lg shadow">
            <h3 className="text-lg font-medium mb-4">Productivity Trend</h3>
            <ProductivityChart
              data={stats.productivityData}
              period={timeRange}
            />
          </div>

          <div className="bg-white p-4 rounded-lg shadow">
            <h3 className="text-lg font-medium mb-4">Focus Time Distribution</h3>
            <FocusHeatmap data={focusHistory} />
          </div>

          {/* Insights */}
          {stats.insights && (
            <div className="space-y-4">
              <h3 className="text-lg font-medium">Insights</h3>
              {stats.insights.map((insight, index) => (
                <div
                  key={index}
                  className={`p-4 rounded-lg border-l-4 ${
                    insight.type === 'success'
                      ? 'border-l-green-500 bg-green-50'
                      : insight.type === 'warning'
                      ? 'border-l-yellow-500 bg-yellow-50'
                      : 'border-l-blue-500 bg-blue-50'
                  }`}
                >
                  <h4 className="font-medium">{insight.title}</h4>
                  <p className="text-sm mt-1">{insight.message}</p>
                  {insight.suggestion && (
                    <p className="text-sm mt-2 font-medium">
                      Suggestion: {insight.suggestion}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {activeTab === 'sessions' && (
        <SessionReport
          sessions={focusHistory}
          timeRange={timeRange}
        />
      )}

      {activeTab === 'patterns' && (
        <div className="space-y-6">
          {/* Most Productive Times */}
          <div className="bg-white p-4 rounded-lg shadow">
            <h3 className="text-lg font-medium mb-4">Most Productive Times</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {stats.patterns.productiveHours.slice(0, 3).map((hour, index) => (
                <div key={index} className="flex items-center space-x-3">
                  <div className="w-12 h-12 rounded-full bg-blue-100 flex items-center justify-center">
                    <span className="text-blue-600 font-medium">
                      {hour.hour}:00
                    </span>
                  </div>
                  <div>
                    <p className="font-medium">
                      {hour.score.toFixed(1)}% productivity
                    </p>
                    <p className="text-sm text-gray-500">
                      {hour.sessions} sessions
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Break Patterns */}
          <div className="bg-white p-4 rounded-lg shadow">
            <h3 className="text-lg font-medium mb-4">Break Patterns</h3>
            <div className="space-y-3">
              {stats.patterns.breaks.map((pattern, index) => (
                <div key={index} className="flex justify-between items-center">
                  <span>{pattern.duration} min breaks</span>
                  <div className="flex items-center space-x-2">
                    <span className="text-sm text-gray-500">
                      {pattern.frequency}x
                    </span>
                    <div className="w-24 bg-gray-200 rounded-full h-2">
                      <div
                        className="bg-blue-500 rounded-full h-2"
                        style={{
                          width: `${(pattern.frequency / stats.patterns.breaks[0].frequency) * 100}%`
                        }}
                      ></div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Common Interruptions */}
          <div className="bg-white p-4 rounded-lg shadow">
            <h3 className="text-lg font-medium mb-4">Common Interruptions</h3>
            <div className="space-y-3">
              {stats.patterns.interruptions.map((interruption, index) => (
                <div key={index} className="flex justify-between items-center">
                  <span className="capitalize">{interruption.type}</span>
                  <div className="flex items-center space-x-2">
                    <span className="text-sm text-gray-500">
                      {interruption.count}x
                    </span>
                    <div className="w-24 bg-gray-200 rounded-full h-2">
                      <div
                        className="bg-red-500 rounded-full h-2"
                        style={{
                          width: `${(interruption.count / stats.patterns.interruptions[0].count) * 100}%`
                        }}
                      ></div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {activeTab === 'browser-activity' && (
        <div className="space-y-6">
          {/* Browser Usage Summary */}
          <div className="bg-white p-4 rounded-lg shadow">
            <h3 className="text-lg font-medium mb-4">Browser Usage Summary</h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="p-4 border rounded-lg">
                <h4 className="text-sm font-medium text-gray-500">Total Active Time</h4>
                <p className="text-2xl font-bold">{formatDuration(stats.browserStats.totalActiveTime)}</p>
              </div>
              <div className="p-4 border rounded-lg">
                <h4 className="text-sm font-medium text-gray-500">Tabs Opened</h4>
                <p className="text-2xl font-bold">{stats.browserStats.tabsOpened}</p>
              </div>
              <div className="p-4 border rounded-lg">
                <h4 className="text-sm font-medium text-gray-500">Tab Switches</h4>
                <p className="text-2xl font-bold">{stats.browserStats.tabSwitches}</p>
              </div>
            </div>
          </div>

          {/* Detailed Activity Metrics */}
          <div className="bg-white p-4 rounded-lg shadow">
            <h3 className="text-lg font-medium mb-4">Activity Metrics</h3>
            <div className="space-y-4">
              <div className="flex justify-between items-center">
                <span>Keystrokes</span>
                <span className="font-medium">{stats.browserStats.keystrokes}</span>
              </div>
              <div className="flex justify-between items-center">
                <span>Mouse Clicks</span>
                <span className="font-medium">{stats.browserStats.clicks}</span>
              </div>
              <div className="flex justify-between items-center">
                <span>Mouse Distance (pixels)</span>
                <span className="font-medium">{stats.browserStats.mouseDistance.toFixed(0)}</span>
              </div>
            </div>
          </div>

          {/* Most Visited Sites */}
          <div className="bg-white p-4 rounded-lg shadow">
            <h3 className="text-lg font-medium mb-4">Most Visited Sites</h3>
            <div className="space-y-3">
              {stats.browserStats.topSites.map((site, index) => (
                <div key={index} className="flex justify-between items-center">
                  <span className="truncate max-w-md">{site.url}</span>
                  <span className="text-gray-500">{site.visits} visits</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
            {/* Navigation */}
            <div className="flex space-x-2 border-b pb-2">
        <button
          onClick={() => setActiveView('session')}
          className={`px-4 py-2 rounded-lg ${
            activeView === 'session'
              ? 'bg-blue-500 text-white'
              : 'text-gray-600 hover:bg-gray-100'
          }`}
        >
          Focus Heat Map
        </button>
        <button
          onClick={() => setActiveView('workspace')}
          className={`px-4 py-2 rounded-lg ${
            activeView === 'workspace'
              ? 'bg-blue-500 text-white'
              : 'text-gray-600 hover:bg-gray-100'
          }`}
        >
          Productivity Chart
        </button>
        <button
          onClick={() => setActiveView('preferences')}
          className={`px-4 py-2 rounded-lg ${
            activeView === 'preferences'
              ? 'bg-blue-500 text-white'
              : 'text-gray-600 hover:bg-gray-100'
          }`}
        >
          Session Report
        </button>
      </div>

      {/* Active View */}
      {activeView === 'Focus Heat Map' && (
        <FocusHeatmap
          activeSession={currentSession}
          onWorkspaceChange={async (workspace) => {
            try {
              if (currentSession) {
                await focusService.updateSession({
                  ...currentSession,
                  workspace: workspace.id
                });
              }
            } catch (error) {
              console.warn('Failed to update session workspace:', error);
            }
          }}
        />
      )}

      {activeView === 'Productivity Chart' && (
        <ProductivityChart
          activeSession={currentSession}
          onWorkspaceChange={async (workspace) => {
            try {
              if (currentSession) {
                await focusService.updateSession({
                  ...currentSession,
                  workspace: workspace.id
                });
              }
            } catch (error) {
              console.warn('Failed to update session workspace:', error);
            }
          }}
        />
      )}

      {activeView === 'Session Report' && (
        <SessionReport
          settings={settings}
          onSettingsChange={async (newSettings) => {
            try {
              await focusService.updateSettings(newSettings);
              setSelectedDuration(newSettings.focusModeSettings?.defaultDuration || 25);
            } catch (error) {
              console.warn('Failed to update settings:', error);
            }
          }}
        />
      )}
    </div>
  );
};

export default Statistics;
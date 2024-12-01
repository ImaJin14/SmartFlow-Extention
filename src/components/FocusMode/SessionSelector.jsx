// src/components/FocusMode/SessionSelector.jsx

import React, { useState, useEffect } from 'react';
import { focusService } from '../../services/focusService';
import { analyticsService } from '../../services/analyticsService';

const SessionSelector = ({ onSessionStart }) => {
  const [selectedDuration, setSelectedDuration] = useState(25);
  const [customDuration, setCustomDuration] = useState('');
  const [showCustom, setShowCustom] = useState(false);
  const [recentSessions, setRecentSessions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [settings, setSettings] = useState(null);
  const [suggestion, setSuggestion] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    initializeSelector();
  }, []);

  const initializeSelector = async () => {
    try {
      setLoading(true);
      setError(null);

      // Get settings with fallback
      let userSettings = focusService.DEFAULT_SETTINGS;
      try {
        userSettings = await focusService.getSettings();
        userSettings = {
          ...focusService.DEFAULT_SETTINGS,
          ...userSettings,
          focusModeSettings: {
            ...focusService.DEFAULT_SETTINGS.focusModeSettings,
            ...userSettings.focusModeSettings,
          },
        };
      } catch (error) {
        console.warn('Failed to load settings, using defaults:', error);
      }
      setSettings(userSettings);

      // Get session history with fallback
      let history = [];
      try {
        history = await focusService.getSessionHistory(5) || [];
      } catch (error) {
        console.warn('Failed to load session history:', error);
      }
      setRecentSessions(history);

      // Get analytics with fallback
      try {
        const analytics = await analyticsService.getAnalyticsSummary();
        if (analytics) {
          const suggestedDuration = calculateSuggestedDuration(analytics);
          setSuggestion(suggestedDuration);
        }
      } catch (error) {
        console.warn('Failed to load analytics:', error);
      }

      // Set default duration from settings
      setSelectedDuration(userSettings?.focusModeSettings?.defaultDuration || 25);

    } catch (error) {
      console.error('Error initializing session selector:', error);
      setError('Failed to initialize. Using default settings.');
    } finally {
      setLoading(false);
    }
  };

  const calculateSuggestedDuration = (analytics) => {
    if (!analytics?.trends?.length) return null;

    const sessions = analytics.trends
      .map(day => day.sessions || [])
      .flat()
      .filter(session => session && session.productivityScore);

    if (sessions.length === 0) return null;

    const sortedSessions = sessions
      .sort((a, b) => (b.productivityScore || 0) - (a.productivityScore || 0))
      .slice(0, 3);

    if (sortedSessions.length === 0) return null;

    const avgDuration = Math.round(
      sortedSessions.reduce((acc, session) => acc + (session.duration || 0), 0) /
      sortedSessions.length /
      60000
    );

    return {
      duration: avgDuration || 25,
      confidence: calculateConfidenceScore(sortedSessions)
    };
  };

  const calculateConfidenceScore = (sessions) => {
    if (!sessions || sessions.length === 0) return 0;

    const scores = sessions
      .map(s => s.productivityScore || 0)
      .filter(score => score > 0);

    if (scores.length === 0) return 0;

    const avgScore = scores.reduce((a, b) => a + b, 0) / scores.length;
    return Math.round(avgScore * 100) / 100;
  };

  const handleDurationChange = (e) => {
    const value = e.target.value;
    if (value === 'custom') {
      setShowCustom(true);
    } else {
      setShowCustom(false);
      setSelectedDuration(Number(value));
    }
  };

  const handleCustomDurationChange = (e) => {
    const value = e.target.value;
    if (value === '' || (Number(value) > 0 && Number(value) <= 180)) {
      setCustomDuration(value);
    }
  };

  const handleSubmit = async () => {
    try {
      setLoading(true);
      setError(null);
      const duration = showCustom ? Number(customDuration) : selectedDuration;
      await onSessionStart(duration);
    } catch (error) {
      console.error('Error starting focus session:', error);
      setError('Failed to start session. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="flex justify-center items-center p-4">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-500"></div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {error && (
        <div className="bg-red-100 border border-red-400 text-red-700 px-4 py-3 rounded relative">
          <span className="block sm:inline">{error}</span>
        </div>
      )}

      <div className="space-y-4">
        <h3 className="text-lg font-medium">Select Focus Duration</h3>

        {suggestion && (
          <div className="bg-blue-50 p-3 rounded-lg">
            <p className="text-sm text-blue-800">
              Suggested duration based on your most productive sessions:
              <span className="font-medium"> {suggestion.duration} minutes</span>
              <br />
              <span className="text-xs text-blue-600">
                Confidence: {suggestion.confidence}%
              </span>
            </p>
          </div>
        )}

        <div className="space-y-2">
          <select
            value={showCustom ? 'custom' : selectedDuration}
            onChange={handleDurationChange}
            className="w-full p-2 border rounded-lg shadow-sm focus:ring-2 focus:ring-blue-500"
            disabled={loading}
          >
            <option value={25}>25 minutes (Pomodoro)</option>
            <option value={45}>45 minutes</option>
            <option value={60}>1 hour</option>
            <option value={90}>1.5 hours</option>
            <option value="custom">Custom duration</option>
          </select>

          {showCustom && (
            <div className="flex items-center gap-2">
              <input
                type="number"
                value={customDuration}
                onChange={handleCustomDurationChange}
                placeholder="Enter minutes (max 180)"
                className="flex-1 p-2 border rounded-lg shadow-sm focus:ring-2 focus:ring-blue-500"
                min="1"
                max="180"
                disabled={loading}
              />
              <span className="text-gray-500">minutes</span>
            </div>
          )}
        </div>
      </div>

      {recentSessions && recentSessions.length > 0 && (
        <div className="space-y-2">
          <h4 className="text-sm font-medium text-gray-600">Recent Sessions</h4>
          <div className="space-y-1">
            {recentSessions.map((session, index) => (
              <div
                key={index}
                className="flex justify-between items-center p-2 bg-gray-50 rounded-lg text-sm"
              >
                <span>{session.duration || 0} minutes</span>
                <span className="text-gray-500">
                  {new Date(session.startTime || Date.now()).toLocaleDateString()}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      <button
        onClick={handleSubmit}
        disabled={loading || (showCustom && !customDuration)}
        className={`w-full py-2 px-4 rounded-lg text-white font-medium ${
          loading || (showCustom && !customDuration)
            ? 'bg-gray-400 cursor-not-allowed'
            : 'bg-blue-500 hover:bg-blue-600'
        }`}
      >
        {loading ? 'Starting...' : 'Start Focus Session'}
      </button>

      {settings?.focusModeSettings?.breakReminders && (
        <p className="text-sm text-gray-500 text-center">
          Break reminder every {settings.focusModeSettings.breakDuration || 5} minutes
        </p>
      )}
    </div>
  );
};

export default SessionSelector;

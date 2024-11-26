// src/components/FocusMode/SessionSelector.jsx

import React, { useState, useEffect } from 'react';
import { focusService } from '../../services/focusService';
import { analyticsService } from '../../services/analyticsService';

const SessionSelector = ({ onSessionStart }) => {
  const [selectedDuration, setSelectedDuration] = useState(25);
  const [customDuration, setCustomDuration] = useState('');
  const [showCustom, setShowCustom] = useState(false);
  const [recentSessions, setRecentSessions] = useState([]);
  const [loading, setLoading] = useState(false);
  const [settings, setSettings] = useState(null);
  const [suggestion, setSuggestion] = useState(null);

  useEffect(() => {
    const initializeSelector = async () => {
      try {
        const [settings, history, analytics] = await Promise.all([
          focusService.getSettings(),
          focusService.getSessionHistory(5),
          analyticsService.getAnalyticsSummary()
        ]);

        setSettings(settings);
        setRecentSessions(history);

        // Generate session suggestion based on analytics
        const suggestedDuration = calculateSuggestedDuration(analytics);
        setSuggestion(suggestedDuration);
        
        // Set default duration from settings
        setSelectedDuration(settings.defaultDuration);
      } catch (error) {
        console.error('Error initializing session selector:', error);
      }
    };

    initializeSelector();
  }, []);

  const calculateSuggestedDuration = (analytics) => {
    if (!analytics?.trends?.length) return null;

    const mostProductiveSessions = analytics.trends
      .flatMap(day => day.sessions)
      .sort((a, b) => (b.productivityScore || 0) - (a.productivityScore || 0))
      .slice(0, 3);

    if (mostProductiveSessions.length === 0) return null;

    const avgDuration = Math.round(
      mostProductiveSessions.reduce((acc, session) => acc + session.duration, 0) / 
      mostProductiveSessions.length / 
      60000 // Convert ms to minutes
    );

    return {
      duration: avgDuration,
      confidence: calculateConfidenceScore(mostProductiveSessions)
    };
  };

  const calculateConfidenceScore = (sessions) => {
    const scores = sessions.map(s => s.productivityScore || 0);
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
    setLoading(true);
    try {
      const duration = showCustom ? Number(customDuration) : selectedDuration;
      await onSessionStart(duration);
    } catch (error) {
      console.error('Error starting focus session:', error);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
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

      {recentSessions.length > 0 && (
        <div className="space-y-2">
          <h4 className="text-sm font-medium text-gray-600">Recent Sessions</h4>
          <div className="space-y-1">
            {recentSessions.map((session, index) => (
              <div 
                key={index}
                className="flex justify-between items-center p-2 bg-gray-50 rounded-lg text-sm"
              >
                <span>{session.duration} minutes</span>
                <span className="text-gray-500">
                  {new Date(session.startTime).toLocaleDateString()}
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

      {settings?.breakReminders && (
        <p className="text-sm text-gray-500 text-center">
          Break reminder every {settings.breakDuration} minutes
        </p>
      )}
    </div>
  );
};

export default SessionSelector;
// src/components/FocusMode/FocusModePanel.jsx

import React, { useState, useEffect, useCallback } from 'react';
import { useQuery } from 'react-query';
import FocusTimer from './FocusTimer';
import SessionSelector from './SessionSelector';
import WorkspaceManager from './WorkspaceManager';
import FlowDetector from './FlowDetector';
import PreferencesPanel from './PreferencesPanel';
import { focusService } from '../../services/focusService';
import { workspaceService } from '../../services/workspaceService';
import { analyticsService } from '../../services/analyticsService';

const FocusModePanel = () => {
  const [activeView, setActiveView] = useState('session');
  const [isFocusModeActive, setIsFocusModeActive] = useState(false);
  const [selectedDuration, setSelectedDuration] = useState(25);
  const [blockedTabs, setBlockedTabs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Get current focus session
  const { data: currentSession, isLoading: sessionLoading } = useQuery(
    'focusSession',
    async () => {
      try {
        return await focusService.getCurrentSession();
      } catch (error) {
        console.error('Error getting current session:', error);
        return null;
      }
    },
    {
      refetchInterval: 1000
    }
  );

  // Get user settings
  const { data: settings, isLoading: settingsLoading } = useQuery(
    'settings',
    async () => {
      try {
        return await focusService.getSettings();
      } catch (error) {
        console.error('Error getting settings:', error);
        return focusService.DEFAULT_SETTINGS;
      }
    },
    {
      initialData: focusService.DEFAULT_SETTINGS
    }
  );

  const initializePanel = useCallback(async () => {
    try {
      setLoading(true);
      console.log('Initializing focus panel...');

      let session;
      try {
        session = await focusService.getCurrentSession();
        console.log('Current session:', session);
      } catch (error) {
        console.warn('Failed to load session:', error);
      }

      let currentSettings = focusService.DEFAULT_SETTINGS;
      try {
        currentSettings = await focusService.getSettings();
        console.log('Loaded settings:', currentSettings);
      } catch (error) {
        console.warn('Failed to load settings, using defaults:', error);
      }

      if (session) {
        setIsFocusModeActive(true);
        setSelectedDuration(session.duration);
      } else {
        setSelectedDuration(currentSettings.focusModeSettings?.defaultDuration || 25);
      }
    } catch (error) {
      console.error('Error initializing focus panel:', error);
      setSelectedDuration(focusService.DEFAULT_SETTINGS.focusModeSettings?.defaultDuration || 25);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    initializePanel();
    return () => {
      // Cleanup function
      if (isFocusModeActive) {
        focusService.endSession(false).catch(error => {
          console.error('Error cleaning up focus session:', error);
        });
      }
    };
  }, [initializePanel]);

  const startFocusMode = async () => {
    try {
      setLoading(true);
      setError(null);
      console.log('Starting focus mode with duration:', selectedDuration);

      // Get current tabs
      const tabs = await chrome.tabs.query({ currentWindow: true }) || [];
      console.log('Current tabs:', tabs);

      // Filter non-productive tabs
      const nonProductiveTabs = [];
      for (const tab of tabs) {
        try {
          const isProductive = await focusService.isProductiveTab(tab);
          if (!isProductive) {
            nonProductiveTabs.push(tab);
          }
        } catch (error) {
          console.warn('Error checking tab productivity:', error);
        }
      }
      console.log('Non-productive tabs:', nonProductiveTabs);

      // Save non-productive tabs
      setBlockedTabs(nonProductiveTabs);

      // Close non-productive tabs if enabled in settings
      const currentSettings = settings || focusService.DEFAULT_SETTINGS;
      if (currentSettings.focusModeSettings?.autoCloseDistracting && nonProductiveTabs.length > 0) {
        const tabIds = nonProductiveTabs.map(tab => tab.id).filter(Boolean);
        if (tabIds.length > 0) {
          console.log('Closing tab IDs:', tabIds);
          await chrome.tabs.remove(tabIds);
        }
      }

      // Create workspace snapshot
      let workspace;
      try {
        workspace = await workspaceService.captureCurrentWorkspace();
        console.log('Created workspace:', workspace);
      } catch (error) {
        console.warn('Failed to create workspace:', error);
      }

      // Start focus session
      const session = await focusService.startSession(selectedDuration);
      console.log('Started session:', session);

      // Track analytics
      try {
        await analyticsService.trackEvent('focus_session_started', {
          duration: selectedDuration,
          workspace: workspace?.id,
          timestamp: Date.now()
        });
      } catch (error) {
        console.warn('Failed to track analytics:', error);
      }

      setIsFocusModeActive(true);
    } catch (error) {
      console.error('Error starting focus mode:', error);
      setError('Failed to start focus mode. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const endFocusMode = async (completed = true) => {
    try {
      setLoading(true);
      setError(null);
      console.log('Ending focus mode, completed:', completed);

      // End session and get stats
      const stats = await focusService.endSession(completed);
      console.log('Session stats:', stats);

      // Restore blocked tabs if they were closed
      const currentSettings = settings || focusService.DEFAULT_SETTINGS;
      if (currentSettings.focusModeSettings?.autoCloseDistracting) {
        for (const tab of blockedTabs) {
          try {
            await chrome.tabs.create({ url: tab.url, active: false });
          } catch (error) {
            console.warn('Failed to restore tab:', error);
          }
        }
      }

      // Track analytics
      try {
        await analyticsService.trackEvent('focus_session_ended', {
          stats,
          completed,
          timestamp: Date.now()
        });
      } catch (error) {
        console.warn('Failed to track analytics:', error);
      }

      setIsFocusModeActive(false);
      setBlockedTabs([]);

      return stats;
    } catch (error) {
      console.error('Error ending focus mode:', error);
      setError('Failed to end focus mode properly.');
    } finally {
      setLoading(false);
    }
  };

  if (loading || sessionLoading || settingsLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-500"></div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {error && (
        <div className="bg-red-100 border border-red-400 text-red-700 px-4 py-3 rounded relative">
          <strong className="font-bold">Error: </strong>
          <span className="block sm:inline">{error}</span>
          <button
            onClick={() => setError(null)}
            className="absolute top-0 bottom-0 right-0 px-4 py-3"
          >
            <span className="text-2xl">&times;</span>
          </button>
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
          Focus Session
        </button>
        <button
          onClick={() => setActiveView('workspace')}
          className={`px-4 py-2 rounded-lg ${
            activeView === 'workspace'
              ? 'bg-blue-500 text-white'
              : 'text-gray-600 hover:bg-gray-100'
          }`}
        >
          Workspace
        </button>
        <button
          onClick={() => setActiveView('preferences')}
          className={`px-4 py-2 rounded-lg ${
            activeView === 'preferences'
              ? 'bg-blue-500 text-white'
              : 'text-gray-600 hover:bg-gray-100'
          }`}
        >
          Preferences
        </button>
      </div>

      {/* Active View */}
      {activeView === 'session' && (
        <div className="space-y-6">
          {!isFocusModeActive ? (
            <SessionSelector
              onSessionStart={startFocusMode}
              defaultDuration={selectedDuration}
              onDurationChange={setSelectedDuration}
              settings={settings}
            />
          ) : (
            <div className="space-y-6">
              <h2 className="text-xl font-bold mb-4">Focus Mode Active</h2>
              <FocusTimer
                duration={selectedDuration}
                onComplete={() => endFocusMode(true)}
                onCancel={() => endFocusMode(false)}
                settings={settings}
              />
              {settings?.focusModeSettings?.flowDetection && (
                <FlowDetector
                  activeSession={currentSession}
                  onFlowStateChange={(inFlow) => {
                    console.log('Flow state changed:', inFlow);
                  }}
                />
              )}
            </div>
          )}
        </div>
      )}

      {activeView === 'workspace' && (
        <WorkspaceManager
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

      {activeView === 'preferences' && (
        <PreferencesPanel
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

export default FocusModePanel;
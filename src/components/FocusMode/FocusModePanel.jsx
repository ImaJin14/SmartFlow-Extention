// src/components/FocusMode/FocusModePanel.jsx

import React, { useState, useEffect } from 'react';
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
   focusService.getCurrentSession,
   {
     refetchInterval: 1000 // Poll every second
   }
 );

 // Get user settings
 const { data: settings, isLoading: settingsLoading } = useQuery(
   'settings',
   focusService.getSettings,
   {
     initialData: focusService.DEFAULT_SETTINGS
   }
 );

 useEffect(() => {
   initializePanel();
 }, []);

 const initializePanel = async () => {
   try {
     setLoading(true);
     console.log('Initializing focus panel...');

     // Check if focus mode is already active
     const session = await focusService.getCurrentSession();
     console.log('Current session:', session);

     // Initialize settings if needed
     const settings = await focusService.getSettings();
     console.log('Loaded settings:', settings);

     if (session) {
       setIsFocusModeActive(true);
       setSelectedDuration(session.duration);
     } else {
       // Use default duration from settings
       setSelectedDuration(settings.focusModeSettings.defaultDuration);
     }

     setLoading(false);
   } catch (error) {
     console.error('Error initializing focus panel:', error);
     setError('Failed to initialize focus mode');
     setLoading(false);
   }
 };

 const startFocusMode = async () => {
   try {
     setLoading(true);
     setError(null);
     console.log('Starting focus mode with duration:', selectedDuration);

     // Get current tabs
     const tabs = await chrome.tabs.query({ currentWindow: true });
     console.log('Current tabs:', tabs);

     // Filter non-productive tabs
     const nonProductiveTabs = [];
     for (const tab of tabs) {
       const isProductive = await focusService.isProductiveTab(tab);
       if (!isProductive) {
         nonProductiveTabs.push(tab);
       }
     }
     console.log('Non-productive tabs:', nonProductiveTabs);

     // Save non-productive tabs
     setBlockedTabs(nonProductiveTabs);

     // Close non-productive tabs if enabled in settings
     if (settings.focusModeSettings.autoCloseDistracting && nonProductiveTabs.length > 0) {
       const tabIds = nonProductiveTabs.map(tab => tab.id);
       console.log('Closing tab IDs:', tabIds);
       await chrome.tabs.remove(tabIds);
     }

     // Create workspace snapshot
     const workspace = await workspaceService.captureCurrentWorkspace();
     console.log('Created workspace:', workspace);

     // Start focus session
     const session = await focusService.startSession(selectedDuration);
     console.log('Started session:', session);

     // Track analytics
     await analyticsService.trackEvent('focus_session_started', {
       duration: selectedDuration,
       workspace: workspace.id,
       timestamp: Date.now()
     });

     setIsFocusModeActive(true);
   } catch (error) {
     console.error('Error starting focus mode:', error);
     setError(`Failed to start focus mode: ${error.message}`);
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
     if (settings.focusModeSettings.autoCloseDistracting) {
       for (const tab of blockedTabs) {
         await chrome.tabs.create({ url: tab.url, active: false });
       }
     }

     // Track analytics
     await analyticsService.trackEvent('focus_session_ended', {
       stats,
       completed,
       timestamp: Date.now()
     });

     setIsFocusModeActive(false);
     setBlockedTabs([]);

     return stats;
   } catch (error) {
     console.error('Error ending focus mode:', error);
     setError(`Failed to end focus mode: ${error.message}`);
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
           />
         ) : (
           <div className="space-y-6">
             <h2 className="text-xl font-bold mb-4">Focus Mode Active</h2>
             <FocusTimer
               duration={selectedDuration}
               onComplete={() => endFocusMode(true)}
               onCancel={() => endFocusMode(false)}
             />
             <FlowDetector
               activeSession={currentSession}
               onFlowStateChange={(inFlow) => {
                 console.log('Flow state changed:', inFlow);
               }}
             />
           </div>
         )}
       </div>
     )}

     {activeView === 'workspace' && (
       <WorkspaceManager
         activeSession={currentSession}
         onWorkspaceChange={async (workspace) => {
           if (currentSession) {
             await focusService.updateSession({
               ...currentSession,
               workspace: workspace.id
             });
           }
         }}
       />
     )}

     {activeView === 'preferences' && (
       <PreferencesPanel
         onSettingsChange={async (newSettings) => {
           await focusService.updateSettings(newSettings);
           setSelectedDuration(newSettings.focusModeSettings.defaultDuration);
         }}
       />
     )}
   </div>
 );
};

export default FocusModePanel;
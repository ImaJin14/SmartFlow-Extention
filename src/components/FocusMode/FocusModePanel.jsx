import React, { useState, useEffect } from 'react';
import FocusTimer from './FocusTimer';

const FocusModePanel = () => {
  const [isFocusModeActive, setIsFocusModeActive] = useState(false);
  const [selectedDuration, setSelectedDuration] = useState(25); // Default 25 minutes
  const [blockedTabs, setBlockedTabs] = useState([]);

  useEffect(() => {
    // Check if focus mode is already active
    chrome.storage.local.get(['focusMode'], (result) => {
      if (result.focusMode) {
        setIsFocusModeActive(true);
        setSelectedDuration(result.focusMode.duration);
      }
    });
  }, []);

  const startFocusMode = async () => {
    // Store current tabs
    const tabs = await chrome.tabs.query({ currentWindow: true });
    const nonProductiveTabs = tabs.filter(tab => {
      // Add your logic to filter non-productive tabs
      // This is a simple example
      return !tab.url.includes('docs.') && !tab.url.includes('github.');
    });

    // Save non-productive tabs
    setBlockedTabs(nonProductiveTabs);

    // Close non-productive tabs
    const tabIds = nonProductiveTabs.map(tab => tab.id);
    await chrome.tabs.remove(tabIds);

    // Save focus mode state
    chrome.storage.local.set({
      focusMode: {
        active: true,
        duration: selectedDuration,
        startTime: Date.now(),
        blockedTabs: nonProductiveTabs
      }
    });

    setIsFocusModeActive(true);
  };

  const endFocusMode = async () => {
    // Restore blocked tabs
    for (const tab of blockedTabs) {
      await chrome.tabs.create({ url: tab.url, active: false });
    }

    // Clear focus mode state
    chrome.storage.local.remove('focusMode');
    setIsFocusModeActive(false);
    setBlockedTabs([]);
  };

  return (
    <div className="p-4">
      {!isFocusModeActive ? (
        <div className="space-y-4">
          <h2 className="text-xl font-bold">Focus Mode</h2>
          <div className="space-y-2">
            <label className="block text-sm font-medium">Duration (minutes)</label>
            <select
              value={selectedDuration}
              onChange={(e) => setSelectedDuration(Number(e.target.value))}
              className="w-full p-2 border rounded"
            >
              <option value={25}>25 minutes (Pomodoro)</option>
              <option value={45}>45 minutes</option>
              <option value={60}>1 hour</option>
              <option value={90}>1.5 hours</option>
            </select>
          </div>
          <button
            onClick={startFocusMode}
            className="w-full py-2 bg-blue-500 text-white rounded hover:bg-blue-600"
          >
            Start Focus Mode
          </button>
        </div>
      ) : (
        <div>
          <h2 className="text-xl font-bold mb-4">Focus Mode Active</h2>
          <FocusTimer
            duration={selectedDuration}
            onComplete={endFocusMode}
            onCancel={endFocusMode}
          />
        </div>
      )}
    </div>
  );
};

export default FocusModePanel;
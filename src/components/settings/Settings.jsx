// src/components/Settings/Settings.jsx

import React from 'react';
import { useQuery, useMutation } from 'react-query';
import { focusService } from '../../services/focusService';

const Settings = () => {
  const { data: settings, isLoading } = useQuery(
    'settings',
    focusService.getSettings
  );

  const settingsMutation = useMutation(
    (newSettings) => focusService.updateSettings(newSettings)
  );

  const toggleTheme = (isDark) => {
    if (!settings) return;

    const newSettings = {
      ...settings,
      darkMode: isDark
    };

    settingsMutation.mutate(newSettings);
    
    // Apply theme to body
    document.body.classList.toggle('dark-mode', isDark);
  };

  if (isLoading) {
    return (
      <div className="settings-loader">
        <div className="loader-spinner"></div>
      </div>
    );
  }

  return (
    <div className="settings-container">
      <div className="settings-card card">
        <h2 className="settings-title">Display Settings</h2>
        
        <div className="settings-item">
          <span className="settings-label">Theme</span>
          <label className="theme-toggle">
            <input
              type="checkbox"
              checked={settings?.darkMode}
              onChange={(e) => toggleTheme(e.target.checked)}
            />
            <div className="toggle-slider"></div>
            <span className="toggle-label">
              {settings?.darkMode ? 'Dark' : 'Light'} Mode
            </span>
          </label>
        </div>
      </div>
    </div>
  );
};

export default Settings;
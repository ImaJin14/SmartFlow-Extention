// src/components/FocusMode/PreferencesPanel.jsx

import React, { useState, useEffect } from 'react';
import { focusService } from '../../services/focusService';

const PreferencesPanel = ({ onSettingsChange }) => {
  const [settings, setSettings] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [newDomain, setNewDomain] = useState('');
  const [status, setStatus] = useState('');

  useEffect(() => {
    loadSettings();
  }, []);

  const loadSettings = async () => {
    try {
      console.log('Loading settings...');
      setLoading(true);
      const userSettings = await focusService.getSettings();
      console.log('Loaded settings:', userSettings);
      setSettings(userSettings);
    } catch (error) {
      console.error('Error loading settings:', error);
      setStatus('Error loading settings');
    } finally {
      setLoading(false);
    }
  };

  const handleSettingChange = async (section, key, value) => {
    console.log('Updating setting:', { section, key, value });
    setSaving(true);
    try {
      const updatedSettings = section 
        ? {
            ...settings,
            [section]: {
              ...settings[section],
              [key]: value
            }
          }
        : {
            ...settings,
            [key]: value
          };

      console.log('New settings:', updatedSettings);
      await focusService.updateSettings(updatedSettings);
      setSettings(updatedSettings);
      onSettingsChange?.(updatedSettings);
      
      setStatus('Settings saved!');
      setTimeout(() => setStatus(''), 2000);
    } catch (error) {
      console.error('Error saving setting:', error);
      setStatus('Error saving settings');
    } finally {
      setSaving(false);
    }
  };

  const handleAllowedDomainAdd = async (domain) => {
    console.log('Adding domain:', domain);
    if (!domain || !settings?.focusModeSettings?.allowedDomains) return;

    try {
      const validDomain = domain.toLowerCase().trim();
      if (settings.focusModeSettings.allowedDomains.includes(validDomain)) {
        setStatus('Domain already exists');
        return;
      }

      const updatedDomains = [...settings.focusModeSettings.allowedDomains, validDomain];
      await handleSettingChange('focusModeSettings', 'allowedDomains', updatedDomains);
      setNewDomain('');
    } catch (error) {
      console.error('Error adding domain:', error);
      setStatus('Error adding domain');
    }
  };

  const handleAllowedDomainRemove = async (domain) => {
    console.log('Removing domain:', domain);
    if (!settings?.focusModeSettings?.allowedDomains) return;

    try {
      const updatedDomains = settings.focusModeSettings.allowedDomains.filter(d => d !== domain);
      await handleSettingChange('focusModeSettings', 'allowedDomains', updatedDomains);
    } catch (error) {
      console.error('Error removing domain:', error);
      setStatus('Error removing domain');
    }
  };

  const resetSettings = async () => {
    console.log('Resetting settings...');
    if (window.confirm('Are you sure you want to reset all settings?')) {
      try {
        const defaultSettings = focusService.DEFAULT_SETTINGS;
        await focusService.updateSettings(defaultSettings);
        setSettings(defaultSettings);
        setStatus('Settings reset to default!');
        setTimeout(() => setStatus(''), 2000);
      } catch (error) {
        console.error('Error resetting settings:', error);
        setStatus('Error resetting settings');
      }
    }
  };

  if (loading) {
    return (
      <div className="flex justify-center items-center h-64">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-500"></div>
      </div>
    );
  }

  if (!settings) {
    return (
      <div className="p-4 bg-red-100 text-red-700 rounded-lg">
        Failed to load settings. Please try again.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {status && (
        <div className={`p-3 rounded-lg ${
          status.includes('Error') 
            ? 'bg-red-100 text-red-700' 
            : 'bg-green-100 text-green-700'
        }`}>
          {status}
        </div>
      )}

      {/* Focus Mode Settings */}
      <section>
        <h2 className="text-lg font-medium mb-4">Focus Mode Settings</h2>
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <span>Auto-close distracting tabs</span>
            <label className="switch">
              <input
                type="checkbox"
                checked={settings.focusModeSettings?.autoCloseDistracting}
                onChange={(e) => handleSettingChange('focusModeSettings', 'autoCloseDistracting', e.target.checked)}
                disabled={saving}
              />
              <span className="slider round"></span>
            </label>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Default Focus Duration
            </label>
            <select
              value={settings.focusModeSettings?.defaultDuration}
              onChange={(e) => handleSettingChange('focusModeSettings', 'defaultDuration', Number(e.target.value))}
              className="block w-full mt-1 rounded-md border-gray-300 shadow-sm"
              disabled={saving}
            >
              <option value={25}>25 minutes (Pomodoro)</option>
              <option value={45}>45 minutes</option>
              <option value={60}>60 minutes</option>
              <option value={90}>90 minutes</option>
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Break Duration
            </label>
            <select
              value={settings.focusModeSettings?.breakDuration}
              onChange={(e) => handleSettingChange('focusModeSettings', 'breakDuration', Number(e.target.value))}
              className="block w-full mt-1 rounded-md border-gray-300 shadow-sm"
              disabled={saving}
            >
              <option value={5}>5 minutes</option>
              <option value={10}>10 minutes</option>
              <option value={15}>15 minutes</option>
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Allowed Domains
            </label>
            <div className="space-y-2">
              {settings.focusModeSettings?.allowedDomains?.map(domain => (
                <div key={domain} className="flex items-center justify-between bg-gray-50 p-2 rounded">
                  <span>{domain}</span>
                  <button
                    onClick={() => handleAllowedDomainRemove(domain)}
                    className="text-red-500 hover:text-red-700"
                    disabled={saving}
                  >
                    Remove
                  </button>
                </div>
              ))}
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newDomain}
                  onChange={(e) => setNewDomain(e.target.value)}
                  placeholder="Add domain (e.g., docs.google.com)"
                  className="flex-1 rounded-md border-gray-300 shadow-sm"
                  disabled={saving}
                  onKeyPress={(e) => {
                    if (e.key === 'Enter') {
                      handleAllowedDomainAdd(e.target.value);
                      e.target.value = '';
                    }
                  }}
                />
                <button
                  onClick={() => {
                    handleAllowedDomainAdd(newDomain);
                    setNewDomain('');
                  }}
                  disabled={saving || !newDomain.trim()}
                  className="px-4 py-2 bg-blue-500 text-white rounded hover:bg-blue-600"
                >
                  Add
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Break Settings */}
      <section>
        <h2 className="text-lg font-medium mb-4">Break Settings</h2>
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <span>Break Reminders</span>
            <label className="switch">
              <input
                type="checkbox"
                checked={settings.focusModeSettings?.breakReminders}
                onChange={(e) => handleSettingChange('focusModeSettings', 'breakReminders', e.target.checked)}
                disabled={saving}
              />
              <span className="slider round"></span>
            </label>
          </div>

          <div className="flex items-center justify-between">
            <span>Auto-start Breaks</span>
            <label className="switch">
              <input
                type="checkbox"
                checked={settings.focusModeSettings?.autoStartBreaks}
                onChange={(e) => handleSettingChange('focusModeSettings', 'autoStartBreaks', e.target.checked)}
                disabled={saving}
              />
              <span className="slider round"></span>
            </label>
          </div>
        </div>
      </section>

      {/* Reset Settings */}
      <section className="pt-4 border-t">
        <button
          onClick={resetSettings}
          disabled={saving}
          className="text-red-500 hover:text-red-700"
        >
          Reset to Default Settings
        </button>
      </section>
    </div>
  );
};

export default PreferencesPanel;
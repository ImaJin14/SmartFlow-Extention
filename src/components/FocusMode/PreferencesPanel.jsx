// src/components/FocusMode/PreferencesPanel.jsx

import React, { useState, useEffect } from 'react';
import { focusService } from '../../services/focusService';
import { workspaceService } from '../../services/workspaceService';

const PreferencesPanel = ({ onSettingsChange }) => {
  const [settings, setSettings] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [newDomain, setNewDomain] = useState('');
  const [status, setStatus] = useState('');
  const [workspaces, setWorkspaces] = useState([]);

  useEffect(() => {
    loadSettings();
  }, []);

  const loadSettings = async () => {
    try {
      const [focusSettings, savedWorkspaces] = await Promise.all([
        focusService.getSettings(),
        workspaceService.getAllWorkspaces()
      ]);
      setSettings(focusSettings);
      setWorkspaces(savedWorkspaces);
    } catch (error) {
      console.error('Error loading settings:', error);
      setStatus('Error loading settings');
    } finally {
      setLoading(false);
    }
  };

  const handleSettingChange = async (key, value) => {
    setSaving(true);
    try {
      const updatedSettings = {
        ...settings,
        [key]: value
      };
      
      await focusService.updateSettings(updatedSettings);
      setSettings(updatedSettings);
      onSettingsChange?.(updatedSettings);
      
      setStatus('Settings saved');
      setTimeout(() => setStatus(''), 2000);
    } catch (error) {
      console.error('Error saving setting:', error);
      setStatus('Error saving settings');
    } finally {
      setSaving(false);
    }
  };

  const handleAddDomain = async () => {
    if (!newDomain.trim()) return;

    try {
      const domain = newDomain.toLowerCase().trim();
      if (settings.allowedDomains.includes(domain)) {
        setStatus('Domain already exists');
        return;
      }

      const updatedDomains = [...settings.allowedDomains, domain];
      await handleSettingChange('allowedDomains', updatedDomains);
      setNewDomain('');
    } catch (error) {
      console.error('Error adding domain:', error);
      setStatus('Error adding domain');
    }
  };

  const handleRemoveDomain = async (domain) => {
    try {
      const updatedDomains = settings.allowedDomains.filter(d => d !== domain);
      await handleSettingChange('allowedDomains', updatedDomains);
    } catch (error) {
      console.error('Error removing domain:', error);
      setStatus('Error removing domain');
    }
  };

  if (loading) {
    return (
      <div className="flex justify-center items-center h-full">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-500"></div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {status && (
        <div className={`p-3 rounded-lg ${
          status.includes('Error') 
            ? 'bg-red-50 text-red-800' 
            : 'bg-green-50 text-green-800'
        }`}>
          {status}
        </div>
      )}

      {/* General Settings */}
      <section className="space-y-4">
        <h3 className="text-lg font-medium">General Settings</h3>
        
        <div className="space-y-2">
          <label className="flex items-center justify-between">
            <span>Auto-close distracting tabs</span>
            <input
              type="checkbox"
              checked={settings.autoCloseDistracting}
              onChange={(e) => handleSettingChange('autoCloseDistracting', e.target.checked)}
              className="rounded text-blue-500 focus:ring-blue-500"
              disabled={saving}
            />
          </label>

          <label className="flex items-center justify-between">
            <span>Break reminders</span>
            <input
              type="checkbox"
              checked={settings.breakReminders}
              onChange={(e) => handleSettingChange('breakReminders', e.target.checked)}
              className="rounded text-blue-500 focus:ring-blue-500"
              disabled={saving}
            />
          </label>

          <label className="flex items-center justify-between">
            <span>Auto-start breaks</span>
            <input
              type="checkbox"
              checked={settings.autoStartBreaks}
              onChange={(e) => handleSettingChange('autoStartBreaks', e.target.checked)}
              className="rounded text-blue-500 focus:ring-blue-500"
              disabled={saving}
            />
          </label>
        </div>
      </section>

      {/* Duration Settings */}
      <section className="space-y-4">
        <h3 className="text-lg font-medium">Duration Settings</h3>
        
        <div className="space-y-2">
          <label className="block">
            <span className="block text-sm font-medium text-gray-700">Default session duration</span>
            <select
              value={settings.defaultDuration}
              onChange={(e) => handleSettingChange('defaultDuration', Number(e.target.value))}
              className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-blue-500 focus:ring-blue-500"
              disabled={saving}
            >
              <option value={25}>25 minutes (Pomodoro)</option>
              <option value={45}>45 minutes</option>
              <option value={60}>1 hour</option>
              <option value={90}>1.5 hours</option>
            </select>
          </label>

          <label className="block">
            <span className="block text-sm font-medium text-gray-700">Break duration</span>
            <select
              value={settings.breakDuration}
              onChange={(e) => handleSettingChange('breakDuration', Number(e.target.value))}
              className="mt-1 block w-full rounded-md border-gray-300 shadow-sm focus:border-blue-500 focus:ring-blue-500"
              disabled={saving}
            >
              <option value={5}>5 minutes</option>
              <option value={10}>10 minutes</option>
              <option value={15}>15 minutes</option>
              <option value={20}>20 minutes</option>
            </select>
          </label>
        </div>
      </section>

      {/* Allowed Domains */}
      <section className="space-y-4">
        <h3 className="text-lg font-medium">Allowed Domains</h3>
        
        <div className="space-y-2">
          <div className="flex gap-2">
            <input
              type="text"
              value={newDomain}
              onChange={(e) => setNewDomain(e.target.value)}
              placeholder="Enter domain (e.g., github.com)"
              className="flex-1 rounded-md border-gray-300 shadow-sm focus:border-blue-500 focus:ring-blue-500"
              disabled={saving}
            />
            <button
              onClick={handleAddDomain}
              disabled={saving || !newDomain.trim()}
              className={`px-4 py-2 rounded-md text-white ${
                saving || !newDomain.trim()
                  ? 'bg-gray-400 cursor-not-allowed'
                  : 'bg-blue-500 hover:bg-blue-600'
              }`}
            >
              Add
            </button>
          </div>

          <div className="space-y-2 max-h-40 overflow-y-auto">
            {settings.allowedDomains.map(domain => (
              <div
                key={domain}
                className="flex items-center justify-between p-2 bg-gray-50 rounded-md"
              >
                <span>{domain}</span>
                <button
                  onClick={() => handleRemoveDomain(domain)}
                  disabled={saving}
                  className="text-red-500 hover:text-red-600"
                >
                  Remove
                </button>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Theme Settings */}
      <section className="space-y-4">
        <h3 className="text-lg font-medium">Theme</h3>
        
        <div>
          <select
            value={settings.theme}
            onChange={(e) => handleSettingChange('theme', e.target.value)}
            className="block w-full rounded-md border-gray-300 shadow-sm focus:border-blue-500 focus:ring-blue-500"
            disabled={saving}
          >
            <option value="minimal">Minimal</option>
            <option value="focused">Focused</option>
            <option value="zen">Zen</option>
          </select>
        </div>
      </section>

      {/* Reset Settings */}
      <section className="pt-4 border-t">
        <button
          onClick={() => {
            if (window.confirm('Reset all settings to default?')) {
              handleSettingChange('', focusService.DEFAULT_SETTINGS);
            }
          }}
          disabled={saving}
          className="text-red-500 hover:text-red-600"
        >
          Reset to Default Settings
        </button>
      </section>
    </div>
  );
};

export default PreferencesPanel;
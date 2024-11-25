import React, { useState, useEffect } from 'react';

const Options = () => {
  const [settings, setSettings] = useState({
    autoGroupTabs: true,
    darkMode: false,
    notifications: true,
    focusModeSettings: {
      autoCloseDistracting: true,
      allowedDomains: [],
      defaultDuration: 25
    },
    backupSettings: {
      autoBackup: true,
      backupFrequency: 'daily'
    }
  });

  const [status, setStatus] = useState('');

  useEffect(() => {
    // Load saved settings
    chrome.storage.sync.get(['settings'], (result) => {
      if (result.settings) {
        setSettings(result.settings);
      }
    });
  }, []);

  const handleSettingChange = (section, key, value) => {
    setSettings(prev => {
      const newSettings = section 
        ? { ...prev, [section]: { ...prev[section], [key]: value } }
        : { ...prev, [key]: value };

      // Save settings
      chrome.storage.sync.set({ settings: newSettings }, () => {
        setStatus('Settings saved!');
        setTimeout(() => setStatus(''), 2000);
      });

      return newSettings;
    });
  };

  const handleAllowedDomainAdd = (domain) => {
    if (domain && !settings.focusModeSettings.allowedDomains.includes(domain)) {
      handleSettingChange('focusModeSettings', 'allowedDomains', [
        ...settings.focusModeSettings.allowedDomains,
        domain
      ]);
    }
  };

  const handleAllowedDomainRemove = (domain) => {
    handleSettingChange('focusModeSettings', 'allowedDomains',
      settings.focusModeSettings.allowedDomains.filter(d => d !== domain)
    );
  };

  const resetSettings = () => {
    if (window.confirm('Are you sure you want to reset all settings?')) {
      const defaultSettings = {
        autoGroupTabs: true,
        darkMode: false,
        notifications: true,
        focusModeSettings: {
          autoCloseDistracting: true,
          allowedDomains: [],
          defaultDuration: 25
        },
        backupSettings: {
          autoBackup: true,
          backupFrequency: 'daily'
        }
      };
      
      setSettings(defaultSettings);
      chrome.storage.sync.set({ settings: defaultSettings }, () => {
        setStatus('Settings reset to default!');
        setTimeout(() => setStatus(''), 2000);
      });
    }
  };

  return (
    <div className="min-h-screen bg-gray-50 py-8 px-4 sm:px-6 lg:px-8">
      <div className="max-w-3xl mx-auto">
        <h1 className="text-2xl font-bold mb-8">SmartFlow Settings</h1>

        {status && (
          <div className="mb-4 p-3 bg-green-100 text-green-700 rounded">
            {status}
          </div>
        )}

        <div className="space-y-6 bg-white shadow rounded-lg p-6">
          {/* General Settings */}
          <section>
            <h2 className="text-lg font-medium mb-4">General Settings</h2>
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <span>Auto-group related tabs</span>
                <label className="switch">
                  <input
                    type="checkbox"
                    checked={settings.autoGroupTabs}
                    onChange={(e) => handleSettingChange(null, 'autoGroupTabs', e.target.checked)}
                  />
                  <span className="slider round"></span>
                </label>
              </div>

              <div className="flex items-center justify-between">
                <span>Dark Mode</span>
                <label className="switch">
                  <input
                    type="checkbox"
                    checked={settings.darkMode}
                    onChange={(e) => handleSettingChange(null, 'darkMode', e.target.checked)}
                  />
                  <span className="slider round"></span>
                </label>
              </div>

              <div className="flex items-center justify-between">
                <span>Notifications</span>
                <label className="switch">
                  <input
                    type="checkbox"
                    checked={settings.notifications}
                    onChange={(e) => handleSettingChange(null, 'notifications', e.target.checked)}
                  />
                  <span className="slider round"></span>
                </label>
              </div>
            </div>
          </section>

          {/* Focus Mode Settings */}
          <section>
            <h2 className="text-lg font-medium mb-4">Focus Mode Settings</h2>
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <span>Auto-close distracting tabs</span>
                <label className="switch">
                  <input
                    type="checkbox"
                    checked={settings.focusModeSettings.autoCloseDistracting}
                    onChange={(e) => handleSettingChange('focusModeSettings', 'autoCloseDistracting', e.target.checked)}
                  />
                  <span className="slider round"></span>
                </label>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Default Focus Duration (minutes)
                </label>
                <select
                  value={settings.focusModeSettings.defaultDuration}
                  onChange={(e) => handleSettingChange('focusModeSettings', 'defaultDuration', Number(e.target.value))}
                  className="block w-full mt-1 border-gray-300 rounded-md shadow-sm"
                >
                  <option value={25}>25 (Pomodoro)</option>
                  <option value={45}>45</option>
                  <option value={60}>60</option>
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Allowed Domains During Focus Mode
                </label>
                <div className="space-y-2">
                  {settings.focusModeSettings.allowedDomains.map(domain => (
                    <div key={domain} className="flex items-center justify-between bg-gray-50 p-2 rounded">
                      <span>{domain}</span>
                      <button
                        onClick={() => handleAllowedDomainRemove(domain)}
                        className="text-red-500 hover:text-red-700"
                      >
                        Remove
                      </button>
                    </div>
                  ))}
                  <div className="flex gap-2">
                    <input
                      type="text"
                      placeholder="Add domain (e.g., docs.google.com)"
                      className="flex-1 border-gray-300 rounded-md shadow-sm"
                      onKeyPress={(e) => {
                        if (e.key === 'Enter') {
                          handleAllowedDomainAdd(e.target.value);
                          e.target.value = '';
                        }
                      }}
                    />
                    <button
                      onClick={() => {
                        const input = document.querySelector('input[type="text"]');
                        handleAllowedDomainAdd(input.value);
                        input.value = '';
                      }}
                      className="px-4 py-2 bg-blue-500 text-white rounded hover:bg-blue-600"
                    >
                      Add
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </section>

          {/* Backup Settings */}
          <section>
            <h2 className="text-lg font-medium mb-4">Backup Settings</h2>
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <span>Auto-backup</span>
                <label className="switch">
                  <input
                    type="checkbox"
                    checked={settings.backupSettings.autoBackup}
                    onChange={(e) => handleSettingChange('backupSettings', 'autoBackup', e.target.checked)}
                  />
                  <span className="slider round"></span>
                </label>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Backup Frequency
                </label>
                <select
                  value={settings.backupSettings.backupFrequency}
                  onChange={(e) => handleSettingChange('backupSettings', 'backupFrequency', e.target.value)}
                  className="block w-full mt-1 border-gray-300 rounded-md shadow-sm"
                >
                  <option value="hourly">Hourly</option>
                  <option value="daily">Daily</option>
                  <option value="weekly">Weekly</option>
                </select>
              </div>
            </div>
          </section>

          <div className="flex justify-end space-x-4 pt-4 border-t">
            <button
              onClick={resetSettings}
              className="px-4 py-2 text-red-500 hover:text-red-700"
            >
              Reset to Default
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Options;
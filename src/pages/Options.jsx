// src/pages/Options.jsx

import React, { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from 'react-query';
import { focusService } from '../services/focusService';
import { workspaceService } from '../services/workspaceService';
import { analyticsService } from '../services/analyticsService';
import { formatDuration } from '../utils/focusUtils';

const Options = () => {
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState('general');
  const [status, setStatus] = useState('');
  const [importFile, setImportFile] = useState(null);

  // Fetch settings
  const { data: settings, isLoading: settingsLoading } = useQuery(
    'settings',
    focusService.getSettings
  );

  // Fetch analytics
  const { data: analytics, isLoading: analyticsLoading } = useQuery(
    'analytics',
    analyticsService.getAnalyticsSummary
  );

  // Settings mutation
  const settingsMutation = useMutation(
    (newSettings) => focusService.updateSettings(newSettings),
    {
      onSuccess: () => {
        queryClient.invalidateQueries('settings');
        showStatus('Settings saved!', 'success');
      },
      onError: (error) => {
        showStatus('Failed to save settings', 'error');
        console.error('Settings update error:', error);
      }
    }
  );

  const handleSettingChange = (section, key, value) => {
    if (!settings) return;

    const newSettings = section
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

    settingsMutation.mutate(newSettings);
  };

  const handleAllowedDomainAdd = (domain) => {
    if (!domain || !settings) return;

    try {
      // Validate domain format
      new URL(`http://${domain}`);
      
      if (!settings.focusModeSettings.allowedDomains.includes(domain)) {
        handleSettingChange('focusModeSettings', 'allowedDomains', [
          ...settings.focusModeSettings.allowedDomains,
          domain
        ]);
      }
    } catch (error) {
      showStatus('Invalid domain format', 'error');
    }
  };

  const handleAllowedDomainRemove = (domain) => {
    if (!settings) return;

    handleSettingChange(
      'focusModeSettings',
      'allowedDomains',
      settings.focusModeSettings.allowedDomains.filter(d => d !== domain)
    );
  };

  const handleExportSettings = async () => {
    try {
      const exportData = {
        settings,
        timestamp: new Date().toISOString(),
        version: '1.0'
      };

      const blob = new Blob([JSON.stringify(exportData, null, 2)], {
        type: 'application/json'
      });

      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'smartflow-settings.json';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      showStatus('Settings exported successfully', 'success');
    } catch (error) {
      showStatus('Failed to export settings', 'error');
      console.error('Export error:', error);
    }
  };

  const handleImportSettings = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;

    try {
      const content = await file.text();
      const importedData = JSON.parse(content);

      // Validate imported data
      if (!importedData.settings) {
        throw new Error('Invalid settings file');
      }

      // Update settings
      await focusService.updateSettings(importedData.settings);
      queryClient.invalidateQueries('settings');

      showStatus('Settings imported successfully', 'success');
    } catch (error) {
      showStatus('Failed to import settings', 'error');
      console.error('Import error:', error);
    }

    // Clear file input
    setImportFile(null);
  };

  const resetSettings = async () => {
    if (window.confirm('Are you sure you want to reset all settings?')) {
      try {
        await focusService.updateSettings(focusService.DEFAULT_SETTINGS);
        queryClient.invalidateQueries('settings');
        showStatus('Settings reset to default', 'success');
      } catch (error) {
        showStatus('Failed to reset settings', 'error');
        console.error('Reset error:', error);
      }
    }
  };

  const showStatus = (message, type = 'success') => {
    setStatus({ message, type });
    setTimeout(() => setStatus(''), 3000);
  };

  if (settingsLoading || analyticsLoading) {
    return (
      <div className="flex justify-center items-center min-h-screen">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-500"></div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50 py-8 px-4 sm:px-6 lg:px-8">
      <div className="max-w-3xl mx-auto">
        <h1 className="text-2xl font-bold mb-8">SmartFlow Settings</h1>

        {/* Status Message */}
        {status && (
          <div className={`mb-4 p-3 rounded ${
            status.type === 'error' 
              ? 'bg-red-100 text-red-700'
              : 'bg-green-100 text-green-700'
          }`}>
            {status.message}
          </div>
        )}

        {/* Navigation Tabs */}
        <div className="flex space-x-4 mb-6 border-b">
          {['general', 'focus', 'workspace', 'analytics'].map(tab => (
            <button
              key={tab}
              onClick={() => setActiveTab(tab)}
              className={`py-2 px-4 capitalize ${
                activeTab === tab
                  ? 'border-b-2 border-blue-500 text-blue-600'
                  : 'text-gray-500 hover:text-gray-700'
              }`}
            >
              {tab}
            </button>
          ))}
        </div>

        <div className="space-y-6 bg-white shadow rounded-lg p-6">
          {/* General Settings */}
          {activeTab === 'general' && (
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
          )}

          {/* Focus Mode Settings */}
          {activeTab === 'focus' && (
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
                    Default Focus Duration
                  </label>
                  <select
                    value={settings.focusModeSettings.defaultDuration}
                    onChange={(e) => handleSettingChange('focusModeSettings', 'defaultDuration', Number(e.target.value))}
                    className="block w-full mt-1 rounded-md border-gray-300 shadow-sm"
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
                    value={settings.focusModeSettings.breakDuration}
                    onChange={(e) => handleSettingChange('focusModeSettings', 'breakDuration', Number(e.target.value))}
                    className="block w-full mt-1 rounded-md border-gray-300 shadow-sm"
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
                        className="flex-1 rounded-md border-gray-300 shadow-sm"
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
          )}

          {/* Workspace Settings */}
          {activeTab === 'workspace' && (
            <section>
              <h2 className="text-lg font-medium mb-4">Workspace Settings</h2>
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <span>Auto-save workspaces</span>
                  <label className="switch">
                    <input
                      type="checkbox"
                      checked={settings.workspaceSettings?.autoSave}
                      onChange={(e) => handleSettingChange('workspaceSettings', 'autoSave', e.target.checked)}
                    />
                    <span className="slider round"></span>
                  </label>
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Auto-save Interval
                  </label>
                  <select
                    value={settings.workspaceSettings?.saveInterval}
                    onChange={(e) => handleSettingChange('workspaceSettings', 'saveInterval', e.target.value)}
                    className="block w-full mt-1 rounded-md border-gray-300 shadow-sm"
                  >
                    <option value="5">Every 5 minutes</option>
                    <option value="15">Every 15 minutes</option>
                    <option value="30">Every 30 minutes</option>
                    <option value="60">Every hour</option>
                  </select>
                </div>

                <div className="flex items-center justify-between">
                  <span>Auto-restore last workspace</span>
                  <label className="switch">
                    <input
                      type="checkbox"
                      checked={settings.workspaceSettings?.autoRestore}
                      onChange={(e) => handleSettingChange('workspaceSettings', 'autoRestore', e.target.checked)}
                    />
                    <span className="slider round"></span>
                  </label>
                </div>
              </div>
            </section>
          )}

          {/* Analytics Settings */}
          {activeTab === 'analytics' && (
            <section>
              <h2 className="text-lg font-medium mb-4">Analytics Overview</h2>
              
              {/* Analytics Summary */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
                <div className="bg-gray-50 p-4 rounded-lg">
                  <h3 className="text-sm font-medium text-gray-500">Total Focus Time</h3>
                  <p className="text-2xl font-bold">{formatDuration(analytics.totalFocusTime)}</p>
                </div>
                
                <div className="bg-gray-50 p-4 rounded-lg">
                  <h3 className="text-sm font-medium text-gray-500">Average Productivity</h3>
                  <p className="text-2xl font-bold">{analytics.averageProductivity.toFixed(1)}%</p>
                </div>
              </div>

              {/* Analytics Settings */}
             <div className="space-y-4">
               <div className="flex items-center justify-between">
                 <span>Track Analytics</span>
                 <label className="switch">
                   <input
                     type="checkbox"
                     checked={settings.analyticsSettings?.enabled}
                     onChange={(e) => handleSettingChange('analyticsSettings', 'enabled', e.target.checked)}
                   />
                   <span className="slider round"></span>
                 </label>
               </div>

               <div className="flex items-center justify-between">
                 <span>Share Anonymous Usage Data</span>
                 <label className="switch">
                   <input
                     type="checkbox"
                     checked={settings.analyticsSettings?.shareAnonymousData}
                     onChange={(e) => handleSettingChange('analyticsSettings', 'shareAnonymousData', e.target.checked)}
                   />
                   <span className="slider round"></span>
                 </label>
               </div>

               <div>
                 <label className="block text-sm font-medium text-gray-700 mb-2">
                   Data Retention Period
                 </label>
                 <select
                   value={settings.analyticsSettings?.retentionPeriod}
                   onChange={(e) => handleSettingChange('analyticsSettings', 'retentionPeriod', e.target.value)}
                   className="block w-full mt-1 rounded-md border-gray-300 shadow-sm"
                 >
                   <option value="30">30 days</option>
                   <option value="90">90 days</option>
                   <option value="180">180 days</option>
                   <option value="365">1 year</option>
                 </select>
               </div>

               {/* Data Export */}
               <div className="border-t pt-4">
                 <h3 className="text-sm font-medium text-gray-700 mb-2">Export Data</h3>
                 <button
                   onClick={() => analyticsService.exportData()}
                   className="px-4 py-2 bg-blue-500 text-white rounded hover:bg-blue-600"
                 >
                   Export Analytics Data
                 </button>
                 <p className="text-sm text-gray-500 mt-1">
                   Download your analytics data in JSON format
                 </p>
               </div>

               {/* Data Cleanup */}
               <div className="border-t pt-4">
                 <h3 className="text-sm font-medium text-gray-700 mb-2">Data Cleanup</h3>
                 <button
                   onClick={() => {
                     if (window.confirm('Are you sure you want to clear all analytics data?')) {
                       analyticsService.clearData();
                       showStatus('Analytics data cleared', 'success');
                     }
                   }}
                   className="px-4 py-2 bg-red-500 text-white rounded hover:bg-red-600"
                 >
                   Clear Analytics Data
                 </button>
                 <p className="text-sm text-gray-500 mt-1">
                   Permanently delete all collected analytics data
                 </p>
               </div>
             </div>
           </section>
         )}

         {/* Import/Export Settings */}
         <div className="border-t pt-6 mt-6">
           <div className="flex justify-between items-center">
             <div>
               <h3 className="text-sm font-medium text-gray-700">Import/Export Settings</h3>
               <p className="text-sm text-gray-500">
                 Backup or restore your SmartFlow settings
               </p>
             </div>
             <div className="space-x-2">
               <input
                 type="file"
                 id="import-settings"
                 className="hidden"
                 accept=".json"
                 onChange={handleImportSettings}
               />
               <label
                 htmlFor="import-settings"
                 className="px-4 py-2 bg-gray-100 text-gray-700 rounded hover:bg-gray-200 cursor-pointer"
               >
                 Import
               </label>
               <button
                 onClick={handleExportSettings}
                 className="px-4 py-2 bg-gray-100 text-gray-700 rounded hover:bg-gray-200"
               >
                 Export
               </button>
             </div>
           </div>
         </div>

         {/* Reset Settings */}
         <div className="border-t pt-6 mt-6">
           <div className="flex justify-between items-center">
             <div>
               <h3 className="text-sm font-medium text-gray-700">Reset Settings</h3>
               <p className="text-sm text-gray-500">
                 Reset all settings to default values
               </p>
             </div>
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
   </div>
 );
};

export default Options;
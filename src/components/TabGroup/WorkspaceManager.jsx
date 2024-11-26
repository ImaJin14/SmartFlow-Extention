// src/components/TabGroup/WorkspaceManager.jsx

import React, { useState, useEffect } from 'react';
import { workspaceService } from '../../services/workspaceService';
import { tabUtils } from '../../utils/tabUtils';
import { focusService } from '../../services/focusService';

const WorkspaceManager = ({ onWorkspaceChange }) => {
  const [workspaces, setWorkspaces] = useState([]);
  const [currentTabs, setCurrentTabs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [newWorkspaceName, setNewWorkspaceName] = useState('');
  const [selectedWorkspace, setSelectedWorkspace] = useState(null);
  const [filter, setFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [error, setError] = useState(null);

  useEffect(() => {
    initializeWorkspaceManager();
  }, []);

  const initializeWorkspaceManager = async () => {
    setLoading(true);
    try {
      const [allWorkspaces, tabs, activeWorkspace] = await Promise.all([
        workspaceService.getAllWorkspaces(),
        chrome.tabs.query({ currentWindow: true }),
        workspaceService.getActiveWorkspace()
      ]);

      setWorkspaces(allWorkspaces);
      setCurrentTabs(tabs);
      setSelectedWorkspace(activeWorkspace);
    } catch (error) {
      console.error('Error initializing workspace manager:', error);
      setError('Failed to load workspaces');
    } finally {
      setLoading(false);
    }
  };

  const handleCreateWorkspace = async () => {
    if (!newWorkspaceName.trim()) return;

    setSaving(true);
    try {
      // Capture current window state
      const workspace = await workspaceService.captureCurrentWorkspace();
      workspace.name = newWorkspaceName;

      // Save workspace
      const savedWorkspace = await workspaceService.createWorkspace(workspace);
      setWorkspaces([...workspaces, savedWorkspace]);
      setNewWorkspaceName('');
      onWorkspaceChange?.(savedWorkspace);

      // Analyze and update productivity score
      const productivityScore = await workspaceService.analyzeWorkspaceProductivity(savedWorkspace);
      await workspaceService.updateWorkspace({
        ...savedWorkspace,
        meta: {
          ...savedWorkspace.meta,
          productivityScore
        }
      });
    } catch (error) {
      console.error('Error creating workspace:', error);
      setError('Failed to create workspace');
    } finally {
      setSaving(false);
    }
  };

  const handleRestoreWorkspace = async (workspace) => {
    setLoading(true);
    try {
      await workspaceService.restoreWorkspace(workspace.id);
      setSelectedWorkspace(workspace);
      onWorkspaceChange?.(workspace);

      // Update workspace metadata
      const updatedWorkspace = {
        ...workspace,
        meta: {
          ...workspace.meta,
          lastUsed: Date.now(),
          totalSessions: (workspace.meta.totalSessions || 0) + 1
        }
      };
      await workspaceService.updateWorkspace(updatedWorkspace);
    } catch (error) {
      console.error('Error restoring workspace:', error);
      setError('Failed to restore workspace');
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteWorkspace = async (workspaceId) => {
    if (!window.confirm('Are you sure you want to delete this workspace?')) {
      return;
    }

    try {
      await workspaceService.deleteWorkspace(workspaceId);
      setWorkspaces(workspaces.filter(w => w.id !== workspaceId));
      
      if (selectedWorkspace?.id === workspaceId) {
        setSelectedWorkspace(null);
      }
    } catch (error) {
      console.error('Error deleting workspace:', error);
      setError('Failed to delete workspace');
    }
  };

  const handleExportWorkspace = async (workspace) => {
    try {
      const exportData = {
        ...workspace,
        exportDate: new Date().toISOString(),
        version: '1.0'
      };

      const blob = new Blob([JSON.stringify(exportData, null, 2)], {
        type: 'application/json'
      });

      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${workspace.name.toLowerCase().replace(/\s+/g, '-')}-workspace.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (error) {
      console.error('Error exporting workspace:', error);
      setError('Failed to export workspace');
    }
  };

  const handleImportWorkspace = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;

    try {
      const content = await file.text();
      const workspace = JSON.parse(content);

      // Validate workspace structure
      if (!workspace.name || !workspace.tabs) {
        throw new Error('Invalid workspace file');
      }

      const importedWorkspace = await workspaceService.createWorkspace({
        ...workspace,
        id: undefined, // Generate new ID
        importedAt: Date.now()
      });

      setWorkspaces([...workspaces, importedWorkspace]);
    } catch (error) {
      console.error('Error importing workspace:', error);
      setError('Failed to import workspace');
    }
  };

  const getFilteredWorkspaces = () => {
    let filtered = [...workspaces];

    // Apply filter
    if (filter !== 'all') {
      filtered = filtered.filter(w => w.type === filter);
    }

    // Apply search
    if (searchQuery) {
      const query = searchQuery.toLowerCase();
      filtered = filtered.filter(w => 
        w.name.toLowerCase().includes(query) ||
        Object.keys(w.meta.domains || {}).some(domain => 
          domain.toLowerCase().includes(query)
        )
      );
    }

    // Sort by last used
    filtered.sort((a, b) => (b.meta.lastUsed || 0) - (a.meta.lastUsed || 0));

    return filtered;
  };

  return (
    <div className="space-y-6">
      {error && (
        <div className="bg-red-50 text-red-800 p-3 rounded-lg">
          {error}
          <button
            onClick={() => setError(null)}
            className="ml-2 text-red-600 hover:text-red-800"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Workspace Statistics */}
      <div className="grid grid-cols-2 gap-4">
        <div className="bg-blue-50 p-3 rounded-lg">
          <h4 className="text-sm font-medium text-blue-800">Total Workspaces</h4>
          <p className="text-2xl font-bold text-blue-900">{workspaces.length}</p>
        </div>
        <div className="bg-green-50 p-3 rounded-lg">
          <h4 className="text-sm font-medium text-green-800">Current Tabs</h4>
          <p className="text-2xl font-bold text-green-900">{currentTabs.length}</p>
        </div>
      </div>

      {/* Create Workspace Form */}
      <div className="space-y-2">
        <input
          type="text"
          value={newWorkspaceName}
          onChange={(e) => setNewWorkspaceName(e.target.value)}
          placeholder="New workspace name"
          className="w-full p-2 border rounded-lg shadow-sm focus:ring-2 focus:ring-blue-500"
          disabled={saving}
        />
        <button
          onClick={handleCreateWorkspace}
          disabled={saving || !newWorkspaceName.trim()}
          className={`w-full py-2 px-4 rounded-lg text-white font-medium ${
            saving || !newWorkspaceName.trim()
              ? 'bg-gray-400 cursor-not-allowed'
              : 'bg-blue-500 hover:bg-blue-600'
          }`}
        >
          {saving ? 'Creating...' : 'Save Current Tabs as Workspace'}
        </button>
      </div>

      {/* Workspace Controls */}
      <div className="flex gap-4">
        <select
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          className="flex-1 p-2 border rounded-lg shadow-sm focus:ring-2 focus:ring-blue-500"
        >
          <option value="all">All Workspaces</option>
          <option value="focus">Focus Workspaces</option>
          <option value="project">Project Workspaces</option>
          <option value="custom">Custom Workspaces</option>
        </select>

        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search workspaces..."
          className="flex-1 p-2 border rounded-lg shadow-sm focus:ring-2 focus:ring-blue-500"
        />
      </div>

      {/* Import/Export Controls */}
      <div className="flex gap-2">
        <input
          type="file"
          accept=".json"
          onChange={handleImportWorkspace}
          className="hidden"
          id="import-workspace"
        />
        <label
          htmlFor="import-workspace"
          className="flex-1 py-2 px-4 rounded-lg text-blue-500 border border-blue-500 hover:bg-blue-50 text-center cursor-pointer"
        >
          Import Workspace
        </label>
      </div>

      {/* Workspaces List */}
      <div className="space-y-2">
        <h3 className="text-lg font-medium">Your Workspaces</h3>
        {loading ? (
          <div className="text-center py-4">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-500 mx-auto"></div>
          </div>
        ) : getFilteredWorkspaces().length === 0 ? (
          <p className="text-center text-gray-500 py-4">
            {searchQuery ? 'No matching workspaces found' : 'No workspaces yet'}
          </p>
        ) : (
          <div className="space-y-2">
            {getFilteredWorkspaces().map(workspace => (
              <div
                key={workspace.id}
                className={`p-4 rounded-lg border ${
                  selectedWorkspace?.id === workspace.id
                    ? 'border-blue-500 bg-blue-50'
                    : 'border-gray-200 hover:border-blue-300'
                }`}
              >
                <div className="flex justify-between items-start">
                  <div>
                    <h4 className="font-medium">{workspace.name}</h4>
                    <p className="text-sm text-gray-500">
                      {workspace.tabs.length} tabs · 
                      {Object.keys(workspace.meta.domains || {}).length} domains
                    </p>
                    {workspace.meta.lastUsed && (
                      <p className="text-xs text-gray-400">
                        Last used: {new Date(workspace.meta.lastUsed).toLocaleString()}
                      </p>
                    )}
                  </div>
                  <div className="flex gap-2">
                    <button
                      onClick={() => handleRestoreWorkspace(workspace)}
                      disabled={loading}
                      className="px-3 py-1 text-blue-500 hover:text-blue-600"
                    >
                      Restore
                    </button>
                    <button
                      onClick={() => handleExportWorkspace(workspace)}
                      disabled={loading}
                      className="px-3 py-1 text-green-500 hover:text-green-600"
                    >
                      Export
                    </button>
                    <button
                      onClick={() => handleDeleteWorkspace(workspace.id)}
                      disabled={loading}
                      className="px-3 py-1 text-red-500 hover:text-red-600"
                    >
                      Delete
                    </button>
                  </div>
                </div>

                {selectedWorkspace?.id === workspace.id && (
                  <div className="mt-4 space-y-2">
                    <div className="text-sm text-gray-600">
                      <strong>Productivity Score:</strong>{' '}
                      {workspace.meta.productivityScore?.toFixed(1)}%
                    </div>
                    <div className="text-sm text-gray-600">
                      <strong>Total Sessions:</strong>{' '}
                      {workspace.meta.totalSessions || 0}
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default WorkspaceManager;
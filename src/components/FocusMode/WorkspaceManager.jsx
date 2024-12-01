// src/components/TabGroup/WorkspaceManager.jsx

import React, { useState, useEffect } from 'react';
import { workspaceService } from '../../services/workspaceService';
import * as tabUtils from '../../utils/tabUtils';
import { analyticsService } from '../../services/analyticsService';

const WorkspaceManager = ({ activeSession, onWorkspaceChange }) => {
  const [workspaces, setWorkspaces] = useState([]);
  const [activeWorkspace, setActiveWorkspace] = useState(null);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [newWorkspaceName, setNewWorkspaceName] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [error, setError] = useState(null);
  const [stats, setStats] = useState(null);

  useEffect(() => {
    // Initial load
    loadWorkspaces();

    // Set up periodic stats refresh
    const statsInterval = setInterval(async () => {
      try {
        const tabStats = await tabUtils.getTabStatistics();
        console.log('Updated tab statistics:', tabStats);
        setStats(tabStats);
      } catch (error) {
        console.error('Error updating tab statistics:', error);
      }
    }, 1000); // Check every second

    return () => {
      clearInterval(statsInterval);
      console.log('Cleanup: cleared stats interval');
    };
  }, []);

  useEffect(() => {
    console.log('Active session changed:', activeSession);
    if (activeSession?.workspace) {
      loadActiveWorkspace(activeSession.workspace);
    }
  }, [activeSession]);

  const loadWorkspaces = async () => {
    try {
      console.log('Loading workspaces...');
      const allWorkspaces = await workspaceService.getAllWorkspaces();
      console.log('Loaded workspaces:', allWorkspaces);
      setWorkspaces(allWorkspaces);
      
      const active = await workspaceService.getActiveWorkspace();
      console.log('Active workspace:', active);
      setActiveWorkspace(active);
      
      const tabStats = await tabUtils.getTabStatistics();
      console.log('Initial tab statistics:', tabStats);
      setStats(tabStats);
    } catch (error) {
      console.error('Error loading workspaces:', error);
      setError('Failed to load workspaces');
    } finally {
      setLoading(false);
    }
  };

  const loadActiveWorkspace = async (workspaceId) => {
    try {
      console.log('Loading active workspace:', workspaceId);
      const workspace = await workspaceService.getWorkspace(workspaceId);
      console.log('Loaded workspace:', workspace);
      setActiveWorkspace(workspace);
    } catch (error) {
      console.error('Error loading active workspace:', error);
      setError('Failed to load active workspace');
    }
  };

  const handleCreateWorkspace = async () => {
    if (!newWorkspaceName.trim()) return;
    
    setCreating(true);
    try {
      console.log('Creating workspace:', newWorkspaceName);
      const workspace = await workspaceService.createWorkspace(newWorkspaceName);
      console.log('Created workspace:', workspace);
      
      setWorkspaces([...workspaces, workspace]);
      setNewWorkspaceName('');
      onWorkspaceChange?.(workspace);

      // Track creation
      await analyticsService.trackEvent('workspace_created', {
        workspaceId: workspace.id,
        name: workspace.name,
        timestamp: Date.now()
      });
    } catch (error) {
      console.error('Error creating workspace:', error);
      setError('Failed to create workspace');
    } finally {
      setCreating(false);
    }
  };

  const handleRestoreWorkspace = async (workspace) => {
    setLoading(true);
    try {
      console.log('Restoring workspace:', workspace);
      await workspaceService.restoreWorkspace(workspace.id);
      setActiveWorkspace(workspace);
      onWorkspaceChange?.(workspace);

      // Track restoration
      await analyticsService.trackEvent('workspace_restored', {
        workspaceId: workspace.id,
        timestamp: Date.now()
      });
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
      console.log('Deleting workspace:', workspaceId);
      await workspaceService.deleteWorkspace(workspaceId);
      setWorkspaces(workspaces.filter(w => w.id !== workspaceId));
      
      if (activeWorkspace?.id === workspaceId) {
        setActiveWorkspace(null);
      }

      // Track deletion
      await analyticsService.trackEvent('workspace_deleted', {
        workspaceId,
        timestamp: Date.now()
      });
    } catch (error) {
      console.error('Error deleting workspace:', error);
      setError('Failed to delete workspace');
    }
  };

  const filteredWorkspaces = searchQuery
    ? workspaces.filter(w => 
        w.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        Object.keys(w.meta?.domains || {}).some(domain => 
          domain.toLowerCase().includes(searchQuery.toLowerCase())
        )
      )
    : workspaces;

  if (loading) {
    return (
      <div className="flex justify-center items-center h-64">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-500"></div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {error && (
        <div className="bg-red-100 border border-red-400 text-red-700 px-4 py-3 rounded relative">
          {error}
          <button
            onClick={() => setError(null)}
            className="absolute top-0 bottom-0 right-0 px-4 py-3"
          >
            <span className="text-2xl">&times;</span>
          </button>
        </div>
      )}

      {/* Workspace Stats */}
      {stats && (
        <div className="grid grid-cols-2 gap-4">
          <div className="bg-blue-50 p-3 rounded-lg">
            <h4 className="text-sm font-medium text-blue-800">Active Tabs</h4>
            <p className="text-2xl font-bold text-blue-900">{stats.totalTabs}</p>
          </div>
          <div className="bg-green-50 p-3 rounded-lg">
            <h4 className="text-sm font-medium text-green-800">Tab Groups</h4>
            <p className="text-2xl font-bold text-green-900">
              {stats.activeGroups?.length || 0}
            </p>
          </div>
        </div>
      )}

      {/* Create New Workspace */}
      <div className="space-y-2">
        <input
          type="text"
          value={newWorkspaceName}
          onChange={(e) => setNewWorkspaceName(e.target.value)}
          placeholder="New workspace name"
          className="w-full p-2 border rounded-lg shadow-sm focus:ring-2 focus:ring-blue-500"
          disabled={creating}
        />
        <button
          onClick={handleCreateWorkspace}
          disabled={creating || !newWorkspaceName.trim()}
          className={`w-full py-2 px-4 rounded-lg text-white font-medium ${
            creating || !newWorkspaceName.trim()
              ? 'bg-gray-400 cursor-not-allowed'
              : 'bg-blue-500 hover:bg-blue-600'
          }`}
        >
          {creating ? 'Creating...' : 'Create Workspace'}
        </button>
      </div>

      {/* Search Workspaces */}
      <div>
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search workspaces..."
          className="w-full p-2 border rounded-lg shadow-sm focus:ring-2 focus:ring-blue-500"
        />
      </div>

      {/* Workspaces List */}
      <div className="space-y-2">
        <h3 className="text-lg font-medium">Your Workspaces</h3>
        
        {filteredWorkspaces.length === 0 ? (
          <p className="text-center text-gray-500 py-4">
            {searchQuery ? 'No workspaces found' : 'No workspaces yet'}
          </p>
        ) : (
          <div className="space-y-2">
            {filteredWorkspaces.map(workspace => (
              <div
                key={workspace.id}
                className={`p-3 rounded-lg border ${
                  activeWorkspace?.id === workspace.id
                    ? 'border-blue-500 bg-blue-50'
                    : 'border-gray-200 hover:border-blue-300'
                }`}
              >
                <div className="flex justify-between items-center">
                  <div>
                    <h4 className="font-medium">{workspace.name}</h4>
                    <p className="text-sm text-gray-500">
                      {workspace.tabs?.length || 0} tabs · 
                      {Object.keys(workspace.meta?.domains || {}).length} domains
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <button
                      onClick={() => handleRestoreWorkspace(workspace)}
                      className="p-2 text-blue-500 hover:text-blue-600"
                    >
                      Restore
                    </button>
                    <button
                      onClick={() => handleDeleteWorkspace(workspace.id)}
                      className="p-2 text-red-500 hover:text-red-600"
                    >
                      Delete
                    </button>
                  </div>
                </div>
                {workspace.meta?.lastUsed && (
                  <p className="text-xs text-gray-400 mt-1">
                    Last used: {new Date(workspace.meta.lastUsed).toLocaleString()}
                  </p>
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
// src/components/FocusMode/WorkspaceManager.jsx

import React, { useState, useEffect } from 'react';
import { workspaceService } from '../../services/workspaceService';
import * as tabUtils from '../../utils/tabUtils';

const WorkspaceManager = ({ activeSession, onWorkspaceChange }) => {
  const [workspaces, setWorkspaces] = useState([]);
  const [activeWorkspace, setActiveWorkspace] = useState(null);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [newWorkspaceName, setNewWorkspaceName] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [stats, setStats] = useState(null);

  useEffect(() => {
    loadWorkspaces();
  }, []);

  useEffect(() => {
    if (activeSession?.workspace) {
      loadActiveWorkspace(activeSession.workspace);
    }
  }, [activeSession]);

  const loadWorkspaces = async () => {
    try {
      const allWorkspaces = await workspaceService.getAllWorkspaces();
      setWorkspaces(allWorkspaces);
      
      const active = await workspaceService.getActiveWorkspace();
      setActiveWorkspace(active);
      
      const tabStats = await tabUtils.getTabStatistics();
      setStats(tabStats);
    } catch (error) {
      console.error('Error loading workspaces:', error);
    } finally {
      setLoading(false);
    }
  };

  const loadActiveWorkspace = async (workspaceId) => {
    try {
      const workspace = await workspaceService.getWorkspace(workspaceId);
      setActiveWorkspace(workspace);
    } catch (error) {
      console.error('Error loading active workspace:', error);
    }
  };

  const handleCreateWorkspace = async () => {
    if (!newWorkspaceName.trim()) return;
    
    setCreating(true);
    try {
      const workspace = await workspaceService.createWorkspace(newWorkspaceName);
      setWorkspaces([...workspaces, workspace]);
      setNewWorkspaceName('');
      setCreating(false);
      onWorkspaceChange?.(workspace);
    } catch (error) {
      console.error('Error creating workspace:', error);
      setCreating(false);
    }
  };

  const handleRestoreWorkspace = async (workspace) => {
    setLoading(true);
    try {
      await workspaceService.restoreWorkspace(workspace.id);
      setActiveWorkspace(workspace);
      onWorkspaceChange?.(workspace);
    } catch (error) {
      console.error('Error restoring workspace:', error);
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
      if (activeWorkspace?.id === workspaceId) {
        setActiveWorkspace(null);
      }
    } catch (error) {
      console.error('Error deleting workspace:', error);
    }
  };

  const filteredWorkspaces = searchQuery
    ? workspaces.filter(w => 
        w.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        Object.keys(w.meta.domains || {}).some(domain => 
          domain.toLowerCase().includes(searchQuery.toLowerCase())
        )
      )
    : workspaces;

  return (
    <div className="space-y-6">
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
          disabled={creating || loading}
        />
        <button
          onClick={handleCreateWorkspace}
          disabled={creating || loading || !newWorkspaceName.trim()}
          className={`w-full py-2 px-4 rounded-lg text-white font-medium ${
            creating || loading || !newWorkspaceName.trim()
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

      {/* Workspace List */}
      <div className="space-y-2">
        <h3 className="text-lg font-medium">Your Workspaces</h3>
        {loading ? (
          <div className="text-center py-4">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-500 mx-auto"></div>
          </div>
        ) : filteredWorkspaces.length === 0 ? (
          <p className="text-gray-500 text-center py-4">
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
                      {Object.keys(workspace.meta.domains || {}).length} domains
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <button
                      onClick={() => handleRestoreWorkspace(workspace)}
                      disabled={loading}
                      className="p-2 text-blue-500 hover:text-blue-600"
                    >
                      Restore
                    </button>
                    <button
                      onClick={() => handleDeleteWorkspace(workspace.id)}
                      disabled={loading}
                      className="p-2 text-red-500 hover:text-red-600"
                    >
                      Delete
                    </button>
                  </div>
                </div>
                {workspace.meta.lastUsed && (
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
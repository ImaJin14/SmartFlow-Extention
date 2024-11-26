// src/components/TabGroup/FocusTabGroup.jsx

import React, { useState, useEffect } from 'react';
import { tabUtils } from '../../utils/tabUtils';
import { focusService } from '../../services/focusService';
import { workspaceService } from '../../services/workspaceService';

const FocusTabGroup = ({ activeSession, onGroupChange }) => {
  const [tabGroups, setTabGroups] = useState([]);
  const [productiveTabs, setProductiveTabs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [grouping, setGrouping] = useState(false);
  const [settings, setSettings] = useState(null);
  const [selectedGroup, setSelectedGroup] = useState(null);
  const [showGroupForm, setShowGroupForm] = useState(false);
  const [newGroupName, setNewGroupName] = useState('');

  useEffect(() => {
    initializeTabGroups();
  }, [activeSession]);

  const initializeTabGroups = async () => {
    setLoading(true);
    try {
      const [settings, tabs] = await Promise.all([
        focusService.getSettings(),
        chrome.tabs.query({ currentWindow: true })
      ]);

      setSettings(settings);

      // Filter productive tabs based on settings
      const productive = await filterProductiveTabs(tabs, settings);
      setProductiveTabs(productive);

      // Get existing groups
      const groups = await chrome.tabGroups.query({ currentWindow: true });
      setTabGroups(groups);

    } catch (error) {
      console.error('Error initializing tab groups:', error);
    } finally {
      setLoading(false);
    }
  };

  const filterProductiveTabs = async (tabs, settings) => {
    return tabs.filter(tab => {
      const domain = new URL(tab.url).hostname;
      return settings.allowedDomains.some(allowed => domain.includes(allowed));
    });
  };

  const handleCreateGroup = async () => {
    if (!newGroupName.trim()) return;

    setGrouping(true);
    try {
      // Get ungrouped productive tabs
      const ungroupedTabs = productiveTabs.filter(tab => !tab.groupId);
      
      if (ungroupedTabs.length > 0) {
        // Create new group
        const groupId = await chrome.tabs.group({
          tabIds: ungroupedTabs.map(tab => tab.id)
        });

        // Update group properties
        await chrome.tabGroups.update(groupId, {
          title: newGroupName,
          color: getRandomColor()
        });

        // Save group to workspace
        if (activeSession?.workspace) {
          await workspaceService.updateWorkspaceGroups(
            activeSession.workspace,
            [...tabGroups, { id: groupId, title: newGroupName }]
          );
        }

        // Refresh groups
        const updatedGroups = await chrome.tabGroups.query({ currentWindow: true });
        setTabGroups(updatedGroups);
        onGroupChange?.(updatedGroups);
      }

      setNewGroupName('');
      setShowGroupForm(false);
    } catch (error) {
      console.error('Error creating tab group:', error);
    } finally {
      setGrouping(false);
    }
  };

  const handleGroupClick = async (group) => {
    setSelectedGroup(group);
    
    // Get tabs in this group
    const tabs = await chrome.tabs.query({ groupId: group.id });
    
    // Highlight the group's tabs
    chrome.tabs.highlight({ tabs: tabs.map(tab => tab.index) });
  };

  const handleRemoveGroup = async (groupId) => {
    try {
      // Ungroup tabs
      const tabs = await chrome.tabs.query({ groupId });
      await chrome.tabs.ungroup(tabs.map(tab => tab.id));

      // Update state
      setTabGroups(groups => groups.filter(g => g.id !== groupId));
      setSelectedGroup(null);

      // Update workspace if active
      if (activeSession?.workspace) {
        await workspaceService.updateWorkspaceGroups(
          activeSession.workspace,
          tabGroups.filter(g => g.id !== groupId)
        );
      }
    } catch (error) {
      console.error('Error removing group:', error);
    }
  };

  const getRandomColor = () => {
    const colors = ['grey', 'blue', 'red', 'yellow', 'green', 'pink', 'purple', 'cyan'];
    return colors[Math.floor(Math.random() * colors.length)];
  };

  return (
    <div className="space-y-4">
      {/* Group Stats */}
      <div className="grid grid-cols-2 gap-4">
        <div className="bg-blue-50 p-3 rounded-lg">
          <h4 className="text-sm font-medium text-blue-800">Productive Tabs</h4>
          <p className="text-2xl font-bold text-blue-900">{productiveTabs.length}</p>
        </div>
        <div className="bg-green-50 p-3 rounded-lg">
          <h4 className="text-sm font-medium text-green-800">Active Groups</h4>
          <p className="text-2xl font-bold text-green-900">{tabGroups.length}</p>
        </div>
      </div>

      {/* Create Group Form */}
      {showGroupForm ? (
        <div className="space-y-2">
          <input
            type="text"
            value={newGroupName}
            onChange={(e) => setNewGroupName(e.target.value)}
            placeholder="Enter group name"
            className="w-full p-2 border rounded-lg shadow-sm focus:ring-2 focus:ring-blue-500"
            disabled={grouping}
          />
          <div className="flex gap-2">
            <button
              onClick={handleCreateGroup}
              disabled={grouping || !newGroupName.trim()}
              className={`flex-1 py-2 px-4 rounded-lg text-white font-medium ${
                grouping || !newGroupName.trim()
                  ? 'bg-gray-400 cursor-not-allowed'
                  : 'bg-blue-500 hover:bg-blue-600'
              }`}
            >
              {grouping ? 'Creating...' : 'Create Group'}
            </button>
            <button
              onClick={() => setShowGroupForm(false)}
              className="py-2 px-4 rounded-lg text-gray-600 hover:bg-gray-100"
            >
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <button
          onClick={() => setShowGroupForm(true)}
          className="w-full py-2 px-4 rounded-lg text-blue-500 border border-blue-500 hover:bg-blue-50"
        >
          Create New Group
        </button>
      )}

      {/* Groups List */}
      <div className="space-y-2">
        <h3 className="text-lg font-medium">Tab Groups</h3>
        {loading ? (
          <div className="text-center py-4">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-500 mx-auto"></div>
          </div>
        ) : tabGroups.length === 0 ? (
          <p className="text-center text-gray-500 py-4">
            No tab groups created yet
          </p>
        ) : (
          <div className="space-y-2">
            {tabGroups.map(group => (
              <div
                key={group.id}
                className={`p-3 rounded-lg border cursor-pointer transition-colors ${
                  selectedGroup?.id === group.id
                    ? 'border-blue-500 bg-blue-50'
                    : 'border-gray-200 hover:border-blue-300'
                }`}
                onClick={() => handleGroupClick(group)}
              >
                <div className="flex justify-between items-center">
                  <div className="flex items-center space-x-2">
                    <div
                      className="w-3 h-3 rounded-full"
                      style={{ backgroundColor: group.color }}
                    ></div>
                    <span className="font-medium">{group.title}</span>
                  </div>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      handleRemoveGroup(group.id);
                    }}
                    className="text-red-500 hover:text-red-600"
                  >
                    Remove
                  </button>
                </div>
                {selectedGroup?.id === group.id && (
                  <div className="mt-2 space-y-1">
                    {/* Group actions */}
                    <div className="flex gap-2">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          chrome.tabGroups.update(group.id, { collapsed: true });
                        }}
                        className="text-sm text-gray-600 hover:text-gray-800"
                      >
                        Collapse
                      </button>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          chrome.tabGroups.update(group.id, { collapsed: false });
                        }}
                        className="text-sm text-gray-600 hover:text-gray-800"
                      >
                        Expand
                      </button>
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

export default FocusTabGroup;
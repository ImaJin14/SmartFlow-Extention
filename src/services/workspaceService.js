// src/services/workspaceService.js

import { getStorage, setStorage } from '../utils/storageUtils';
import { analyticsService } from './analyticsService';

class WorkspaceService {
  constructor() {
    this.STORAGE_KEYS = {
      WORKSPACES: 'workspaces',
      ACTIVE_WORKSPACE: 'activeWorkspace'
    };
  }

  async createWorkspace(name, type = 'focus') {
    try {
      const workspace = {
        id: `workspace_${Date.now()}`,
        name,
        type,
        createdAt: Date.now(),
        updatedAt: Date.now(),
        tabs: [],
        groups: [],
        settings: {},
        meta: {
          totalSessions: 0,
          lastUsed: null,
          productivityScore: 0
        }
      };

      const workspaces = await this.getAllWorkspaces();
      workspaces.push(workspace);
      await setStorage(this.STORAGE_KEYS.WORKSPACES, workspaces);

      await analyticsService.trackEvent('workspace_created', {
        workspaceId: workspace.id,
        type,
        timestamp: Date.now()
      });

      return workspace;
    } catch (error) {
      console.error('Error creating workspace:', error);
      throw error;
    }
  }

  async captureCurrentWorkspace() {
    try {
      // Get all current tabs and their groups
      const tabs = await chrome.tabs.query({}) || [];
      const groups = await chrome.tabGroups.query({}) || [];
      
      // Create workspace snapshot
      const workspace = {
        id: `workspace_${Date.now()}`,
        name: `Focus Session ${new Date().toLocaleString()}`,
        type: 'focus',
        createdAt: Date.now(),
        updatedAt: Date.now(),
        tabs: tabs.map(tab => ({
          id: tab.id,
          url: tab.url,
          title: tab.title,
          groupId: tab.groupId,
          pinned: tab.pinned,
          active: tab.active
        })),
        groups: groups.map(group => ({
          id: group.id,
          name: group.title || '',
          color: group.color || 'grey',
          collapsed: group.collapsed || false
        })),
        settings: await this.getWorkspaceSettings(),
        meta: {
          totalTabs: tabs.length,
          totalGroups: groups.length,
          domains: this.extractDomains(tabs)
        }
      };

      // Save workspace
      const workspaces = await this.getAllWorkspaces();
      workspaces.push(workspace);
      await setStorage(this.STORAGE_KEYS.WORKSPACES, workspaces);

      await analyticsService.trackEvent('workspace_captured', {
        workspaceId: workspace.id,
        tabCount: tabs.length,
        groupCount: groups.length,
        timestamp: Date.now()
      });

      return workspace;
    } catch (error) {
      console.error('Error capturing workspace:', error);
      throw error;
    }
  }

  async restoreWorkspace(workspaceId) {
    try {
      const workspace = await this.getWorkspace(workspaceId);
      if (!workspace || !workspace.tabs) {
        console.warn('Invalid workspace or no tabs to restore');
        return null;
      }

      // Close all current tabs except the current one
      const currentTabs = await chrome.tabs.query({}) || [];
      const currentTabIds = currentTabs.map(tab => tab.id);
      if (currentTabIds.length > 0) {
        await chrome.tabs.remove(currentTabIds);
      }

      // Map to store old tab IDs to new ones
      const tabIdMap = new Map();

      // First create all tabs
      for (const tab of workspace.tabs) {
        try {
          const newTab = await chrome.tabs.create({
            url: tab.url,
            pinned: tab.pinned,
            active: tab.active
          });
          tabIdMap.set(tab.id, newTab.id);
        } catch (error) {
          console.warn('Error creating tab:', error);
        }
      }

      // Then recreate groups if they exist
      if (workspace.groups && workspace.groups.length > 0) {
        for (const group of workspace.groups) {
          try {
            const groupTabs = workspace.tabs
              .filter(tab => tab.groupId === group.id)
              .map(tab => tabIdMap.get(tab.id))
              .filter(id => id !== undefined);

            if (groupTabs.length > 0) {
              const newGroupId = await chrome.tabs.group({ tabIds: groupTabs });
              await chrome.tabGroups.update(newGroupId, {
                title: group.name,
                color: group.color,
                collapsed: group.collapsed
              });
            }
          } catch (error) {
            console.warn('Error creating group:', error);
          }
        }
      }

      // Update workspace metadata
      workspace.meta = workspace.meta || {};
      workspace.meta.lastUsed = Date.now();
      workspace.meta.totalSessions = (workspace.meta.totalSessions || 0) + 1;
      await this.updateWorkspace(workspace);

      await analyticsService.trackEvent('workspace_restored', {
        workspaceId,
        timestamp: Date.now()
      });

      return workspace;
    } catch (error) {
      console.error('Error restoring workspace:', error);
      throw error;
    }
  }

  async getWorkspace(workspaceId) {
    try {
      const workspaces = await this.getAllWorkspaces();
      return workspaces.find(w => w.id === workspaceId) || null;
    } catch (error) {
      console.error('Error getting workspace:', error);
      return null;
    }
  }

  async getAllWorkspaces() {
    try {
      return await getStorage(this.STORAGE_KEYS.WORKSPACES) || [];
    } catch (error) {
      console.error('Error getting all workspaces:', error);
      return [];
    }
  }

  async updateWorkspace(workspace) {
    try {
      const workspaces = await this.getAllWorkspaces();
      const index = workspaces.findIndex(w => w.id === workspace.id);
      
      if (index !== -1) {
        workspaces[index] = {
          ...workspace,
          updatedAt: Date.now()
        };
        await setStorage(this.STORAGE_KEYS.WORKSPACES, workspaces);
        
        await analyticsService.trackEvent('workspace_updated', {
          workspaceId: workspace.id,
          timestamp: Date.now()
        });

        return workspaces[index];
      }
      
      return null;
    } catch (error) {
      console.error('Error updating workspace:', error);
      throw error;
    }
  }

  async deleteWorkspace(workspaceId) {
    try {
      const workspaces = await this.getAllWorkspaces();
      const filtered = workspaces.filter(w => w.id !== workspaceId);
      await setStorage(this.STORAGE_KEYS.WORKSPACES, filtered);

      await analyticsService.trackEvent('workspace_deleted', {
        workspaceId,
        timestamp: Date.now()
      });
    } catch (error) {
      console.error('Error deleting workspace:', error);
      throw error;
    }
  }

  async setActiveWorkspace(workspaceId) {
    try {
      await setStorage(this.STORAGE_KEYS.ACTIVE_WORKSPACE, workspaceId);
      
      await analyticsService.trackEvent('workspace_activated', {
        workspaceId,
        timestamp: Date.now()
      });
    } catch (error) {
      console.error('Error setting active workspace:', error);
      throw error;
    }
  }

  async getActiveWorkspace() {
    try {
      const workspaceId = await getStorage(this.STORAGE_KEYS.ACTIVE_WORKSPACE);
      if (!workspaceId) return null;
      return await this.getWorkspace(workspaceId);
    } catch (error) {
      console.error('Error getting active workspace:', error);
      return null;
    }
  }

  async getWorkspaceSettings() {
    try {
      const settings = await getStorage('settings');
      return {
        tabGroups: settings?.tabGroups || {},
        focusMode: settings?.focusModeSettings || {},
        theme: settings?.theme || 'default'
      };
    } catch (error) {
      console.error('Error getting workspace settings:', error);
      return {
        tabGroups: {},
        focusMode: {},
        theme: 'default'
      };
    }
  }

  extractDomains(tabs) {
    const domains = new Map();
    
    if (!tabs) return {};
    
    tabs.forEach(tab => {
      try {
        const url = new URL(tab.url);
        const domain = url.hostname;
        domains.set(domain, (domains.get(domain) || 0) + 1);
      } catch (error) {
        console.warn('Error parsing URL:', tab.url);
      }
    });

    return Object.fromEntries(domains);
  }

  async analyzeWorkspaceProductivity(workspace) {
    if (!workspace || !workspace.tabs) return 0;

    const productivePatterns = [
      'github.com',
      'docs.google.com',
      'linear.app',
      'notion.so',
      'slack.com'
    ];

    let productivityScore = 0;
    let totalUrls = 0;

    workspace.tabs.forEach(tab => {
      try {
        const domain = new URL(tab.url).hostname;
        if (productivePatterns.some(pattern => domain.includes(pattern))) {
          productivityScore++;
        }
        totalUrls++;
      } catch (error) {
        console.warn('Error analyzing URL:', tab.url);
      }
    });

    return totalUrls > 0 ? (productivityScore / totalUrls) * 100 : 0;
  }

  async searchWorkspaces(query) {
    try {
      const workspaces = await this.getAllWorkspaces();
      
      if (!query) return workspaces;

      const searchTerm = query.toLowerCase();
      return workspaces.filter(workspace => 
        workspace.name.toLowerCase().includes(searchTerm) ||
        Object.keys(workspace.meta?.domains || {}).some(domain => 
          domain.toLowerCase().includes(searchTerm)
        )
      );
    } catch (error) {
      console.error('Error searching workspaces:', error);
      return [];
    }
  }
}

export const workspaceService = new WorkspaceService();
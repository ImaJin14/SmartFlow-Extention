// src/services/workspaceService.js

import { getStorage, setStorage } from '../utils/storageUtils';
import { tabUtils } from '../utils/tabUtils';

class WorkspaceService {
  constructor() {
    this.STORAGE_KEYS = {
      WORKSPACES: 'workspaces',
      ACTIVE_WORKSPACE: 'activeWorkspace'
    };
  }

  async createWorkspace(name, type = 'focus') {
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

    return workspace;
  }

  async captureCurrentWorkspace() {
    // Get all current tabs and their groups
    const tabs = await chrome.tabs.query({});
    const groups = await chrome.tabGroups.query({});
    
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
        name: group.title,
        color: group.color,
        collapsed: group.collapsed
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

    return workspace;
  }

  async restoreWorkspace(workspaceId) {
    const workspace = await this.getWorkspace(workspaceId);
    if (!workspace) return null;

    // Close all current tabs
    const currentTabs = await chrome.tabs.query({});
    await chrome.tabs.remove(currentTabs.map(tab => tab.id));

    // Restore tabs and groups
    const tabIdMap = new Map(); // Map old tab IDs to new ones

    // First, create all tabs
    for (const tab of workspace.tabs) {
      const newTab = await chrome.tabs.create({
        url: tab.url,
        pinned: tab.pinned,
        active: tab.active
      });
      tabIdMap.set(tab.id, newTab.id);
    }

    // Then, recreate groups
    for (const group of workspace.groups) {
      const groupTabs = workspace.tabs
        .filter(tab => tab.groupId === group.id)
        .map(tab => tabIdMap.get(tab.id));

      if (groupTabs.length > 0) {
        const newGroupId = await chrome.tabs.group({ tabIds: groupTabs });
        await chrome.tabGroups.update(newGroupId, {
          title: group.name,
          color: group.color,
          collapsed: group.collapsed
        });
      }
    }

    // Update workspace metadata
    workspace.meta.lastUsed = Date.now();
    workspace.meta.totalSessions++;
    await this.updateWorkspace(workspace);

    return workspace;
  }

  async getWorkspace(workspaceId) {
    const workspaces = await this.getAllWorkspaces();
    return workspaces.find(w => w.id === workspaceId);
  }

  async getAllWorkspaces() {
    return await getStorage(this.STORAGE_KEYS.WORKSPACES) || [];
  }

  async updateWorkspace(workspace) {
    const workspaces = await this.getAllWorkspaces();
    const index = workspaces.findIndex(w => w.id === workspace.id);
    
    if (index !== -1) {
      workspaces[index] = {
        ...workspace,
        updatedAt: Date.now()
      };
      await setStorage(this.STORAGE_KEYS.WORKSPACES, workspaces);
      return workspaces[index];
    }
    
    return null;
  }

  async deleteWorkspace(workspaceId) {
    const workspaces = await this.getAllWorkspaces();
    const filtered = workspaces.filter(w => w.id !== workspaceId);
    await setStorage(this.STORAGE_KEYS.WORKSPACES, filtered);
  }

  async setActiveWorkspace(workspaceId) {
    await setStorage(this.STORAGE_KEYS.ACTIVE_WORKSPACE, workspaceId);
  }

  async getActiveWorkspace() {
    const workspaceId = await getStorage(this.STORAGE_KEYS.ACTIVE_WORKSPACE);
    if (!workspaceId) return null;
    return await this.getWorkspace(workspaceId);
  }

  async getWorkspaceSettings() {
    const settings = await getStorage('settings');
    return {
      tabGroups: settings?.tabGroups || {},
      focusMode: settings?.focusModeSettings || {},
      theme: settings?.theme || 'default'
    };
  }

  extractDomains(tabs) {
    const domains = new Map();
    
    tabs.forEach(tab => {
      try {
        const domain = new URL(tab.url).hostname;
        domains.set(domain, (domains.get(domain) || 0) + 1);
      } catch (error) {
        console.error('Error parsing URL:', tab.url);
      }
    });

    return Object.fromEntries(domains);
  }

  async analyzeWorkspaceProductivity(workspace) {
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
        console.error('Error analyzing URL:', tab.url);
      }
    });

    return totalUrls > 0 ? (productivityScore / totalUrls) * 100 : 0;
  }

  async searchWorkspaces(query) {
    const workspaces = await this.getAllWorkspaces();
    
    return workspaces.filter(workspace => 
      workspace.name.toLowerCase().includes(query.toLowerCase()) ||
      Object.values(workspace.meta.domains).some(domain => 
        domain.toLowerCase().includes(query.toLowerCase())
      )
    );
  }
}

export const workspaceService = new WorkspaceService();
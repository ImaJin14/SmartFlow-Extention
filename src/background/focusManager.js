// src/background/focusManager.js

import { focusService } from '../services/focusService';
import { analyticsService } from '../services/analyticsService';
import { workspaceService } from '../services/workspaceService';

class FocusManager {
  constructor() {
    this.activeSession = null;
    this.timer = null;
    this.lastCheck = Date.now();
    this.CHECK_INTERVAL = 1000; // 1 second
    this.NOTIFICATION_TYPES = {
      BREAK: 'break',
      WARNING: 'warning',
      COMPLETION: 'completion'
    };
  }

  async initialize() {
    // Check for existing session
    const session = await focusService.getCurrentSession();
    if (session) {
      this.activeSession = session;
      this.startMonitoring();
    }

    // Set up event listeners
    this.setupEventListeners();
  }

  setupEventListeners() {
    // Tab event listeners
    chrome.tabs.onCreated.addListener(this.handleNewTab.bind(this));
    chrome.tabs.onUpdated.addListener(this.handleTabUpdate.bind(this));
    chrome.tabs.onRemoved.addListener(this.handleTabRemove.bind(this));

    // Window event listeners
    chrome.windows.onFocusChanged.addListener(this.handleWindowFocus.bind(this));

    // Idle state listener
    chrome.idle.onStateChanged.addListener(this.handleIdleState.bind(this));
  }

  async startSession(duration) {
    try {
      // Create new session
      const session = await focusService.startSession(duration);
      this.activeSession = session;

      // Start monitoring
      this.startMonitoring();

      // Track analytics
      await analyticsService.trackSessionStart(session);

      // Create workspace snapshot
      const workspace = await workspaceService.captureCurrentWorkspace();
      this.activeSession.workspace = workspace.id;

      return session;
    } catch (error) {
      console.error('Error starting focus session:', error);
      throw error;
    }
  }

  async endSession(completed = true) {
    try {
      if (!this.activeSession) return;

      // Stop monitoring
      this.stopMonitoring();

      // End session and get stats
      const sessionStats = await focusService.endSession(completed);

      // Track analytics
      await analyticsService.trackSessionEnd(sessionStats);

      // Clear active session
      this.activeSession = null;

      return sessionStats;
    } catch (error) {
      console.error('Error ending focus session:', error);
      throw error;
    }
  }

  startMonitoring() {
    if (this.timer) return;

    this.timer = setInterval(() => {
      this.checkFocusState();
    }, this.CHECK_INTERVAL);
  }

  stopMonitoring() {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  async checkFocusState() {
    if (!this.activeSession) return;

    const now = Date.now();
    const sessionDuration = now - this.activeSession.startTime;
    const settings = await focusService.getSettings();

    // Check for session completion
    if (sessionDuration >= this.activeSession.duration * 60 * 1000) {
      await this.handleSessionComplete();
      return;
    }

    // Check for break time
    if (settings.breakReminders) {
      const timeSinceLastBreak = now - (this.activeSession.lastBreak || 0);
      if (timeSinceLastBreak >= settings.breakDuration * 60 * 1000) {
        await this.handleBreakTime();
      }
    }

    // Check tabs
    await this.checkTabs();
  }

  async handleSessionComplete() {
    await this.showNotification(
      this.NOTIFICATION_TYPES.COMPLETION,
      'Focus Session Complete',
      'Great job! You\'ve completed your focus session.'
    );

    await this.endSession(true);
  }

  async handleBreakTime() {
    if (!this.activeSession) return;

    await this.showNotification(
      this.NOTIFICATION_TYPES.BREAK,
      'Time for a Break',
      'Take a short break to stay productive!'
    );

    this.activeSession.lastBreak = Date.now();
    await focusService.updateSession(this.activeSession);
  }

  async handleNewTab(tab) {
    if (!this.activeSession) return;

    const settings = await focusService.getSettings();
    if (!this.isProductiveTab(tab) && settings.autoCloseDistracting) {
      await this.handleDistractingTab(tab);
    }
  }

  async handleTabUpdate(tabId, changeInfo, tab) {
    if (!this.activeSession || !changeInfo.url) return;

    const settings = await focusService.getSettings();
    if (!this.isProductiveTab(tab) && settings.autoCloseDistracting) {
      await this.handleDistractingTab(tab);
    }
  }

  async handleTabRemove(tabId) {
    if (!this.activeSession) return;

    // Update workspace if needed
    if (this.activeSession.workspace) {
      await workspaceService.updateWorkspaceTabState(
        this.activeSession.workspace,
        tabId,
        'removed'
      );
    }
  }

  async handleWindowFocus(windowId) {
    if (!this.activeSession || windowId === chrome.windows.WINDOW_ID_NONE) return;

    // Check for distracting tabs in the focused window
    const tabs = await chrome.tabs.query({ windowId });
    const settings = await focusService.getSettings();

    if (settings.autoCloseDistracting) {
      for (const tab of tabs) {
        if (!this.isProductiveTab(tab)) {
          await this.handleDistractingTab(tab);
        }
      }
    }
  }

  async handleIdleState(state) {
    if (!this.activeSession) return;

    if (state === 'idle' || state === 'locked') {
      await focusService.pauseSession();
    } else if (state === 'active') {
      await focusService.resumeSession();
    }
  }

  async handleDistractingTab(tab) {
    await this.showNotification(
      this.NOTIFICATION_TYPES.WARNING,
      'Distracting Tab Detected',
      'This tab will be closed to maintain focus.'
    );

    // Record interruption
    await focusService.recordInterruption('distracting_tab', {
      url: tab.url,
      title: tab.title,
      timestamp: Date.now()
    });

    // Close the tab
    await chrome.tabs.remove(tab.id);
  }

  isProductiveTab(tab) {
    if (!this.activeSession?.settings?.allowedDomains) return true;

    try {
      const url = new URL(tab.url);
      return this.activeSession.settings.allowedDomains.some(
        domain => url.hostname.includes(domain)
      );
    } catch (error) {
      console.error('Error checking tab productivity:', error);
      return true; // Allow on error
    }
  }

  async showNotification(type, title, message) {
    await chrome.notifications.create(`focus_${type}_${Date.now()}`, {
      type: 'basic',
      iconUrl: '/assets/images/focus/focus_icon.svg',
      title,
      message,
      priority: 2,
      requireInteraction: type === this.NOTIFICATION_TYPES.BREAK
    });
  }

  async getSessionStatus() {
    if (!this.activeSession) return null;

    const now = Date.now();
    const elapsed = now - this.activeSession.startTime;
    const remaining = (this.activeSession.duration * 60 * 1000) - elapsed;

    return {
      active: true,
      elapsed,
      remaining,
      paused: this.activeSession.paused,
      breaks: this.activeSession.breaks,
      interruptions: this.activeSession.interruptions,
      progress: this.activeSession.progress
    };
  }
}

export const focusManager = new FocusManager();
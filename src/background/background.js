// src/background/background.js

import { focusManager } from './focusManager';
import { analyticsService } from '../services/analyticsService';
import { focusService } from '../services/focusService';
import { workspaceService } from '../services/workspaceService';

class BackgroundManager {
  constructor() {
    this.CHECK_INTERVAL = 1000; // 1 second
    this.IDLE_THRESHOLD = 5 * 60; // 5 minutes
    this.checkInterval = null;
    this.initialized = false;
    this.settings = null;
    
    this.NOTIFICATION_TYPES = {
      FOCUS: 'focus_notification',
      BREAK: 'break_notification',
      FLOW: 'flow_notification',
      WORKSPACE: 'workspace_notification'
    };
  }

  async initialize() {
    if (this.initialized) return;

    try {
      // Initialize focus manager
      await focusManager.initialize();

      // Load settings
      this.settings = await focusService.getSettings();

      // Set up event listeners
      this.setupEventListeners();

      // Start periodic checks
      this.startPeriodicChecks();

      this.initialized = true;
      console.log('Background manager initialized');
    } catch (error) {
      console.error('Error initializing background manager:', error);
    }
  }

  setupEventListeners() {
    // Chrome runtime messages
    chrome.runtime.onMessage.addListener(this.handleMessage.bind(this));

    // Tab events
    chrome.tabs.onCreated.addListener(this.handleNewTab.bind(this));
    chrome.tabs.onUpdated.addListener(this.handleTabUpdate.bind(this));
    chrome.tabs.onRemoved.addListener(this.handleTabRemove.bind(this));
    chrome.tabs.onActivated.addListener(this.handleTabActivate.bind(this));

    // Window events
    chrome.windows.onFocusChanged.addListener(this.handleWindowFocus.bind(this));

    // Idle state
    chrome.idle.onStateChanged.addListener(this.handleIdleState.bind(this));

    // Alarms
    chrome.alarms.onAlarm.addListener(this.handleAlarm.bind(this));

    // Notifications
    chrome.notifications.onButtonClicked.addListener(this.handleNotificationAction.bind(this));
  }

  startPeriodicChecks() {
    if (this.checkInterval) return;

    this.checkInterval = setInterval(async () => {
      await this.periodicCheck();
    }, this.CHECK_INTERVAL);
  }

  async periodicCheck() {
    try {
      // Check focus state
      await focusManager.checkFocusState();
      
      // Check activity and update analytics
      const stats = await this.getTabStatistics();
      if (stats) {
        await analyticsService.trackEvent('tab_stats', {
          stats,
          timestamp: Date.now()
        });
      }
    } catch (error) {
      console.error('Error in periodic check:', error);
    }
  }

  async handleMessage(message, sender, sendResponse) {
    try {
      if (!message || !message.type) {
        console.warn('Invalid message received');
        return;
      }

      let response = { success: false };

      switch (message.type) {
        case 'START_FOCUS_SESSION':
          response = await this.startFocusSession(message.data);
          break;

        case 'END_FOCUS_SESSION':
          response = await this.endFocusSession(message.data);
          break;

        case 'UPDATE_SETTINGS':
          response = await this.updateSettings(message.data);
          break;

        case 'GET_STATISTICS':
          response = await this.getStatistics(message.data);
          break;

        case 'WORKSPACE_ACTION':
          response = await this.handleWorkspaceAction(message.data);
          break;

        default:
          console.warn('Unknown message type:', message.type);
      }

      sendResponse(response);
    } catch (error) {
      console.error('Error handling message:', error);
      sendResponse({ success: false, error: error.message });
    }
    return true; // Keep message channel open for async response
  }

  async startFocusSession(data) {
    try {
      const session = await focusManager.startSession(data);
      
      // Create workspace snapshot
      const workspace = await workspaceService.captureCurrentWorkspace();
      
      // Track analytics
      await analyticsService.trackEvent('focus_session_started', {
        duration: data.duration,
        workspace: workspace?.id,
        timestamp: Date.now()
      });

      return { success: true, session };
    } catch (error) {
      console.error('Error starting focus session:', error);
      throw error;
    }
  }

  async endFocusSession(data) {
    try {
      const stats = await focusManager.endSession(data);
      
      // Track analytics
      await analyticsService.trackEvent('focus_session_ended', {
        stats,
        timestamp: Date.now()
      });

      return { success: true, stats };
    } catch (error) {
      console.error('Error ending focus session:', error);
      throw error;
    }
  }

  async handleNewTab(tab) {
    try {
      const session = await focusService.getCurrentSession();
      if (!session?.active) return;

      const isProductive = await focusService.isProductiveTab(tab);
      if (!isProductive && this.settings?.focusModeSettings?.autoCloseDistracting) {
        await this.handleDistractingTab(tab);
      }

      await analyticsService.trackEvent('tab_created', {
        url: tab.url,
        isProductive,
        timestamp: Date.now()
      });
    } catch (error) {
      console.error('Error handling new tab:', error);
    }
  }

  async handleTabUpdate(tabId, changeInfo, tab) {
    try {
      if (!changeInfo.url) return;

      const session = await focusService.getCurrentSession();
      if (!session?.active) return;

      const isProductive = await focusService.isProductiveTab(tab);
      if (!isProductive && this.settings?.focusModeSettings?.autoCloseDistracting) {
        await this.handleDistractingTab(tab);
      }
    } catch (error) {
      console.error('Error handling tab update:', error);
    }
  }

  async handleTabActivate({ tabId }) {
    try {
      const tab = await chrome.tabs.get(tabId);
      const session = await focusService.getCurrentSession();
      
      if (!session?.active) return;

      const isProductive = await focusService.isProductiveTab(tab);
      await analyticsService.trackEvent('tab_activated', {
        url: tab.url,
        isProductive,
        timestamp: Date.now()
      });
    } catch (error) {
      console.error('Error handling tab activation:', error);
    }
  }

  async handleTabRemove(tabId) {
    try {
      await analyticsService.trackEvent('tab_removed', {
        tabId,
        timestamp: Date.now()
      });
    } catch (error) {
      console.error('Error handling tab removal:', error);
    }
  }

  async handleWindowFocus(windowId) {
    try {
      if (windowId === chrome.windows.WINDOW_ID_NONE) return;

      const session = await focusService.getCurrentSession();
      if (!session?.active) return;

      const tabs = await chrome.tabs.query({ windowId });
      await analyticsService.trackEvent('window_focused', {
        windowId,
        tabCount: tabs.length,
        timestamp: Date.now()
      });
    } catch (error) {
      console.error('Error handling window focus:', error);
    }
  }

  async handleIdleState(state) {
    try {
      const session = await focusService.getCurrentSession();
      if (!session?.active) return;

      switch (state) {
        case 'active':
          await this.handleUserActive();
          break;
        case 'idle':
          await this.handleUserIdle();
          break;
        case 'locked':
          await this.handleSystemLocked();
          break;
      }
    } catch (error) {
      console.error('Error handling idle state:', error);
    }
  }

  async handleAlarm({ name }) {
    try {
      switch (name) {
        case 'breakReminder':
          await this.handleBreakReminder();
          break;
        case 'sessionEnd':
          await this.handleSessionEnd();
          break;
      }
    } catch (error) {
      console.error('Error handling alarm:', error);
    }
  }

  async handleNotificationAction(notificationId, buttonIndex) {
    try {
      const [type] = notificationId.split('_');

      switch (type) {
        case this.NOTIFICATION_TYPES.BREAK:
          await this.handleBreakAction(buttonIndex);
          break;
        case this.NOTIFICATION_TYPES.FOCUS:
          await this.handleFocusAction(buttonIndex);
          break;
        case this.NOTIFICATION_TYPES.FLOW:
          await this.handleFlowAction(buttonIndex);
          break;
      }
    } catch (error) {
      console.error('Error handling notification action:', error);
    }
  }

  async handleDistractingTab(tab) {
    try {
      // Show warning notification
      chrome.notifications.create(`${this.NOTIFICATION_TYPES.FOCUS}_warning`, {
        type: 'basic',
        iconUrl: '/assets/images/focus/focus_icon.svg',
        title: 'Distracting Tab Detected',
        message: 'This tab will be closed to maintain focus.',
        buttons: [
          { title: 'Keep Tab' },
          { title: 'Close Tab' }
        ]
      });

      await analyticsService.trackEvent('distracting_tab_detected', {
        url: tab.url,
        timestamp: Date.now()
      });
    } catch (error) {
      console.error('Error handling distracting tab:', error);
    }
  }

  async handleUserIdle() {
    try {
      await focusService.pauseSession();
      await analyticsService.trackEvent('session_auto_paused', {
        reason: 'idle',
        timestamp: Date.now()
      });
    } catch (error) {
      console.error('Error handling user idle:', error);
    }
  }

  async handleSystemLocked() {
    try {
      await focusService.pauseSession();
      await analyticsService.trackEvent('session_auto_paused', {
        reason: 'system_locked',
        timestamp: Date.now()
      });
    } catch (error) {
      console.error('Error handling system locked:', error);
    }
  }

  async handleUserActive() {
    try {
      const session = await focusService.getCurrentSession();
      if (session?.paused) {
        await focusService.resumeSession();
        await analyticsService.trackEvent('session_resumed', {
          timestamp: Date.now()
        });
      }
    } catch (error) {
      console.error('Error handling user active:', error);
    }
  }

  async updateSettings(newSettings) {
    try {
      this.settings = newSettings;
      await focusService.updateSettings(newSettings);
      return { success: true };
    } catch (error) {
      console.error('Error updating settings:', error);
      throw error;
    }
  }

  async getTabStatistics() {
    try {
      const tabs = await chrome.tabs.query({});
      return {
        totalTabs: tabs.length,
        urls: tabs.map(tab => tab.url),
        timestamp: Date.now()
      };
    } catch (error) {
      console.error('Error getting tab statistics:', error);
      return null;
    }
  }

  cleanup() {
    if (this.checkInterval) {
      clearInterval(this.checkInterval);
      this.checkInterval = null;
    }

    chrome.alarms.clearAll();
    this.initialized = false;
  }
}

// Create and initialize background manager
const backgroundManager = new BackgroundManager();
backgroundManager.initialize();

export default backgroundManager;
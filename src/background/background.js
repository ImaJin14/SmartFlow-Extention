// src/background/background.js

import { focusManager } from './focusManager';
import { contextDetector } from './contextDetector';
import { activityMonitor } from './activityMonitor';
import { focusService } from '../services/focusService';
import { analyticsService } from '../services/analyticsService';
import { workspaceService } from '../services/workspaceService';
import * as tabUtils from '../utils/tabUtils';

// Constants
const CHECK_INTERVAL = 1000; // 1 second
const IDLE_THRESHOLD = 5 * 60; // 5 minutes
const NOTIFICATION_TYPES = {
  FOCUS: 'focus_notification',
  BREAK: 'break_notification',
  FLOW: 'flow_notification',
  WORKSPACE: 'workspace_notification'
};

class BackgroundManager {
  constructor() {
    this.checkInterval = null;
    this.initialized = false;
    this.settings = null;
  }

  async initialize() {
    if (this.initialized) return;

    try {
      // Initialize services
      await Promise.all([
        focusManager.initialize(),
        contextDetector.initialize(),
        activityMonitor.initialize()
      ]);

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
    }, CHECK_INTERVAL);
  }

  async periodicCheck() {
    try {
      // Check focus state
      const focusState = await focusManager.checkFocusState();
      
      // Update context
      await contextDetector.analyzeWorkContext();
      
      // Check activity
      await activityMonitor.checkActivity();

      // Update tab statistics
      const stats = await getTabStatistics();
      await analyticsService.trackMetrics({
        type: 'tab_stats',
        data: stats,
        timestamp: Date.now()
      });

    } catch (error) {
      console.error('Error in periodic check:', error);
    }
  }

  async handleMessage(message, sender, sendResponse) {
    try {
      switch (message.type) {
        case 'START_FOCUS_SESSION':
          await this.startFocusSession(message.data);
          break;

        case 'END_FOCUS_SESSION':
          await this.endFocusSession(message.data);
          break;

        case 'UPDATE_SETTINGS':
          await this.updateSettings(message.data);
          break;

        case 'GET_STATISTICS':
          const stats = await this.getStatistics(message.data);
          sendResponse({ success: true, data: stats });
          break;

        case 'WORKSPACE_ACTION':
          await this.handleWorkspaceAction(message.data);
          break;

        default:
          console.warn('Unknown message type:', message.type);
      }
    } catch (error) {
      console.error('Error handling message:', error);
      sendResponse({ success: false, error: error.message });
    }
    return true; // Keep message channel open for async response
  }

  async startFocusSession(data) {
    try {
      await focusManager.startSession(data);
      
      // Create workspace snapshot
      const workspace = await workspaceService.captureCurrentWorkspace();
      
      // Update analytics
      await analyticsService.trackEvent('focus_session_started', {
        duration: data.duration,
        workspace: workspace.id,
        timestamp: Date.now()
      });

      // Set up alarms for breaks
      if (this.settings.breakReminders) {
        this.scheduleBreakReminders(data.duration);
      }

    } catch (error) {
      console.error('Error starting focus session:', error);
      throw error;
    }
  }

  async endFocusSession(data) {
    try {
      const stats = await focusManager.endSession(data);
      
      // Clear any existing alarms
      chrome.alarms.clearAll();

      // Update analytics
      await analyticsService.trackEvent('focus_session_ended', {
        stats,
        timestamp: Date.now()
      });

      return stats;
    } catch (error) {
      console.error('Error ending focus session:', error);
      throw error;
    }
  }

  async handleNewTab(tab) {
    try {
      const session = await focusService.getCurrentSession();
      if (session?.active) {
        const isProductiveTab = await focusService.isProductiveTab(tab);
        if (!isProductiveTab && this.settings.autoCloseDistracting) {
          await this.handleDistractingTab(tab);
        }
      }

      await tabUtils.updateTabAccessTime(tab.id);
    } catch (error) {
      console.error('Error handling new tab:', error);
    }
  }

  async handleTabUpdate(tabId, changeInfo, tab) {
    if (changeInfo.status === 'complete') {
      try {
        await this.checkTabProductivity(tab);
        await tabUtils.updateTabAccessTime(tabId);
      } catch (error) {
        console.error('Error handling tab update:', error);
      }
    }
  }

  async handleTabRemove(tabId) {
    try {
      await analyticsService.trackEvent('tab_closed', {
        tabId,
        timestamp: Date.now()
      });
    } catch (error) {
      console.error('Error handling tab remove:', error);
    }
  }

  async handleTabActivate({ tabId }) {
    try {
      await tabUtils.updateTabAccessTime(tabId);
      await contextDetector.handleTabActivated(tabId);
    } catch (error) {
      console.error('Error handling tab activate:', error);
    }
  }

  async handleWindowFocus(windowId) {
    if (windowId === chrome.windows.WINDOW_ID_NONE) return;

    try {
      await activityMonitor.handleWindowFocus(windowId);
    } catch (error) {
      console.error('Error handling window focus:', error);
    }
  }

  async handleIdleState(state) {
    try {
      switch (state) {
        case 'active':
          await activityMonitor.handleActiveState();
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

        case 'contextCheck':
          await contextDetector.analyzeWorkContext();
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
        case NOTIFICATION_TYPES.BREAK:
          await this.handleBreakAction(buttonIndex);
          break;

        case NOTIFICATION_TYPES.FOCUS:
          await this.handleFocusAction(buttonIndex);
          break;

        case NOTIFICATION_TYPES.FLOW:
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
      chrome.notifications.create(`${NOTIFICATION_TYPES.FOCUS}_warning`, {
        type: 'basic',
        iconUrl: '/assets/images/focus_icon.svg',
        title: 'Distracting Tab Detected',
        message: 'This tab will be closed to maintain focus.',
        buttons: [
          { title: 'Keep Tab' },
          { title: 'Close Tab' }
        ]
      });

      // Track event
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
      const session = await focusService.getCurrentSession();
      if (session?.active) {
        await focusService.pauseSession();
        
        // Track event
        await analyticsService.trackEvent('session_auto_paused', {
          reason: 'idle',
          timestamp: Date.now()
        });
      }
    } catch (error) {
      console.error('Error handling user idle:', error);
    }
  }

  async handleSystemLocked() {
    try {
      const session = await focusService.getCurrentSession();
      if (session?.active) {
        await focusService.pauseSession();
        
        // Track event
        await analyticsService.trackEvent('session_auto_paused', {
          reason: 'system_locked',
          timestamp: Date.now()
        });
      }
    } catch (error) {
      console.error('Error handling system locked:', error);
    }
  }

  scheduleBreakReminders(sessionDuration) {
    const breakInterval = this.settings.breakInterval || 25; // minutes
    const sessionEnd = Date.now() + (sessionDuration * 60 * 1000);

    // Schedule break reminders
    for (let time = breakInterval; time < sessionDuration; time += breakInterval) {
      chrome.alarms.create(`breakReminder_${time}`, {
        when: Date.now() + (time * 60 * 1000)
      });
    }

    // Schedule session end
    chrome.alarms.create('sessionEnd', { when: sessionEnd });
  }

  async updateSettings(newSettings) {
    this.settings = newSettings;
    await focusService.updateSettings(newSettings);
  }

  async cleanup() {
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
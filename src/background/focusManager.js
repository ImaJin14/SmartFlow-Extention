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
      BREAK: 'break_notification',
      WARNING: 'warning_notification',
      COMPLETION: 'completion_notification',
      FLOW: 'flow_notification'
    };

    this.initialized = false;
  }

  async initialize() {
    if (this.initialized) return;

    try {
      // Check for existing session
      const session = await focusService.getCurrentSession();
      if (session) {
        this.activeSession = session;
        this.startMonitoring();
      }

      // Set up event listeners
      this.setupEventListeners();

      this.initialized = true;
      console.log('Focus Manager initialized');
    } catch (error) {
      console.error('Error initializing Focus Manager:', error);
    }
  }

  setupEventListeners() {
    // Tab management
    chrome.tabs.onCreated.addListener(this.handleNewTab.bind(this));
    chrome.tabs.onUpdated.addListener(this.handleTabUpdate.bind(this));
    chrome.tabs.onActivated.addListener(this.handleTabActivate.bind(this));
    chrome.tabs.onRemoved.addListener(this.handleTabRemove.bind(this));

    // Window management
    chrome.windows.onFocusChanged.addListener(this.handleWindowFocus.bind(this));

    // Idle state
    chrome.idle.onStateChanged.addListener(this.handleIdleState.bind(this));

    // Notifications
    chrome.notifications.onButtonClicked.addListener(
      this.handleNotificationAction.bind(this)
    );
  }

  async handleNewTab(tab) {
    if (!this.activeSession) return;

    try {
      const isProductive = await focusService.isProductiveTab(tab);
      const settings = await focusService.getSettings();

      if (!isProductive && settings.focusModeSettings.autoCloseDistracting) {
        await this.handleDistractingTab(tab);
      }
    } catch (error) {
      console.error('Error handling new tab:', error);
    }
  }

  async handleTabUpdate(tabId, changeInfo, tab) {
    if (!this.activeSession || !changeInfo.url) return;

    try {
      const isProductive = await focusService.isProductiveTab(tab);
      const settings = await focusService.getSettings();

      if (!isProductive && settings.focusModeSettings.autoCloseDistracting) {
        await this.handleDistractingTab(tab);
      }
    } catch (error) {
      console.error('Error handling tab update:', error);
    }
  }

  async handleTabActivate({ tabId }) {
    if (!this.activeSession) return;

    try {
      const tab = await chrome.tabs.get(tabId);
      const isProductive = await focusService.isProductiveTab(tab);

      if (!isProductive) {
        await analyticsService.trackEvent('distracting_tab_activated', {
          url: tab.url,
          timestamp: Date.now()
        });
      }
    } catch (error) {
      console.error('Error handling tab activation:', error);
    }
  }

  handleTabRemove(tabId) {
    if (!this.activeSession) return;

    try {
      analyticsService.trackEvent('tab_closed', {
        tabId,
        timestamp: Date.now()
      });
    } catch (error) {
      console.error('Error handling tab removal:', error);
    }
  }

  async handleWindowFocus(windowId) {
    if (!this.activeSession || windowId === chrome.windows.WINDOW_ID_NONE) return;

    try {
      const tabs = await chrome.tabs.query({ windowId });
      for (const tab of tabs) {
        const isProductive = await focusService.isProductiveTab(tab);
        if (!isProductive) {
          await this.handleDistractingTab(tab);
        }
      }
    } catch (error) {
      console.error('Error handling window focus:', error);
    }
  }

  async handleIdleState(state) {
    if (!this.activeSession) return;

    try {
      switch (state) {
        case 'idle':
          await this.handleUserIdle();
          break;
        case 'locked':
          await this.handleSystemLocked();
          break;
        case 'active':
          await this.handleUserActive();
          break;
      }
    } catch (error) {
      console.error('Error handling idle state:', error);
    }
  }

  async handleDistractingTab(tab) {
    try {
      const settings = await focusService.getSettings();

      if (settings.focusModeSettings.autoCloseDistracting) {
        // Show warning notification
        chrome.notifications.create(this.NOTIFICATION_TYPES.WARNING, {
          type: 'basic',
          iconUrl: '/assets/images/focus/focus_icon.svg',
          title: 'Distracting Tab Detected',
          message: 'This tab will be closed to maintain focus.',
          buttons: [{ title: 'Keep Open' }, { title: 'Close Tab' }],
          requireInteraction: true
        });

        // Track event
        await analyticsService.trackEvent('distracting_tab_detected', {
          url: tab.url,
          timestamp: Date.now()
        });
      }
    } catch (error) {
      console.error('Error handling distracting tab:', error);
    }
  }

  async handleUserIdle() {
    try {
      if (this.activeSession) {
        await focusService.pauseSession();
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
      if (this.activeSession) {
        await focusService.pauseSession();
        await analyticsService.trackEvent('session_auto_paused', {
          reason: 'system_locked',
          timestamp: Date.now()
        });
      }
    } catch (error) {
      console.error('Error handling system lock:', error);
    }
  }

  async handleUserActive() {
    try {
      if (this.activeSession?.paused) {
        await focusService.resumeSession();
        await analyticsService.trackEvent('session_resumed', {
          timestamp: Date.now()
        });
      }
    } catch (error) {
      console.error('Error handling user active:', error);
    }
  }

  async handleNotificationAction(notificationId, buttonIndex) {
    try {
      const [type] = notificationId.split('_');

      switch (type) {
        case this.NOTIFICATION_TYPES.WARNING:
          await this.handleWarningAction(buttonIndex);
          break;
        case this.NOTIFICATION_TYPES.BREAK:
          await this.handleBreakAction(buttonIndex);
          break;
        default:
          console.warn('Unknown notification type:', type);
      }
    } catch (error) {
      console.error('Error handling notification action:', error);
    }
  }

  async handleWarningAction(buttonIndex) {
    // buttonIndex: 0 = Keep Open, 1 = Close Tab
    if (buttonIndex === 1) {
      try {
        const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
        if (tabs[0]) {
          await chrome.tabs.remove(tabs[0].id);
        }
      } catch (error) {
        console.error('Error closing tab:', error);
      }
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

    try {
      const now = Date.now();
      const sessionDuration = now - this.activeSession.startTime;
      const settings = await focusService.getSettings();

      // Check for session completion
      if (sessionDuration >= this.activeSession.duration * 60 * 1000) {
        await this.handleSessionComplete();
        return;
      }

      // Check for break time
      if (settings.focusModeSettings.breakReminders) {
        const timeSinceLastBreak = 
          now - (this.activeSession.lastBreak || this.activeSession.startTime);
        
        if (timeSinceLastBreak >= settings.focusModeSettings.breakDuration * 60 * 1000) {
          await this.suggestBreak();
        }
      }

      // Update last check time
      this.lastCheck = now;
    } catch (error) {
      console.error('Error checking focus state:', error);
    }
  }

  async handleSessionComplete() {
    try {
      chrome.notifications.create(this.NOTIFICATION_TYPES.COMPLETION, {
        type: 'basic',
        iconUrl: '/assets/images/focus/focus_icon.svg',
        title: 'Focus Session Complete',
        message: 'Great job! You\'ve completed your focus session.',
        buttons: [{ title: 'Start New Session' }, { title: 'Take a Break' }]
      });

      await focusService.endSession(true);
      this.stopMonitoring();
      this.activeSession = null;
    } catch (error) {
      console.error('Error handling session completion:', error);
    }
  }

  async suggestBreak() {
    try {
      const settings = await focusService.getSettings();

      if (settings.focusModeSettings.autoStartBreaks) {
        await this.startBreak();
      } else {
        chrome.notifications.create(this.NOTIFICATION_TYPES.BREAK, {
          type: 'basic',
          iconUrl: '/assets/images/focus/break-time.svg',
          title: 'Time for a Break',
          message: 'Taking regular breaks helps maintain productivity!',
          buttons: [{ title: 'Start Break' }, { title: 'Skip Break' }],
          requireInteraction: true
        });
      }
    } catch (error) {
      console.error('Error suggesting break:', error);
    }
  }

  async startBreak() {
    try {
      await focusService.startBreak();
      await analyticsService.trackEvent('break_started', {
        timestamp: Date.now()
      });
    } catch (error) {
      console.error('Error starting break:', error);
    }
  }

  cleanup() {
    this.stopMonitoring();
    this.activeSession = null;
    this.initialized = false;
  }
}

export const focusManager = new FocusManager();
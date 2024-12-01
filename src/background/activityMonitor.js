// src/background/activityMonitor.js

import { analyticsService } from '../services/analyticsService';
import { focusService } from '../services/focusService';
import { contextDetector } from './contextDetector';

class ActivityMonitor {
  constructor() {
    this.IDLE_THRESHOLD = 5 * 60 * 1000; // 5 minutes
    this.CHECK_INTERVAL = 1000; // 1 second
    this.METRICS_BUFFER_SIZE = 100;
    this.ACTIVE_TAB_THRESHOLD = 1000; // 1 second minimum for tab to be considered "visited"

    this.metrics = {
      activeTime: 0,
      idleTime: 0,
      lastActive: Date.now(),
      keystrokes: 0,
      mouseDistance: 0,
      clicks: 0,
      tabSwitches: 0,
      tabsOpened: 0,
      focusedWindows: new Set(),
      activeTabHistory: [],
      activityBuffer: [],
      visitedSites: []
    };

    this.isMonitoring = false;
    this.checkInterval = null;
    this.lastUpdate = Date.now();
    this.currentActiveTab = null;
    this.tabActivationTime = null;
  }

  async initialize() {
    try {
      this.setupEventListeners();
      this.startMonitoring();
      console.log('Activity Monitor initialized');
    } catch (error) {
      console.error('Error initializing Activity Monitor:', error);
    }
  }

  setupEventListeners() {
    // Tab events
    chrome.tabs.onActivated.addListener(this.handleTabActivated.bind(this));
    chrome.tabs.onUpdated.addListener(this.handleTabUpdated.bind(this));
    chrome.tabs.onRemoved.addListener(this.handleTabRemoved.bind(this));
    chrome.tabs.onCreated.addListener(this.handleTabCreated.bind(this));

    // Window events
    chrome.windows.onFocusChanged.addListener(this.handleWindowFocus.bind(this));
    chrome.windows.onCreated.addListener(this.handleWindowCreated.bind(this));
    chrome.windows.onRemoved.addListener(this.handleWindowRemoved.bind(this));

    // Idle state
    chrome.idle.onStateChanged.addListener(this.handleIdleState.bind(this));

    // Content script messages
    chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
      if (message.type === 'ACTIVITY_UPDATE') {
        this.handleActivityUpdate(message.data, sender.tab);
      }
      return true;
    });
  }

  startMonitoring() {
    if (this.isMonitoring) return;

    this.isMonitoring = true;
    this.checkInterval = setInterval(() => {
      this.checkActivity();
    }, this.CHECK_INTERVAL);

    this.injectActivityTrackers();
  }

  stopMonitoring() {
    if (!this.isMonitoring) return;

    this.isMonitoring = false;
    if (this.checkInterval) {
      clearInterval(this.checkInterval);
      this.checkInterval = null;
    }
  }

  async injectActivityTrackers() {
    try {
      const tabs = await chrome.tabs.query({});
      for (const tab of tabs) {
        await this.injectTrackerIntoTab(tab);
      }
    } catch (error) {
      console.error('Error injecting activity trackers:', error);
    }
  }

  async injectTrackerIntoTab(tab) {
    if (!tab.url || tab.url.startsWith('chrome://')) return;

    try {
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        files: ['contentScripts/activityTracker.js']
      });
    } catch (error) {
      console.warn('Error injecting tracker into tab:', tab.id, error);
    }
  }

  handleActivityUpdate(data, tab) {
    const now = Date.now();
    const metrics = {
      timestamp: now,
      tabId: tab.id,
      url: tab.url,
      ...data
    };

    this.updateMetrics(metrics);
    this.bufferActivityData(metrics);

    // Notify context detector
    contextDetector.handleActivityUpdate(data);
  }

  updateMetrics(data) {
    this.metrics.keystrokes += data.keystrokes || 0;
    this.metrics.mouseDistance += data.mouseDistance || 0;
    this.metrics.clicks += data.clicks || 0;
    this.metrics.lastActive = Date.now();
  }

  bufferActivityData(data) {
    this.metrics.activityBuffer.push(data);
    if (this.metrics.activityBuffer.length > this.METRICS_BUFFER_SIZE) {
      this.metrics.activityBuffer.shift();
    }
  }

  async handleTabActivated(activeInfo) {
    try {
      const now = Date.now();
      
      // Record previous tab duration if exists
      if (this.currentActiveTab && this.tabActivationTime) {
        const duration = now - this.tabActivationTime;
        if (duration >= this.ACTIVE_TAB_THRESHOLD) {
          const tab = await chrome.tabs.get(this.currentActiveTab);
          this.recordVisitedSite(tab.url, duration);
        }
      }

      this.metrics.tabSwitches++;
      this.metrics.lastActive = now;
      this.currentActiveTab = activeInfo.tabId;
      this.tabActivationTime = now;

      const tab = await chrome.tabs.get(activeInfo.tabId);
      this.metrics.activeTabHistory.push({
        tabId: tab.id,
        url: tab.url,
        timestamp: now
      });

      // Limit history size
      if (this.metrics.activeTabHistory.length > 100) {
        this.metrics.activeTabHistory.shift();
      }

      await this.trackTabSwitch(tab);
    } catch (error) {
      console.error('Error handling tab activation:', error);
    }
  }

  handleTabCreated(tab) {
    this.metrics.tabsOpened++;
  }

  async handleTabUpdated(tabId, changeInfo, tab) {
    if (changeInfo.status === 'complete') {
      await this.injectTrackerIntoTab(tab);
    }
  }

  handleTabRemoved(tabId) {
    // Clean up metrics for removed tab
    this.metrics.activeTabHistory = this.metrics.activeTabHistory.filter(
      history => history.tabId !== tabId
    );

    if (this.currentActiveTab === tabId) {
      this.currentActiveTab = null;
      this.tabActivationTime = null;
    }
  }

  recordVisitedSite(url, duration) {
    try {
      if (!url || url.startsWith('chrome://')) return;

      this.metrics.visitedSites.push({
        url,
        duration,
        timestamp: Date.now()
      });
    } catch (error) {
      console.error('Error recording visited site:', error);
    }
  }

  handleWindowFocus(windowId) {
    if (windowId !== chrome.windows.WINDOW_ID_NONE) {
      this.metrics.focusedWindows.add(windowId);
      this.metrics.lastActive = Date.now();
    }
  }

  handleWindowCreated(window) {
    this.metrics.focusedWindows.add(window.id);
  }

  handleWindowRemoved(windowId) {
    this.metrics.focusedWindows.delete(windowId);
  }

  async handleIdleState(state) {
    const now = Date.now();
    const timeSinceLastActive = now - this.metrics.lastActive;

    try {
      if (state === 'active') {
        if (timeSinceLastActive > this.IDLE_THRESHOLD) {
          this.metrics.idleTime += timeSinceLastActive;
          await this.trackIdlePeriod(timeSinceLastActive);
        }
        this.metrics.lastActive = now;
      }

      // Update focus session if active
      const session = await focusService.getCurrentSession();
      if (session) {
        if (state === 'active' && session.paused) {
          await focusService.resumeSession();
        } else if (state !== 'active' && !session.paused) {
          await focusService.pauseSession();
        }
      }
    } catch (error) {
      console.error('Error handling idle state:', error);
    }
  }

  async checkActivity() {
    const now = Date.now();
    const timeSinceLastUpdate = now - this.lastUpdate;

    try {
      if (timeSinceLastUpdate >= 60000) { // 1 minute
        await this.saveMetrics();
        this.lastUpdate = now;
      }

      // Check for long idle periods
      const timeSinceLastActive = now - this.metrics.lastActive;
      if (timeSinceLastActive > this.IDLE_THRESHOLD) {
        await this.handleLongIdle(timeSinceLastActive);
      }
    } catch (error) {
      console.error('Error checking activity:', error);
    }
  }

  async handleLongIdle(duration) {
    try {
      // Update idle time
      this.metrics.idleTime += duration;

      // Handle focus session if active
      const session = await focusService.getCurrentSession();
      if (session) {
        await focusService.recordInterruption('idle', {
          duration,
          timestamp: Date.now()
        });
      }
    } catch (error) {
      console.error('Error handling long idle:', error);
    }
  }

  async saveMetrics() {
    try {
      const metrics = this.prepareMetricsForSave();
      await analyticsService.trackBrowserActivity(metrics);
      this.resetBufferedMetrics();
    } catch (error) {
      console.error('Error saving activity metrics:', error);
    }
  }

  prepareMetricsForSave() {
    return {
      timestamp: Date.now(),
      activeTime: this.metrics.activeTime,
      idleTime: this.metrics.idleTime,
      keystrokes: this.metrics.keystrokes,
      mouseDistance: this.metrics.mouseDistance,
      clicks: this.metrics.clicks,
      tabSwitches: this.metrics.tabSwitches,
      tabsOpened: this.metrics.tabsOpened,
      activeWindows: this.metrics.focusedWindows.size,
      activityBuffer: this.metrics.activityBuffer,
      visitedSites: this.metrics.visitedSites,
      tabHistory: this.metrics.activeTabHistory
    };
  }

  resetBufferedMetrics() {
    this.metrics.keystrokes = 0;
    this.metrics.mouseDistance = 0;
    this.metrics.clicks = 0;
    this.metrics.tabSwitches = 0;
    this.metrics.tabsOpened = 0;
    this.metrics.activityBuffer = [];
    this.metrics.visitedSites = [];
  }

  async trackTabSwitch(tab) {
    try {
      await analyticsService.trackEvent('tab_switch', {
        tabId: tab.id,
        url: tab.url,
        timestamp: Date.now()
      });
    } catch (error) {
      console.error('Error tracking tab switch:', error);
    }
  }

  async trackIdlePeriod(duration) {
    try {
      await analyticsService.trackEvent('idle_period', {
        duration,
        timestamp: Date.now()
      });
    } catch (error) {
      console.error('Error tracking idle period:', error);
    }
  }

  getActivitySummary() {
    const now = Date.now();
    return {
      totalActiveTime: this.metrics.activeTime,
      totalIdleTime: this.metrics.idleTime,
      currentSession: {
        duration: now - this.metrics.lastActive,
        keystrokes: this.metrics.keystrokes,
        mouseDistance: this.metrics.mouseDistance,
        clicks: this.metrics.clicks,
        tabSwitches: this.metrics.tabSwitches,
        tabsOpened: this.metrics.tabsOpened
      },
      windows: this.metrics.focusedWindows.size,
      recentActivity: this.metrics.activityBuffer.slice(-10),
      visitedSites: this.metrics.visitedSites
    };
  }

  cleanup() {
    this.stopMonitoring();
    this.resetBufferedMetrics();
  }
}

export const activityMonitor = new ActivityMonitor();
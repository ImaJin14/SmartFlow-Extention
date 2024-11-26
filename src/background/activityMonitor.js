// src/background/activityMonitor.js

import { analyticsService } from '../services/analyticsService';
import { focusService } from '../services/focusService';
import { contextDetector } from './contextDetector';

class ActivityMonitor {
  constructor() {
    this.IDLE_THRESHOLD = 5 * 60 * 1000; // 5 minutes
    this.CHECK_INTERVAL = 1000; // 1 second
    this.METRICS_BUFFER_SIZE = 100;

    this.metrics = {
      activeTime: 0,
      idleTime: 0,
      lastActive: Date.now(),
      keystrokes: 0,
      mouseDistance: 0,
      clicks: 0,
      tabSwitches: 0,
      focusedWindows: new Set(),
      activeTabHistory: [],
      activityBuffer: []
    };

    this.isMonitoring = false;
    this.checkInterval = null;
    this.lastUpdate = Date.now();
  }

  initialize() {
    this.setupEventListeners();
    this.startMonitoring();
  }

  setupEventListeners() {
    // Tab events
    chrome.tabs.onActivated.addListener(this.handleTabActivated.bind(this));
    chrome.tabs.onUpdated.addListener(this.handleTabUpdated.bind(this));
    chrome.tabs.onRemoved.addListener(this.handleTabRemoved.bind(this));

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
        this.injectTrackerIntoTab(tab);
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
      console.error('Error injecting tracker into tab:', error);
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
    this.metrics.tabSwitches++;
    this.metrics.lastActive = Date.now();

    try {
      const tab = await chrome.tabs.get(activeInfo.tabId);
      this.metrics.activeTabHistory.push({
        tabId: tab.id,
        url: tab.url,
        timestamp: Date.now()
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

  async handleTabUpdated(tabId, changeInfo, tab) {
    if (changeInfo.status === 'complete') {
      await this.injectTrackerIntoTab(tab);
    }
  }

  handleTabRemoved(tabId) {
    // Clean up any stored metrics for the removed tab
    this.metrics.activeTabHistory = this.metrics.activeTabHistory.filter(
      history => history.tabId !== tabId
    );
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

    if (state === 'active') {
      if (timeSinceLastActive > this.IDLE_THRESHOLD) {
        this.metrics.idleTime += timeSinceLastActive;
        await this.trackIdlePeriod(timeSinceLastActive);
      }
      this.metrics.lastActive = now;
    }
  }

  async checkActivity() {
    const now = Date.now();
    const timeSinceLastUpdate = now - this.lastUpdate;

    if (timeSinceLastUpdate >= 60000) { // 1 minute
      await this.saveMetrics();
      this.lastUpdate = now;
    }

    // Check for long idle periods
    const timeSinceLastActive = now - this.metrics.lastActive;
    if (timeSinceLastActive > this.IDLE_THRESHOLD) {
      this.handleLongIdle(timeSinceLastActive);
    }
  }

  async handleLongIdle(duration) {
    // Update idle time
    this.metrics.idleTime += duration;

    // If in focus mode, handle interruption
    const activeSession = await focusService.getCurrentSession();
    if (activeSession) {
      await focusService.recordInterruption('idle', {
        duration,
        timestamp: Date.now()
      });
    }
  }

  async saveMetrics() {
    try {
      const metrics = this.prepareMetricsForSave();
      await analyticsService.trackActivityMetrics(metrics);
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
      activeWindows: this.metrics.focusedWindows.size,
      activityBuffer: this.metrics.activityBuffer,
      tabHistory: this.metrics.activeTabHistory
    };
  }

  resetBufferedMetrics() {
    this.metrics.keystrokes = 0;
    this.metrics.mouseDistance = 0;
    this.metrics.clicks = 0;
    this.metrics.tabSwitches = 0;
    this.metrics.activityBuffer = [];
  }

  async trackTabSwitch(tab) {
    await analyticsService.trackEvent('tab_switch', {
      tabId: tab.id,
      url: tab.url,
      timestamp: Date.now()
    });
  }

  async trackIdlePeriod(duration) {
    await analyticsService.trackEvent('idle_period', {
      duration,
      timestamp: Date.now()
    });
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
        tabSwitches: this.metrics.tabSwitches
      },
      windows: this.metrics.focusedWindows.size,
      recentActivity: this.metrics.activityBuffer.slice(-10)
    };
  }
}

export const activityMonitor = new ActivityMonitor();
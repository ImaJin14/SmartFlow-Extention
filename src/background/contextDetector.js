// src/background/contextDetector.js

import { analyticsService } from '../services/analyticsService';
import { focusService } from '../services/focusService';
import { workspaceService } from '../services/workspaceService';

class ContextDetector {
  constructor() {
    this.PRODUCTIVITY_THRESHOLDS = {
      HIGH: 0.8,
      MEDIUM: 0.5,
      LOW: 0.3
    };

    this.FLOW_STATE_INDICATORS = {
      MIN_ACTIVE_TIME: 15 * 60 * 1000, // 15 minutes
      MAX_TAB_SWITCHES: 5,
      MIN_KEYSTROKES: 100,
      MIN_MOUSE_MOVEMENT: 1000
    };

    this.activityMetrics = {
      lastActiveTime: Date.now(),
      tabSwitches: 0,
      keystrokes: 0,
      mouseMovement: 0,
      focusedDomains: new Set()
    };

    this.lastAnalysis = Date.now();
    this.ANALYSIS_INTERVAL = 5 * 60 * 1000; // 5 minutes
  }

  initialize() {
    this.setupEventListeners();
    this.startPeriodicAnalysis();
  }

  setupEventListeners() {
    // Tab focus events
    chrome.tabs.onActivated.addListener(this.handleTabActivated.bind(this));
    chrome.tabs.onUpdated.addListener(this.handleTabUpdated.bind(this));

    // Window focus events
    chrome.windows.onFocusChanged.addListener(this.handleWindowFocus.bind(this));

    // Activity monitoring
    chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
      if (message.type === 'ACTIVITY_UPDATE') {
        this.handleActivityUpdate(message.data);
      }
    });
  }

  startPeriodicAnalysis() {
    setInterval(() => {
      this.analyzeWorkContext();
    }, this.ANALYSIS_INTERVAL);
  }

  async handleTabActivated(activeInfo) {
    try {
      const tab = await chrome.tabs.get(activeInfo.tabId);
      this.activityMetrics.tabSwitches++;
      this.activityMetrics.lastActiveTime = Date.now();

      if (tab.url) {
        const domain = new URL(tab.url).hostname;
        this.activityMetrics.focusedDomains.add(domain);
      }

      await this.checkForContextChange(tab);
    } catch (error) {
      console.error('Error handling tab activation:', error);
    }
  }

  async handleTabUpdated(tabId, changeInfo, tab) {
    if (changeInfo.status === 'complete' && tab.active) {
      try {
        await this.checkForContextChange(tab);
      } catch (error) {
        console.error('Error handling tab update:', error);
      }
    }
  }

  handleWindowFocus(windowId) {
    if (windowId !== chrome.windows.WINDOW_ID_NONE) {
      this.activityMetrics.lastActiveTime = Date.now();
    }
  }

  handleActivityUpdate(data) {
    this.activityMetrics.keystrokes += data.keystrokes || 0;
    this.activityMetrics.mouseMovement += data.mouseMovement || 0;
    this.activityMetrics.lastActiveTime = Date.now();
  }

  async checkForContextChange(tab) {
    const currentContext = await this.detectWorkContext(tab);
    const previousContext = await this.getPreviousContext();

    if (this.isSignificantContextChange(previousContext, currentContext)) {
      await this.handleContextChange(currentContext);
    }
  }

  async detectWorkContext(tab) {
    try {
      const url = new URL(tab.url);
      const domain = url.hostname;

      // Get active tabs and their groups
      const [tabs, groups] = await Promise.all([
        chrome.tabs.query({ currentWindow: true }),
        chrome.tabGroups.query({ currentWindow: true })
      ]);

      // Analyze current context
      const context = {
        mainDomain: domain,
        timestamp: Date.now(),
        type: this.classifyContextType(domain, tabs),
        productivity: await this.calculateProductivityScore(tabs),
        relatedDomains: this.findRelatedDomains(tabs),
        tabGroups: groups.map(g => ({
          id: g.id,
          name: g.title,
          color: g.color
        })),
        metrics: {
          totalTabs: tabs.length,
          groupedTabs: tabs.filter(t => t.groupId !== -1).length,
          uniqueDomains: new Set(tabs.map(t => new URL(t.url).hostname)).size
        }
      };

      return context;
    } catch (error) {
      console.error('Error detecting work context:', error);
      return null;
    }
  }

  classifyContextType(domain, tabs) {
    const domainPatterns = {
      development: ['github.com', 'gitlab.com', 'stackoverflow.com', 'developer.'],
      communication: ['slack.com', 'teams.', 'meet.', 'zoom.us'],
      productivity: ['docs.', 'notion.so', 'trello.com', 'asana.com'],
      research: ['scholar.', 'research.', 'academic.', 'pdf'],
      social: ['facebook.com', 'twitter.com', 'instagram.com', 'linkedin.com']
    };

    // Check main domain
    for (const [type, patterns] of Object.entries(domainPatterns)) {
      if (patterns.some(pattern => domain.includes(pattern))) {
        return type;
      }
    }

    // Check tab patterns
    const domainCounts = {};
    tabs.forEach(tab => {
      try {
        const tabDomain = new URL(tab.url).hostname;
        for (const [type, patterns] of Object.entries(domainPatterns)) {
          if (patterns.some(pattern => tabDomain.includes(pattern))) {
            domainCounts[type] = (domainCounts[type] || 0) + 1;
          }
        }
      } catch (error) {
        console.error('Error processing tab URL:', error);
      }
    });

    // Return most common type
    return Object.entries(domainCounts)
      .sort(([, a], [, b]) => b - a)[0]?.[0] || 'general';
  }

  async calculateProductivityScore(tabs) {
    const settings = await focusService.getSettings();
    const allowedDomains = settings.allowedDomains;

    let productiveTabs = 0;
    tabs.forEach(tab => {
      try {
        const domain = new URL(tab.url).hostname;
        if (allowedDomains.some(allowed => domain.includes(allowed))) {
          productiveTabs++;
        }
      } catch (error) {
        console.error('Error calculating productivity score:', error);
      }
    });

    return productiveTabs / tabs.length;
  }

  findRelatedDomains(tabs) {
    const domains = new Map();
    tabs.forEach(tab => {
      try {
        const domain = new URL(tab.url).hostname;
        domains.set(domain, (domains.get(domain) || 0) + 1);
      } catch (error) {
        console.error('Error finding related domains:', error);
      }
    });

    return Array.from(domains.entries())
      .sort(([, a], [, b]) => b - a)
      .map(([domain, count]) => ({ domain, count }));
  }

  async getPreviousContext() {
    try {
      const data = await chrome.storage.local.get(['previousContext']);
      return data.previousContext || null;
    } catch (error) {
      console.error('Error getting previous context:', error);
      return null;
    }
  }

  isSignificantContextChange(previous, current) {
    if (!previous || !current) return true;

    return (
      previous.type !== current.type ||
      previous.mainDomain !== current.mainDomain ||
      Math.abs(previous.productivity - current.productivity) > 0.3
    );
  }

  async handleContextChange(context) {
    try {
      // Save new context
      await chrome.storage.local.set({ previousContext: context });

      // Track context change
      await analyticsService.trackEvent('context_change', {
        from: (await this.getPreviousContext())?.type,
        to: context.type,
        timestamp: Date.now()
      });

      // Check for focus mode suggestion
      if (this.shouldSuggestFocusMode(context)) {
        this.suggestFocusMode(context);
      }

      // Update workspace if in focus mode
      const activeSession = await focusService.getCurrentSession();
      if (activeSession?.workspace) {
        await workspaceService.updateWorkspaceContext(
          activeSession.workspace,
          context
        );
      }
    } catch (error) {
      console.error('Error handling context change:', error);
    }
  }

  shouldSuggestFocusMode(context) {
    return (
      context.productivity >= this.PRODUCTIVITY_THRESHOLDS.HIGH &&
      context.metrics.totalTabs >= 5 &&
      !this.activityMetrics.flowState
    );
  }

  async suggestFocusMode(context) {
    const notification = {
      type: 'basic',
      iconUrl: '/assets/images/focus/flow-state.svg',
      title: 'Focus Mode Suggested',
      message: `You seem to be in a productive workflow. Would you like to enable Focus Mode?`,
      buttons: [
        { title: 'Enable Focus Mode' },
        { title: 'Maybe Later' }
      ],
      requireInteraction: true
    };

    chrome.notifications.create('focus_suggestion', notification);
  }

  async analyzeWorkContext() {
    try {
      const now = Date.now();
      const timeSinceLastAnalysis = now - this.lastAnalysis;

      if (timeSinceLastAnalysis < this.ANALYSIS_INTERVAL) return;

      const tabs = await chrome.tabs.query({ currentWindow: true });
      const context = await this.detectWorkContext(tabs[0]);

      // Detect flow state
      const flowState = this.detectFlowState();

      // Update metrics
      await analyticsService.trackMetrics({
        context,
        flowState,
        activityMetrics: this.activityMetrics,
        timestamp: now
      });

      // Reset metrics
      this.resetActivityMetrics();
      this.lastAnalysis = now;

    } catch (error) {
      console.error('Error analyzing work context:', error);
    }
  }

  detectFlowState() {
    const now = Date.now();
    const activeTime = now - this.activityMetrics.lastActiveTime;

    return {
      inFlow: (
        activeTime >= this.FLOW_STATE_INDICATORS.MIN_ACTIVE_TIME &&
        this.activityMetrics.tabSwitches <= this.FLOW_STATE_INDICATORS.MAX_TAB_SWITCHES &&
        this.activityMetrics.keystrokes >= this.FLOW_STATE_INDICATORS.MIN_KEYSTROKES &&
        this.activityMetrics.mouseMovement >= this.FLOW_STATE_INDICATORS.MIN_MOUSE_MOVEMENT
      ),
      metrics: {
        activeTime,
        tabSwitches: this.activityMetrics.tabSwitches,
        keystrokes: this.activityMetrics.keystrokes,
        mouseMovement: this.activityMetrics.mouseMovement
      }
    };
  }

  resetActivityMetrics() {
    this.activityMetrics = {
      lastActiveTime: Date.now(),
      tabSwitches: 0,
      keystrokes: 0,
      mouseMovement: 0,
      focusedDomains: new Set()
    };
  }
}

export const contextDetector = new ContextDetector();
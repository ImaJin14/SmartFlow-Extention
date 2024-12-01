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

  async initialize() {
    try {
      this.setupEventListeners();
      this.startPeriodicAnalysis();
      console.log('Context Detector initialized');
    } catch (error) {
      console.error('Error initializing Context Detector:', error);
    }
  }

  setupEventListeners() {
    // Tab activity
    chrome.tabs.onActivated.addListener(this.handleTabActivated.bind(this));
    chrome.tabs.onUpdated.addListener(this.handleTabUpdated.bind(this));

    // Window focus
    chrome.windows.onFocusChanged.addListener(this.handleWindowFocus.bind(this));

    // Activity monitoring from content scripts
    chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
      if (message.type === 'ACTIVITY_UPDATE') {
        this.handleActivityUpdate(message.data);
      }
      return true;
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
    try {
      const currentContext = await this.detectWorkContext(tab);
      const previousContext = await this.getPreviousContext();

      if (this.isSignificantContextChange(previousContext, currentContext)) {
        await this.handleContextChange(currentContext);
      }
    } catch (error) {
      console.error('Error checking for context change:', error);
    }
  }

  async detectWorkContext(tab) {
    try {
      const url = new URL(tab.url);
      const domain = url.hostname;

      // Get active tabs and groups
      const tabs = await chrome.tabs.query({ currentWindow: true });
      const groups = await chrome.tabGroups.query({ currentWindow: true });

      return {
        mainDomain: domain,
        timestamp: Date.now(),
        type: await this.classifyContextType(domain, tabs),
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
          uniqueDomains: new Set(tabs.map(t => {
            try {
              return new URL(t.url).hostname;
            } catch {
              return '';
            }
          })).size
        }
      };
    } catch (error) {
      console.error('Error detecting work context:', error);
      return null;
    }
  }

  async classifyContextType(domain, tabs) {
    const settings = await focusService.getSettings();
    
    const patterns = {
      development: ['github.com', 'gitlab.com', 'stackoverflow.com'],
      communication: ['slack.com', 'teams.', 'meet.', 'zoom.us'],
      productivity: settings.focusModeSettings.allowedDomains,
      research: ['scholar.', 'research.', 'docs.'],
      social: ['facebook.com', 'twitter.com', 'instagram.com']
    };

    // Check main domain
    for (const [type, domains] of Object.entries(patterns)) {
      if (domains.some(d => domain.includes(d))) {
        return type;
      }
    }

    // Check overall tab pattern
    const domainCounts = {};
    tabs.forEach(tab => {
      try {
        const tabDomain = new URL(tab.url).hostname;
        for (const [type, domains] of Object.entries(patterns)) {
          if (domains.some(d => tabDomain.includes(d))) {
            domainCounts[type] = (domainCounts[type] || 0) + 1;
          }
        }
      } catch (error) {
        console.warn('Error processing tab URL:', error);
      }
    });

    const dominantType = Object.entries(domainCounts)
      .sort(([, a], [, b]) => b - a)[0];

    return dominantType ? dominantType[0] : 'general';
  }

  async calculateProductivityScore(tabs) {
    try {
      let productiveTabs = 0;
      for (const tab of tabs) {
        if (await focusService.isProductiveTab(tab)) {
          productiveTabs++;
        }
      }
      return productiveTabs / tabs.length;
    } catch (error) {
      console.error('Error calculating productivity score:', error);
      return 0;
    }
  }

  findRelatedDomains(tabs) {
    const domains = new Map();
    tabs.forEach(tab => {
      try {
        const domain = new URL(tab.url).hostname;
        domains.set(domain, (domains.get(domain) || 0) + 1);
      } catch (error) {
        console.warn('Error processing domain:', error);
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
    try {
      chrome.notifications.create('focus_suggestion', {
        type: 'basic',
        iconUrl: '/assets/images/focus/flow-state.svg',
        title: 'Focus Mode Suggested',
        message: 'You seem to be in a productive workflow. Would you like to enable Focus Mode?',
        buttons: [
          { title: 'Enable Focus Mode' },
          { title: 'Maybe Later' }
        ],
        requireInteraction: true
      });
    } catch (error) {
      console.error('Error suggesting focus mode:', error);
    }
  }

  async analyzeWorkContext() {
    try {
      const now = Date.now();
      if (now - this.lastAnalysis < this.ANALYSIS_INTERVAL) return;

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
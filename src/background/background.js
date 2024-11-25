// background.js

import { groupTabsByDomain, suspendInactiveTabs } from '../utils/tabUtils';
import { generatePrompt, PROMPT_TYPES } from '../utils/promptUtils';
import { getStorage, setStorage } from '../utils/storageUtils';

// Constants
const CHECK_INTERVAL = 5 * 60 * 1000; // 5 minutes
const SUSPENSION_THRESHOLD = 30; // 30 minutes of inactivity
const MAX_TABS_BEFORE_PROMPT = 10;

// Track tab states
let tabStates = new Map();
let lastPromptTime = Date.now();

/**
 * Initialize background processes
 */
const initialize = async () => {
  // Load saved tab states
  const saved = await getStorage('tabStates');
  if (saved) {
    tabStates = new Map(Object.entries(saved));
  }

  // Start periodic checks
  setInterval(periodicCheck, CHECK_INTERVAL);

  // Set up event listeners
  setupEventListeners();
};

/**
 * Set up Chrome event listeners
 */
const setupEventListeners = () => {
  // Tab created
  chrome.tabs.onCreated.addListener(async (tab) => {
    tabStates.set(tab.id.toString(), {
      created: Date.now(),
      lastAccessed: Date.now(),
      domain: new URL(tab.url).hostname
    });
    
    await checkForTabGrouping();
  });

  // Tab removed
  chrome.tabs.onRemoved.addListener((tabId) => {
    tabStates.delete(tabId.toString());
    saveTabStates();
  });

  // Tab updated
  chrome.tabs.onUpdated.addListener(async (tabId, changeInfo, tab) => {
    if (changeInfo.status === 'complete') {
      const tabState = tabStates.get(tabId.toString()) || {};
      tabState.lastAccessed = Date.now();
      tabState.domain = new URL(tab.url).hostname;
      tabStates.set(tabId.toString(), tabState);
      
      await checkForTabGrouping();
    }
  });

  // Tab activated
  chrome.tabs.onActivated.addListener(({ tabId }) => {
    const tabState = tabStates.get(tabId.toString());
    if (tabState) {
      tabState.lastAccessed = Date.now();
      tabStates.set(tabId.toString(), tabState);
      saveTabStates();
    }
  });

  // Windows focus changed
  chrome.windows.onFocusChanged.addListener((windowId) => {
    if (windowId !== chrome.windows.WINDOW_ID_NONE) {
      updateActiveWindowTabs(windowId);
    }
  });
};

/**
 * Perform periodic maintenance checks
 */
const periodicCheck = async () => {
  try {
    // Check for inactive tabs
    await suspendInactiveTabs(SUSPENSION_THRESHOLD);
    
    // Check for tab grouping opportunities
    await checkForTabGrouping();
    
    // Generate relevant prompts
    await checkForPrompts();
    
    // Save current state
    saveTabStates();
  } catch (error) {
    console.error('Error in periodic check:', error);
  }
};

/**
 * Check for tab grouping opportunities
 */
const checkForTabGrouping = async () => {
  const tabs = await chrome.tabs.query({});
  
  if (tabs.length > MAX_TABS_BEFORE_PROMPT) {
    const groups = await groupTabsByDomain(tabs);
    
    for (const [domain, domainTabs] of Object.entries(groups)) {
      if (domainTabs.length >= 3) {
        const context = {
          domain,
          tabCount: domainTabs.length,
          tabs: domainTabs
        };
        
        await generatePrompt(PROMPT_TYPES.TAB_GROUP, context);
      }
    }
  }
};

/**
 * Check and generate relevant prompts
 */
const checkForPrompts = async () => {
  // Don't show prompts too frequently
  if (Date.now() - lastPromptTime < CHECK_INTERVAL) {
    return;
  }

  const tabs = await chrome.tabs.query({});
  
  // Focus mode prompt
  const activeTime = await getActiveTime();
  const tabSwitches = await getTabSwitchCount();
  
  if (activeTime > 30 && tabSwitches > 10) {
    await generatePrompt(PROMPT_TYPES.FOCUS_MODE, { activeTime, tabSwitches });
  }

  // Tab suspension prompt
  const inactiveTabs = Array.from(tabStates.entries())
    .filter(([_, state]) => (Date.now() - state.lastAccessed) > (SUSPENSION_THRESHOLD * 60 * 1000));

  if (inactiveTabs.length > 5) {
    await generatePrompt(PROMPT_TYPES.TAB_SUSPENSION, { inactiveTabs });
  }

  lastPromptTime = Date.now();
};

/**
 * Update tab states for active window
 */
const updateActiveWindowTabs = async (windowId) => {
  const tabs = await chrome.tabs.query({ windowId });
  
  tabs.forEach((tab) => {
    const tabState = tabStates.get(tab.id.toString()) || {};
    tabState.lastAccessed = Date.now();
    tabStates.set(tab.id.toString(), tabState);
  });
  
  saveTabStates();
};

/**
 * Save current tab states to storage
 */
const saveTabStates = async () => {
  await setStorage('tabStates', Object.fromEntries(tabStates));
};

/**
 * Get total active time in minutes
 */
const getActiveTime = async () => {
  const startTime = await getStorage('sessionStartTime') || Date.now();
  return Math.floor((Date.now() - startTime) / (60 * 1000));
};

/**
 * Get tab switch count
 */
const getTabSwitchCount = async () => {
  return await getStorage('tabSwitchCount') || 0;
};

/**
 * Handle extension messages
 */
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  switch (request.type) {
    case 'GET_TAB_STATES':
      sendResponse(Object.fromEntries(tabStates));
      break;
    
    case 'RESET_TAB_STATES':
      tabStates.clear();
      saveTabStates();
      sendResponse({ success: true });
      break;
    
    case 'GET_STATISTICS':
      const stats = {
        totalTabs: tabStates.size,
        averageLifetime: calculateAverageTabLifetime(),
        domainDistribution: calculateDomainDistribution()
      };
      sendResponse(stats);
      break;
  }
  
  return true; // Keep message channel open for async response
});

/**
 * Calculate average tab lifetime
 */
const calculateAverageTabLifetime = () => {
  const now = Date.now();
  const lifetimes = Array.from(tabStates.values())
    .map(state => now - state.created);
  
  return lifetimes.reduce((acc, curr) => acc + curr, 0) / lifetimes.length;
};

/**
 * Calculate domain distribution
 */
const calculateDomainDistribution = () => {
  const distribution = {};
  
  for (const state of tabStates.values()) {
    distribution[state.domain] = (distribution[state.domain] || 0) + 1;
  }
  
  return distribution;
};

// Initialize background processes
initialize().catch(console.error);

export default {
  initialize,
  periodicCheck,
  checkForTabGrouping,
  checkForPrompts
};
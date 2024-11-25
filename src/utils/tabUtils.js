/**
 * Utility functions for Chrome tab management
 */

// Get all tabs in the current window
import { getStorage } from './storageUtils';

/**
 * Groups tabs based on domain and content similarity
 * @param {Array} tabs - Array of chrome tab objects
 * @returns {Object} Grouped tabs
 */
export const groupTabsByDomain = async (tabs) => {
  const groups = {};
  
  for (const tab of tabs) {
    const url = new URL(tab.url);
    const domain = url.hostname;
    
    if (!groups[domain]) {
      groups[domain] = [];
    }
    groups[domain].push(tab);
  }
  
  return groups;
};

/**
 * Creates a new tab group
 * @param {Array} tabIds - Array of tab IDs
 * @param {Object} groupProperties - Properties for the new group
 */
export const createTabGroup = async (tabIds, groupProperties) => {
  try {
    const groupId = await chrome.tabs.group({ tabIds });
    await chrome.tabGroups.update(groupId, groupProperties);
    return groupId;
  } catch (error) {
    console.error('Error creating tab group:', error);
    throw error;
  }
};

/**
 * Suspends inactive tabs to save memory
 * @param {number} inactiveMinutes - Minutes of inactivity before suspension
 */
export const suspendInactiveTabs = async (inactiveMinutes = 30) => {
  const tabs = await chrome.tabs.query({});
  const currentTime = Date.now();
  
  for (const tab of tabs) {
    if (!tab.active && !tab.pinned) {
      const lastAccess = await getStorage(`lastAccess_${tab.id}`);
      if (lastAccess && (currentTime - lastAccess) > (inactiveMinutes * 60000)) {
        await chrome.tabs.discard(tab.id);
      }
    }
  }
};

/**
 * Updates tab access time
 * @param {number} tabId - ID of the accessed tab
 */
export const updateTabAccessTime = async (tabId) => {
  await chrome.storage.local.set({
    [`lastAccess_${tabId}`]: Date.now()
  });
};

/**
 * Gets tab statistics
 * @returns {Object} Tab usage statistics
 */
export const getTabStatistics = async () => {
  const tabs = await chrome.tabs.query({});
  
  return {
    totalTabs: tabs.length,
    activeGroups: await chrome.tabGroups.query({}),
    memoryUsage: await Promise.all(tabs.map(tab => 
      chrome.processes.getProcessIdForTab(tab.id)
        .then(processId => chrome.processes.getProcessInfo([processId], true))
    )),
    domains: [...new Set(tabs.map(tab => new URL(tab.url).hostname))]
  };
};

/**
 * Finds similar tabs
 * @param {Object} tab - Current tab
 * @returns {Array} Similar tabs
 */
export const findSimilarTabs = async (tab) => {
  const allTabs = await chrome.tabs.query({});
  const currentDomain = new URL(tab.url).hostname;
  
  return allTabs.filter(t => {
    if (t.id === tab.id) return false;
    const domain = new URL(t.url).hostname;
    return domain === currentDomain;
  });
};

export default {
  groupTabsByDomain,
  createTabGroup,
  suspendInactiveTabs,
  updateTabAccessTime,
  getTabStatistics,
  findSimilarTabs
};
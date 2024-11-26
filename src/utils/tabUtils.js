import { getStorage, setStorage } from './storageUtils';
import { analyticsService } from '../services/analyticsService';
import { focusService } from '../services/focusService';

// Constants
const TAB_PATTERNS = {
  PRODUCTIVE: [
    'docs.', 'github.', 'gitlab.', 'notion.',
    'linear.', 'jira.', 'confluence.', 'slack.'
  ],
  SOCIAL: [
    'facebook.', 'twitter.', 'instagram.',
    'linkedin.', 'reddit.', 'youtube.'
  ],
  NEWS: [
    'news.', 'medium.', 'bbc.', 'cnn.',
    'reuters.', 'bloomberg.', 'techcrunch.'
  ]
};

/**
 * Groups tabs based on domain and content similarity
 */
export const groupTabsByDomain = async (tabs) => {
  try {
    const groups = {};
    const patterns = await getTabPatterns();
    
    for (const tab of tabs) {
      try {
        const url = new URL(tab.url);
        const domain = url.hostname;
        const category = categorizeTab(domain, patterns);
        
        const key = `${category}_${domain}`;
        if (!groups[key]) {
          groups[key] = {
            tabs: [],
            category,
            domain,
            pattern: findMatchingPattern(domain, patterns)
          };
        }
        groups[key].tabs.push(tab);
      } catch (error) {
        console.error('Error processing tab:', error);
      }
    }
    
    return groups;
  } catch (error) {
    console.error('Error grouping tabs:', error);
    throw error;
  }
};

/**
 * Creates a new tab group with specified properties
 */
export const createTabGroup = async (tabIds, groupProperties) => {
  try {
    const groupId = await chrome.tabs.group({ tabIds });
    await chrome.tabGroups.update(groupId, {
      collapsed: groupProperties.collapsed || false,
      color: groupProperties.color || getColorForCategory(groupProperties.category),
      title: groupProperties.title || generateGroupTitle(groupProperties)
    });

    await analyticsService.trackEvent('tab_group_created', {
      groupId,
      tabCount: tabIds.length,
      properties: groupProperties
    });

    return groupId;
  } catch (error) {
    console.error('Error creating tab group:', error);
    throw error;
  }
};

/**
 * Suspends inactive tabs to save memory
 */
export const suspendInactiveTabs = async (inactiveMinutes = 30) => {
  try {
    const tabs = await chrome.tabs.query({});
    const currentTime = Date.now();
    const settings = await focusService.getSettings();
    
    for (const tab of tabs) {
      if (!tab.active && !tab.pinned) {
        const lastAccess = await getStorage(`lastAccess_${tab.id}`);
        if (lastAccess && (currentTime - lastAccess) > (inactiveMinutes * 60000)) {
          if (await shouldSuspendTab(tab, settings)) {
            await chrome.tabs.discard(tab.id);

            await analyticsService.trackEvent('tab_suspended', {
              tabId: tab.id,
              url: tab.url,
              inactiveTime: currentTime - lastAccess
            });
          }
        }
      }
    }
  } catch (error) {
    console.error('Error suspending inactive tabs:', error);
    throw error;
  }
};

/**
 * Updates tab access time
 */
export const updateTabAccessTime = async (tabId) => {
  try {
    await setStorage(`lastAccess_${tabId}`, Date.now());
    const stats = await getTabStatistics();
    stats.tabAccesses = (stats.tabAccesses || 0) + 1;
    await setStorage('tabStats', stats);
  } catch (error) {
    console.error('Error updating tab access time:', error);
    throw error;
  }
};

/**
 * Gets comprehensive tab statistics
 */
export const getTabStatistics = async () => {
  try {
    const tabs = await chrome.tabs.query({});
    const groups = await chrome.tabGroups.query({});
    const domains = new Map();
    const categories = new Map();
    let totalMemory = 0;

    for (const tab of tabs) {
      try {
        const url = new URL(tab.url);
        const domain = url.hostname;
        const category = categorizeTab(domain);

        domains.set(domain, (domains.get(domain) || 0) + 1);
        categories.set(category, (categories.get(category) || 0) + 1);

        const processInfo = await getTabProcessInfo(tab.id);
        if (processInfo) {
          totalMemory += processInfo.jsMemoryUsed || 0;
        }
      } catch (error) {
        console.error('Error processing tab statistics:', error);
      }
    }

    return {
      totalTabs: tabs.length,
      activeGroups: groups.length,
      memoryUsage: totalMemory,
      domains: Object.fromEntries(domains),
      categories: Object.fromEntries(categories),
      timestamp: Date.now()
    };
  } catch (error) {
    console.error('Error getting tab statistics:', error);
    throw error;
  }
};

// Helper functions
async function getTabPatterns() {
  const settings = await focusService.getSettings();
  return {
    ...TAB_PATTERNS,
    PRODUCTIVE: [...TAB_PATTERNS.PRODUCTIVE, ...(settings.allowedDomains || [])]
  };
}

function categorizeTab(domain, patterns = TAB_PATTERNS) {
  for (const [category, domains] of Object.entries(patterns)) {
    if (domains.some(d => domain.includes(d))) {
      return category;
    }
  }
  return 'OTHER';
}

function findMatchingPattern(domain, patterns) {
  for (const [category, domains] of Object.entries(patterns)) {
    const match = domains.find(d => domain.includes(d));
    if (match) {
      return match;
    }
  }
  return null;
}

function getColorForCategory(category) {
  const colors = {
    PRODUCTIVE: 'green',
    SOCIAL: 'red',
    NEWS: 'yellow',
    OTHER: 'grey'
  };
  return colors[category] || 'blue';
}

function generateGroupTitle(properties) {
  if (properties.title) return properties.title;
  if (properties.domain) return properties.domain.split('.')[0];
  if (properties.category) return properties.category.toLowerCase();
  return 'Tab Group';
}

async function shouldSuspendTab(tab, settings) {
  const session = await focusService.getCurrentSession();
  if (session?.active) {
    return !await focusService.isProductiveTab(tab);
  }

  if (settings.neverSuspendDomains) {
    const url = new URL(tab.url);
    if (settings.neverSuspendDomains.some(d => url.hostname.includes(d))) {
      return false;
    }
  }

  return true;
}

async function getTabProcessInfo(tabId) {
  try {
    const processId = await chrome.processes.getProcessIdForTab(tabId);
    return await chrome.processes.getProcessInfo([processId], true);
  } catch {
    return null;
  }
}

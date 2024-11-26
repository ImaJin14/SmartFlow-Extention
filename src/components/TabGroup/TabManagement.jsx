import React, { useState, useEffect } from 'react';
import TabGroupList from './TabGroupList';
import TabSearch from './TabSearch';
import TabSuggestions from './TabSuggestions';
import TabPreview from './TabPreview';

const TabManagement = () => {
  const [tabs, setTabs] = useState([]);
  const [groups, setGroups] = useState([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedTab, setSelectedTab] = useState(null);
  const [suggestedGroups, setSuggestedGroups] = useState([]);

  useEffect(() => {
    loadTabs();
    loadSavedGroups();
  }, []);

  const createTabGroup = async (tabIds, title, color) => {
    const groupId = await chrome.tabs.group({ tabIds });
    await chrome.tabGroups.update(groupId, {
      title,
      color,
      collapsed: true // Start collapsed by default
    });
    return groupId;
  };

  const loadTabs = async () => {
    try {
      const allTabs = await chrome.tabs.query({});
      setTabs(allTabs);
      analyzeTabs(allTabs);
    } catch (e) {
      console.error('Error loading tabs:', e);
    }
  };

  const loadSavedGroups = async () => {
    try {
      const result = await chrome.storage.sync.get(['tabGroups']);
      if (result.tabGroups) {
        setGroups(result.tabGroups);
      }
    } catch (e) {
      console.error('Error loading saved groups:', e);
    }
  };

  const analyzeTabs = (tabs) => {
    const patterns = {
      social: /(facebook|twitter|instagram|linkedin)/i,
      development: /(github|stackoverflow|developer|docs)/i,
      shopping: /(amazon|ebay|shop|store)/i,
      video: /(youtube|netflix|vimeo|video)/i,
      news: /(news|bbc|cnn|reuters)/i
    };

    // Group by domain
    const domainGroups = {};
    const contentGroups = {
      social: [],
      development: [],
      shopping: [],
      video: [],
      news: []
    };

    tabs.forEach(tab => {
      try {
        // Domain grouping
        const domain = new URL(tab.url).hostname;
        if (!domainGroups[domain]) domainGroups[domain] = [];
        domainGroups[domain].push(tab);

        // Content grouping
        for (const [category, pattern] of Object.entries(patterns)) {
          if (pattern.test(tab.url) || pattern.test(tab.title)) {
            contentGroups[category].push(tab);
            break;
          }
        }
      } catch (e) {
        console.error('Error processing tab:', tab.url);
      }
    });

    // Create suggestions
    const suggestions = [
      ...Object.entries(domainGroups)
        .filter(([_, tabs]) => tabs.length > 1)
        .map(([domain, tabs]) => ({
          name: domain,
          tabs,
          type: 'domain'
        })),
      ...Object.entries(contentGroups)
        .filter(([_, tabs]) => tabs.length > 1)
        .map(([category, tabs]) => ({
          name: category.charAt(0).toUpperCase() + category.slice(1),
          tabs,
          type: 'content'
        }))
    ];

    setSuggestedGroups(suggestions);
  };

  const autoGroupTabs = async () => {
    try {
      const allTabs = await chrome.tabs.query({});
      
      const patterns = {
        social: {
          pattern: /(facebook|twitter|instagram|linkedin)/i,
          color: 'blue'
        },
        development: {
          pattern: /(github|stackoverflow|developer|docs)/i,
          color: 'green'
        },
        shopping: {
          pattern: /(amazon|ebay|shop|store)/i,
          color: 'yellow'
        },
        video: {
          pattern: /(youtube|netflix|vimeo|video)/i,
          color: 'red'
        },
        news: {
          pattern: /(news|bbc|cnn|reuters)/i,
          color: 'purple'
        }
      };

      // Group by patterns
      const categorizedTabs = {};
      const uncategorizedTabs = [];

      for (const tab of allTabs) {
        let matched = false;
        for (const [category, { pattern }] of Object.entries(patterns)) {
          if (pattern.test(tab.url) || pattern.test(tab.title)) {
            if (!categorizedTabs[category]) {
              categorizedTabs[category] = [];
            }
            categorizedTabs[category].push(tab);
            matched = true;
            break;
          }
        }
        if (!matched) {
          uncategorizedTabs.push(tab);
        }
      }

      // Create pattern-based groups
      const newGroups = [];
      for (const [category, categoryTabs] of Object.entries(categorizedTabs)) {
        if (categoryTabs.length > 0) {
          try {
            // Check if a group with this name already exists
            const existingGroup = groups.find(g => 
              g.name.toLowerCase() === category.charAt(0).toUpperCase() + category.slice(1).toLowerCase()
            );

            if (existingGroup) {
              // If group exists, ungroup its tabs first
              try {
                const currentTabs = await chrome.tabs.query({
                  groupId: parseInt(existingGroup.id)
                });
                
                for (const tab of currentTabs) {
                  await chrome.tabs.ungroup(tab.id);
                }
              } catch (e) {
                console.log('Error ungrouping existing tabs:', e);
              }
            }

            const tabIds = categoryTabs.map(tab => tab.id);
            const groupId = await createTabGroup(
              tabIds,
              category.charAt(0).toUpperCase() + category.slice(1),
              patterns[category].color
            );

            const newGroup = {
              id: groupId.toString(),
              name: category.charAt(0).toUpperCase() + category.slice(1),
              color: patterns[category].color,
              tabs: categoryTabs.map(tab => ({
                id: tab.id.toString(),
                title: tab.title,
                url: tab.url
              }))
            };

            newGroups.push(newGroup);
          } catch (e) {
            console.error('Error creating pattern group:', e);
          }
        }
      }

      // Group remaining tabs by domain
      const domainGroups = {};
      for (const tab of uncategorizedTabs) {
        try {
          const domain = new URL(tab.url).hostname;
          if (!domainGroups[domain]) {
            domainGroups[domain] = [];
          }
          domainGroups[domain].push(tab);
        } catch (e) {
          console.error('Error processing URL:', tab.url);
        }
      }

      for (const [domain, domainTabs] of Object.entries(domainGroups)) {
        if (domainTabs.length > 1) {
          try {
            // Check if a group with this domain name already exists
            const existingGroup = groups.find(g => g.name === domain);

            if (existingGroup) {
              // If group exists, ungroup its tabs first
              try {
                const currentTabs = await chrome.tabs.query({
                  groupId: parseInt(existingGroup.id)
                });
                
                for (const tab of currentTabs) {
                  await chrome.tabs.ungroup(tab.id);
                }
              } catch (e) {
                console.log('Error ungrouping existing domain tabs:', e);
              }
            }

            const tabIds = domainTabs.map(tab => tab.id);
            const groupId = await createTabGroup(tabIds, domain, 'grey');

            const newGroup = {
              id: groupId.toString(),
              name: domain,
              color: 'grey',
              tabs: domainTabs.map(tab => ({
                id: tab.id.toString(),
                title: tab.title,
                url: tab.url
              }))
            };

            newGroups.push(newGroup);
          } catch (e) {
            console.error('Error creating domain group:', e);
          }
        }
      }

      // Remove existing groups and add new ones
      const existingGroupNames = new Set(newGroups.map(g => g.name.toLowerCase()));
      const groupsToKeep = groups.filter(g => !existingGroupNames.has(g.name.toLowerCase()));

      const updatedGroups = [...groupsToKeep, ...newGroups];
      setGroups(updatedGroups);
      await chrome.storage.sync.set({ tabGroups: updatedGroups });
      await loadTabs();
    } catch (e) {
      console.error('Error in autoGroupTabs:', e);
    }
  };

  const handleDeleteGroup = async (groupId) => {
    try {
      const groupToDelete = groups.find(g => g.id === groupId);
      if (!groupToDelete) {
        console.log('Group not found:', groupId);
        return;
      }

      // First try to ungroup the tabs
      try {
        // Query all tabs in the current group
        const currentTabs = await chrome.tabs.query({
          groupId: parseInt(groupId)
        });

        if (currentTabs.length > 0) {
          // Ungroup each tab individually
          for (const tab of currentTabs) {
            await chrome.tabs.ungroup(tab.id);
          }
        } else {
          // If no tabs found in group, try to find tabs by URLs
          const allTabs = await chrome.tabs.query({});
          const groupTabUrls = new Set(groupToDelete.tabs.map(t => t.url));
          
          const matchingTabs = allTabs.filter(tab => groupTabUrls.has(tab.url));
          for (const tab of matchingTabs) {
            try {
              await chrome.tabs.ungroup(tab.id);
            } catch (e) {
              console.log('Tab already ungrouped:', tab.id);
            }
          }
        }
      } catch (e) {
        console.log('Error ungrouping tabs:', e);
      }

      // Remove from state and storage
      const updatedGroups = groups.filter(g => g.id !== groupId);
      setGroups(updatedGroups);
      await chrome.storage.sync.set({ tabGroups: updatedGroups });
      await loadTabs();

    } catch (e) {
      console.error('Error deleting group:', e);
    }
  };

  const handleRestoreGroup = async (group) => {
    try {
      const window = await chrome.windows.create({ focused: true });
      
      for (const tab of group.tabs) {
        await chrome.tabs.create({
          windowId: window.id,
          url: tab.url,
          active: false
        });
      }

      const tabs = await chrome.tabs.query({ windowId: window.id });
      if (tabs.length > 0) {
        await chrome.tabs.remove(tabs[0].id);
      }

      const newTabs = await chrome.tabs.query({ windowId: window.id });
      const tabIds = newTabs.map(tab => tab.id);
      const newGroupId = await createTabGroup(group.name, group.color);
      
      // Update the group in storage with new IDs
      const updatedGroup = {
        ...group,
        id: newGroupId.toString(),
        tabs: newTabs.map(tab => ({
          id: tab.id.toString(),
          title: tab.title,
          url: tab.url
        }))
      };

      setGroups(prev => prev.map(g => g.id === group.id ? updatedGroup : g));
      await chrome.storage.sync.set({ 
        tabGroups: groups.map(g => g.id === group.id ? updatedGroup : g)
      });
    } catch (e) {
      console.error('Error restoring group:', e);
    }
  };

  return (
    <div className="p-4 max-w-6xl mx-auto">
      <div className="flex justify-between items-center mb-6">
        <h1 className="text-2xl font-bold">Tab Management</h1>
        <button
          onClick={autoGroupTabs}
          className="px-4 py-2 bg-green-500 text-white rounded hover:bg-green-600">
          Auto-Group Tabs
        </button>
      </div>

      <TabSearch 
        tabs={tabs}
        searchTerm={searchTerm}
        onSearchChange={setSearchTerm}
        onTabSelect={setSelectedTab}
      />

      {selectedTab && (
        <TabPreview
          tab={selectedTab}
          onClose={() => setSelectedTab(null)}
        />
      )}

      <TabSuggestions
        groups={suggestedGroups}
        onApplyGroup={async (group) => {
          try {
            const tabIds = group.tabs.map(tab => tab.id);
            const groupId = await createTabGroup(
              tabIds,
              group.name,
              group.type === 'domain' ? 'grey' : 'blue'
            );

            const newGroup = {
              id: groupId.toString(),
              name: group.name,
              color: group.type === 'domain' ? 'grey' : 'blue',
              tabs: group.tabs.map(tab => ({
                id: tab.id.toString(),
                title: tab.title,
                url: tab.url
              }))
            };

            const updatedGroups = [...groups, newGroup];
            setGroups(updatedGroups);
            await chrome.storage.sync.set({ tabGroups: updatedGroups });
            loadTabs();
          } catch (e) {
            console.error('Error applying group:', e);
          }
        }}
      />

      <div className="mt-8">
        <h2 className="text-xl font-semibold mb-4">Saved Groups</h2>
        <TabGroupList 
          groups={groups}
          onDeleteGroup={handleDeleteGroup}
          onRestoreGroup={handleRestoreGroup}
        />
      </div>
    </div>
  );
};

export default TabManagement;
// TabGroupList.jsx
import React from 'react';

const TabGroupList = ({ groups, onDeleteGroup, onRestoreGroup }) => {
  const handleTabClick = async (tabId, groupId, url) => {
    try {
      // Find if tab still exists
      const existingTab = await chrome.tabs.query({ url });
      
      if (existingTab.length > 0) {
        // If tab exists, activate it
        await chrome.tabs.update(parseInt(existingTab[0].id), { active: true });
        if (existingTab[0].windowId) {
          await chrome.windows.update(existingTab[0].windowId, { focused: true });
        }
      } else {
        // If tab doesn't exist, create it within the same group
        const newTab = await chrome.tabs.create({
          url,
          active: true
        });
        await chrome.tabs.group({
          tabIds: newTab.id,
          groupId: parseInt(groupId)
        });
      }
    } catch (e) {
      console.error('Error handling tab click:', e);
    }
  };

  const toggleTabInGroup = async (tab, groupId) => {
    try {
      const existingTab = await chrome.tabs.query({ url: tab.url });
      
      if (existingTab.length > 0) {
        // If tab is already active, collapse it back into group
        await chrome.tabs.group({
          tabIds: existingTab[0].id,
          groupId: parseInt(groupId)
        });
        await chrome.tabGroups.update(parseInt(groupId), {
          collapsed: false
        });
      } else {
        // If tab is collapsed, create and activate it
        const newTab = await chrome.tabs.create({
          url: tab.url,
          active: true
        });
        await chrome.tabs.group({
          tabIds: newTab.id,
          groupId: parseInt(groupId)
        });
      }
    } catch (e) {
      console.error('Error toggling tab:', e);
    }
  };

  if (!groups || groups.length === 0) {
    return (
      <div className="text-center text-gray-500 py-8 bg-white rounded-lg shadow">
        No tab groups yet. Use Auto-Group to organize your tabs!
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {groups.map(group => (
        <div 
          key={group.id}
          className="p-4 rounded-lg shadow-md hover:shadow-lg transition-shadow bg-white border-l-4"
          style={{ borderLeftColor: group.color }}>
          <div className="flex justify-between items-center">
            <div>
              <h3 className="text-lg font-semibold">{group.name}</h3>
              <span className="text-sm text-gray-600">
                {group.tabs.length} {group.tabs.length === 1 ? 'tab' : 'tabs'}
              </span>
            </div>
            <div className="flex gap-2">
              <button
                onClick={() => onRestoreGroup(group)}
                className="px-3 py-1 text-sm bg-blue-500 text-white rounded hover:bg-blue-600 transition-colors"
              >
                Restore
              </button>
              <button
                onClick={() => onDeleteGroup(group.id)}
                className="px-3 py-1 text-sm bg-red-500 text-white rounded hover:bg-red-600 transition-colors"
              >
                Delete
              </button>
            </div>
          </div>
          
          <div className="mt-3 space-y-1">
            {group.tabs.map((tab) => (
              <div 
                key={tab.id}
                className="text-sm text-gray-700 flex items-center gap-2 p-1 hover:bg-gray-50 rounded group cursor-pointer"
                title={tab.title}>
                <button
                  onClick={() => toggleTabInGroup(tab, group.id)}
                  className="w-4 h-4 rounded border border-gray-300 hover:bg-gray-200 flex-shrink-0"
                >
                  <span className="sr-only">Toggle tab</span>
                </button>
                <div 
                  className="flex-1 flex items-center gap-2 truncate"
                  onClick={() => handleTabClick(tab.id, group.id, tab.url)}
                >
                  <div className="w-2 h-2 rounded-full bg-gray-300 flex-shrink-0"></div>
                  <span className="truncate">{tab.title}</span>
                </div>
                <div className="opacity-0 group-hover:opacity-100 flex gap-1">
                  <button
                    onClick={() => handleTabClick(tab.id, group.id, tab.url)}
                    className="text-xs px-2 py-0.5 text-blue-600 hover:bg-blue-50 rounded"
                  >
                    Open
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
};

export default TabGroupList;
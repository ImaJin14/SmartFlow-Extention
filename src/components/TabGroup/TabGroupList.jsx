import React, { useState, useEffect } from 'react';
import TabGroupCard from './TabGroupCard';
import TabGroupModal from './TabGroupModal';

const TabGroupList = () => {
  const [groups, setGroups] = useState([]);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedGroup, setSelectedGroup] = useState(null);

  useEffect(() => {
    // Load saved groups from storage
    chrome.storage.sync.get(['tabGroups'], (result) => {
      if (result.tabGroups) {
        setGroups(result.tabGroups);
      }
    });
  }, []);

  const handleSaveGroup = (groupData) => {
    const newGroup = {
      ...groupData,
      id: selectedGroup?.id || Date.now().toString()
    };

    setGroups(prev => {
      const updatedGroups = selectedGroup
        ? prev.map(group => group.id === selectedGroup.id ? newGroup : group)
        : [...prev, newGroup];
      
      // Save to storage
      chrome.storage.sync.set({ tabGroups: updatedGroups });
      return updatedGroups;
    });

    setSelectedGroup(null);
  };

  const handleDeleteGroup = (groupId) => {
    if (window.confirm('Are you sure you want to delete this group?')) {
      setGroups(prev => {
        const updatedGroups = prev.filter(group => group.id !== groupId);
        chrome.storage.sync.set({ tabGroups: updatedGroups });
        return updatedGroups;
      });
    }
  };

  const handleSelectGroup = async (groupId) => {
    const group = groups.find(g => g.id === groupId);
    if (!group) return;

    // Create a new window with the group's tabs
    const window = await chrome.windows.create({ focused: true });
    
    for (const tab of group.tabs) {
      await chrome.tabs.create({
        windowId: window.id,
        url: tab.url,
        active: false
      });
    }

    // Remove the initial blank tab
    const tabs = await chrome.tabs.query({ windowId: window.id });
    if (tabs.length > 0) {
      chrome.tabs.remove(tabs[0].id);
    }
  };

  return (
    <div className="p-4">
      <div className="flex justify-between items-center mb-4">
        <h2 className="text-xl font-bold">Tab Groups</h2>
        <button
          onClick={() => setIsModalOpen(true)}
          className="px-4 py-2 bg-blue-500 text-white rounded hover:bg-blue-600"
        >
          Create New Group
        </button>
      </div>

      <div className="space-y-4">
        {groups.map(group => (
          <TabGroupCard
            key={group.id}
            group={group}
            onSelect={handleSelectGroup}
            onDelete={handleDeleteGroup}
          />
        ))}
        {groups.length === 0 && (
          <div className="text-center text-gray-500 py-8">
            No tab groups yet. Create one to get started!
          </div>
        )}
      </div>

      <TabGroupModal
        isOpen={isModalOpen}
        onClose={() => {
          setIsModalOpen(false);
          setSelectedGroup(null);
        }}
        onSave={handleSaveGroup}
        initialData={selectedGroup}
      />
    </div>
  );
};

export default TabGroupList;
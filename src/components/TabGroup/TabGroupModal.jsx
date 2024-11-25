import React, { useState, useEffect } from 'react';
import PropTypes from 'prop-types';

const TabGroupModal = ({ isOpen, onClose, onSave, initialData }) => {
  const [groupData, setGroupData] = useState({
    name: '',
    color: '#3B82F6',
    tabs: []
  });

  useEffect(() => {
    if (initialData) {
      setGroupData(initialData);
    }
    if (isOpen) {
      // Query current tabs when modal opens
      chrome.tabs.query({ currentWindow: true }, (tabs) => {
        setGroupData(prev => ({
          ...prev,
          tabs: tabs.map(tab => ({
            id: tab.id.toString(),
            title: tab.title,
            url: tab.url,
            selected: false
          }))
        }));
      });
    }
  }, [isOpen, initialData]);

  const handleTabSelection = (tabId) => {
    setGroupData(prev => ({
      ...prev,
      tabs: prev.tabs.map(tab => 
        tab.id === tabId ? { ...tab, selected: !tab.selected } : tab
      )
    }));
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    const selectedTabs = groupData.tabs.filter(tab => tab.selected);
    onSave({
      ...groupData,
      tabs: selectedTabs
    });
    onClose();
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center">
      <div className="bg-white rounded-lg p-6 w-[500px] max-h-[80vh] overflow-y-auto">
        <h2 className="text-xl font-bold mb-4">
          {initialData ? 'Edit Tab Group' : 'Create New Tab Group'}
        </h2>
        
        <form onSubmit={handleSubmit}>
          <div className="mb-4">
            <label className="block mb-2">Group Name</label>
            <input
              type="text"
              value={groupData.name}
              onChange={(e) => setGroupData(prev => ({ ...prev, name: e.target.value }))}
              className="w-full p-2 border rounded"
              required
            />
          </div>

          <div className="mb-4">
            <label className="block mb-2">Color</label>
            <input
              type="color"
              value={groupData.color}
              onChange={(e) => setGroupData(prev => ({ ...prev, color: e.target.value }))}
              className="w-full"
            />
          </div>

          <div className="mb-4">
            <label className="block mb-2">Select Tabs</label>
            <div className="max-h-[300px] overflow-y-auto border rounded p-2">
              {groupData.tabs.map(tab => (
                <div 
                  key={tab.id}
                  className="flex items-center p-2 hover:bg-gray-100"
                >
                  <input
                    type="checkbox"
                    checked={tab.selected}
                    onChange={() => handleTabSelection(tab.id)}
                    className="mr-2"
                  />
                  <span className="truncate">{tab.title}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-gray-600 border rounded hover:bg-gray-100"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 bg-blue-500 text-white rounded hover:bg-blue-600"
            >
              Save Group
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

TabGroupModal.propTypes = {
  isOpen: PropTypes.bool.isRequired,
  onClose: PropTypes.func.isRequired,
  onSave: PropTypes.func.isRequired,
  initialData: PropTypes.shape({
    name: PropTypes.string,
    color: PropTypes.string,
    tabs: PropTypes.arrayOf(PropTypes.shape({
      id: PropTypes.string,
      title: PropTypes.string,
      url: PropTypes.string,
      selected: PropTypes.bool
    }))
  })
};

export default TabGroupModal;
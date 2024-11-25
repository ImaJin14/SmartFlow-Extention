import React from 'react';
import PropTypes from 'prop-types';

const TabGroupCard = ({ group, onSelect, onDelete }) => {
  const { id, name, tabs, color } = group;

  return (
    <div 
      className="p-4 mb-3 rounded-lg shadow-md hover:shadow-lg transition-shadow"
      style={{ borderLeft: `4px solid ${color}` }}
    >
      <div className="flex justify-between items-center">
        <h3 className="text-lg font-semibold">{name}</h3>
        <div className="flex gap-2">
          <button
            onClick={() => onSelect(id)}
            className="px-3 py-1 text-sm bg-blue-500 text-white rounded hover:bg-blue-600"
          >
            Open
          </button>
          <button
            onClick={() => onDelete(id)}
            className="px-3 py-1 text-sm bg-red-500 text-white rounded hover:bg-red-600"
          >
            Delete
          </button>
        </div>
      </div>
      
      <div className="mt-2">
        <span className="text-sm text-gray-600">{tabs.length} tabs</span>
        <div className="mt-2 space-y-1">
          {tabs.slice(0, 3).map((tab) => (
            <div 
              key={tab.id}
              className="text-sm text-gray-700 truncate"
              title={tab.title}
            >
              {tab.title}
            </div>
          ))}
          {tabs.length > 3 && (
            <div className="text-sm text-gray-500">
              +{tabs.length - 3} more...
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

TabGroupCard.propTypes = {
  group: PropTypes.shape({
    id: PropTypes.string.isRequired,
    name: PropTypes.string.isRequired,
    tabs: PropTypes.arrayOf(PropTypes.shape({
      id: PropTypes.string.isRequired,
      title: PropTypes.string.isRequired,
      url: PropTypes.string.isRequired
    })).isRequired,
    color: PropTypes.string.isRequired
  }).isRequired,
  onSelect: PropTypes.func.isRequired,
  onDelete: PropTypes.func.isRequired
};

export default TabGroupCard;
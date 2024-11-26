import React, { useState } from 'react';

const TabSuggestions = ({ groups, onApplyGroup }) => {
  const [expandedGroup, setExpandedGroup] = useState(null);

  if (!groups || groups.length === 0) {
    return null;
  }

  const getGroupIcon = (type) => {
    switch (type) {
      case 'domain':
        return (
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} 
                  d="M21 12a9 9 0 01-9 9m9-9a9 9 0 00-9-9m9 9H3m9 9a9 9 0 01-9-9m9 9c1.657 0 3-4.03 3-9s-1.343-9-3-9m0 18c-1.657 0-3-4.03-3-9s1.343-9 3-9m-9 9a9 9 0 019-9" />
          </svg>
        );
      case 'content':
        return (
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} 
                  d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
          </svg>
        );
      default:
        return null;
    }
  };

  const getGroupTypeLabel = (type) => {
    switch (type) {
      case 'domain':
        return 'Same website';
      case 'content':
        return 'Similar content';
      default:
        return '';
    }
  };

  return (
    <div className="mb-6">
      <h2 className="text-xl font-semibold mb-4 flex items-center gap-2">
        <svg className="w-6 h-6 text-blue-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} 
                d="M14 10l-2 1m0 0l-2-1m2 1v2.5M20 7l-2 1m2-1l-2-1m2 1v2.5M14 4l-2-1-2 1M4 7l2-1M4 7l2 1M4 7v2.5M12 21l-2-1m2 1l2-1m-2 1v-2.5M6 18l-2-1v-2.5M18 18l2-1v-2.5" />
        </svg>
        Suggested Groups
      </h2>
      
      <div className="space-y-4">
        {groups.map((group, index) => (
          <div
            key={index}
            className="border rounded-lg bg-white shadow-sm overflow-hidden transition-all duration-200 hover:shadow-md">
            <div className="p-4">
              <div className="flex justify-between items-start">
                <div className="flex items-start gap-3">
                  <div className={`p-2 rounded-lg ${
                    group.type === 'domain' ? 'bg-purple-100 text-purple-600' : 'bg-blue-100 text-blue-600'
                  }`}>
                    {getGroupIcon(group.type)}
                  </div>
                  <div>
                    <h3 className="font-semibold text-gray-900">
                      {group.name}
                    </h3>
                    <p className="text-sm text-gray-500">
                      {getGroupTypeLabel(group.type)} • {group.tabs.length} tabs
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setExpandedGroup(expandedGroup === index ? null : index)}
                    className="p-2 text-gray-400 hover:text-gray-600 rounded-full hover:bg-gray-100">
                    <svg className={`w-5 h-5 transform transition-transform ${
                      expandedGroup === index ? 'rotate-180' : ''
                    }`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                    </svg>
                  </button>
                  <button
                    onClick={() => onApplyGroup(group)}
                    className="px-4 py-2 bg-blue-500 text-white rounded-lg hover:bg-blue-600 
                             transition-colors duration-200 flex items-center gap-2">
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} 
                            d="M12 6v6m0 0v6m0-6h6m-6 0H6" />
                    </svg>
                    Group Tabs
                  </button>
                </div>
              </div>
            </div>
            
            {expandedGroup === index && (
              <div className="border-t">
                <div className="max-h-[200px] overflow-y-auto">
                  {group.tabs.map(tab => (
                    <div
                      key={tab.id}
                      className="flex items-center gap-3 p-3 hover:bg-gray-50 border-b last:border-b-0">
                      {tab.favIconUrl ? (
                        <img src={tab.favIconUrl} alt="" className="w-4 h-4 flex-shrink-0" />
                      ) : (
                        <div className="w-4 h-4 bg-gray-200 rounded flex-shrink-0" />
                      )}
                      <div className="flex-1 min-w-0">
                        <div className="text-sm font-medium text-gray-900 truncate">
                          {tab.title}
                        </div>
                        <div className="text-xs text-gray-500 truncate">
                          {tab.url}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
};

export default TabSuggestions;
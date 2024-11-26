import React, { useState, useEffect, useRef } from 'react';

const TabSearch = ({ tabs, searchTerm, onSearchChange, onTabSelect }) => {
  const [isFocused, setIsFocused] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState(-1);
  const searchResultsRef = useRef(null);
  const inputRef = useRef(null);

  const filteredTabs = tabs.filter(tab =>
    tab.title.toLowerCase().includes(searchTerm.toLowerCase()) ||
    tab.url.toLowerCase().includes(searchTerm.toLowerCase())
  );

  useEffect(() => {
    setSelectedIndex(-1);
  }, [searchTerm]);

  const handleKeyDown = (e) => {
    if (!searchTerm) return;

    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault();
        setSelectedIndex(prev => 
          prev < filteredTabs.length - 1 ? prev + 1 : prev
        );
        break;
      case 'ArrowUp':
        e.preventDefault();
        setSelectedIndex(prev => prev > 0 ? prev - 1 : prev);
        break;
      case 'Enter':
        if (selectedIndex >= 0 && selectedIndex < filteredTabs.length) {
          onTabSelect(filteredTabs[selectedIndex]);
          inputRef.current?.blur();
        }
        break;
      case 'Escape':
        inputRef.current?.blur();
        onSearchChange('');
        break;
      default:
        break;
    }
  };

  useEffect(() => {
    if (selectedIndex >= 0 && searchResultsRef.current) {
      const selectedElement = searchResultsRef.current.children[selectedIndex];
      if (selectedElement) {
        selectedElement.scrollIntoView({
          block: 'nearest',
          behavior: 'smooth'
        });
      }
    }
  }, [selectedIndex]);

  return (
    <div className="relative mb-6">
      <div className={`relative transition-all duration-200 ${
        isFocused ? 'ring-2 ring-blue-500 ring-opacity-50' : ''
      }`}>
        <input
          ref={inputRef}
          type="text"
          value={searchTerm}
          onChange={(e) => onSearchChange(e.target.value)}
          onFocus={() => setIsFocused(true)}
          onBlur={() => setTimeout(() => setIsFocused(false), 200)}
          onKeyDown={handleKeyDown}
          placeholder="Search tabs by title or URL..."
          className="w-full p-3 pl-12 pr-4 rounded-lg border border-gray-300 
                     focus:outline-none bg-white shadow-sm
                     placeholder-gray-400 text-gray-900"
        />
        <div className="absolute left-3 top-1/2 transform -translate-y-1/2">
          <svg
            className="w-6 h-6 text-gray-400"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24">
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
            />
          </svg>
        </div>
        {searchTerm && (
          <button
            onClick={() => onSearchChange('')}
            className="absolute right-3 top-1/2 transform -translate-y-1/2
                       text-gray-400 hover:text-gray-600">
            <svg
              className="w-5 h-5"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M6 18L18 6M6 6l12 12"
              />
            </svg>
          </button>
        )}
      </div>

      {searchTerm && isFocused && (
        <div className="absolute w-full mt-2 bg-white rounded-lg shadow-lg border border-gray-200 z-50">
          <div
            ref={searchResultsRef}
            className="max-h-[400px] overflow-y-auto rounded-lg">
            {filteredTabs.length > 0 ? (
              filteredTabs.map((tab, index) => (
                <div
                  key={tab.id}
                  onClick={() => onTabSelect(tab)}
                  className={`p-3 hover:bg-gray-50 cursor-pointer transition-colors
                    ${index === selectedIndex ? 'bg-blue-50' : ''}
                    ${index !== filteredTabs.length - 1 ? 'border-b border-gray-100' : ''}`}>
                  <div className="flex items-center gap-3">
                    {tab.favIconUrl ? (
                      <img src={tab.favIconUrl} alt="" className="w-5 h-5" />
                    ) : (
                      <div className="w-5 h-5 bg-gray-200 rounded flex items-center justify-center">
                        <svg
                          className="w-3 h-3 text-gray-500"
                          fill="none"
                          stroke="currentColor"
                          viewBox="0 0 24 24">
                          <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            strokeWidth={2}
                            d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4"
                          />
                        </svg>
                      </div>
                    )}
                    <div className="flex-1 min-w-0">
                      <div className="font-medium text-sm text-gray-900 truncate">
                        {tab.title}
                      </div>
                      <div className="text-xs text-gray-500 truncate">
                        {tab.url}
                      </div>
                    </div>
                    <div className="text-xs text-gray-400">
                      {index === selectedIndex ? '⏎' : ''}
                    </div>
                  </div>
                </div>
              ))
            ) : (
              <div className="p-4 text-center text-gray-500">
                No matching tabs found
              </div>
            )}
          </div>
          <div className="px-3 py-2 bg-gray-50 text-xs text-gray-500 rounded-b-lg border-t">
            {filteredTabs.length} results • Use ↑↓ to navigate, Enter to select, Esc to dismiss
          </div>
        </div>
      )}
    </div>
  );
};

export default TabSearch;
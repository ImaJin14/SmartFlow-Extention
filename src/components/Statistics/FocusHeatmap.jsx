// src/components/Statistics/FocusHeatmap.jsx

import React, { useEffect, useRef, useMemo } from 'react';
import { focusService } from '../../services/focusService';
import { analyticsService } from '../../services/analyticsService';
import { formatDuration } from '../../utils/focusUtils';

const HOURS_IN_DAY = 24;
const DAYS_IN_WEEK = 7;

const FocusHeatmap = () => {
  const [focusData, setFocusData] = React.useState(null);
  const [loading, setLoading] = React.useState(true);
  const [selectedCell, setSelectedCell] = React.useState(null);
  const tooltipRef = useRef(null);

  useEffect(() => {
    loadFocusData();
  }, []);

  const loadFocusData = async () => {
    try {
      const analytics = await analyticsService.getAnalyticsSummary();
      const sessions = await focusService.getSessionHistory(90); // Last 90 days
      
      const heatmapData = processSessionData(sessions);
      setFocusData(heatmapData);
    } catch (error) {
      console.error('Error loading focus data:', error);
    } finally {
      setLoading(false);
    }
  };

  const processSessionData = (sessions) => {
    const heatmapData = Array(DAYS_IN_WEEK).fill().map(() => 
      Array(HOURS_IN_DAY).fill(0)
    );

    sessions.forEach(session => {
      const startTime = new Date(session.startTime);
      const endTime = new Date(session.endTime);
      const dayOfWeek = startTime.getDay();
      const hour = startTime.getHours();
      
      // Calculate focus duration for this hour
      const duration = Math.min(
        endTime - startTime,
        3600000 // Max 1 hour per cell
      );

      heatmapData[dayOfWeek][hour] += duration;
    });

    return heatmapData;
  };

  const getIntensityColor = (value) => {
    // Max value is 1 hour (3600000 ms)
    const intensity = Math.min(value / 3600000, 1);
    
    // Generate color from blue gradient
    const r = Math.round(59 + (intensity * 0));
    const g = Math.round(130 + (intensity * 50));
    const b = Math.round(246 + (intensity * 9));
    const a = 0.1 + (intensity * 0.9);

    return `rgba(${r}, ${g}, ${b}, ${a})`;
  };

  const handleCellHover = (event, day, hour, value) => {
    if (!tooltipRef.current) return;

    const rect = event.target.getBoundingClientRect();
    tooltipRef.current.style.left = `${rect.left + window.scrollX}px`;
    tooltipRef.current.style.top = `${rect.top + window.scrollY - 40}px`;

    setSelectedCell({
      day,
      hour,
      value
    });
  };

  const handleCellLeave = () => {
    setSelectedCell(null);
  };

  const getDayLabel = (index) => {
    const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    return days[index];
  };

  const getHourLabel = (hour) => {
    return `${hour % 12 || 12}${hour < 12 ? 'am' : 'pm'}`;
  };

  const getMostProductiveTime = () => {
    if (!focusData) return null;

    let maxValue = 0;
    let maxDay = 0;
    let maxHour = 0;

    focusData.forEach((day, dayIndex) => {
      day.forEach((value, hourIndex) => {
        if (value > maxValue) {
          maxValue = value;
          maxDay = dayIndex;
          maxHour = hourIndex;
        }
      });
    });

    return {
      day: getDayLabel(maxDay),
      hour: getHourLabel(maxHour),
      value: maxValue
    };
  };

  const mostProductiveTime = useMemo(() => getMostProductiveTime(), [focusData]);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-500"></div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-lg shadow p-4">
        <h3 className="text-lg font-medium mb-4">Focus Time Distribution</h3>
        
        <div className="relative">
          {/* Hour labels */}
          <div className="flex mb-2">
            <div className="w-16"></div> {/* Spacer for day labels */}
            {Array(HOURS_IN_DAY).fill().map((_, hour) => (
              <div 
                key={hour}
                className="flex-1 text-xs text-gray-500 text-center"
              >
                {hour % 3 === 0 && getHourLabel(hour)}
              </div>
            ))}
          </div>

          {/* Heatmap grid */}
          <div className="space-y-1">
            {focusData.map((dayData, dayIndex) => (
              <div key={dayIndex} className="flex items-center">
                <div className="w-16 text-sm text-gray-500">
                  {getDayLabel(dayIndex)}
                </div>
                <div className="flex-1 flex">
                  {dayData.map((value, hour) => (
                    <div
                      key={hour}
                      className="flex-1 aspect-square"
                      style={{
                        backgroundColor: getIntensityColor(value),
                        transition: 'background-color 0.2s'
                      }}
                      onMouseEnter={(e) => handleCellHover(e, dayIndex, hour, value)}
                      onMouseLeave={handleCellLeave}
                    ></div>
                  ))}
                </div>
              </div>
            ))}
          </div>

          {/* Tooltip */}
          {selectedCell && (
            <div
              ref={tooltipRef}
              className="absolute z-10 bg-gray-800 text-white px-3 py-2 rounded-lg text-sm whitespace-nowrap transform -translate-y-full"
            >
              {getDayLabel(selectedCell.day)} {getHourLabel(selectedCell.hour)}
              <br />
              Focus time: {formatDuration(selectedCell.value)}
            </div>
          )}
        </div>

        {/* Legend */}
        <div className="mt-4 flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <div className="text-sm text-gray-500">Less</div>
            <div className="flex space-x-1">
              {[0, 0.25, 0.5, 0.75, 1].map(intensity => (
                <div
                  key={intensity}
                  className="w-4 h-4"
                  style={{ backgroundColor: getIntensityColor(intensity * 3600000) }}
                ></div>
              ))}
            </div>
            <div className="text-sm text-gray-500">More</div>
          </div>
        </div>
      </div>

      {mostProductiveTime && (
        <div className="bg-blue-50 rounded-lg p-4">
          <h4 className="text-sm font-medium text-blue-800">Most Productive Time</h4>
          <p className="text-lg font-bold text-blue-900">
            {mostProductiveTime.day} at {mostProductiveTime.hour}
          </p>
          <p className="text-sm text-blue-600">
            Average focus time: {formatDuration(mostProductiveTime.value)}
          </p>
        </div>
      )}
    </div>
  );
};

export default FocusHeatmap;
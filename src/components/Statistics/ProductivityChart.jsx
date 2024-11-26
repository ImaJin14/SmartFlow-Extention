// src/components/Statistics/ProductivityChart.jsx

import React, { useEffect, useRef, useMemo } from 'react';
import { Chart } from 'chart.js/auto';
import { formatDuration } from '../../utils/focusUtils';
import { analyticsService } from '../../services/analyticsService';

const ProductivityChart = ({ data, period = 'daily' }) => {
  const chartRef = useRef(null);
  const chartInstance = useRef(null);

  const chartData = useMemo(() => {
    if (!data) return null;

    const periods = {
      daily: 7,
      weekly: 4,
      monthly: 12
    };

    const labels = [];
    const focusData = [];
    const productivityData = [];

    // Get last N periods
    const stats = data.slice(-periods[period]);

    stats.forEach(stat => {
      let label = '';
      switch (period) {
        case 'daily':
          label = new Date(stat.date).toLocaleDateString('en-US', { weekday: 'short' });
          break;
        case 'weekly':
          label = `Week ${stat.weekNumber}`;
          break;
        case 'monthly':
          label = new Date(stat.date).toLocaleDateString('en-US', { month: 'short' });
          break;
      }

      labels.push(label);
      focusData.push((stat.metrics.totalFocusTime / (60 * 60 * 1000)).toFixed(2)); // Convert to hours
      productivityData.push(stat.productivity.score);
    });

    return {
      labels,
      focusData,
      productivityData
    };
  }, [data, period]);

  useEffect(() => {
    if (!chartData) return;

    const ctx = chartRef.current.getContext('2d');

    // Destroy previous chart instance
    if (chartInstance.current) {
      chartInstance.current.destroy();
    }

    // Create new chart
    chartInstance.current = new Chart(ctx, {
      type: 'bar',
      data: {
        labels: chartData.labels,
        datasets: [
          {
            label: 'Focus Time (hours)',
            data: chartData.focusData,
            backgroundColor: 'rgba(59, 130, 246, 0.5)',
            borderColor: 'rgb(59, 130, 246)',
            borderWidth: 1,
            yAxisID: 'y'
          },
          {
            label: 'Productivity Score',
            data: chartData.productivityData,
            type: 'line',
            borderColor: 'rgb(16, 185, 129)',
            backgroundColor: 'rgba(16, 185, 129, 0.1)',
            borderWidth: 2,
            fill: true,
            yAxisID: 'y1'
          }
        ]
      },
      options: {
        responsive: true,
        interaction: {
          mode: 'index',
          intersect: false
        },
        plugins: {
          legend: {
            position: 'top'
          },
          tooltip: {
            callbacks: {
              label: function(context) {
                const label = context.dataset.label || '';
                const value = context.parsed.y;
                
                if (label.includes('Focus Time')) {
                  return `${label}: ${formatDuration(value * 60 * 60 * 1000)}`; // Convert hours to ms
                }
                return `${label}: ${value.toFixed(1)}%`;
              }
            }
          }
        },
        scales: {
          x: {
            grid: {
              display: false
            }
          },
          y: {
            type: 'linear',
            position: 'left',
            title: {
              display: true,
              text: 'Focus Time (hours)'
            },
            min: 0
          },
          y1: {
            type: 'linear',
            position: 'right',
            title: {
              display: true,
              text: 'Productivity Score (%)'
            },
            min: 0,
            max: 100,
            grid: {
              drawOnChartArea: false
            }
          }
        }
      }
    });

    return () => {
      if (chartInstance.current) {
        chartInstance.current.destroy();
      }
    };
  }, [chartData]);

  const calculateTrends = () => {
    if (!chartData) return null;

    const focusData = chartData.focusData.map(Number);
    const productivityData = chartData.productivityData.map(Number);

    const avgFocusTime = focusData.reduce((a, b) => a + b, 0) / focusData.length;
    const avgProductivity = productivityData.reduce((a, b) => a + b, 0) / productivityData.length;

    const focusTrend = calculateTrendDirection(focusData);
    const productivityTrend = calculateTrendDirection(productivityData);

    return {
      avgFocusTime,
      avgProductivity,
      focusTrend,
      productivityTrend
    };
  };

  const calculateTrendDirection = (data) => {
    if (data.length < 2) return 'neutral';
    
    const firstHalf = data.slice(0, Math.floor(data.length / 2));
    const secondHalf = data.slice(Math.floor(data.length / 2));
    
    const firstAvg = firstHalf.reduce((a, b) => a + b, 0) / firstHalf.length;
    const secondAvg = secondHalf.reduce((a, b) => a + b, 0) / secondHalf.length;
    
    const difference = secondAvg - firstAvg;
    if (difference > 0.1) return 'increasing';
    if (difference < -0.1) return 'decreasing';
    return 'neutral';
  };

  const trends = useMemo(() => calculateTrends(), [chartData]);

  if (!chartData) {
    return (
      <div className="flex items-center justify-center h-64">
        <p className="text-gray-500">No data available</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-lg shadow p-4">
        <canvas ref={chartRef} height="300"></canvas>
      </div>

      {trends && (
        <div className="grid grid-cols-2 gap-4">
          <div className="bg-blue-50 rounded-lg p-4">
            <h4 className="text-sm font-medium text-blue-800">Focus Time</h4>
            <p className="text-2xl font-bold text-blue-900">
              {formatDuration(trends.avgFocusTime * 60 * 60 * 1000)}
            </p>
            <p className={`text-sm ${
              trends.focusTrend === 'increasing' ? 'text-green-600' :
              trends.focusTrend === 'decreasing' ? 'text-red-600' :
              'text-gray-600'
            }`}>
              {trends.focusTrend === 'increasing' ? '↑ Improving' :
               trends.focusTrend === 'decreasing' ? '↓ Declining' :
               '→ Stable'}
            </p>
          </div>

          <div className="bg-green-50 rounded-lg p-4">
            <h4 className="text-sm font-medium text-green-800">Productivity</h4>
            <p className="text-2xl font-bold text-green-900">
              {trends.avgProductivity.toFixed(1)}%
            </p>
            <p className={`text-sm ${
              trends.productivityTrend === 'increasing' ? 'text-green-600' :
              trends.productivityTrend === 'decreasing' ? 'text-red-600' :
              'text-gray-600'
            }`}>
              {trends.productivityTrend === 'increasing' ? '↑ Improving' :
               trends.productivityTrend === 'decreasing' ? '↓ Declining' :
               '→ Stable'}
            </p>
          </div>
        </div>
      )}
    </div>
  );
};

export default ProductivityChart;
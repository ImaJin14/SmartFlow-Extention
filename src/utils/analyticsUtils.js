// src/utils/analyticsUtils.js

import { getStorage, setStorage } from './storageUtils';
import { FOCUS_CONSTANTS } from './focusUtils';

// Analytics constants
export const ANALYTICS_CONSTANTS = {
  MAX_HISTORY_ITEMS: 1000,
  AGGREGATE_PERIODS: {
    DAILY: 'daily',
    WEEKLY: 'weekly',
    MONTHLY: 'monthly'
  },
  METRICS_TYPES: {
    FOCUS: 'focus',
    ACTIVITY: 'activity',
    PRODUCTIVITY: 'productivity',
    INTERRUPTION: 'interruption'
  }
};

/**
 * Calculate productivity score from various metrics
 */
export const calculateProductivityScore = ({
  focusTime,
  interruptions,
  tabSwitches,
  activeTime,
  completedTasks = 0
}) => {
  // Base score starts at 100
  let score = 100;

  // Focus time ratio (0-40 points)
  const focusRatio = focusTime / activeTime;
  score += (focusRatio * 40) - 20;

  // Interruption penalty (0-20 points)
  const interruptionPenalty = Math.min(interruptions * 2, 20);
  score -= interruptionPenalty;

  // Tab switching penalty (0-20 points)
  const switchPenalty = Math.min((tabSwitches / (activeTime / 3600000)) * 0.5, 20);
  score -= switchPenalty;

  // Task completion bonus (0-20 points)
  const taskBonus = Math.min(completedTasks * 5, 20);
  score += taskBonus;

  // Normalize between 0 and 100
  return Math.max(0, Math.min(100, score));
};

/**
 * Aggregate metrics by time period
 */
export const aggregateMetrics = (metrics, period = 'daily') => {
  const aggregated = {};

  metrics.forEach(metric => {
    const date = new Date(metric.timestamp);
    let key;

    switch (period) {
      case ANALYTICS_CONSTANTS.AGGREGATE_PERIODS.DAILY:
        key = date.toISOString().split('T')[0];
        break;
      case ANALYTICS_CONSTANTS.AGGREGATE_PERIODS.WEEKLY:
        const week = getWeekNumber(date);
        key = `${date.getFullYear()}-W${week}`;
        break;
      case ANALYTICS_CONSTANTS.AGGREGATE_PERIODS.MONTHLY:
        key = `${date.getFullYear()}-${(date.getMonth() + 1).toString().padStart(2, '0')}`;
        break;
      default:
        key = date.toISOString().split('T')[0];
    }

    if (!aggregated[key]) {
      aggregated[key] = initializeAggregateMetrics();
    }

    updateAggregateMetrics(aggregated[key], metric);
  });

  return aggregated;
};

/**
 * Initialize aggregate metrics object
 */
const initializeAggregateMetrics = () => ({
  focusTime: 0,
  activeTime: 0,
  interruptions: 0,
  tabSwitches: 0,
  productivityScore: 0,
  sessionCount: 0,
  completedSessions: 0,
  totalTasks: 0,
  completedTasks: 0,
  metrics: {
    keystrokes: 0,
    mouseDistance: 0,
    clicks: 0
  }
});

/**
 * Update aggregate metrics with new data
 */
const updateAggregateMetrics = (aggregate, metric) => {
  aggregate.focusTime += metric.focusTime || 0;
  aggregate.activeTime += metric.activeTime || 0;
  aggregate.interruptions += metric.interruptions?.length || 0;
  aggregate.tabSwitches += metric.tabSwitches || 0;
  aggregate.sessionCount++;
  
  if (metric.completed) {
    aggregate.completedSessions++;
  }

  if (metric.tasks) {
    aggregate.totalTasks += metric.tasks.length;
    aggregate.completedTasks += metric.tasks.filter(t => t.completed).length;
  }

  // Update detailed metrics
  aggregate.metrics.keystrokes += metric.metrics?.keystrokes || 0;
  aggregate.metrics.mouseDistance += metric.metrics?.mouseDistance || 0;
  aggregate.metrics.clicks += metric.metrics?.clicks || 0;

  // Recalculate average productivity score
  aggregate.productivityScore = calculateProductivityScore({
    focusTime: aggregate.focusTime,
    interruptions: aggregate.interruptions,
    tabSwitches: aggregate.tabSwitches,
    activeTime: aggregate.activeTime,
    completedTasks: aggregate.completedTasks
  });
};

/**
 * Get week number for a date
 */
const getWeekNumber = (date) => {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return Math.ceil((((d - yearStart) / 86400000) + 1) / 7);
};

/**
 * Generate trend analysis
 */
export const analyzeTrends = (aggregatedMetrics) => {
  const sortedDates = Object.keys(aggregatedMetrics).sort();
  const trends = {
    productivity: calculateTrend(sortedDates.map(date => 
      aggregatedMetrics[date].productivityScore
    )),
    focusTime: calculateTrend(sortedDates.map(date => 
      aggregatedMetrics[date].focusTime
    )),
    interruptions: calculateTrend(sortedDates.map(date => 
      aggregatedMetrics[date].interruptions
    )),
    completionRate: calculateTrend(sortedDates.map(date => {
      const metrics = aggregatedMetrics[date];
      return metrics.completedSessions / metrics.sessionCount * 100;
    }))
  };

  return {
    ...trends,
    summary: generateTrendSummary(trends)
  };
};

/**
 * Calculate trend direction and strength
 */
const calculateTrend = (values) => {
  if (values.length < 2) return { direction: 'neutral', strength: 0 };

  const changes = [];
  for (let i = 1; i < values.length; i++) {
    changes.push(values[i] - values[i - 1]);
  }

  const averageChange = changes.reduce((a, b) => a + b, 0) / changes.length;
  const absoluteChange = Math.abs(averageChange);
  const maxChange = Math.max(...changes) - Math.min(...changes);
  const strength = (absoluteChange / maxChange) * 100;

  return {
    direction: averageChange > 0 ? 'increasing' : averageChange < 0 ? 'decreasing' : 'neutral',
    strength: Math.round(strength)
  };
};

/**
 * Generate human-readable trend summary
 */
const generateTrendSummary = (trends) => {
  const summaries = [];

  if (trends.productivity.direction !== 'neutral') {
    summaries.push(
      `Productivity is ${trends.productivity.direction} (${trends.productivity.strength}% trend)`
    );
  }

  if (trends.focusTime.direction !== 'neutral') {
    summaries.push(
      `Focus time is ${trends.focusTime.direction} (${trends.focusTime.strength}% trend)`
    );
  }

  if (trends.interruptions.direction !== 'neutral') {
    summaries.push(
      `Interruptions are ${trends.interruptions.direction} (${trends.interruptions.strength}% trend)`
    );
  }

  if (trends.completionRate.direction !== 'neutral') {
    summaries.push(
      `Session completion rate is ${trends.completionRate.direction} (${trends.completionRate.strength}% trend)`
    );
  }

  return summaries;
};

/**
 * Generate productivity insights
 */
export const generateInsights = (metrics) => {
  const insights = [];

  // Best focus time
  const hourlyMetrics = aggregateMetrics(metrics, 'hourly');
  const bestHour = Object.entries(hourlyMetrics)
    .sort(([, a], [, b]) => b.productivityScore - a.productivityScore)[0];

  if (bestHour) {
    insights.push({
      type: 'optimal_time',
      message: `Your most productive hour is ${bestHour[0]}:00`,
      score: bestHour[1].productivityScore
    });
  }

  // Session length analysis
  const sessionLengths = metrics
    .filter(m => m.focusTime > 0)
    .map(m => m.focusTime);
  
  const optimalLength = sessionLengths.reduce((a, b) => a + b, 0) / sessionLengths.length;
  insights.push({
    type: 'session_length',
    message: `Your optimal session length is ${Math.round(optimalLength / 60000)} minutes`,
    value: optimalLength
  });

  // Break pattern analysis
  const breakPatterns = metrics
    .filter(m => m.breaks?.length > 0)
    .map(m => m.breaks);

  if (breakPatterns.length > 0) {
    const avgBreakInterval = breakPatterns
      .flat()
      .reduce((acc, curr, idx, arr) => 
        acc + (idx > 0 ? curr.startTime - arr[idx - 1].endTime : 0), 0
      ) / (breakPatterns.length - 1);

    insights.push({
      type: 'break_pattern',
      message: `You take breaks every ${Math.round(avgBreakInterval / 60000)} minutes on average`,
      value: avgBreakInterval
    });
  }

  return insights;
};

export default {
  ANALYTICS_CONSTANTS,
  calculateProductivityScore,
  aggregateMetrics,
  analyzeTrends,
  generateInsights
};
// src/utils/focusUtils.js

import { getStorage, setStorage } from './storageUtils';

// Constants for focus metrics
export const FOCUS_CONSTANTS = {
  MIN_FOCUS_TIME: 5 * 60 * 1000, // 5 minutes
  MAX_IDLE_TIME: 30 * 1000, // 30 seconds
  BREAK_INTERVAL: 25 * 60 * 1000, // 25 minutes
  PRODUCTIVITY_THRESHOLDS: {
    HIGH: 0.8,
    MEDIUM: 0.5,
    LOW: 0.3
  }
};

/**
 * Format duration from milliseconds to human readable string
 */
export const formatDuration = (ms) => {
  if (!ms) return '0m';
  
  const hours = Math.floor(ms / (1000 * 60 * 60));
  const minutes = Math.floor((ms % (1000 * 60 * 60)) / (1000 * 60));
  const seconds = Math.floor((ms % (1000 * 60)) / 1000);

  const parts = [];
  if (hours > 0) parts.push(`${hours}h`);
  if (minutes > 0) parts.push(`${minutes}m`);
  if (seconds > 0 && hours === 0) parts.push(`${seconds}s`);

  return parts.join(' ');
};

/**
 * Calculate comprehensive focus metrics for a session
 */
export const calculateFocusMetrics = (session) => {
  if (!session) return null;

  const {
    duration,
    breaks = [],
    interruptions = [],
    progress = {},
    totalPausedTime = 0
  } = session;

  // Calculate actual focus time (excluding breaks and pauses)
  const totalBreakTime = breaks.reduce((total, breakSession) => 
    total + (breakSession.actualDuration || 0), 0);
  
  const actualFocusTime = duration - totalBreakTime - totalPausedTime;

  return {
    productivityScore: calculateProductivityScore(session),
    focusTime: actualFocusTime,
    breakTime: totalBreakTime,
    pausedTime: totalPausedTime,
    interruptions: interruptions.length,
    completedIntervals: progress.completedIntervals || 0,
    totalDuration: duration,
    breaksCount: breaks.length
  };
};

/**
 * Calculate productivity score based on session metrics
 */
export const calculateProductivityScore = (session) => {
  if (!session) return 0;

  const {
    duration,
    interruptions = [],
    breaks = [],
    progress = {}
  } = session;

  // Base score starts at 100
  let score = 100;

  // Deduct points for interruptions
  const interruptionPenalty = interruptions.length * 5;
  score -= interruptionPenalty;

  // Add points for completing focus intervals
  const completedIntervals = progress.completedIntervals || 0;
  const intervalBonus = completedIntervals * 2;
  score += intervalBonus;

  // Adjust for break adherence
  const expectedBreaks = Math.floor(duration / FOCUS_CONSTANTS.BREAK_INTERVAL);
  const actualBreaks = breaks.length;
  const breakAdherenceScore = Math.min(expectedBreaks, actualBreaks) / expectedBreaks * 10;
  score += breakAdherenceScore;

  // Normalize score between 0 and 100
  return Math.max(0, Math.min(100, score));
};

/**
 * Check if a domain should be considered productive
 */
export const isProductiveDomain = async (domain) => {
  const settings = await getStorage('settings');
  const allowedDomains = settings?.focusModeSettings?.allowedDomains || [];
  
  return allowedDomains.some(allowed => 
    domain.includes(allowed) || allowed.includes(domain)
  );
};

/**
 * Calculate focus streak
 */
export const calculateFocusStreak = async () => {
  const history = await getStorage('focusHistory') || [];
  const now = new Date();
  let streak = 0;
  let lastDate = null;

  // Sort sessions by date
  const sortedSessions = history.sort((a, b) => b.startTime - a.startTime);

  for (const session of sortedSessions) {
    const sessionDate = new Date(session.startTime).toDateString();
    
    if (!lastDate) {
      // First session
      lastDate = sessionDate;
      streak = 1;
    } else if (sessionDate === lastDate) {
      // Same day, continue
      continue;
    } else {
      // Check if consecutive day
      const previousDay = new Date(lastDate);
      previousDay.setDate(previousDay.getDate() - 1);
      
      if (sessionDate === previousDay.toDateString()) {
        streak++;
        lastDate = sessionDate;
      } else {
        break;
      }
    }
  }

  return streak;
};

/**
 * Analyze focus patterns
 */
export const analyzeFocusPatterns = async () => {
  const history = await getStorage('focusHistory') || [];
  const patterns = {
    bestTime: { hour: 0, score: 0 },
    bestDuration: 0,
    averageScore: 0,
    commonInterruptions: {},
    productiveHours: new Array(24).fill(0)
  };

  history.forEach(session => {
    const startHour = new Date(session.startTime).getHours();
    const score = calculateProductivityScore(session);

    // Track productive hours
    patterns.productiveHours[startHour] += score;

    // Track best time
    if (score > patterns.bestTime.score) {
      patterns.bestTime = { hour: startHour, score };
    }

    // Track best duration
    if (session.duration > patterns.bestDuration) {
      patterns.bestDuration = session.duration;
    }

    // Track interruption types
    session.interruptions?.forEach(interruption => {
      patterns.commonInterruptions[interruption.type] = 
        (patterns.commonInterruptions[interruption.type] || 0) + 1;
    });
  });

  // Calculate average score
  patterns.averageScore = history.reduce((acc, session) => 
    acc + calculateProductivityScore(session), 0) / history.length;

  return patterns;
};

/**
 * Generate focus suggestions based on patterns
 */
export const generateFocusSuggestions = async () => {
  const patterns = await analyzeFocusPatterns();
  const suggestions = [];

  // Suggest optimal time
  const bestHour = patterns.bestTime.hour;
  suggestions.push({
    type: 'optimal_time',
    message: `Your most productive hour is ${bestHour}:00`,
    score: patterns.bestTime.score
  });

  // Suggest optimal duration
  const optimalDuration = Math.round(patterns.bestDuration / (60 * 1000)); // Convert to minutes
  suggestions.push({
    type: 'optimal_duration',
    message: `Your optimal session duration is ${optimalDuration} minutes`,
    duration: optimalDuration
  });

  // Suggest break patterns
  const averageScore = patterns.averageScore;
  if (averageScore < FOCUS_CONSTANTS.PRODUCTIVITY_THRESHOLDS.MEDIUM) {
    suggestions.push({
      type: 'break_adjustment',
      message: 'Consider taking more frequent breaks to improve focus',
      currentScore: averageScore
    });
  }

  // Analyze common interruptions
  const mostCommonInterruption = Object.entries(patterns.commonInterruptions)
    .sort(([, a], [, b]) => b - a)[0];
  
  if (mostCommonInterruption) {
    suggestions.push({
      type: 'interruption_management',
      message: `Most common distraction: ${mostCommonInterruption[0]}`,
      frequency: mostCommonInterruption[1]
    });
  }

  return suggestions;
};

/**
 * Check if current time is within productive hours
 */
export const isProductiveTime = async () => {
  const patterns = await analyzeFocusPatterns();
  const currentHour = new Date().getHours();
  const hourScore = patterns.productiveHours[currentHour];
  
  return hourScore > 
    Math.max(...patterns.productiveHours) * FOCUS_CONSTANTS.PRODUCTIVITY_THRESHOLDS.MEDIUM;
};

/**
 * Get focus statistics for a given time period
 */
export const getFocusStatistics = async (period = 'week') => {
  const history = await getStorage('focusHistory') || [];
  const now = Date.now();
  let cutoff;

  switch (period) {
    case 'day':
      cutoff = now - (24 * 60 * 60 * 1000);
      break;
    case 'week':
      cutoff = now - (7 * 24 * 60 * 60 * 1000);
      break;
    case 'month':
      cutoff = now - (30 * 24 * 60 * 60 * 1000);
      break;
    default:
      cutoff = 0;
  }

  const relevantSessions = history.filter(session => session.startTime >= cutoff);

  return {
    totalSessions: relevantSessions.length,
    totalFocusTime: relevantSessions.reduce((acc, session) => acc + session.duration, 0),
    averageScore: relevantSessions.reduce((acc, session) => 
      acc + calculateProductivityScore(session), 0) / relevantSessions.length,
    completedSessions: relevantSessions.filter(session => session.completed).length,
    streak: await calculateFocusStreak(),
    patterns: await analyzeFocusPatterns(),
    suggestions: await generateFocusSuggestions()
  };
};

export default {
  FOCUS_CONSTANTS,
  formatDuration,
  calculateProductivityScore,
  calculateFocusMetrics,
  isProductiveDomain,
  calculateFocusStreak,
  analyzeFocusPatterns,
  generateFocusSuggestions,
  isProductiveTime,
  getFocusStatistics
};
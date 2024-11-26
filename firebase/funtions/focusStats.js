// src/firebase/functions/apis/focusStats.js

import * as functions from 'firebase-functions';
import * as admin from 'firebase-admin';
import { calculateProductivityScore } from '../../../utils/analyticsUtils';

const db = admin.firestore();
const COLLECTION_NAMES = {
  FOCUS_SESSIONS: 'focusSessions',
  USER_STATS: 'userStats',
  FOCUS_INSIGHTS: 'focusInsights'
};

/**
 * Record a focus session
 */
exports.recordFocusSession = functions.https.onCall(async (data, context) => {
  if (!context.auth) {
    throw new functions.https.HttpsError('unauthenticated', 'User must be logged in');
  }

  try {
    const { userId } = context.auth;
    const sessionData = {
      ...data,
      userId,
      timestamp: admin.firestore.FieldValue.serverTimestamp(),
      productivityScore: calculateProductivityScore(data)
    };

    // Save session
    const sessionRef = db.collection(COLLECTION_NAMES.FOCUS_SESSIONS).doc();
    await sessionRef.set(sessionData);

    // Update user stats
    await updateUserStats(userId, sessionData);

    // Generate and store insights
    await generateUserInsights(userId);

    return { 
      success: true, 
      sessionId: sessionRef.id 
    };
  } catch (error) {
    console.error('Error recording focus session:', error);
    throw new functions.https.HttpsError('internal', 'Failed to record focus session');
  }
});

/**
 * Get focus statistics for a user
 */
exports.getFocusStats = functions.https.onCall(async (data, context) => {
  if (!context.auth) {
    throw new functions.https.HttpsError('unauthenticated', 'User must be logged in');
  }

  try {
    const { userId } = context.auth;
    const { period = 'week' } = data;

    const stats = await getUserStats(userId, period);
    return { success: true, stats };
  } catch (error) {
    console.error('Error getting focus stats:', error);
    throw new functions.https.HttpsError('internal', 'Failed to get focus statistics');
  }
});

/**
 * Get focus insights for a user
 */
exports.getFocusInsights = functions.https.onCall(async (data, context) => {
  if (!context.auth) {
    throw new functions.https.HttpsError('unauthenticated', 'User must be logged in');
  }

  try {
    const { userId } = context.auth;
    const insightsDoc = await db.collection(COLLECTION_NAMES.FOCUS_INSIGHTS)
      .doc(userId)
      .get();

    return {
      success: true,
      insights: insightsDoc.exists ? insightsDoc.data() : null
    };
  } catch (error) {
    console.error('Error getting focus insights:', error);
    throw new functions.https.HttpsError('internal', 'Failed to get focus insights');
  }
});

/**
 * Update user statistics with new session data
 */
async function updateUserStats(userId, sessionData) {
  const statsRef = db.collection(COLLECTION_NAMES.USER_STATS).doc(userId);
  
  await db.runTransaction(async (transaction) => {
    const statsDoc = await transaction.get(statsRef);
    const currentStats = statsDoc.exists ? statsDoc.data() : initializeUserStats();

    const updatedStats = calculateUpdatedStats(currentStats, sessionData);
    
    transaction.set(statsRef, updatedStats, { merge: true });
  });
}

/**
 * Initialize user statistics object
 */
function initializeUserStats() {
  return {
    totalSessions: 0,
    totalFocusTime: 0,
    completedSessions: 0,
    averageProductivity: 0,
    lastSession: null,
    streakDays: 0,
    dailyStats: {},
    weeklyStats: {},
    monthlyStats: {}
  };
}

/**
 * Calculate updated statistics
 */
function calculateUpdatedStats(currentStats, newSession) {
  const stats = { ...currentStats };
  
  // Update general stats
  stats.totalSessions++;
  stats.totalFocusTime += newSession.duration;
  if (newSession.completed) stats.completedSessions++;
  
  // Update average productivity
  const totalScore = (stats.averageProductivity * (stats.totalSessions - 1)) + 
    newSession.productivityScore;
  stats.averageProductivity = totalScore / stats.totalSessions;

  // Update streak
  stats.streakDays = calculateStreak(stats, newSession);
  
  // Update period stats
  updatePeriodStats(stats, newSession);

  return stats;
}

/**
 * Calculate user's focus streak
 */
function calculateStreak(stats, newSession) {
  if (!stats.lastSession) return 1;

  const lastSessionDate = new Date(stats.lastSession.timestamp);
  const newSessionDate = new Date(newSession.timestamp);
  const diffDays = Math.floor((newSessionDate - lastSessionDate) / (1000 * 60 * 60 * 24));

  if (diffDays === 0) return stats.streakDays;
  if (diffDays === 1) return stats.streakDays + 1;
  return 1;
}

/**
 * Update period-specific statistics
 */
function updatePeriodStats(stats, session) {
  const date = new Date(session.timestamp);
  const dateKey = date.toISOString().split('T')[0];
  const weekKey = getWeekKey(date);
  const monthKey = getMonthKey(date);

  // Daily stats
  if (!stats.dailyStats[dateKey]) {
    stats.dailyStats[dateKey] = initializePeriodStats();
  }
  updatePeriodMetrics(stats.dailyStats[dateKey], session);

  // Weekly stats
  if (!stats.weeklyStats[weekKey]) {
    stats.weeklyStats[weekKey] = initializePeriodStats();
  }
  updatePeriodMetrics(stats.weeklyStats[weekKey], session);

  // Monthly stats
  if (!stats.monthlyStats[monthKey]) {
    stats.monthlyStats[monthKey] = initializePeriodStats();
  }
  updatePeriodMetrics(stats.monthlyStats[monthKey], session);
}

/**
 * Initialize period statistics
 */
function initializePeriodStats() {
  return {
    sessions: 0,
    focusTime: 0,
    completedSessions: 0,
    averageProductivity: 0,
    interruptions: 0,
    breaks: 0
  };
}

/**
 * Update metrics for a specific period
 */
function updatePeriodMetrics(periodStats, session) {
  periodStats.sessions++;
  periodStats.focusTime += session.duration;
  if (session.completed) periodStats.completedSessions++;
  periodStats.interruptions += session.interruptions?.length || 0;
  periodStats.breaks += session.breaks?.length || 0;

  // Update average productivity
  const totalScore = (periodStats.averageProductivity * (periodStats.sessions - 1)) +
    session.productivityScore;
  periodStats.averageProductivity = totalScore / periodStats.sessions;
}

/**
 * Get week identifier
 */
function getWeekKey(date) {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil((((d - yearStart) / 86400000) + 1) / 7);
  return `${d.getUTCFullYear()}-W${weekNo}`;
}

/**
 * Get month identifier
 */
function getMonthKey(date) {
  return `${date.getFullYear()}-${(date.getMonth() + 1).toString().padStart(2, '0')}`;
}

/**
 * Generate insights from user's focus data
 */
async function generateUserInsights(userId) {
  try {
    // Get user's recent sessions
    const sessions = await db.collection(COLLECTION_NAMES.FOCUS_SESSIONS)
      .where('userId', '==', userId)
      .orderBy('timestamp', 'desc')
      .limit(100)
      .get();

    const sessionData = sessions.docs.map(doc => doc.data());

    // Generate insights
    const insights = {
      timestamp: admin.firestore.FieldValue.serverTimestamp(),
      productiveHours: analyzeProductiveHours(sessionData),
      optimalDuration: calculateOptimalDuration(sessionData),
      breakPatterns: analyzeBreakPatterns(sessionData),
      commonInterruptions: analyzeInterruptions(sessionData),
      recommendations: generateRecommendations(sessionData)
    };

    // Store insights
    await db.collection(COLLECTION_NAMES.FOCUS_INSIGHTS)
      .doc(userId)
      .set(insights, { merge: true });

  } catch (error) {
    console.error('Error generating insights:', error);
  }
}

/**
 * Analyze most productive hours
 */
function analyzeProductiveHours(sessions) {
  const hourlyScores = new Array(24).fill(0);
  const hourlyCount = new Array(24).fill(0);

  sessions.forEach(session => {
    const hour = new Date(session.timestamp).getHours();
    hourlyScores[hour] += session.productivityScore;
    hourlyCount[hour]++;
  });

  return hourlyScores.map((score, hour) => ({
    hour,
    score: hourlyCount[hour] ? score / hourlyCount[hour] : 0
  })).sort((a, b) => b.score - a.score);
}

/**
 * Calculate optimal session duration
 */
function calculateOptimalDuration(sessions) {
  const durationGroups = sessions.reduce((acc, session) => {
    const duration = Math.round(session.duration / (15 * 60 * 1000)) * 15; // Round to nearest 15 minutes
    if (!acc[duration]) {
      acc[duration] = { count: 0, totalScore: 0 };
    }
    acc[duration].count++;
    acc[duration].totalScore += session.productivityScore;
    return acc;
  }, {});

  return Object.entries(durationGroups)
    .map(([duration, stats]) => ({
      duration: Number(duration),
      averageScore: stats.totalScore / stats.count,
      frequency: stats.count
    }))
    .sort((a, b) => b.averageScore - a.averageScore);
}

/**
 * Analyze break patterns
 */
function analyzeBreakPatterns(sessions) {
  const breakStats = sessions.reduce((acc, session) => {
    if (!session.breaks?.length) return acc;

    session.breaks.forEach(break_ => {
      const duration = break_.endTime - break_.startTime;
      const durationMinutes = Math.round(duration / (60 * 1000));
      
      if (!acc[durationMinutes]) {
        acc[durationMinutes] = { count: 0, totalScore: 0 };
      }
      acc[durationMinutes].count++;
      acc[durationMinutes].totalScore += session.productivityScore;
    });

    return acc;
  }, {});

  return Object.entries(breakStats)
    .map(([duration, stats]) => ({
      duration: Number(duration),
      frequency: stats.count,
      averageScore: stats.totalScore / stats.count
    }))
    .sort((a, b) => b.averageScore - a.averageScore);
}

/**
 * Analyze interruption patterns
 */
function analyzeInterruptions(sessions) {
  const interruptionTypes = sessions.reduce((acc, session) => {
    session.interruptions?.forEach(interruption => {
      if (!acc[interruption.type]) {
        acc[interruption.type] = { count: 0, totalImpact: 0 };
      }
      acc[interruption.type].count++;
      acc[interruption.type].totalImpact += session.productivityScore < 70 ? 1 : 0;
    });
    return acc;
  }, {});

  return Object.entries(interruptionTypes)
    .map(([type, stats]) => ({
      type,
      frequency: stats.count,
      impact: stats.totalImpact / stats.count
    }))
    .sort((a, b) => b.impact - a.impact);
}

/**
 * Generate personalized recommendations
 */
function generateRecommendations(sessions) {
  const recommendations = [];

  // Duration recommendation
  const optimalDurations = calculateOptimalDuration(sessions);
  if (optimalDurations.length > 0) {
    recommendations.push({
      type: 'duration',
      message: `Consider focusing for ${optimalDurations[0].duration} minutes for optimal productivity`,
      confidence: optimalDurations[0].averageScore / 100
    });
  }

  // Break pattern recommendation
  const breakPatterns = analyzeBreakPatterns(sessions);
  if (breakPatterns.length > 0) {
    recommendations.push({
      type: 'breaks',
      message: `Taking ${breakPatterns[0].duration}-minute breaks seems most effective for you`,
      confidence: breakPatterns[0].averageScore / 100
    });
  }

  // Time of day recommendation
  const productiveHours = analyzeProductiveHours(sessions);
  if (productiveHours.length > 0) {
    recommendations.push({
      type: 'timing',
      message: `You're most productive at ${productiveHours[0].hour}:00`,
      confidence: productiveHours[0].score / 100
    });
  }

  // Interruption management
  const interruptions = analyzeInterruptions(sessions);
  if (interruptions.length > 0) {
    recommendations.push({
      type: 'interruptions',
      message: `Consider managing ${interruptions[0].type} interruptions to improve focus`,
      confidence: interruptions[0].impact
    });
  }

  return recommendations;
}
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
    return { success: false, error: 'Authentication required' };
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
    return {
      success: false,
      error: error.message
    };
  }
});

/**
 * Get focus statistics for a user
 */
exports.getFocusStats = functions.https.onCall(async (data, context) => {
  if (!context.auth) {
    return { success: false, error: 'Authentication required' };
  }

  try {
    const { userId } = context.auth;
    const { period = 'week' } = data;

    const stats = await getUserStats(userId, period);
    return { success: true, stats };
  } catch (error) {
    console.error('Error getting focus stats:', error);
    return {
      success: false,
      error: error.message
    };
  }
});

/**
 * Get focus insights for a user
 */
exports.getFocusInsights = functions.https.onCall(async (data, context) => {
  if (!context.auth) {
    return { success: false, error: 'Authentication required' };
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
    return {
      success: false,
      error: error.message
    };
  }
});

/**
 * Generate aggregated user stats from session data
 */
async function generateAggregatedStats(userId, period = 'week') {
  const sessionsRef = db.collection(COLLECTION_NAMES.FOCUS_SESSIONS)
    .where('userId', '==', userId);
  
  // Apply date filter based on period
  const startDate = getStartDateForPeriod(period);
  if (startDate) {
    sessionsRef.where('timestamp', '>=', startDate);
  }

  const sessions = await sessionsRef.get();
  const stats = sessions.docs.map(doc => doc.data());

  return {
    totalSessions: stats.length,
    completedSessions: stats.filter(s => s.completed).length,
    totalFocusTime: stats.reduce((acc, s) => acc + s.duration, 0),
    averageProductivity: stats.reduce((acc, s) => acc + s.productivityScore, 0) / stats.length || 0,
    interruptions: stats.reduce((acc, s) => acc + (s.interruptions?.length || 0), 0),
    breaks: stats.reduce((acc, s) => acc + (s.breaks?.length || 0), 0),
    timestamp: admin.firestore.FieldValue.serverTimestamp()
  };
}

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

    return insights;
  } catch (error) {
    console.error('Error generating insights:', error);
    throw error;
  }
}

/**
 * Helper function to get start date for period
 */
function getStartDateForPeriod(period) {
  const now = new Date();
  switch (period) {
    case 'day':
      return new Date(now.setHours(0, 0, 0, 0));
    case 'week':
      return new Date(now.setDate(now.getDate() - 7));
    case 'month':
      return new Date(now.setMonth(now.getMonth() - 1));
    case 'year':
      return new Date(now.setFullYear(now.getFullYear() - 1));
    default:
      return null;
  }
}

/**
 * Initialize user statistics object
 */
function initializeUserStats() {
  return {
    totalSessions: 0,
    completedSessions: 0,
    totalFocusTime: 0,
    averageProductivity: 0,
    streak: 0,
    bestStreak: 0,
    lastSession: null,
    dailyStats: {},
    weeklyStats: {},
    monthlyStats: {}
  };
}

/**
 * Calculate aggregated statistics for different time periods
 */
function calculateAggregatedStats(sessions, period) {
  return sessions.reduce((stats, session) => ({
    totalSessions: stats.totalSessions + 1,
    completedSessions: stats.completedSessions + (session.completed ? 1 : 0),
    totalFocusTime: stats.totalFocusTime + session.duration,
    averageProductivity: (stats.averageProductivity * stats.totalSessions + session.productivityScore) / (stats.totalSessions + 1),
    interruptions: stats.interruptions + (session.interruptions?.length || 0),
    breaks: stats.breaks + (session.breaks?.length || 0)
  }), initializeAggregateStats());
}

function initializeAggregateStats() {
  return {
    totalSessions: 0,
    completedSessions: 0,
    totalFocusTime: 0,
    averageProductivity: 0,
    interruptions: 0,
    breaks: 0
  };
}

// Export the functions
module.exports = {
  recordFocusSession,
  getFocusStats,
  getFocusInsights
};
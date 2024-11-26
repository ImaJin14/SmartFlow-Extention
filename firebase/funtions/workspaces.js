// src/firebase/functions/apis/workspaces.js

import * as functions from 'firebase-functions';
import * as admin from 'firebase-admin';

const db = admin.firestore();
const COLLECTION_NAMES = {
  WORKSPACES: 'workspaces',
  WORKSPACE_HISTORY: 'workspaceHistory',
  USER_PREFERENCES: 'userPreferences'
};

/**
 * Create a new workspace
 */
exports.createWorkspace = functions.https.onCall(async (data, context) => {
  if (!context.auth) {
    throw new functions.https.HttpsError('unauthenticated', 'User must be logged in');
  }

  try {
    const { userId } = context.auth;
    const workspaceData = {
      ...data,
      userId,
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      stats: {
        usageCount: 0,
        lastUsed: null,
        averageProductivity: 0
      }
    };

    const workspaceRef = db.collection(COLLECTION_NAMES.WORKSPACES).doc();
    await workspaceRef.set(workspaceData);

    return {
      success: true,
      workspaceId: workspaceRef.id,
      workspace: { id: workspaceRef.id, ...workspaceData }
    };
  } catch (error) {
    console.error('Error creating workspace:', error);
    throw new functions.https.HttpsError('internal', 'Failed to create workspace');
  }
});

/**
 * Update workspace
 */
exports.updateWorkspace = functions.https.onCall(async (data, context) => {
  if (!context.auth) {
    throw new functions.https.HttpsError('unauthenticated', 'User must be logged in');
  }

  try {
    const { workspaceId, updates } = data;
    const workspaceRef = db.collection(COLLECTION_NAMES.WORKSPACES).doc(workspaceId);
    const workspace = await workspaceRef.get();

    if (!workspace.exists) {
      throw new functions.https.HttpsError('not-found', 'Workspace not found');
    }

    if (workspace.data().userId !== context.auth.userId) {
      throw new functions.https.HttpsError('permission-denied', 'Not authorized to update this workspace');
    }

    const updateData = {
      ...updates,
      updatedAt: admin.firestore.FieldValue.serverTimestamp()
    };

    await workspaceRef.update(updateData);

    return { success: true };
  } catch (error) {
    console.error('Error updating workspace:', error);
    throw new functions.https.HttpsError('internal', 'Failed to update workspace');
  }
});

/**
 * Delete workspace
 */
exports.deleteWorkspace = functions.https.onCall(async (data, context) => {
  if (!context.auth) {
    throw new functions.https.HttpsError('unauthenticated', 'User must be logged in');
  }

  try {
    const { workspaceId } = data;
    const workspaceRef = db.collection(COLLECTION_NAMES.WORKSPACES).doc(workspaceId);
    const workspace = await workspaceRef.get();

    if (!workspace.exists) {
      throw new functions.https.HttpsError('not-found', 'Workspace not found');
    }

    if (workspace.data().userId !== context.auth.userId) {
      throw new functions.https.HttpsError('permission-denied', 'Not authorized to delete this workspace');
    }

    // Archive workspace to history
    await db.collection(COLLECTION_NAMES.WORKSPACE_HISTORY).add({
      ...workspace.data(),
      deletedAt: admin.firestore.FieldValue.serverTimestamp()
    });

    // Delete workspace
    await workspaceRef.delete();

    return { success: true };
  } catch (error) {
    console.error('Error deleting workspace:', error);
    throw new functions.https.HttpsError('internal', 'Failed to delete workspace');
  }
});

/**
 * Get user's workspaces
 */
exports.getWorkspaces = functions.https.onCall(async (data, context) => {
  if (!context.auth) {
    throw new functions.https.HttpsError('unauthenticated', 'User must be logged in');
  }

  try {
    const { userId } = context.auth;
    const workspacesSnapshot = await db.collection(COLLECTION_NAMES.WORKSPACES)
      .where('userId', '==', userId)
      .orderBy('updatedAt', 'desc')
      .get();

    const workspaces = workspacesSnapshot.docs.map(doc => ({
      id: doc.id,
      ...doc.data()
    }));

    return { success: true, workspaces };
  } catch (error) {
    console.error('Error getting workspaces:', error);
    throw new functions.https.HttpsError('internal', 'Failed to get workspaces');
  }
});

/**
 * Record workspace usage
 */
exports.recordWorkspaceUsage = functions.https.onCall(async (data, context) => {
  if (!context.auth) {
    throw new functions.https.HttpsError('unauthenticated', 'User must be logged in');
  }

  try {
    const { workspaceId, productivityScore } = data;
    const workspaceRef = db.collection(COLLECTION_NAMES.WORKSPACES).doc(workspaceId);
    const workspace = await workspaceRef.get();

    if (!workspace.exists) {
      throw new functions.https.HttpsError('not-found', 'Workspace not found');
    }

    const currentStats = workspace.data().stats || {
      usageCount: 0,
      averageProductivity: 0
    };

    const newStats = {
      usageCount: currentStats.usageCount + 1,
      lastUsed: admin.firestore.FieldValue.serverTimestamp(),
      averageProductivity: calculateNewAverage(
        currentStats.averageProductivity,
        currentStats.usageCount,
        productivityScore
      )
    };

    await workspaceRef.update({
      'stats': newStats,
      updatedAt: admin.firestore.FieldValue.serverTimestamp()
    });

    return { success: true, stats: newStats };
  } catch (error) {
    console.error('Error recording workspace usage:', error);
    throw new functions.https.HttpsError('internal', 'Failed to record workspace usage');
  }
});

/**
 * Import workspace
 */
exports.importWorkspace = functions.https.onCall(async (data, context) => {
  if (!context.auth) {
    throw new functions.https.HttpsError('unauthenticated', 'User must be logged in');
  }

  try {
    const { workspace } = data;
    const { userId } = context.auth;

    // Validate workspace structure
    if (!workspace.name || !workspace.tabs) {
      throw new functions.https.HttpsError('invalid-argument', 'Invalid workspace structure');
    }

    const workspaceData = {
      ...workspace,
      userId,
      importedAt: admin.firestore.FieldValue.serverTimestamp(),
      createdAt: admin.firestore.FieldValue.serverTimestamp(),
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      stats: {
        usageCount: 0,
        lastUsed: null,
        averageProductivity: 0
      }
    };

    const workspaceRef = db.collection(COLLECTION_NAMES.WORKSPACES).doc();
    await workspaceRef.set(workspaceData);

    return {
      success: true,
      workspaceId: workspaceRef.id,
      workspace: { id: workspaceRef.id, ...workspaceData }
    };
  } catch (error) {
    console.error('Error importing workspace:', error);
    throw new functions.https.HttpsError('internal', 'Failed to import workspace');
  }
});

/**
 * Export workspace
 */
exports.exportWorkspace = functions.https.onCall(async (data, context) => {
  if (!context.auth) {
    throw new functions.https.HttpsError('unauthenticated', 'User must be logged in');
  }

  try {
    const { workspaceId } = data;
    const workspaceRef = db.collection(COLLECTION_NAMES.WORKSPACES).doc(workspaceId);
    const workspace = await workspaceRef.get();

    if (!workspace.exists) {
      throw new functions.https.HttpsError('not-found', 'Workspace not found');
    }

    if (workspace.data().userId !== context.auth.userId) {
      throw new functions.https.HttpsError('permission-denied', 'Not authorized to export this workspace');
    }

    const exportData = {
      ...workspace.data(),
      exportedAt: admin.firestore.FieldValue.serverTimestamp(),
      version: '1.0'
    };

    // Remove sensitive/internal data
    delete exportData.userId;
    delete exportData.stats;

    return { success: true, workspace: exportData };
  } catch (error) {
    console.error('Error exporting workspace:', error);
    throw new functions.https.HttpsError('internal', 'Failed to export workspace');
  }
});

/**
 * Calculate new average
 */
function calculateNewAverage(currentAverage, count, newValue) {
  return ((currentAverage * count) + newValue) / (count + 1);
}

/**
 * Get workspace analytics
 */
exports.getWorkspaceAnalytics = functions.https.onCall(async (data, context) => {
  if (!context.auth) {
    throw new functions.https.HttpsError('unauthenticated', 'User must be logged in');
  }

  try {
    const { workspaceId, period = 'week' } = data;
    const workspaceRef = db.collection(COLLECTION_NAMES.WORKSPACES).doc(workspaceId);
    const workspace = await workspaceRef.get();

    if (!workspace.exists) {
      throw new functions.https.HttpsError('not-found', 'Workspace not found');
    }

    if (workspace.data().userId !== context.auth.userId) {
      throw new functions.https.HttpsError('permission-denied', 'Not authorized to view analytics');
    }

    const analytics = await calculateWorkspaceAnalytics(workspaceId, period);
    return { success: true, analytics };
  } catch (error) {
    console.error('Error getting workspace analytics:', error);
    throw new functions.https.HttpsError('internal', 'Failed to get workspace analytics');
  }
});

/**
 * Calculate workspace analytics
 */
async function calculateWorkspaceAnalytics(workspaceId, period) {
  const now = admin.firestore.Timestamp.now();
  const periodStart = getPeriodStart(now, period);

  const usageSnapshot = await db.collection(COLLECTION_NAMES.WORKSPACE_HISTORY)
    .where('workspaceId', '==', workspaceId)
    .where('timestamp', '>=', periodStart)
    .orderBy('timestamp', 'desc')
    .get();

  const usage = usageSnapshot.docs.map(doc => doc.data());

  return {
    totalUsage: usage.length,
    averageProductivity: calculateAverageProductivity(usage),
    usageByDay: aggregateUsageByDay(usage),
    productivityTrend: calculateProductivityTrend(usage),
    commonPatterns: identifyCommonPatterns(usage)
  };
}

/**
 * Get period start timestamp
 */
function getPeriodStart(now, period) {
  const date = now.toDate();
  switch (period) {
    case 'day':
      date.setHours(0, 0, 0, 0);
      break;
    case 'week':
      date.setDate(date.getDate() - date.getDay());
      date.setHours(0, 0, 0, 0);
      break;
    case 'month':
      date.setDate(1);
      date.setHours(0, 0, 0, 0);
      break;
    default:
      date.setDate(date.getDate() - 30);
  }
  return admin.firestore.Timestamp.fromDate(date);
}

/**
 * Calculate average productivity from usage data
 */
function calculateAverageProductivity(usage) {
  if (usage.length === 0) return 0;
  return usage.reduce((acc, session) => acc + (session.productivityScore || 0), 0) / usage.length;
}

/**
 * Aggregate usage by day
 */
function aggregateUsageByDay(usage) {
  const byDay = {};
  usage.forEach(session => {
    const day = session.timestamp.toDate().toISOString().split('T')[0];
    if (!byDay[day]) {
      byDay[day] = {
        count: 0,
        totalProductivity: 0
      };
    }
    byDay[day].count++;
    byDay[day].totalProductivity += session.productivityScore || 0;
  });

  return Object.entries(byDay).map(([day, stats]) => ({
    day,
    count: stats.count,
    averageProductivity: stats.totalProductivity / stats.count
  }));
}

/**
 * Calculate productivity trend
 */
function calculateProductivityTrend(usage) {
  if (usage.length < 2) return null;

  const sortedUsage = [...usage].sort((a, b) => a.timestamp - b.timestamp);
  const productivityScores = sortedUsage.map(session => session.productivityScore || 0);

  const trend = {
    direction: 'neutral',
    strength: 0
  };

  // Calculate trend using linear regression
  const n = productivityScores.length;
  const sumX = (n * (n - 1)) / 2;
  const sumY = productivityScores.reduce((acc, score) => acc + score, 0);
  const sumXY = productivityScores.reduce((acc, score, i) => acc + (score * i), 0);
  const sumXX = (n * (n - 1) * (2 * n - 1)) / 6;

  const slope = (n * sumXY - sumX * sumY) / (n * sumXX - sumX * sumX);
  
  trend.direction = slope > 0 ? 'increasing' : slope < 0 ? 'decreasing' : 'neutral';
  trend.strength = Math.abs(slope) * 100;

  return trend;
}

/**
 * Identify common usage patterns
 */
function identifyCommonPatterns(usage) {
  const patterns = {
    timeOfDay: analyzeTimeOfDay(usage),
    sessionDuration: analyzeSessionDuration(usage),
    tabPatterns: analyzeTabPatterns(usage)
  };

  return patterns;
}

/**
 * Analyze time of day patterns
 */
function analyzeTimeOfDay(usage) {
  const hourCounts = new Array(24).fill(0);
  const hourProductivity = new Array(24).fill(0);

  usage.forEach(session => {
    const hour = session.timestamp.toDate().getHours();
    hourCounts[hour]++;
    hourProductivity[hour] += session.productivityScore || 0;
  });

  return hourCounts.map((count, hour) => ({
    hour,
    count,
    averageProductivity: count > 0 ? hourProductivity[hour] / count : 0
  })).sort((a, b) => b.averageProductivity - a.averageProductivity);
}

/**
* Analyze session duration patterns
*/
function analyzeSessionDuration(usage) {
    const durationBuckets = {
      short: { min: 0, max: 30, count: 0, totalProductivity: 0 }, // 0-30 minutes
      medium: { min: 30, max: 60, count: 0, totalProductivity: 0 }, // 30-60 minutes
      long: { min: 60, max: 120, count: 0, totalProductivity: 0 }, // 1-2 hours
      extended: { min: 120, max: Infinity, count: 0, totalProductivity: 0 } // 2+ hours
    };
   
    usage.forEach(session => {
      const durationMinutes = session.duration / (60 * 1000);
      const productivity = session.productivityScore || 0;
   
      for (const [key, bucket] of Object.entries(durationBuckets)) {
        if (durationMinutes >= bucket.min && durationMinutes < bucket.max) {
          bucket.count++;
          bucket.totalProductivity += productivity;
          break;
        }
      }
    });
   
    return Object.entries(durationBuckets).map(([key, bucket]) => ({
      type: key,
      range: `${bucket.min}-${bucket.max === Infinity ? '∞' : bucket.max} minutes`,
      count: bucket.count,
      averageProductivity: bucket.count > 0 ? bucket.totalProductivity / bucket.count : 0
    })).sort((a, b) => b.averageProductivity - a.averageProductivity);
   }
   
   /**
   * Analyze tab patterns
   */
   function analyzeTabPatterns(usage) {
    const tabPatterns = {
      domains: new Map(),
      groupings: new Map(),
      transitions: new Map()
    };
   
    usage.forEach(session => {
      // Analyze domain frequencies
      session.tabs?.forEach(tab => {
        try {
          const domain = new URL(tab.url).hostname;
          tabPatterns.domains.set(
            domain, 
            (tabPatterns.domains.get(domain) || 0) + 1
          );
        } catch (error) {
          console.error('Error parsing URL:', tab.url);
        }
      });
   
      // Analyze tab groupings
      session.groups?.forEach(group => {
        tabPatterns.groupings.set(
          group.name,
          (tabPatterns.groupings.get(group.name) || 0) + 1
        );
      });
   
      // Analyze tab transitions
      if (session.tabHistory) {
        for (let i = 1; i < session.tabHistory.length; i++) {
          const transition = `${session.tabHistory[i-1].domain}->${session.tabHistory[i].domain}`;
          tabPatterns.transitions.set(
            transition,
            (tabPatterns.transitions.get(transition) || 0) + 1
          );
        }
      }
    });
   
    return {
      topDomains: Array.from(tabPatterns.domains.entries())
        .sort(([, a], [, b]) => b - a)
        .slice(0, 10)
        .map(([domain, count]) => ({ domain, count })),
   
      commonGroups: Array.from(tabPatterns.groupings.entries())
        .sort(([, a], [, b]) => b - a)
        .slice(0, 5)
        .map(([name, count]) => ({ name, count })),
   
      frequentTransitions: Array.from(tabPatterns.transitions.entries())
        .sort(([, a], [, b]) => b - a)
        .slice(0, 5)
        .map(([transition, count]) => ({ transition, count }))
    };
   }
   
   /**
   * Get workspace recommendations
   */
   exports.getWorkspaceRecommendations = functions.https.onCall(async (data, context) => {
    if (!context.auth) {
      throw new functions.https.HttpsError('unauthenticated', 'User must be logged in');
    }
   
    try {
      const { workspaceId } = data;
      const analytics = await calculateWorkspaceAnalytics(workspaceId, 'month');
      const recommendations = generateWorkspaceRecommendations(analytics);
   
      return { success: true, recommendations };
    } catch (error) {
      console.error('Error getting workspace recommendations:', error);
      throw new functions.https.HttpsError('internal', 'Failed to get recommendations');
    }
   });
   
   /**
   * Generate workspace recommendations
   */
   function generateWorkspaceRecommendations(analytics) {
    const recommendations = [];
   
    // Time of day recommendations
    const bestHours = analytics.patterns.timeOfDay
      .filter(hour => hour.averageProductivity > 80)
      .slice(0, 3);
   
    if (bestHours.length > 0) {
      recommendations.push({
        type: 'timing',
        title: 'Optimal Working Hours',
        description: `You're most productive during: ${
          bestHours.map(h => `${h.hour}:00`).join(', ')
        }`,
        confidence: bestHours[0].averageProductivity / 100
      });
    }
   
    // Session duration recommendations
    const optimalDuration = analytics.patterns.sessionDuration[0];
    if (optimalDuration) {
      recommendations.push({
        type: 'duration',
        title: 'Session Duration',
        description: `Consider ${optimalDuration.range} sessions for best results`,
        confidence: optimalDuration.averageProductivity / 100
      });
    }
   
    // Tab management recommendations
    const { topDomains, commonGroups } = analytics.patterns.tabPatterns;
    if (topDomains.length > 0 && commonGroups.length > 0) {
      recommendations.push({
        type: 'organization',
        title: 'Tab Organization',
        description: `Consider grouping ${
          topDomains.slice(0, 3).map(d => d.domain).join(', ')
        } tabs together`,
        confidence: 0.8
      });
    }
   
    // Productivity trend recommendations
    if (analytics.productivityTrend) {
      const { direction, strength } = analytics.productivityTrend;
      if (direction !== 'neutral') {
        recommendations.push({
          type: 'trend',
          title: 'Productivity Trend',
          description: `Your productivity is ${direction} (${strength.toFixed(1)}% trend)`,
          suggestion: direction === 'decreasing' 
            ? 'Consider reviewing your recent workspace changes'
            : 'Keep up your current workflow patterns',
          confidence: Math.min(strength / 100, 1)
        });
      }
    }
   
    return recommendations;
   }
   
   // Export all functions
   module.exports = {
    createWorkspace,
    updateWorkspace,
    deleteWorkspace,
    getWorkspaces,
    recordWorkspaceUsage,
    importWorkspace,
    exportWorkspace,
    getWorkspaceAnalytics,
    getWorkspaceRecommendations,
    // Helper functions for testing
    calculateWorkspaceAnalytics,
    generateWorkspaceRecommendations
   };
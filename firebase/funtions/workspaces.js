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
    return { success: false, error: 'Authentication required' };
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
    return {
      success: false,
      error: error.message
    };
  }
});

/**
 * Update workspace
 */
exports.updateWorkspace = functions.https.onCall(async (data, context) => {
  if (!context.auth) {
    return { success: false, error: 'Authentication required' };
  }

  try {
    const { workspaceId, updates } = data;
    const workspaceRef = db.collection(COLLECTION_NAMES.WORKSPACES).doc(workspaceId);
    const workspace = await workspaceRef.get();

    if (!workspace.exists) {
      return { success: false, error: 'Workspace not found' };
    }

    if (workspace.data().userId !== context.auth.userId) {
      return { success: false, error: 'Not authorized' };
    }

    const updateData = {
      ...updates,
      updatedAt: admin.firestore.FieldValue.serverTimestamp()
    };

    await workspaceRef.update(updateData);

    return { success: true };
  } catch (error) {
    console.error('Error updating workspace:', error);
    return {
      success: false,
      error: error.message
    };
  }
});

/**
 * Delete workspace
 */
exports.deleteWorkspace = functions.https.onCall(async (data, context) => {
  if (!context.auth) {
    return { success: false, error: 'Authentication required' };
  }

  try {
    const { workspaceId } = data;
    const workspaceRef = db.collection(COLLECTION_NAMES.WORKSPACES).doc(workspaceId);
    const workspace = await workspaceRef.get();

    if (!workspace.exists) {
      return { success: false, error: 'Workspace not found' };
    }

    if (workspace.data().userId !== context.auth.userId) {
      return { success: false, error: 'Not authorized' };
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
    return {
      success: false,
      error: error.message
    };
  }
});

/**
 * Get user's workspaces
 */
exports.getWorkspaces = functions.https.onCall(async (data, context) => {
  if (!context.auth) {
    return { success: false, error: 'Authentication required' };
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
    return {
      success: false,
      error: error.message
    };
  }
});

/**
 * Record workspace usage
 */
exports.recordWorkspaceUsage = functions.https.onCall(async (data, context) => {
  if (!context.auth) {
    return { success: false, error: 'Authentication required' };
  }

  try {
    const { workspaceId, productivityScore } = data;
    const workspaceRef = db.collection(COLLECTION_NAMES.WORKSPACES).doc(workspaceId);
    const workspace = await workspaceRef.get();

    if (!workspace.exists) {
      return { success: false, error: 'Workspace not found' };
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
    return {
      success: false,
      error: error.message
    };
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
    return { success: false, error: 'Authentication required' };
  }

  try {
    const { workspaceId, period = 'week' } = data;
    const workspace = await db.collection(COLLECTION_NAMES.WORKSPACES)
      .doc(workspaceId)
      .get();

    if (!workspace.exists) {
      return { success: false, error: 'Workspace not found' };
    }

    if (workspace.data().userId !== context.auth.userId) {
      return { success: false, error: 'Not authorized' };
    }

    const analytics = await calculateWorkspaceAnalytics(workspaceId, period);
    return { success: true, analytics };
  } catch (error) {
    console.error('Error getting workspace analytics:', error);
    return {
      success: false,
      error: error.message
    };
  }
});

/**
 * Import workspace
 */
exports.importWorkspace = functions.https.onCall(async (data, context) => {
  if (!context.auth) {
    return { success: false, error: 'Authentication required' };
  }

  try {
    const { workspace } = data;
    const { userId } = context.auth;

    // Validate workspace structure
    if (!workspace.name || !workspace.tabs) {
      return { success: false, error: 'Invalid workspace structure' };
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
    return {
      success: false,
      error: error.message
    };
  }
});

/**
 * Export workspace
 */
exports.exportWorkspace = functions.https.onCall(async (data, context) => {
  if (!context.auth) {
    return { success: false, error: 'Authentication required' };
  }

  try {
    const { workspaceId } = data;
    const workspace = await db.collection(COLLECTION_NAMES.WORKSPACES)
      .doc(workspaceId)
      .get();

    if (!workspace.exists) {
      return { success: false, error: 'Workspace not found' };
    }

    if (workspace.data().userId !== context.auth.userId) {
      return { success: false, error: 'Not authorized' };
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
    return {
      success: false,
      error: error.message
    };
  }
});

// Export all functions
module.exports = {
  createWorkspace,
  updateWorkspace,
  deleteWorkspace,
  getWorkspaces,
  recordWorkspaceUsage,
  importWorkspace,
  exportWorkspace,
  getWorkspaceAnalytics
};
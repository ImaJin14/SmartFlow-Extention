// src/utils/storageUtils.js

import { doc, getDoc, setDoc, deleteDoc, collection, query, where, getDocs } from 'firebase/firestore';
import { db } from '../../firebase/firebase';

// Storage keys
const STORAGE_KEYS = {
  FOCUS_SESSION: 'focusSession',
  FOCUS_HISTORY: 'focusHistory',
  SETTINGS: 'settings',
  WORKSPACES: 'workspaces',
  ANALYTICS: 'analytics',
  USER_PREFERENCES: 'userPreferences',
  CACHE: 'cache'
};

// Cache configuration
const CACHE_CONFIG = {
  maxAge: 5 * 60 * 1000, // 5 minutes
  maxItems: 100
};

class StorageManager {
  constructor() {
    this.memoryCache = new Map();
    this.initializeStorageListeners();
  }

  initializeStorageListeners() {
    // Listen for changes in chrome.storage
    chrome.storage.onChanged.addListener((changes, namespace) => {
      for (let [key, { oldValue, newValue }] of Object.entries(changes)) {
        // Update cache if needed
        if (this.memoryCache.has(key)) {
          if (newValue === undefined) {
            this.memoryCache.delete(key);
          } else {
            this.memoryCache.set(key, {
              value: newValue,
              timestamp: Date.now()
            });
          }
        }
      }
    });
  }

  async get(key, options = {}) {
    try {
      const { useCache = true, forceFresh = false } = options;

      // Check memory cache first
      if (useCache && !forceFresh) {
        const cached = this.memoryCache.get(key);
        if (cached && (Date.now() - cached.timestamp < CACHE_CONFIG.maxAge)) {
          return cached.value;
        }
      }

      // Try chrome.storage first
      if (chrome?.storage?.local) {
        const result = await new Promise((resolve) => {
          chrome.storage.local.get([key], (result) => {
            resolve(result[key]);
          });
        });

        if (result !== undefined) {
          // Update cache
          this.updateCache(key, result);
          return result;
        }
      }

      // Fallback to Firestore
      const docRef = doc(db, 'storage', key);
      const docSnap = await getDoc(docRef);
      const value = docSnap.exists() ? docSnap.data().value : null;

      // Update cache
      this.updateCache(key, value);

      return value;
    } catch (error) {
      console.error('Error getting from storage:', error);
      throw error;
    }
  }

  async set(key, value, options = {}) {
    try {
      const { synchronized = false } = options;

      // Update memory cache
      this.updateCache(key, value);

      // Update chrome.storage if available
      if (chrome?.storage?.local) {
        await new Promise((resolve) => {
          chrome.storage.local.set({ [key]: value }, resolve);
        });
      }

      // Update Firestore if synchronized
      if (synchronized) {
        const docRef = doc(db, 'storage', key);
        await setDoc(docRef, { value, updatedAt: new Date().toISOString() });
      }
    } catch (error) {
      console.error('Error setting in storage:', error);
      throw error;
    }
  }

  async remove(key, options = {}) {
    try {
      const { synchronized = false } = options;

      // Remove from memory cache
      this.memoryCache.delete(key);

      // Remove from chrome.storage if available
      if (chrome?.storage?.local) {
        await new Promise((resolve) => {
          chrome.storage.local.remove(key, resolve);
        });
      }

      // Remove from Firestore if synchronized
      if (synchronized) {
        const docRef = doc(db, 'storage', key);
        await deleteDoc(docRef);
      }
    } catch (error) {
      console.error('Error removing from storage:', error);
      throw error;
    }
  }

  async getMany(keys, options = {}) {
    try {
      const results = {};
      await Promise.all(
        keys.map(async (key) => {
          results[key] = await this.get(key, options);
        })
      );
      return results;
    } catch (error) {
      console.error('Error getting multiple keys:', error);
      throw error;
    }
  }

  async setMany(items, options = {}) {
    try {
      await Promise.all(
        Object.entries(items).map(([key, value]) => 
          this.set(key, value, options)
        )
      );
    } catch (error) {
      console.error('Error setting multiple items:', error);
      throw error;
    }
  }

  async clear(options = {}) {
    try {
      const { synchronized = false } = options;

      // Clear memory cache
      this.memoryCache.clear();

      // Clear chrome.storage if available
      if (chrome?.storage?.local) {
        await new Promise((resolve) => {
          chrome.storage.local.clear(resolve);
        });
      }

      // Clear Firestore if synchronized
      if (synchronized) {
        const snapshot = await getDocs(collection(db, 'storage'));
        await Promise.all(
          snapshot.docs.map(doc => deleteDoc(doc.ref))
        );
      }
    } catch (error) {
      console.error('Error clearing storage:', error);
      throw error;
    }
  }

  async sync() {
    try {
      // Get all data from Firestore
      const snapshot = await getDocs(collection(db, 'storage'));
      const firestoreData = {};
      snapshot.forEach(doc => {
        firestoreData[doc.id] = doc.data().value;
      });

      // Get all data from chrome.storage
      const chromeData = await new Promise((resolve) => {
        chrome.storage.local.get(null, resolve);
      });

      // Merge data (prefer Firestore data)
      const mergedData = { ...chromeData, ...firestoreData };

      // Update chrome.storage
      await new Promise((resolve) => {
        chrome.storage.local.set(mergedData, resolve);
      });

      // Update memory cache
      Object.entries(mergedData).forEach(([key, value]) => {
        this.updateCache(key, value);
      });

      return mergedData;
    } catch (error) {
      console.error('Error syncing storage:', error);
      throw error;
    }
  }

  updateCache(key, value) {
    // Update cache
    this.memoryCache.set(key, {
      value,
      timestamp: Date.now()
    });

    // Cleanup old cache entries if needed
    if (this.memoryCache.size > CACHE_CONFIG.maxItems) {
      const oldestKey = Array.from(this.memoryCache.entries())
        .sort(([, a], [, b]) => a.timestamp - b.timestamp)[0][0];
      this.memoryCache.delete(oldestKey);
    }
  }

  // Focus-specific storage methods
  async getFocusSession() {
    return this.get(STORAGE_KEYS.FOCUS_SESSION);
  }

  async setFocusSession(session) {
    return this.set(STORAGE_KEYS.FOCUS_SESSION, session, { synchronized: true });
  }

  async getFocusHistory() {
    return this.get(STORAGE_KEYS.FOCUS_HISTORY, { synchronized: true }) || [];
  }

  async addFocusHistory(session) {
    const history = await this.getFocusHistory();
    history.push(session);
    return this.set(STORAGE_KEYS.FOCUS_HISTORY, history, { synchronized: true });
  }

  async getSettings() {
    return this.get(STORAGE_KEYS.SETTINGS, { synchronized: true });
  }

  async setSettings(settings) {
    return this.set(STORAGE_KEYS.SETTINGS, settings, { synchronized: true });
  }

  // Workspace-specific storage methods
  async getWorkspaces() {
    return this.get(STORAGE_KEYS.WORKSPACES, { synchronized: true }) || [];
  }

  async setWorkspace(workspace) {
    const workspaces = await this.getWorkspaces();
    const index = workspaces.findIndex(w => w.id === workspace.id);
    
    if (index !== -1) {
      workspaces[index] = workspace;
    } else {
      workspaces.push(workspace);
    }

    return this.set(STORAGE_KEYS.WORKSPACES, workspaces, { synchronized: true });
  }

  // Analytics-specific storage methods
  async getAnalytics() {
    return this.get(STORAGE_KEYS.ANALYTICS, { synchronized: true }) || {
      sessions: [],
      metrics: {},
      lastUpdated: null
    };
  }

  async updateAnalytics(data) {
    const analytics = await this.getAnalytics();
    const updated = {
      ...analytics,
      ...data,
      lastUpdated: new Date().toISOString()
    };
    return this.set(STORAGE_KEYS.ANALYTICS, updated, { synchronized: true });
  }
}

// Create storage manager instance
const storageManager = new StorageManager();

// Export storage methods
export const getStorage = (key, options) => storageManager.get(key, options);
export const setStorage = (key, value, options) => storageManager.set(key, value, options);
export const removeStorage = (key, options) => storageManager.remove(key, options);
export const getManyStorage = (keys, options) => storageManager.getMany(keys, options);
export const setManyStorage = (items, options) => storageManager.setMany(items, options);
export const clearStorage = (options) => storageManager.clear(options);
export const syncStorage = () => storageManager.sync();

// Export focus-specific methods
export const getFocusSession = () => storageManager.getFocusSession();
export const setFocusSession = (session) => storageManager.setFocusSession(session);
export const getFocusHistory = () => storageManager.getFocusHistory();
export const addFocusHistory = (session) => storageManager.addFocusHistory(session);
export const getSettings = () => storageManager.getSettings();
export const setSettings = (settings) => storageManager.setSettings(settings);

// Export workspace-specific methods
export const getWorkspaces = () => storageManager.getWorkspaces();
export const setWorkspace = (workspace) => storageManager.setWorkspace(workspace);

// Export analytics-specific methods
export const getAnalytics = () => storageManager.getAnalytics();
export const updateAnalytics = (data) => storageManager.updateAnalytics(data);

export default {
  getStorage,
  setStorage,
  removeStorage,
  getManyStorage,
  setManyStorage,
  clearStorage,
  syncStorage,
  getFocusSession,
  setFocusSession,
  getFocusHistory,
  addFocusHistory,
  getSettings,
  setSettings,
  getWorkspaces,
  setWorkspace,
  getAnalytics,
  updateAnalytics
};
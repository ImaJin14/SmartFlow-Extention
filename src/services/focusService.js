// src/services/focusService.js

import { getStorage, setStorage } from '../utils/storageUtils';
import { analyticsService } from './analyticsService';
import { workspaceService } from './workspaceService';

class FocusService {
  constructor() {
    this.DEFAULT_SETTINGS = {
      focusModeSettings: {
        autoCloseDistracting: true,
        allowedDomains: ['docs.', 'github.', 'gitlab.', 'notion.'],
        defaultDuration: 25,
        breakDuration: 5,
        breakReminders: true,
        autoStartBreaks: false,
        progressNotifications: true,
        theme: 'minimal'
      },
      workspaceSettings: {
        autoSave: true,
        saveInterval: 15,
        autoRestore: true
      },
      analyticsSettings: {
        enabled: true,
        shareAnonymousData: false,
        retentionPeriod: 30
      },
      general: {
        autoGroupTabs: true,
        darkMode: false,
        notifications: true
      }
    };

    this.STORAGE_KEYS = {
      CURRENT_SESSION: 'focusMode',
      HISTORY: 'focusHistory',
      SETTINGS: 'settings'
    };
  }

  async getCurrentSession() {
    try {
      const session = await getStorage(this.STORAGE_KEYS.CURRENT_SESSION);
      console.log('Retrieved current session:', session);
      return session || null;
    } catch (error) {
      console.error('Error getting current session:', error);
      return null;
    }
  }

  async startSession(duration) {
    try {
      const settings = await this.getSettings();
      const workspace = await workspaceService.captureCurrentWorkspace();
      
      // Set up new session
      const session = {
        active: true,
        duration,
        startTime: Date.now(),
        settings,
        workspace: workspace.id,
        breaks: [],
        interruptions: [],
        totalPausedTime: 0,
        progress: {
          focusTime: 0,
          breakTime: 0,
          completedIntervals: 0
        }
      };

      // Store session
      await setStorage(this.STORAGE_KEYS.CURRENT_SESSION, session);
      
      // Initialize analytics
      await analyticsService.trackSessionStart(session);

      console.log('Started new session:', session);
      return session;
    } catch (error) {
      console.error('Error starting focus session:', error);
      throw error;
    }
  }

  async endSession(completed = true) {
    try {
      const session = await this.getCurrentSession();
      if (!session) return null;

      // Calculate final metrics
      const endTime = Date.now();
      const actualDuration = endTime - session.startTime - (session.totalPausedTime || 0);

      const finalSession = {
        ...session,
        completed,
        endTime,
        actualDuration,
        metrics: {
          focusTime: actualDuration - (session.progress.breakTime || 0),
          breakTime: session.progress.breakTime || 0,
          interruptions: session.interruptions.length,
          completedIntervals: session.progress.completedIntervals
        }
      };

      // Store in history
      const history = await getStorage(this.STORAGE_KEYS.HISTORY) || [];
      history.push(finalSession);
      await setStorage(this.STORAGE_KEYS.HISTORY, history);

      // Clear current session
      await setStorage(this.STORAGE_KEYS.CURRENT_SESSION, null);

      // Track analytics
      await analyticsService.trackSessionEnd(finalSession);

      console.log('Ended session:', finalSession);
      return finalSession;
    } catch (error) {
      console.error('Error ending focus session:', error);
      throw error;
    }
  }

  async pauseSession() {
    try {
      const session = await this.getCurrentSession();
      if (!session) return null;

      session.paused = true;
      session.pauseStartTime = Date.now();
      await setStorage(this.STORAGE_KEYS.CURRENT_SESSION, session);

      console.log('Paused session:', session);
      return session;
    } catch (error) {
      console.error('Error pausing session:', error);
      throw error;
    }
  }

  async resumeSession() {
    try {
      const session = await this.getCurrentSession();
      if (!session || !session.paused) return null;

      const pauseDuration = Date.now() - session.pauseStartTime;
      session.paused = false;
      session.pauseStartTime = null;
      session.totalPausedTime = (session.totalPausedTime || 0) + pauseDuration;

      await setStorage(this.STORAGE_KEYS.CURRENT_SESSION, session);

      console.log('Resumed session:', session);
      return session;
    } catch (error) {
      console.error('Error resuming session:', error);
      throw error;
    }
  }

  async getTimeRemaining() {
    try {
      const session = await this.getCurrentSession();
      if (!session) return null;

      const now = Date.now();
      const elapsed = now - session.startTime - (session.totalPausedTime || 0);
      const remaining = (session.duration * 60 * 1000) - elapsed;
      
      console.log('Time remaining:', Math.max(0, Math.floor(remaining / 1000)));
      return Math.max(0, Math.floor(remaining / 1000)); // Return remaining seconds
    } catch (error) {
      console.error('Error getting time remaining:', error);
      return null;
    }
  }

  async startBreak() {
    try {
      const session = await this.getCurrentSession();
      if (!session) return null;

      const breakStart = {
        startTime: Date.now(),
        duration: session.settings.focusModeSettings.breakDuration * 60 * 1000
      };

      session.breaks.push(breakStart);
      session.currentBreak = breakStart;

      await setStorage(this.STORAGE_KEYS.CURRENT_SESSION, session);
      console.log('Started break:', session);
      return session;
    } catch (error) {
      console.error('Error starting break:', error);
      throw error;
    }
  }

  async endBreak() {
    try {
      const session = await this.getCurrentSession();
      if (!session || !session.currentBreak) return null;

      const breakEnd = Date.now();
      const breakDuration = breakEnd - session.currentBreak.startTime;

      session.currentBreak.endTime = breakEnd;
      session.currentBreak.actualDuration = breakDuration;
      session.currentBreak = null;
      session.progress.breakTime = (session.progress.breakTime || 0) + breakDuration;

      await setStorage(this.STORAGE_KEYS.CURRENT_SESSION, session);
      console.log('Ended break:', session);
      return session;
    } catch (error) {
      console.error('Error ending break:', error);
      throw error;
    }
  }

  async recordInterruption(type, details) {
    try {
      const session = await this.getCurrentSession();
      if (!session) return null;

      const interruption = {
        type,
        details,
        timestamp: Date.now()
      };

      session.interruptions.push(interruption);
      await setStorage(this.STORAGE_KEYS.CURRENT_SESSION, session);

      console.log('Recorded interruption:', session);
      return session;
    } catch (error) {
      console.error('Error recording interruption:', error);
      throw error;
    }
  }

  async getSettings() {
    try {
      const settings = await getStorage(this.STORAGE_KEYS.SETTINGS);
      return settings || this.DEFAULT_SETTINGS;
    } catch (error) {
      console.error('Error getting settings:', error);
      return this.DEFAULT_SETTINGS;
    }
  }

  async updateSettings(newSettings) {
    try {
      const settings = {
        ...this.DEFAULT_SETTINGS,
        ...newSettings
      };
      await setStorage(this.STORAGE_KEYS.SETTINGS, settings);
      return settings;
    } catch (error) {
      console.error('Error updating settings:', error);
      throw error;
    }
  }

  async getSessionHistory(limit = 10) {
    try {
      const history = await getStorage(this.STORAGE_KEYS.HISTORY) || [];
      return history.slice(-limit);
    } catch (error) {
      console.error('Error getting session history:', error);
      return [];
    }
  }

  async clearHistory() {
    try {
      await setStorage(this.STORAGE_KEYS.HISTORY, []);
    } catch (error) {
      console.error('Error clearing history:', error);
      throw error;
    }
  }

  async isProductiveTab(tab) {
    try {
      const settings = await this.getSettings();
      const allowedDomains = settings.focusModeSettings.allowedDomains;
      const url = new URL(tab.url);
      return allowedDomains.some(domain => url.hostname.includes(domain));
    } catch (error) {
      console.error('Error checking productive tab:', error);
      return false;
    }
  }
}

export const focusService = new FocusService();
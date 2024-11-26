// src/services/analyticsService.js

import { getStorage, setStorage } from '../utils/storageUtils';
import { calculateProductivityScore } from '../utils/analyticsUtils';

class AnalyticsService {
  constructor() {
    this.STORAGE_KEYS = {
      ANALYTICS: 'analytics',
      DAILY_STATS: 'dailyStats',
      WEEKLY_STATS: 'weeklyStats',
      MONTHLY_STATS: 'monthlyStats'
    };
  }

  async trackSessionStart(session) {
    const analytics = await this.getTodayStats();
    
    analytics.sessions = analytics.sessions || [];
    analytics.sessions.push({
      id: session.id || Date.now().toString(),
      startTime: session.startTime,
      duration: session.duration,
      type: 'focus'
    });

    await this.updateTodayStats(analytics);
  }

  async trackSessionEnd(session) {
    const analytics = await this.getTodayStats();
    const sessionIndex = analytics.sessions.findIndex(s => s.id === session.id);
    
    if (sessionIndex !== -1) {
      analytics.sessions[sessionIndex] = {
        ...analytics.sessions[sessionIndex],
        endTime: session.endTime,
        completed: session.completed,
        metrics: session.metrics,
        productivityScore: calculateProductivityScore(session)
      };
    }

    await this.updateTodayStats(analytics);
    await this.aggregateStats();
  }

  async trackInterruption(type, details) {
    const analytics = await this.getTodayStats();
    
    analytics.interruptions = analytics.interruptions || [];
    analytics.interruptions.push({
      type,
      details,
      timestamp: Date.now()
    });

    await this.updateTodayStats(analytics);
  }

  async getTodayStats() {
    const date = new Date().toISOString().split('T')[0];
    const analytics = await getStorage(this.STORAGE_KEYS.DAILY_STATS) || {};
    
    if (!analytics[date]) {
      analytics[date] = {
        date,
        sessions: [],
        interruptions: [],
        productivity: {
          score: 0,
          factors: {}
        },
        metrics: {
          totalFocusTime: 0,
          completedSessions: 0,
          averageSessionLength: 0
        }
      };
    }

    return analytics[date];
  }

  async updateTodayStats(stats) {
    const date = new Date().toISOString().split('T')[0];
    const analytics = await getStorage(this.STORAGE_KEYS.DAILY_STATS) || {};
    
    analytics[date] = {
      ...analytics[date],
      ...stats,
      lastUpdated: Date.now()
    };

    await setStorage(this.STORAGE_KEYS.DAILY_STATS, analytics);
    return analytics[date];
  }

  async aggregateStats() {
    const dailyStats = await getStorage(this.STORAGE_KEYS.DAILY_STATS) || {};
    const now = new Date();

    // Weekly aggregation
    const weekStart = new Date(now.setDate(now.getDate() - now.getDay())).toISOString().split('T')[0];
    const weeklyStats = Object.values(dailyStats)
      .filter(day => day.date >= weekStart)
      .reduce(this.aggregateMetrics, {});

    await setStorage(this.STORAGE_KEYS.WEEKLY_STATS, weeklyStats);

    // Monthly aggregation
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).toISOString().split('T')[0];
    const monthlyStats = Object.values(dailyStats)
      .filter(day => day.date >= monthStart)
      .reduce(this.aggregateMetrics, {});

    await setStorage(this.STORAGE_KEYS.MONTHLY_STATS, monthlyStats);
  }

  aggregateMetrics(acc, day) {
    return {
      totalFocusTime: (acc.totalFocusTime || 0) + day.metrics.totalFocusTime,
      completedSessions: (acc.completedSessions || 0) + day.metrics.completedSessions,
      averageSessionLength: (acc.totalFocusTime + day.metrics.totalFocusTime) / 
        (acc.completedSessions + day.metrics.completedSessions || 1),
      productivity: {
        score: ((acc.productivity?.score || 0) + day.productivity.score) / 2,
        factors: this.mergeProductivityFactors(acc.productivity?.factors, day.productivity.factors)
      },
      sessions: [...(acc.sessions || []), ...day.sessions],
      interruptions: [...(acc.interruptions || []), ...day.interruptions]
    };
  }

  mergeProductivityFactors(accFactors = {}, dayFactors = {}) {
    const merged = { ...accFactors };
    
    Object.entries(dayFactors).forEach(([factor, value]) => {
      merged[factor] = merged[factor] 
        ? (merged[factor] + value) / 2 
        : value;
    });

    return merged;
  }

  async getProductivityTrend(days = 7) {
    const dailyStats = await getStorage(this.STORAGE_KEYS.DAILY_STATS) || {};
    const dates = this.getLastNDates(days);
    
    return dates.map(date => ({
      date,
      productivity: dailyStats[date]?.productivity.score || 0,
      focusTime: dailyStats[date]?.metrics.totalFocusTime || 0,
      sessions: dailyStats[date]?.sessions.length || 0
    }));
  }

  getLastNDates(n) {
    const dates = [];
    const today = new Date();
    
    for (let i = n - 1; i >= 0; i--) {
      const date = new Date(today);
      date.setDate(date.getDate() - i);
      dates.push(date.toISOString().split('T')[0]);
    }
    
    return dates;
  }

  async getAnalyticsSummary() {
    const [daily, weekly, monthly] = await Promise.all([
      this.getTodayStats(),
      getStorage(this.STORAGE_KEYS.WEEKLY_STATS),
      getStorage(this.STORAGE_KEYS.MONTHLY_STATS)
    ]);

    return {
      daily,
      weekly,
      monthly,
      trends: await this.getProductivityTrend()
    };
  }

  async clearAnalytics() {
    await Promise.all([
      setStorage(this.STORAGE_KEYS.DAILY_STATS, {}),
      setStorage(this.STORAGE_KEYS.WEEKLY_STATS, {}),
      setStorage(this.STORAGE_KEYS.MONTHLY_STATS, {})
    ]);
  }
}

export const analyticsService = new AnalyticsService();
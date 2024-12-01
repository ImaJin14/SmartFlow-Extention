// src/services/analyticsService.js

import { getStorage, setStorage } from '../utils/storageUtils';

class AnalyticsService {
  constructor() {
    this.STORAGE_KEYS = {
      ANALYTICS: 'analytics',
      DAILY_STATS: 'dailyStats',
      WEEKLY_STATS: 'weeklyStats',
      MONTHLY_STATS: 'monthlyStats',
      ACTIVITY_STATS: 'activityStats'
    };

    this.DEFAULT_STATS = {
      totalSessions: 0,
      completedSessions: 0,
      totalFocusTime: 0,
      averageProductivity: 0,
      interruptions: 0,
      events: [],
      sessions: []
    };

    this.DEFAULT_BROWSER_STATS = {
      totalActiveTime: 0,
      tabsOpened: 0,
      tabSwitches: 0,
      keystrokes: 0,
      clicks: 0,
      mouseDistance: 0,
      topSites: [],
      visitedSites: []
    };
  }

  getTimeRangeStart(timeRange) {
    const now = new Date();
    switch (timeRange) {
      case 'day':
        return new Date(now.setHours(0, 0, 0, 0)).getTime();
      case 'week':
        return new Date(now.setDate(now.getDate() - 7)).getTime();
      case 'month':
        return new Date(now.setDate(now.getDate() - 30)).getTime();
      case 'year':
        return new Date(now.setMonth(0, 1)).getTime();
      default:
        return new Date(now.setDate(now.getDate() - 7)).getTime();
    }
  }

  async trackEvent(eventName, eventData) {
    try {
      if (!eventName) return;

      const analytics = await this.getTodayStats();
      
      analytics.events = analytics.events || [];
      analytics.events.push({
        type: eventName,
        data: eventData || {},
        timestamp: Date.now()
      });

      await this.updateTodayStats(analytics);
    } catch (error) {
      console.error('Error tracking event:', error);
    }
  }

  async trackBrowserActivity(activityData) {
    try {
      const activityStats = await getStorage(this.STORAGE_KEYS.ACTIVITY_STATS) || {};
      const timestamp = new Date().toISOString().split('T')[0];

      if (!activityStats[timestamp]) {
        activityStats[timestamp] = { ...this.DEFAULT_BROWSER_STATS };
      }

      activityStats[timestamp] = {
        totalActiveTime: activityStats[timestamp].totalActiveTime + (activityData.activeTime || 0),
        tabsOpened: activityStats[timestamp].tabsOpened + (activityData.tabsOpened || 0),
        tabSwitches: activityStats[timestamp].tabSwitches + (activityData.tabSwitches || 0),
        keystrokes: activityStats[timestamp].keystrokes + (activityData.keystrokes || 0),
        clicks: activityStats[timestamp].clicks + (activityData.clicks || 0),
        mouseDistance: activityStats[timestamp].mouseDistance + (activityData.mouseDistance || 0),
        visitedSites: [...activityStats[timestamp].visitedSites, ...(activityData.visitedSites || [])],
        timestamp: Date.now()
      };

      activityStats[timestamp].topSites = this.aggregateTopSites(activityStats[timestamp].visitedSites);

      await setStorage(this.STORAGE_KEYS.ACTIVITY_STATS, activityStats);
    } catch (error) {
      console.error('Error tracking browser activity:', error);
    }
  }

  async trackSessionStart(session) {
    try {
      if (!session) return;
      
      const analytics = await this.getTodayStats();
      
      analytics.sessions = analytics.sessions || [];
      analytics.sessions.push({
        id: session.id || Date.now().toString(),
        startTime: session.startTime,
        duration: session.duration,
        type: 'focus'
      });

      await this.updateTodayStats(analytics);
    } catch (error) {
      console.error('Error tracking session start:', error);
    }
  }

  async trackSessionEnd(session) {
    try {
      if (!session) return;
      
      const analytics = await this.getTodayStats();
      analytics.sessions = analytics.sessions || [];
      
      const sessionIndex = analytics.sessions.findIndex(s => s.id === session.id);
      
      if (sessionIndex !== -1) {
        analytics.sessions[sessionIndex] = {
          ...analytics.sessions[sessionIndex],
          endTime: session.endTime,
          completed: session.completed,
          metrics: session.metrics,
          productivityScore: this.calculateProductivityScore(session)
        };
      }

      await this.updateTodayStats(analytics);
      await this.aggregateStats();
    } catch (error) {
      console.error('Error tracking session end:', error);
    }
  }

  calculateProductivityScore(session) {
    if (!session) return 0;
    
    try {
      const factors = {
        completion: session.completed ? 1 : 0.5,
        duration: Math.min(session.duration / 3600000, 1), // Normalize to 1 hour
        interruptions: Math.max(0, 1 - ((session.interruptions?.length || 0) * 0.1)),
        breaks: Math.min((session.breaks?.length || 0) * 0.1, 0.3)
      };

      return Object.values(factors).reduce((sum, value) => sum + value, 0) / Object.keys(factors).length;
    } catch (error) {
      console.error('Error calculating productivity score:', error);
      return 0;
    }
  }

  async trackInterruption(type, details) {
    try {
      const analytics = await this.getTodayStats();
      
      analytics.interruptions = analytics.interruptions || [];
      analytics.interruptions.push({
        type,
        details: details || {},
        timestamp: Date.now()
      });

      await this.updateTodayStats(analytics);
    } catch (error) {
      console.error('Error tracking interruption:', error);
    }
  }

  async getTodayStats() {
    try {
      const date = new Date().toISOString().split('T')[0];
      const analytics = await getStorage(this.STORAGE_KEYS.DAILY_STATS) || {};
      
      if (!analytics[date]) {
        analytics[date] = {
          date,
          sessions: [],
          events: [],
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
    } catch (error) {
      console.error('Error getting today stats:', error);
      return this.DEFAULT_STATS;
    }
  }

  async getBrowserActivityStats(timeRange) {
    const activityData = await getStorage(this.STORAGE_KEYS.ACTIVITY_STATS) || {};
    const startTime = this.getTimeRangeStart(timeRange);
    
    const filteredData = Object.values(activityData).filter(
      data => data.timestamp >= startTime
    );

    return this.aggregateBrowserStats(filteredData);
  }

  aggregateBrowserStats(data) {
    return data.reduce((acc, curr) => ({
      totalActiveTime: acc.totalActiveTime + (curr.totalActiveTime || 0),
      tabsOpened: acc.tabsOpened + (curr.tabsOpened || 0),
      tabSwitches: acc.tabSwitches + (curr.tabSwitches || 0),
      keystrokes: acc.keystrokes + (curr.keystrokes || 0),
      clicks: acc.clicks + (curr.clicks || 0),
      mouseDistance: acc.mouseDistance + (curr.mouseDistance || 0),
      topSites: this.aggregateTopSites([...acc.topSites, ...(curr.visitedSites || [])])
    }), this.DEFAULT_BROWSER_STATS);
  }

  aggregateTopSites(sites) {
    const siteMap = sites.reduce((acc, site) => {
      const hostname = this.getHostname(site.url);
      acc[hostname] = (acc[hostname] || 0) + 1;
      return acc;
    }, {});

    return Object.entries(siteMap)
      .map(([url, visits]) => ({ url, visits }))
      .sort((a, b) => b.visits - a.visits)
      .slice(0, 10);
  }

  getHostname(url) {
    try {
      return new URL(url).hostname;
    } catch (error) {
      return url;
    }
  }

  async getProductivityTrend(days = 7) {
    try {
      const dailyStats = await getStorage(this.STORAGE_KEYS.DAILY_STATS) || {};
      const dates = this.getLastNDates(days);
      
      const trends = dates.map(date => {
        const dayStats = dailyStats[date] || {};
        return {
          date,
          productivity: dayStats.productivity?.score || 0,
          focusTime: dayStats.metrics?.totalFocusTime || 0,
          sessions: dayStats.sessions?.length || 0
        };
      });

      const productivityValues = trends.map(t => t.productivity);
      const direction = this.calculateTrendDirection(productivityValues);
      const strength = this.calculateTrendStrength(productivityValues);

      return {
        data: trends,
        direction,
        strength
      };
    } catch (error) {
      console.error('Error getting productivity trend:', error);
      return {
        data: [],
        direction: 'stable',
        strength: 0
      };
    }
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

  calculateTrendDirection(values) {
    if (values.length < 2) return 'stable';
    
    const firstHalf = values.slice(0, Math.floor(values.length / 2));
    const secondHalf = values.slice(Math.floor(values.length / 2));
    
    const firstAvg = firstHalf.reduce((a, b) => a + b, 0) / firstHalf.length;
    const secondAvg = secondHalf.reduce((a, b) => a + b, 0) / secondHalf.length;
    
    if (secondAvg > firstAvg * 1.05) return 'increasing';
    if (secondAvg < firstAvg * 0.95) return 'decreasing';
    return 'stable';
  }

  calculateTrendStrength(values) {
    if (values.length < 2) return 0;
    
    const firstValue = values[0];
    const lastValue = values[values.length - 1];
    
    if (firstValue === 0) return 0;
    
    return Math.abs(((lastValue - firstValue) / firstValue) * 100);
  }

  async getPatterns(timeRange) {
    try {
      const dailyStats = await getStorage(this.STORAGE_KEYS.DAILY_STATS) || {};
      const startTime = this.getTimeRangeStart(timeRange);
      
      const relevantStats = Object.values(dailyStats).filter(
        day => new Date(day.date).getTime() >= startTime
      );

      return {
        productiveHours: this.analyzeProductiveHours(relevantStats),
        breaks: this.analyzeBreakPatterns(relevantStats),
        interruptions: this.analyzeInterruptions(relevantStats)
      };
    } catch (error) {
      console.error('Error getting patterns:', error);
      return {
        productiveHours: [],
        breaks: [],
        interruptions: []
      };
    }
  }

  analyzeProductiveHours(stats) {
    const hourlyProductivity = {};
    
    stats.forEach(day => {
      day.sessions?.forEach(session => {
        if (!session.startTime) return;
        
        const hour = new Date(session.startTime).getHours();
        if (!hourlyProductivity[hour]) {
          hourlyProductivity[hour] = {
            hour,
            sessions: 0,
            totalScore: 0
          };
        }
        
        hourlyProductivity[hour].sessions++;
        hourlyProductivity[hour].totalScore += (session.productivityScore || 0);
      });
    });

    return Object.values(hourlyProductivity)
      .map(hour => ({
        hour: hour.hour,
        score: hour.sessions > 0 ? (hour.totalScore / hour.sessions) * 100 : 0,
        sessions: hour.sessions
      }))
      .sort((a, b) => b.score - a.score);
  }

  analyzeBreakPatterns(stats) {
    const breakDurations = {};
    
    stats.forEach(day => {
      day.sessions?.forEach(session => {
        if (!session.breaks) return;
        
        session.breaks.forEach(breakTime => {
          const duration = Math.round(breakTime.duration / 60000); // Convert to minutes
          breakDurations[duration] = (breakDurations[duration] || 0) + 1;
        });
      });
    });

    return Object.entries(breakDurations)
      .map(([duration, frequency]) => ({
        duration: parseInt(duration),
        frequency
      }))
      .sort((a, b) => b.frequency - a.frequency);
  }

  analyzeInterruptions(stats) {
    const interruptionTypes = {};
    
    stats.forEach(day => {
      day.interruptions?.forEach(interruption => {
        interruptionTypes[interruption.type] = (interruptionTypes[interruption.type] || 0) + 1;
      });
    });

    return Object.entries(interruptionTypes)
      .map(([type, count]) => ({
        type,
        count
      }))
      .sort((a, b) => b.count - a.count);
  }

  async generateInsights(timeRange) {
    try {
      const trends = await this.getProductivityTrend();
      const patterns = await this.getPatterns(timeRange);
      
      const insights = [];

      if (trends.direction !== 'stable') {
        insights.push({
          type: trends.direction === 'increasing' ? 'success' : 'warning',
          title: `Productivity ${trends.direction}`,
          message: `Your productivity has been ${trends.direction} by ${trends.strength.toFixed(1)}% recently.`,
          suggestion: trends.direction === 'decreasing' ? 
            'Consider reviewing your recent changes in routine or work environment.' : 
            'Keep up the good work! Your current routine seems to be working well.'
        });
      }

      const bestHour = patterns.productiveHours[0];
      if (bestHour) {
        insights.push({
          type: 'success',
          title: 'Peak Productivity Time',
          message: `You're most productive at ${bestHour.hour}:00 with ${bestHour.score.toFixed(1)}% productivity.`,
          suggestion: 'Consider scheduling your most important tasks during this time.'
        });
      }

      // Break pattern insights
      const commonBreak = patterns.breaks[0];
      if (commonBreak) {
        insights.push({
          type: 'info',
          title: 'Break Patterns',
          message: `You most frequently take ${commonBreak.duration} minute breaks.`,
          suggestion: commonBreak.duration < 5 ? 
            'Consider taking slightly longer breaks to maintain energy levels.' :
            'Your break pattern seems healthy!'
        });
      }

      // Interruption insights
      const topInterruption = patterns.interruptions[0];
      if (topInterruption) {
        insights.push({
          type: 'warning',
          title: 'Common Interruptions',
          message: `Your most frequent interruption type is "${topInterruption.type}" (${topInterruption.count}x).`,
          suggestion: 'Try to identify ways to minimize these interruptions during focus sessions.'
        });
      }

      return insights;
    } catch (error) {
      console.error('Error generating insights:', error);
      return [];
    }
  }

  async getAnalyticsSummary(timeRange) {
    try {
      const [daily, weekly, monthly, browserActivity, trends, patterns] = await Promise.all([
        this.getTodayStats(),
        getStorage(this.STORAGE_KEYS.WEEKLY_STATS),
        getStorage(this.STORAGE_KEYS.MONTHLY_STATS),
        this.getBrowserActivityStats(timeRange),
        this.getProductivityTrend(),
        this.getPatterns(timeRange)
      ]);

      const insights = await this.generateInsights(timeRange);

      return {
        daily,
        weekly: weekly || { ...this.DEFAULT_STATS },
        monthly: monthly || { ...this.DEFAULT_STATS },
        trends,
        browserStats: browserActivity,
        patterns,
        insights
      };
    } catch (error) {
      console.error('Error getting analytics summary:', error);
      return {
        daily: { ...this.DEFAULT_STATS },
        weekly: { ...this.DEFAULT_STATS },
        monthly: { ...this.DEFAULT_STATS },
        trends: { data: [], direction: 'stable', strength: 0 },
        browserStats: this.DEFAULT_BROWSER_STATS,
        patterns: {
          productiveHours: [],
          breaks: [],
          interruptions: []
        },
        insights: []
      };
    }
  }

  async clearAnalytics() {
    try {
      await Promise.all([
        setStorage(this.STORAGE_KEYS.DAILY_STATS, {}),
        setStorage(this.STORAGE_KEYS.WEEKLY_STATS, { ...this.DEFAULT_STATS }),
        setStorage(this.STORAGE_KEYS.MONTHLY_STATS, { ...this.DEFAULT_STATS }),
        setStorage(this.STORAGE_KEYS.ACTIVITY_STATS, {})
      ]);
    } catch (error) {
      console.error('Error clearing analytics:', error);
    }
  }
}

export const analyticsService = new AnalyticsService();
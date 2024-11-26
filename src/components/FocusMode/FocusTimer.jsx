// src/components/FocusMode/FocusTimer.jsx

import React, { useState, useEffect, useCallback } from 'react';
import PropTypes from 'prop-types';
import { focusService } from '../../services/focusService';
import { analyticsService } from '../../services/analyticsService';

const FocusTimer = ({ duration, onComplete, onCancel }) => {
  const [timeLeft, setTimeLeft] = useState(duration * 60); // Convert minutes to seconds
  const [isPaused, setIsPaused] = useState(false);
  const [isBreak, setIsBreak] = useState(false);
  const [breakDuration, setBreakDuration] = useState(5 * 60); // 5 minutes default
  const [breaks, setBreaks] = useState([]);
  const [settings, setSettings] = useState(null);
  const [showControls, setShowControls] = useState(false);

  useEffect(() => {
    loadSettings();
    return () => cleanup();
  }, []);

  const loadSettings = async () => {
    try {
      const userSettings = await focusService.getSettings();
      setSettings(userSettings);
      setBreakDuration(userSettings.breakDuration * 60);
    } catch (error) {
      console.error('Error loading settings:', error);
    }
  };

  useEffect(() => {
    if (timeLeft === 0) {
      handleTimerComplete();
      return;
    }

    if (isPaused) return;

    const timer = setInterval(() => {
      setTimeLeft((prevTime) => prevTime - 1);
      checkForBreak();
    }, 1000);

    return () => clearInterval(timer);
  }, [timeLeft, isPaused, isBreak]);

  const checkForBreak = useCallback(() => {
    if (!settings?.breakReminders || isBreak) return;

    const timeSinceLastBreak = breaks.length > 0 
      ? Date.now() - breaks[breaks.length - 1].endTime 
      : Date.now() - startTime;

    if (timeSinceLastBreak >= settings.breakInterval * 60 * 1000) {
      suggestBreak();
    }
  }, [settings, breaks, isBreak]);

  const handleTimerComplete = async () => {
    if (isBreak) {
      // End break
      const currentBreak = breaks[breaks.length - 1];
      currentBreak.endTime = Date.now();
      setBreaks([...breaks]);
      setIsBreak(false);
      
      // Restore focus timer
      setTimeLeft(duration * 60);
      
      await analyticsService.trackEvent('break_completed', {
        duration: breakDuration,
        timestamp: Date.now()
      });
    } else {
      // Complete focus session
      await onComplete();
    }
  };

  const handlePause = async () => {
    setIsPaused(true);
    await focusService.pauseSession();
    
    await analyticsService.trackEvent('session_paused', {
      timeRemaining: timeLeft,
      timestamp: Date.now()
    });
  };

  const handleResume = async () => {
    setIsPaused(false);
    await focusService.resumeSession();
    
    await analyticsService.trackEvent('session_resumed', {
      timeRemaining: timeLeft,
      timestamp: Date.now()
    });
  };

  const handleCancel = async () => {
    if (window.confirm('Are you sure you want to end this focus session?')) {
      await analyticsService.trackEvent('session_cancelled', {
        timeRemaining: timeLeft,
        timestamp: Date.now()
      });
      onCancel();
    }
  };

  const suggestBreak = () => {
    if (settings?.autoStartBreaks) {
      startBreak();
    } else {
      chrome.notifications.create({
        type: 'basic',
        iconUrl: '/assets/images/focus/break-time.svg',
        title: 'Time for a Break',
        message: 'Taking regular breaks helps maintain productivity!',
        buttons: [
          { title: 'Take Break' },
          { title: 'Skip' }
        ],
        requireInteraction: true
      });
    }
  };

  const startBreak = async () => {
    setIsBreak(true);
    setTimeLeft(breakDuration);
    
    const breakData = {
      startTime: Date.now(),
      duration: breakDuration,
      type: 'scheduled'
    };
    
    setBreaks([...breaks, breakData]);
    
    await focusService.startBreak();
    await analyticsService.trackEvent('break_started', {
      duration: breakDuration,
      timestamp: Date.now()
    });
  };

  const skipBreak = async () => {
    await analyticsService.trackEvent('break_skipped', {
      timestamp: Date.now()
    });
    
    // Schedule next break
    const nextBreak = Date.now() + (settings?.breakInterval || 25) * 60 * 1000;
    chrome.alarms.create('nextBreak', { when: nextBreak });
  };

  const formatTime = (seconds) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  const progress = isBreak
    ? ((breakDuration - timeLeft) / breakDuration) * 100
    : ((duration * 60 - timeLeft) / (duration * 60)) * 100;

  return (
    <div className="w-full max-w-xs mx-auto text-center space-y-4"
         onMouseEnter={() => setShowControls(true)}
         onMouseLeave={() => setShowControls(false)}>
      <div className="relative w-32 h-32 mx-auto">
        <svg className="w-full h-full transform -rotate-90">
          <circle
            className="text-gray-200"
            strokeWidth="8"
            stroke="currentColor"
            fill="transparent"
            r="58"
            cx="64"
            cy="64"
          />
          <circle
            className={`${isBreak ? 'text-green-500' : 'text-blue-500'}`}
            strokeWidth="8"
            strokeLinecap="round"
            stroke="currentColor"
            fill="transparent"
            r="58"
            cx="64"
            cy="64"
            strokeDasharray={`${2 * Math.PI * 58}`}
            strokeDashoffset={`${2 * Math.PI * 58 * (1 - progress / 100)}`}
          />
        </svg>
        <div className="absolute top-1/2 left-1/2 transform -translate-x-1/2 -translate-y-1/2 space-y-1">
          <span className="text-2xl font-bold">{formatTime(timeLeft)}</span>
          <span className={`block text-sm ${isBreak ? 'text-green-600' : 'text-blue-600'}`}>
            {isBreak ? 'Break Time' : 'Focus Time'}
          </span>
        </div>
      </div>

      {/* Controls */}
      <div className={`transition-opacity duration-200 ${showControls ? 'opacity-100' : 'opacity-0'}`}>
        <div className="flex justify-center gap-2">
          <button
            onClick={isPaused ? handleResume : handlePause}
            className={`px-4 py-2 rounded-lg ${
              isPaused
                ? 'bg-green-500 text-white hover:bg-green-600'
                : 'bg-yellow-500 text-white hover:bg-yellow-600'
            }`}
          >
            {isPaused ? 'Resume' : 'Pause'}
          </button>
          
          {!isBreak && (
            <button
              onClick={startBreak}
              className="px-4 py-2 bg-green-500 text-white rounded-lg hover:bg-green-600"
              disabled={isPaused}
            >
              Take Break
            </button>
          )}
          
          <button
            onClick={handleCancel}
            className="px-4 py-2 bg-red-500 text-white rounded-lg hover:bg-red-600"
          >
            End Session
          </button>
        </div>
      </div>

      {/* Break History */}
      {breaks.length > 0 && (
        <div className="mt-4 text-sm text-gray-500">
          <p>Breaks taken: {breaks.length}</p>
          <p>Last break: {new Date(breaks[breaks.length - 1].startTime).toLocaleTimeString()}</p>
        </div>
      )}
    </div>
  );
};

FocusTimer.propTypes = {
  duration: PropTypes.number.isRequired,
  onComplete: PropTypes.func.isRequired,
  onCancel: PropTypes.func.isRequired
};

export default FocusTimer;
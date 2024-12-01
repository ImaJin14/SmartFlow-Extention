// src/components/FocusMode/FocusTimer.jsx

import React, { useState, useEffect } from 'react';
import PropTypes from 'prop-types';
import { focusService } from '../../services/focusService';
import { analyticsService } from '../../services/analyticsService';

const FocusTimer = ({ duration, onComplete, onCancel }) => {
  const [timeLeft, setTimeLeft] = useState(null);
  const [isPaused, setIsPaused] = useState(false);
  const [isBreak, setIsBreak] = useState(false);
  const [breakDuration, setBreakDuration] = useState(5 * 60);
  const [breaks, setBreaks] = useState([]);
  const [intervalId, setIntervalId] = useState(null);
  const [focusTimeLeft, setFocusTimeLeft] = useState(null);

  useEffect(() => {
    console.log('Duration prop received:', duration);
    loadSettings();
  }, []);

  useEffect(() => {
    const initializeTimer = async () => {
      try {
        const session = await focusService.getCurrentSession();
        const remainingTime = await focusService.getTimeRemaining();

        console.log('Initializing timer:', { session, remainingTime, duration });

        if (session) {
          setTimeLeft(remainingTime);
          setFocusTimeLeft(remainingTime);
          setIsPaused(session.paused || false);
          setBreaks(session.breaks || []);
          
          if (!session.paused) {
            startTimer(remainingTime);
          }
        } else {
          const initialTime = duration * 60;
          console.log('Setting initial time:', initialTime);
          setTimeLeft(initialTime);
          setFocusTimeLeft(initialTime);
          startTimer(initialTime);
        }
      } catch (error) {
        console.error('Error initializing timer:', error);
        const initialTime = duration * 60;
        setTimeLeft(initialTime);
        setFocusTimeLeft(initialTime);
        startTimer(initialTime);
      }
    };

    initializeTimer();

    return () => {
      if (intervalId) {
        clearInterval(intervalId);
      }
    };
  }, [duration]);

  const loadSettings = async () => {
    try {
      const settings = await focusService.getSettings();
      if (settings?.focusModeSettings?.breakDuration) {
        setBreakDuration(settings.focusModeSettings.breakDuration * 60);
      }
    } catch (error) {
      console.error('Error loading settings:', error);
    }
  };

  const startTimer = (initialTime) => {
    if (intervalId) {
      clearInterval(intervalId);
    }

    console.log('Starting timer with:', initialTime, 'seconds');
    
    const newIntervalId = setInterval(() => {
      setTimeLeft(prevTime => {
        if (prevTime === null) return initialTime;
        
        const newTime = prevTime - 1;
        if (newTime <= 0) {
          clearInterval(newIntervalId);
          handleTimerComplete();
          return 0;
        }
        
        return newTime;
      });
    }, 1000);

    setIntervalId(newIntervalId);
  };

  const handleTimerComplete = async () => {
    console.log('Timer completed');
    if (intervalId) {
      clearInterval(intervalId);
    }

    if (isBreak) {
      // End break and resume focus session
      const currentBreak = breaks[breaks.length - 1];
      if (currentBreak) {
        currentBreak.endTime = Date.now();
        setBreaks([...breaks]);
      }
      setIsBreak(false);
      
      // Resume focus session with previous time
      setTimeLeft(focusTimeLeft);
      startTimer(focusTimeLeft);
      
      await focusService.endBreak();
      await analyticsService.trackEvent('break_completed', {
        duration: breakDuration,
        timestamp: Date.now()
      });
    } else {
      await onComplete();
    }
  };

  const handlePause = async () => {
    console.log('Pausing timer');
    if (intervalId) {
      clearInterval(intervalId);
    }
    setIsPaused(true);
    await focusService.pauseSession();
    
    await analyticsService.trackEvent('session_paused', {
      timeRemaining: timeLeft,
      timestamp: Date.now()
    });
  };

  const handleResume = async () => {
    console.log('Resuming timer');
    setIsPaused(false);
    startTimer(timeLeft);
    await focusService.resumeSession();
    
    await analyticsService.trackEvent('session_resumed', {
      timeRemaining: timeLeft,
      timestamp: Date.now()
    });
  };

  const handleCancel = async () => {
    console.log('Cancelling timer');
    if (window.confirm('Are you sure you want to end this focus session?')) {
      if (intervalId) {
        clearInterval(intervalId);
      }
      
      await analyticsService.trackEvent('session_cancelled', {
        timeRemaining: timeLeft,
        timestamp: Date.now()
      });
      
      await onCancel();
    }
  };

  const startBreak = async () => {
    console.log('Starting break');
    if (intervalId) {
      clearInterval(intervalId);
    }

    // Store current focus time
    setFocusTimeLeft(timeLeft);

    setIsBreak(true);
    setTimeLeft(breakDuration);
    
    const breakData = {
      startTime: Date.now(),
      duration: breakDuration
    };
    
    setBreaks(prev => [...prev, breakData]);
    startTimer(breakDuration);
    
    await focusService.startBreak();
    await analyticsService.trackEvent('break_started', {
      duration: breakDuration,
      timestamp: Date.now()
    });
  };

  const formatTime = (seconds) => {
    if (seconds === null) return '00:00';
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  const calculateProgress = () => {
    if (timeLeft === null) return 0;
    const totalDuration = isBreak ? breakDuration : (duration * 60);
    const currentTime = isBreak ? timeLeft : timeLeft;
    return ((totalDuration - currentTime) / totalDuration) * 100;
  };

  if (timeLeft === null) {
    return (
      <div className="flex justify-center items-center">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-500"></div>
      </div>
    );
  }

  const progress = calculateProgress();

  return (
    <div className="w-full max-w-xs mx-auto text-center space-y-4">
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
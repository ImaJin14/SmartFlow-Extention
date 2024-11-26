// src/components/FocusMode/FlowDetector.jsx

import React, { useState, useEffect, useRef } from 'react';
import { focusService } from '../../services/focusService';
import { analyticsService } from '../../services/analyticsService';

const FLOW_THRESHOLDS = {
  MIN_FOCUS_TIME: 5 * 60 * 1000, // 5 minutes
  MAX_IDLE_TIME: 30 * 1000, // 30 seconds
  MIN_KEYSTROKES: 100, // minimum keystrokes for flow state
  MIN_MOUSE_DISTANCE: 1000, // minimum mouse movement pixels
};

const FlowDetector = ({ onFlowStateChange, activeSession }) => {
  const [isInFlow, setIsInFlow] = useState(false);
  const [metrics, setMetrics] = useState({
    keystrokes: 0,
    mouseDistance: 0,
    focusTime: 0,
    tabSwitches: 0,
  });

  const lastActivity = useRef(Date.now());
  const mousePosition = useRef({ x: 0, y: 0 });
  const flowTimer = useRef(null);
  const metricsInterval = useRef(null);

  useEffect(() => {
    if (activeSession) {
      initializeFlowDetection();
    }
    return cleanup;
  }, [activeSession]);

  const initializeFlowDetection = () => {
    // Set up event listeners
    document.addEventListener('keydown', handleKeyPress);
    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    chrome.tabs.onActivated.addListener(handleTabSwitch);

    // Start metrics collection
    metricsInterval.current = setInterval(updateMetrics, 1000);

    // Initialize flow check timer
    flowTimer.current = setInterval(checkFlowState, 5000);
  };

  const cleanup = () => {
    document.removeEventListener('keydown', handleKeyPress);
    document.removeEventListener('mousemove', handleMouseMove);
    document.removeEventListener('visibilitychange', handleVisibilityChange);
    chrome.tabs.onActivated.removeListener(handleTabSwitch);

    if (metricsInterval.current) {
      clearInterval(metricsInterval.current);
    }
    if (flowTimer.current) {
      clearInterval(flowTimer.current);
    }
  };

  const handleKeyPress = () => {
    setMetrics(prev => ({
      ...prev,
      keystrokes: prev.keystrokes + 1
    }));
    updateLastActivity();
  };

  const handleMouseMove = (event) => {
    const { clientX, clientY } = event;
    const distance = calculateDistance(
      mousePosition.current.x,
      mousePosition.current.y,
      clientX,
      clientY
    );

    setMetrics(prev => ({
      ...prev,
      mouseDistance: prev.mouseDistance + distance
    }));

    mousePosition.current = { x: clientX, y: clientY };
    updateLastActivity();
  };

  const handleTabSwitch = () => {
    setMetrics(prev => ({
      ...prev,
      tabSwitches: prev.tabSwitches + 1
    }));
    updateLastActivity();
  };

  const handleVisibilityChange = () => {
    if (document.hidden) {
      checkFlowStateInterruption();
    }
  };

  const updateLastActivity = () => {
    lastActivity.current = Date.now();
  };

  const calculateDistance = (x1, y1, x2, y2) => {
    return Math.sqrt(Math.pow(x2 - x1, 2) + Math.pow(y2 - y1, 2));
  };

  const updateMetrics = () => {
    setMetrics(prev => ({
      ...prev,
      focusTime: prev.focusTime + 1
    }));
  };

  const checkFlowState = async () => {
    const timeSinceLastActivity = Date.now() - lastActivity.current;
    const wasInFlow = isInFlow;

    const newFlowState = 
      metrics.focusTime * 1000 >= FLOW_THRESHOLDS.MIN_FOCUS_TIME &&
      timeSinceLastActivity <= FLOW_THRESHOLDS.MAX_IDLE_TIME &&
      metrics.keystrokes >= FLOW_THRESHOLDS.MIN_KEYSTROKES &&
      metrics.mouseDistance >= FLOW_THRESHOLDS.MIN_MOUSE_DISTANCE;

    if (newFlowState !== wasInFlow) {
      setIsInFlow(newFlowState);
      onFlowStateChange?.(newFlowState);

      if (newFlowState) {
        // Entered flow state
        await analyticsService.trackEvent('flow_state_entered', {
          metrics,
          timestamp: Date.now()
        });
      } else {
        // Exited flow state
        await analyticsService.trackEvent('flow_state_exited', {
          metrics,
          duration: metrics.focusTime,
          timestamp: Date.now()
        });
      }
    }
  };

  const checkFlowStateInterruption = async () => {
    if (isInFlow) {
      setIsInFlow(false);
      onFlowStateChange?.(false);
      
      await analyticsService.trackEvent('flow_state_interrupted', {
        metrics,
        duration: metrics.focusTime,
        timestamp: Date.now()
      });
    }
  };

  return (
    <div className="flow-detector">
      {isInFlow && (
        <div className="fixed bottom-4 right-4 bg-green-50 p-3 rounded-lg shadow-lg border border-green-200">
          <div className="flex items-center space-x-2">
            <img
              src="/assets/images/focus/flow-state.svg"
              alt="Flow State"
              className="w-5 h-5"
            />
            <span className="text-green-800 font-medium">In the Zone!</span>
          </div>
          <div className="text-xs text-green-600 mt-1">
            Focus Time: {Math.floor(metrics.focusTime / 60)}m {metrics.focusTime % 60}s
          </div>
        </div>
      )}

      {process.env.NODE_ENV === 'development' && (
        <div className="fixed bottom-4 left-4 bg-gray-50 p-3 rounded-lg shadow-lg border border-gray-200">
          <h4 className="font-medium mb-2">Debug Metrics</h4>
          <div className="space-y-1 text-xs">
            <div>Keystrokes: {metrics.keystrokes}</div>
            <div>Mouse Distance: {Math.round(metrics.mouseDistance)}</div>
            <div>Focus Time: {metrics.focusTime}s</div>
            <div>Tab Switches: {metrics.tabSwitches}</div>
          </div>
        </div>
      )}
    </div>
  );
};

export default FlowDetector;
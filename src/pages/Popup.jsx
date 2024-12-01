// src/pages/Popup.jsx

import React, { useState, useEffect } from 'react';
import { QueryClient, QueryClientProvider, useQuery } from 'react-query';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import Header from '../components/Header';
import Sidebar from '../components/Sidebar';
import Footer from '../components/Footer';
import TabGroupList from '../components/TabGroup/TabGroupList';
import FocusModePanel from '../components/FocusMode/FocusModePanel';
import Statistics from '../components/Statistics/statistics';
import Settings from '../components/settings/Settings';
import { focusService } from '../services/focusService';
import { analyticsService } from '../services/analyticsService';

// Create Query Client
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      retry: 1
    }
  }
});

const PopupContent = () => {
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [isInitialized, setIsInitialized] = useState(false);
  const [error, setError] = useState(null);

  // Get current focus session
  const { data: activeSession } = useQuery(
    'focusSession',
    focusService.getCurrentSession,
    {
      refetchInterval: 1000 // Poll every second
    }
  );

  // Get user settings
  const { data: settings } = useQuery(
    'settings',
    focusService.getSettings
  );

  useEffect(() => {
    initializePopup();
  }, []);

  const initializePopup = async () => {
    try {
      // Check onboarding status
      const { onboardingComplete } = await chrome.storage.local.get(['onboardingComplete']);
      
      if (!onboardingComplete) {
        window.location.href = 'onboarding.html';
        return;
      }

      // Track popup open
      await analyticsService.trackEvent('popup_opened', {
        timestamp: Date.now()
      });

      setIsInitialized(true);
    } catch (error) {
      console.error('Error initializing popup:', error);
      setError('Failed to initialize SmartFlow');
    }
  };

  if (error) {
    return (
      <div className="w-[400px] h-[600px] flex items-center justify-center">
        <div className="text-center">
          <p className="text-red-600 mb-2">{error}</p>
          <button
            onClick={() => window.location.reload()}
            className="px-4 py-2 bg-blue-500 text-white rounded hover:bg-blue-600"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  if (!isInitialized) {
    return (
      <div className="w-[400px] h-[600px] flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-4 border-blue-500 border-t-transparent"></div>
      </div>
    );
  }

  return (
    <div className="w-[400px] h-[600px] flex flex-col bg-white">
      <Header 
        onMenuClick={() => setIsSidebarOpen(!isSidebarOpen)}
        activeSession={activeSession}
        settings={settings}
      />
      
      <div className="flex flex-1 overflow-hidden">
        <Sidebar 
          isOpen={isSidebarOpen} 
          onClose={() => setIsSidebarOpen(false)}
          activeSession={activeSession}
        />
        
        <main className="flex-1 overflow-y-auto">
          <Routes>
            <Route path="/" element={<Navigate to="/tabs" />} />
            <Route 
              path="/tabs" 
              element={
                <TabGroupList 
                  activeSession={activeSession}
                  settings={settings}
                />
              } 
            />
            <Route 
              path="/focus" 
              element={
                <FocusModePanel 
                  activeSession={activeSession}
                  settings={settings}
                />
              } 
            />
            <Route 
              path="/statistics" 
              element={
                <Statistics 
                  activeSession={activeSession}
                  settings={settings}
                />
              } 
            />
            <Route 
              path="/settings" 
              element={
                <Settings  
                  activeSession={activeSession}
                  settings={settings}
                />
              } 
            />
          </Routes>
        </main>
      </div>
      
      <Footer 
        activeSession={activeSession}
        settings={settings}
      />
    </div>
  );
};

const Popup = () => {
  return (
    <QueryClientProvider client={queryClient}>
      <Router>
        <PopupContent />
      </Router>
    </QueryClientProvider>
  );
};

// Add error boundary
class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true };
  }

  componentDidCatch(error, errorInfo) {
    console.error('Popup error:', error, errorInfo);
    analyticsService.trackEvent('popup_error', {
      error: error.message,
      info: errorInfo,
      timestamp: Date.now()
    });
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="w-[400px] h-[600px] flex items-center justify-center">
          <div className="text-center">
            <p className="text-red-600 mb-2">Something went wrong</p>
            <button
              onClick={() => window.location.reload()}
              className="px-4 py-2 bg-blue-500 text-white rounded hover:bg-blue-600"
            >
              Reload
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

// Wrap popup with error boundary
const SafePopup = () => (
  <ErrorBoundary>
    <Popup />
  </ErrorBoundary>
);

export default SafePopup;
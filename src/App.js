import React, { useState, useEffect } from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import { useQuery } from 'react-query';
import PropTypes from 'prop-types';

// Components
import Header from './components/Header';
import Sidebar from './components/Sidebar';
import Footer from './components/Footer';
import TabGroupList from './components/TabGroup/TabGroupList';
import FocusModePanel from './components/FocusMode/FocusModePanel';

// Pages
import Popup from './pages/Popup';
import Options from './pages/Options';
import Onboarding from './pages/Onboarding';

// Utils
import { getStorage } from './utils/storageUtils';

const App = ({ isExtension }) => {
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [isInitialized, setIsInitialized] = useState(false);

  // Check onboarding status
  const { data: onboardingComplete, isLoading } = useQuery(
    'onboardingStatus',
    () => getStorage('onboardingComplete'),
    {
      enabled: isExtension,
    }
  );

  useEffect(() => {
    if (!isLoading) {
      setIsInitialized(true);
    }
  }, [isLoading]);

  // Loading state
  if (!isInitialized) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="animate-spin rounded-full h-12 w-12 border-4 border-blue-500 border-t-transparent"></div>
      </div>
    );
  }

  // Redirect to onboarding if not completed
  if (isExtension && !onboardingComplete && window.location.pathname !== '/onboarding') {
    return <Navigate to="/onboarding" replace />;
  }

  // Extension popup layout
  if (isExtension && window.location.pathname === '/popup.html') {
    return <Popup />;
  }

  // Main app layout
  return (
    <div className="min-h-screen flex flex-col bg-gray-50">
      <Header onMenuClick={() => setIsSidebarOpen(!isSidebarOpen)} />
      
      <div className="flex flex-1 overflow-hidden">
        <Sidebar 
          isOpen={isSidebarOpen} 
          onClose={() => setIsSidebarOpen(false)} 
        />
        
        <main className="flex-1 overflow-y-auto">
          <Routes>
            <Route path="/" element={<TabGroupList />} />
            <Route path="/focus" element={<FocusModePanel />} />
            <Route path="/options" element={<Options />} />
            <Route path="/onboarding" element={<Onboarding />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </main>
      </div>
      
      <Footer />
    </div>
  );
};

App.propTypes = {
  isExtension: PropTypes.bool.isRequired,
};

export default App;
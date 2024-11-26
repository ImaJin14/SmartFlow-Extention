import React, { useState, useEffect } from 'react';
import { Outlet, useNavigate } from 'react-router-dom';
import { useQuery } from 'react-query';
import PropTypes from 'prop-types';

// Components
import Header from './components/Header';
import Sidebar from './components/Sidebar';
import Footer from './components/Footer';

// Utils
import { getStorage } from './utils/storageUtils';

const App = ({ isExtension }) => {
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [isInitialized, setIsInitialized] = useState(false);
  const navigate = useNavigate();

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

  useEffect(() => {
    if (isExtension && !onboardingComplete && window.location.pathname !== '/onboarding') {
      navigate('/onboarding');
    }
  }, [isExtension, onboardingComplete, navigate]);

  // Loading state
  if (!isInitialized) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="animate-spin rounded-full h-12 w-12 border-4 border-blue-500 border-t-transparent"></div>
      </div>
    );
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
          <Outlet /> {/* This renders the child routes */}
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
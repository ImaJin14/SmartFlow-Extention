import React, { useState, useEffect } from 'react';
import { BrowserRouter as Router, Routes, Route } from 'react-router-dom';
import Header from '../components/Header';
import Sidebar from '../components/Sidebar';
import Footer from '../components/Footer';
import TabGroupList from '../components/TabGroup/TabGroupList';
import FocusModePanel from '../components/FocusMode/FocusModePanel';

const Popup = () => {
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [isInitialized, setIsInitialized] = useState(false);

  useEffect(() => {
    // Check if user has completed onboarding
    chrome.storage.local.get(['onboardingComplete'], (result) => {
      if (!result.onboardingComplete) {
        // Redirect to onboarding
        window.location.href = 'onboarding.html';
      } else {
        setIsInitialized(true);
      }
    });
  }, []);

  if (!isInitialized) {
    return (
      <div className="w-[400px] h-[600px] flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-4 border-blue-500 border-t-transparent"></div>
      </div>
    );
  }

  return (
    <Router>
      <div className="w-[400px] h-[600px] flex flex-col bg-white">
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
              <Route path="/statistics" element={
                <div className="p-4">
                  <h2 className="text-xl font-bold">Statistics</h2>
                  {/* Add statistics component here */}
                </div>
              } />
            </Routes>
          </main>
        </div>
        
        <Footer />
      </div>
    </Router>
  );
};

export default Popup;
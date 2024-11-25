import React from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from 'react-query';
import { initializeApp } from 'firebase/app';
import App from './App';

// Import styles
import './index.css';
import './assets/styles/popup.css';
import './assets/styles/focus.css';

// Firebase configuration
const firebaseConfig = {
  // Your Firebase config here
};

// Initialize Firebase
initializeApp(firebaseConfig);

// Create React Query client
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      retry: false,
      staleTime: 5 * 60 * 1000, // 5 minutes
    },
  },
});

// Check if running in extension context
const isExtension = !!chrome.runtime;

// Create root element if it doesn't exist
const rootElement = document.getElementById('root') || document.createElement('div');
rootElement.id = 'root';
document.body.appendChild(rootElement);

// Create root
const root = createRoot(rootElement);

// Render app
root.render(
  <React.StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <App isExtension={isExtension} />
      </BrowserRouter>
    </QueryClientProvider>
  </React.StrictMode>
);

// Initialize service worker if in extension context
if (isExtension && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('/background/background.js')
      .then(registration => {
        console.log('ServiceWorker registration successful');
      })
      .catch(error => {
        console.error('ServiceWorker registration failed:', error);
      });
  });
}

// Handle hot module replacement for development
if (module.hot) {
  module.hot.accept();
}
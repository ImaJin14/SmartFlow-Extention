import React from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, RouterProvider } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from 'react-query';
import './index.css';
import App from './App';

// Import your components
import TabManagement from './components/TabGroup/TabManagement';
import FocusModePanel from './components/FocusMode/FocusModePanel';
import Options from './pages/Options';
import Onboarding from './pages/Onboarding';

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

// Create router with future flags
const router = createBrowserRouter(
  [
    {
      path: "/",
      element: <App isExtension={true} />,
      children: [
        {
          index: true,
          element: <TabManagement />,
        },
        {
          path: "focus",
          element: <FocusModePanel />,
        },
        {
          path: "options",
          element: <Options />,
        },
        {
          path: "onboarding",
          element: <Onboarding />,
        },
      ],
    },
    // Add popup route configuration
    {
      path: "/popup.html",
      element: <App isExtension={true} />,
      children: [
        {
          index: true,
          element: <TabManagement />,
        },
      ],
    },
  ],
  {
    future: {
      v7_startTransition: true,
      v7_relativeSplatPath: true,
    },
  }
);

const root = createRoot(document.getElementById('root'));
root.render(
  <React.StrictMode>
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  </React.StrictMode>
);
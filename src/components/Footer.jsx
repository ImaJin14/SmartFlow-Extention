import React from 'react';

const Footer = () => {
  // Helper function to safely open links
  const handleLinkClick = (url) => {
    try {
      chrome.tabs.create({ url, active: true });
    } catch (error) {
      console.error('Error opening link:', error);
    }
  };

  // Get current year dynamically
  const currentYear = new Date().getFullYear();

  // Footer links configuration
  const footerLinks = [
    {
      id: 'help',
      label: 'Help',
      url: 'https://smartflow.app/help',
    },
    {
      id: 'privacy',
      label: 'Privacy',
      url: 'https://smartflow.app/privacy',
    },
    {
      id: 'terms',
      label: 'Terms',
      url: 'https://smartflow.app/terms',
    }
  ];

  return (
    <footer className="border-t bg-white py-3 px-4 mt-auto">
      <div className="max-w-screen-xl mx-auto">
        {/* Links Section */}
        <div className="flex justify-center space-x-4 mb-2">
          {footerLinks.map((link, index) => (
            <React.Fragment key={link.id}>
              <button
                onClick={() => handleLinkClick(link.url)}
                className="text-sm text-gray-600 hover:text-gray-900 transition-colors"
                aria-label={link.label}
              >
                {link.label}
              </button>
              {index < footerLinks.length - 1 && (
                <span className="text-gray-300">•</span>
              )}
            </React.Fragment>
          ))}
        </div>

        {/* Version & Copyright */}
        <div className="text-center text-sm text-gray-600">
          <div className="mb-1">
            <span className="font-medium">SmartFlow</span>
            {' '}
            <span className="text-gray-400">v1.0.0</span>
          </div>
          <div>
            © {currentYear} SmartFlow. All rights reserved.
          </div>
        </div>

        {/* Extension Info - Optional */}
        <div className="text-center text-xs text-gray-400 mt-1">
          {chrome.runtime.getManifest().version && (
            <span>Extension Version: {chrome.runtime.getManifest().version}</span>
          )}
        </div>
      </div>
    </footer>
  );
};

export default Footer;
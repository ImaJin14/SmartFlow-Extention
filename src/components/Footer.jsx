// Footer.jsx
import React from 'react';

const Footer = () => {
  const handleLinkClick = (url) => {
    try {
      chrome.tabs.create({ url, active: true });
    } catch (error) {
      console.error('Error opening link:', error);
    }
  };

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
        <div className="flex justify-center space-x-4">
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
      </div>
    </footer>
  );
};

export default Footer;
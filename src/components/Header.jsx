// Header.jsx
import React from 'react';
import PropTypes from 'prop-types';

const Header = ({ onMenuClick }) => {
  return (
    <header className="flex items-center justify-between px-4 py-3 bg-white border-b">
      <div className="flex items-center">
        <button
          onClick={onMenuClick}
          className="mr-3 lg:hidden"
        >
          <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
          </svg>
        </button>
        <div className="flex items-center">
          <img
            src="../../assets/images/logo.png"
            alt="SmartFlow"
            className="w-8 h-8 mr-2"
          />
          <h1 className="text-xl font-bold">SmartFlow</h1>
        </div>
      </div>
    </header>
  );
};

Header.propTypes = {
  onMenuClick: PropTypes.func.isRequired
};

export default Header;
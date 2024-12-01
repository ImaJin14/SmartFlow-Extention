import React, { useState } from 'react';
import PropTypes from 'prop-types';
import { useNavigate } from 'react-router-dom';

const OnboardingStep = ({ title, description, image, isActive }) => (
  <div className={`transition-opacity duration-300 ${isActive ? 'opacity-100' : 'opacity-0 hidden'}`}>
    <h2 className="text-2xl font-bold mb-4">{title}</h2>
    <p className="text-gray-600 mb-6">{description}</p>
    {image && (
      <div className="mb-6">
        <img src={image} alt={title} className="rounded-lg shadow-lg" />
      </div>
    )}
  </div>
);

const Onboarding = () => {
  const navigate = useNavigate();
  const [currentStep, setCurrentStep] = useState(0);

  const steps = [
    {
      title: "Welcome to SmartFlow",
      description: "Let's get you set up with SmartFlow in just a few steps. We'll show you how to organize your tabs, use focus mode, and customize your experience.",
      image: "../../assets/images/welcome.png"
    },
    {
      title: "Intelligent Tab Management",
      description: "SmartFlow helps you organize your tabs into groups automatically. Simply work as you normally would, and we'll suggest meaningful groups based on your browsing patterns.",
      image: "../../assets/images/tab-groups.png"
    },
    {
      title: "Focus Mode",
      description: "Need to concentrate? Enable Focus Mode to block distracting websites and set up work intervals. You can customize allowed websites and preferred work durations.",
      image: "../../assets/images/focus-mode.png"
    },
    {
      title: "Track Your Progress",
      description: "Monitor your productivity with detailed statistics and insights. View your focus time, productivity trends, and usage patterns to optimize your workflow.",
      image: "../../assets/images/statistics.png"
    },
    {
      title: "Customize Your Experience",
      description: "Head to the settings page to customize SmartFlow according to your preferences. You can enable dark mode, set up automatic backups, and more.",
      image: "../../assets/images/settings.png"
    }
  ];

  const completeOnboarding = () => {
    chrome.storage.local.set({ onboardingComplete: true }, () => {
      navigate('/statistics');
        });
  };

  const handleNext = () => {
    if (currentStep < steps.length - 1) {
      setCurrentStep(currentStep + 1);
    } else {
      completeOnboarding();
    }
  };

  const handleBack = () => {
    if (currentStep > 0) {
      setCurrentStep(currentStep - 1);
    }
  };

  const handleSkip = () => {
    if (window.confirm('Are you sure you want to skip the tutorial? You can always access it later from the settings.')) {
      completeOnboarding();
    }
  };

  return (
    <div className="min-h-screen bg-gray-50 flex flex-col">
      <div className="flex-1 max-w-2xl mx-auto p-8">
        <div className="bg-white rounded-lg shadow-lg p-8">
          {/* Progress indicator */}
          <div className="flex mb-8">
            {steps.map((_, index) => (
              <div
                key={index}
                className={`flex-1 h-1 ${
                  index <= currentStep ? 'bg-blue-500' : 'bg-gray-200'
                } ${index !== steps.length - 1 ? 'mr-1' : ''}`}
              />
            ))}
          </div>

          {/* Step content */}
          {steps.map((step, index) => (
            <OnboardingStep
              key={index}
              {...step}
              isActive={currentStep === index}
            />
          ))}

          {/* Navigation buttons */}
          <div className="flex justify-between mt-8">
            <button
              onClick={handleSkip}
              className="text-gray-500 hover:text-gray-700"
            >
              Skip Tutorial
            </button>
            <div className="flex space-x-4">
              {currentStep > 0 && (
                <button
                  onClick={handleBack}
                  className="px-6 py-2 border border-gray-300 rounded-lg hover:bg-gray-50"
                >
                  Back
                </button>
              )}
              <button
                onClick={handleNext}
                className="px-6 py-2 bg-blue-500 text-white rounded-lg hover:bg-blue-600"
              >
                {currentStep === steps.length - 1 ? 'Get Started' : 'Next'}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Quick tips */}
      <div className="bg-blue-50 p-4">
        <div className="max-w-2xl mx-auto">
          <h3 className="font-medium text-blue-800 mb-2">Quick Tip</h3>
          <p className="text-blue-600">
            {[
              "You can always access these tutorials again from the settings menu.",
              "Try using keyboard shortcuts to quickly access SmartFlow features!",
              "Enable notifications to get smart suggestions for tab management.",
              "Customize Focus Mode settings to match your work style."
            ][currentStep]}
          </p>
        </div>
      </div>
    </div>
  );
};

OnboardingStep.propTypes = {
  title: PropTypes.string.isRequired,
  description: PropTypes.string.isRequired,
  image: PropTypes.string,
  isActive: PropTypes.bool.isRequired
};

export default Onboarding;
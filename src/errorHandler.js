// src/errorHandler.js
export function setupErrorHandler() {
    window.onerror = function(message, source, line, column, error) {
      if (!document.getElementById('error-boundary')) {
        const errorContainer = document.createElement('div');
        errorContainer.id = 'error-boundary';
        errorContainer.style.cssText = `
          position: fixed;
          top: 0;
          left: 0;
          right: 0;
          bottom: 0;
          padding: 20px;
          background: #fff;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          text-align: center;
        `;
        
        errorContainer.innerHTML = `
          <h1 style="color: #ef4444; margin: 0 0 10px;">Oops! Something went wrong</h1>
          <p style="margin: 0 0 20px;">Please try reloading the extension</p>
          <button onclick="window.location.reload()" style="
            padding: 8px 16px;
            background: #3B82F6;
            color: white;
            border: none;
            border-radius: 4px;
            cursor: pointer;
          ">Reload SmartFlow</button>
        `;
        
        document.body.appendChild(errorContainer);
      }
      
      if (chrome.runtime) {
        chrome.runtime.sendMessage({
          type: 'ERROR_LOG',
          payload: {
            message,
            source,
            line,
            column,
            stack: error?.stack
          }
        });
      }
    };
  }
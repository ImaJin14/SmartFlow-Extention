// Reader Mode Content Script

class ReaderMode {
    constructor() {
      this.isEnabled = false;
      this.originalContent = null;
      this.readerContainer = null;
      this.style = null;
    }
  
    /**
     * Initialize reader mode
     */
    init() {
      // Add message listener for toggle commands
      chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
        if (request.action === 'toggleReaderMode') {
          this.toggle();
          sendResponse({ success: true });
        }
      });
  
      // Add keyboard shortcut listener
      document.addEventListener('keydown', (e) => {
        if (e.ctrlKey && e.shiftKey && e.key === 'R') {
          this.toggle();
        }
      });
    }
  
    /**
     * Toggle reader mode on/off
     */
    toggle() {
      if (this.isEnabled) {
        this.disable();
      } else {
        this.enable();
      }
    }
  
    /**
     * Enable reader mode
     */
    enable() {
      if (this.isEnabled) return;
  
      // Store original content
      this.originalContent = document.body.cloneNode(true);
  
      // Create reader mode container
      this.readerContainer = document.createElement('div');
      this.readerContainer.id = 'smartflow-reader-mode';
  
      // Extract and format main content
      const mainContent = this.extractMainContent();
      this.formatContent(mainContent);
  
      // Apply reader mode styles
      this.applyStyles();
  
      // Replace body content
      document.body.innerHTML = '';
      document.body.appendChild(this.readerContainer);
  
      this.isEnabled = true;
  
      // Add controls
      this.addReaderControls();
    }
  
    /**
     * Disable reader mode
     */
    disable() {
      if (!this.isEnabled) return;
  
      // Restore original content
      document.body.innerHTML = '';
      document.body.appendChild(this.originalContent);
  
      // Remove reader mode styles
      if (this.style) {
        this.style.remove();
      }
  
      this.isEnabled = false;
      this.readerContainer = null;
    }
  
    /**
     * Extract main content from page
     */
    extractMainContent() {
      // Priority elements to check for main content
      const contentSelectors = [
        'article',
        '[role="main"]',
        'main',
        '.main-content',
        '#main-content'
      ];
  
      // Find main content element
      let mainElement = null;
      for (const selector of contentSelectors) {
        mainElement = document.querySelector(selector);
        if (mainElement) break;
      }
  
      // If no main content found, try to identify it heuristically
      if (!mainElement) {
        mainElement = this.findContentHeuristically();
      }
  
      return mainElement || document.body;
    }
  
    /**
     * Find content using heuristics
     */
    findContentHeuristically() {
      const paragraphs = document.getElementsByTagName('p');
      const containers = new Map();
  
      // Group paragraphs by their parent elements
      Array.from(paragraphs).forEach(p => {
        const parent = p.parentElement;
        if (!containers.has(parent)) {
          containers.set(parent, []);
        }
        containers.get(parent).push(p);
      });
  
      // Find container with most paragraphs
      let maxParagraphs = 0;
      let mainContainer = null;
  
      containers.forEach((paragraphs, container) => {
        if (paragraphs.length > maxParagraphs) {
          maxParagraphs = paragraphs.length;
          mainContainer = container;
        }
      });
  
      return mainContainer;
    }
  
    /**
     * Format content for reader mode
     */
    formatContent(content) {
      // Remove unwanted elements
      const unwantedSelectors = [
        'script',
        'style',
        'iframe',
        'nav',
        'header',
        'footer',
        'aside',
        '.ad',
        '.advertisement',
        '.social-share',
        '.comments'
      ];
  
      unwantedSelectors.forEach(selector => {
        content.querySelectorAll(selector).forEach(el => el.remove());
      });
  
      // Create reader content
      const article = document.createElement('article');
      article.innerHTML = content.innerHTML;
  
      // Add to reader container
      this.readerContainer.appendChild(article);
    }
  
    /**
     * Apply reader mode styles
     */
    applyStyles() {
      this.style = document.createElement('style');
      this.style.textContent = `
        #smartflow-reader-mode {
          max-width: 680px;
          margin: 0 auto;
          padding: 20px;
          font-family: system-ui, -apple-system, sans-serif;
          font-size: 18px;
          line-height: 1.6;
          color: #333;
        }
  
        #smartflow-reader-mode article {
          background: white;
          padding: 40px;
          border-radius: 8px;
          box-shadow: 0 2px 4px rgba(0, 0, 0, 0.1);
        }
  
        #smartflow-reader-mode h1, 
        #smartflow-reader-mode h2,
        #smartflow-reader-mode h3 {
          margin: 1.5em 0 0.5em;
          line-height: 1.2;
        }
  
        #smartflow-reader-mode p {
          margin: 0 0 1em;
        }
  
        #smartflow-reader-mode img {
          max-width: 100%;
          height: auto;
          margin: 1em 0;
        }
  
        #reader-controls {
          position: fixed;
          top: 20px;
          right: 20px;
          background: white;
          padding: 10px;
          border-radius: 8px;
          box-shadow: 0 2px 4px rgba(0, 0, 0, 0.1);
          z-index: 9999;
        }
  
        @media (prefers-color-scheme: dark) {
          #smartflow-reader-mode {
            background: #1a1a1a;
            color: #e0e0e0;
          }
  
          #smartflow-reader-mode article {
            background: #2d2d2d;
          }
        }
      `;
  
      document.head.appendChild(this.style);
    }
  
    /**
     * Add reader mode controls
     */
    addReaderControls() {
      const controls = document.createElement('div');
      controls.id = 'reader-controls';
      controls.innerHTML = `
        <button id="font-decrease">A-</button>
        <button id="font-increase">A+</button>
        <button id="exit-reader">Exit</button>
      `;
  
      this.readerContainer.appendChild(controls);
  
      // Add event listeners
      controls.querySelector('#font-decrease').onclick = () => this.adjustFontSize(-1);
      controls.querySelector('#font-increase').onclick = () => this.adjustFontSize(1);
      controls.querySelector('#exit-reader').onclick = () => this.disable();
    }
  
    /**
     * Adjust font size
     */
    adjustFontSize(delta) {
      const article = this.readerContainer.querySelector('article');
      const currentSize = parseInt(window.getComputedStyle(article).fontSize);
      article.style.fontSize = `${currentSize + delta}px`;
    }
  }
  
  // Initialize reader mode
  const readerMode = new ReaderMode();
  readerMode.init();
  
  export default readerMode;
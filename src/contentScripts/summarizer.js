// Content Summarizer Script

class ContentSummarizer {
    constructor() {
      this.summaryContainer = null;
      this.originalText = null;
    }
  
    /**
     * Initialize summarizer
     */
    init() {
      chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
        if (request.action === 'summarizeContent') {
          this.summarizeContent()
            .then(summary => sendResponse({ success: true, summary }))
            .catch(error => sendResponse({ success: false, error: error.message }));
          return true; // Keep message channel open for async response
        }
      });
    }
  
    /**
     * Extract main content text
     */
    extractText() {
      // Priority elements to check
      const textSelectors = [
        'article',
        '[role="main"]',
        'main',
        '.main-content',
        '#main-content'
      ];
  
      let mainElement = null;
  
      // Try to find main content element
      for (const selector of textSelectors) {
        mainElement = document.querySelector(selector);
        if (mainElement) break;
      }
  
      // If no main content found, use body
      mainElement = mainElement || document.body;
  
      // Extract text content
      const textNodes = [];
      const walk = document.createTreeWalker(
        mainElement,
        NodeFilter.SHOW_TEXT,
        {
          acceptNode: node => {
            // Skip hidden elements
            if (node.parentElement.offsetHeight === 0) {
              return NodeFilter.FILTER_REJECT;
            }
            // Skip tiny text nodes
            if (node.textContent.trim().length < 20) {
              return NodeFilter.FILTER_REJECT;
            }
            return NodeFilter.FILTER_ACCEPT;
          }
        }
      );
  
      while (walk.nextNode()) {
        textNodes.push(walk.currentNode.textContent.trim());
      }
  
      return textNodes.join('\n');
    }
  
    /**
     * Summarize content
     */
    async summarizeContent() {
      this.originalText = this.extractText();
  
      try {
        // Send text to background script for processing
        const summary = await this.getSummary(this.originalText);
        this.displaySummary(summary);
        return summary;
      } catch (error) {
        console.error('Summarization error:', error);
        throw error;
      }
    }
  
    /**
     * Get summary from API
     */
    async getSummary(text) {
      return new Promise((resolve, reject) => {
        chrome.runtime.sendMessage({
          action: 'getSummary',
          text: text
        }, response => {
          if (response.success) {
            resolve(response.summary);
          } else {
            reject(new Error(response.error));
          }
        });
      });
    }
  
    /**
     * Display summary
     */
    displaySummary(summary) {
      // Create or get summary container
      if (!this.summaryContainer) {
        this.summaryContainer = document.createElement('div');
        this.summaryContainer.id = 'smartflow-summary';
        document.body.appendChild(this.summaryContainer);
      }
  
      // Apply styles
      const style = document.createElement('style');
      style.textContent = `
        #smartflow-summary {
          position: fixed;
          top: 20px;
          right: 20px;
          width: 300px;
          max-height: 80vh;
          overflow-y: auto;
          background: white;
          padding: 20px;
          border-radius: 8px;
          box-shadow: 0 2px 8px rgba(0, 0, 0, 0.2);
          z-index: 9999;
          font-family: system-ui, -apple-system, sans-serif;
        }
  
        #smartflow-summary h3 {
          margin: 0 0 10px;
          font-size: 16px;
          font-weight: 600;
        }
  
        #smartflow-summary p {
          margin: 0 0 10px;
          font-size: 14px;
          line-height: 1.5;
        }
  
        #smartflow-summary .close-button {
          position: absolute;
          top: 10px;
          right: 10px;
          border: none;
          background: none;
          cursor: pointer;
          padding: 5px;
        }
  
        @media (prefers-color-scheme: dark) {
          #smartflow-summary {
            background: #2d2d2d;
            color: #e0e0e0;
          }
        }
      `;
  
      document.head.appendChild(style);
  
      // Add content
      this.summaryContainer.innerHTML = `
        <button class="close-button">×</button>
        <h3>Summary</h3>
        <div class="summary-content">
          ${summary.split('\n').map(p => `<p>${p}</p>`).join('')}
        </div>
      `;
  
      // Add close button handler
      this.summaryContainer.querySelector('.close-button').onclick = () => {
        this.summaryContainer.remove();
        this.summaryContainer = null;
      };
    }
  }
  
  // Initialize summarizer
  const summarizer = new ContentSummarizer();
  summarizer.init();
  
  export default summarizer;
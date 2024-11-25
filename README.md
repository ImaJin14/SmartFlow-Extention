# SmartFlow - AI-Powered Tab Management Extension

SmartFlow is a Chrome extension that helps users manage their tabs efficiently using AI-powered features, focus mode, and intelligent organization tools.

## Features

- 🤖 AI-powered tab grouping and organization
- 🎯 Focus Mode with customizable settings
- 📚 Reader Mode for distraction-free reading
- 📝 Content summarization
- 🌙 Dark mode support
- 🔄 Tab sync and backup
- ⌨️ Keyboard shortcuts

## Getting Started

### Prerequisites

- Node.js (v14 or higher)
- npm (v6 or higher)
- Chrome browser

### Installation

1. Clone the repository:
```bash
git clone https://github.com/yourusername/smartflow.git
cd smartflow
```

2. Install dependencies:
```bash
npm install
```

3. Build the extension:
```bash
npm run build
```

4. Load the extension in Chrome:
   - Open Chrome and go to `chrome://extensions/`
   - Enable "Developer mode"
   - Click "Load unpacked"
   - Select the `dist` directory

### Development

- Start development server:
```bash
npm start
```

- Run tests:
```bash
npm test
```

- Lint code:
```bash
npm run lint
```

## Project Structure

```
smartflow/
├── src/                         # Source code
│   ├── components/              # React components
│   │   ├── TabGroup/           # Tab grouping components
│   │   ├── FocusMode/          # Focus mode components
│   │   ├── Header.jsx          # Header component
│   │   ├── Sidebar.jsx         # Sidebar component
│   │   └── Footer.jsx          # Footer component
│   ├── pages/                   # Page components
│   │   ├── Popup.jsx           # Main popup UI
│   │   ├── Options.jsx         # Settings page
│   │   └── Onboarding.jsx      # Onboarding flow
│   ├── utils/                   # Utility functions
│   │   ├── tabUtils.js         # Tab management utils
│   │   ├── promptUtils.js      # AI prompt utils
│   │   ├── storageUtils.js     # Storage utils
│   │   └── apiUtils.js         # API utilities
│   ├── background/             # Background scripts
│   │   └── background.js       # Main background script
│   ├── contentScripts/         # Content scripts
│   │   ├── readerMode.js       # Reader mode
│   │   └── summarizer.js       # Content summarizer
│   ├── assets/                 # Static assets
│   │   ├── images/            # Images and icons
│   │   ├── styles/            # CSS styles
│   │   └── translations/      # i18n files
│   ├── manifest.json          # Extension manifest
│   ├── index.js               # App entry point
│   └── App.js                 # Root component
├── public/                    # Public files
│   ├── index.html            # HTML template
│   └── favicon.ico           # Extension icon
├── tests/                    # Test files
├── .eslintrc.json           # ESLint config
├── .prettierrc              # Prettier config
├── package.json             # Dependencies
├── tailwind.config.js       # Tailwind config
├── webpack.config.js        # Webpack config
└── README.md               # Documentation
```

## Features in Detail

### Tab Management
- Intelligent grouping based on content and domain
- Quick search and navigation
- Tab suspension for memory optimization
- Cross-device synchronization

### Focus Mode
- Customizable work intervals
- Website blocking
- Ambient sounds
- Progress tracking

### Reader Mode
- Clean, distraction-free reading
- Custom themes
- Text-to-speech support
- Multi-language translation

### AI Features
- Smart tab organization
- Content summarization
- Context-aware suggestions
- Productivity insights

## Technical Stack

- **Frontend:**
  - React
  - Tailwind CSS
  - React Router
  - React Query

- **Backend Services:**
  - Firebase
  - Chrome Storage API
  - Chrome Tabs API

- **AI Integration:**
  - Gemini Nano
  - Custom ML models

## Contributing

1. Fork the repository
2. Create your feature branch:
```bash
git checkout -b feature/amazing-feature
```
3. Commit your changes:
```bash
git commit -m 'Add amazing feature'
```
4. Push to the branch:
```bash
git push origin feature/amazing-feature
```
5. Open a Pull Request

## Development Guidelines

### Code Style
- Follow ESLint and Prettier configurations
- Write meaningful commit messages
- Add JSDoc comments for functions
- Maintain test coverage

### Testing
- Write unit tests for utilities
- Add integration tests for components
- Test cross-browser compatibility
- Verify performance impact

### Pull Request Process
1. Update documentation
2. Add test cases
3. Update changelog
4. Request review from maintainers

## Available Scripts

- `npm start` - Start development server
- `npm run build` - Build production version
- `npm test` - Run test suite
- `npm run lint` - Lint code
- `npm run format` - Format code
- `npm run build:dev` - Build development version

## Troubleshooting

### Common Issues

1. **Build Failures**
   - Verify Node.js version
   - Clear npm cache
   - Remove node_modules and reinstall

2. **Extension Loading Issues**
   - Check manifest.json syntax
   - Verify permissions
   - Clear Chrome extension cache

3. **Performance Issues**
   - Check tab suspension settings
   - Verify memory usage
   - Update Chrome version

## License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.

## Security

- Report vulnerabilities to security@smartflow.app
- Follow responsible disclosure guidelines
- Regular security audits conducted

## Support

For support:
- Email: support@smartflow.app
- Issues: GitHub Issues
- Documentation: Wiki

## Acknowledgments

- [React](https://reactjs.org/)
- [Tailwind CSS](https://tailwindcss.com/)
- [Chrome Extensions API](https://developer.chrome.com/docs/extensions/)
- [Firebase](https://firebase.google.com/)

## Roadmap

- [ ] AI-powered tab predictions
- [ ] Enhanced productivity analytics
- [ ] Team collaboration features
- [ ] Custom automation rules
- [ ] Advanced bookmark management

## Contributors

Thanks to all contributors who have helped make SmartFlow better!

## Changelog

### [1.0.0] - 2024-03-20
- Initial release
- Core features implemented
- Basic AI integration
const path = require('path');
const HtmlWebpackPlugin = require('html-webpack-plugin');
const CopyWebpackPlugin = require('copy-webpack-plugin');

module.exports = {
  entry: {
    popup: './src/index.js',
    background: './src/background/background.js',
    contentScript: './src/contentScripts/readerMode.js',
    summarizer: './src/contentScripts/summarizer.js'
  },
  output: {
    path: path.resolve(__dirname, 'dist'),
    filename: '[name].bundle.js',
    clean: true,
    assetModuleFilename: 'assets/[name][ext]'
  },
  module: {
    rules: [
      {
        test: /\.(js|jsx)$/,
        exclude: /node_modules/,
        use: {
          loader: 'babel-loader',
          options: {
            presets: ['@babel/preset-env', '@babel/preset-react']
          }
        }
      },
      {
        test: /\.css$/,
        use: [
          'style-loader',
          'css-loader',
          {
            loader: 'postcss-loader',
            options: {
              postcssOptions: {
                plugins: [
                  require('tailwindcss'),
                  require('autoprefixer'),
                ]
              }
            }
          }
        ]
      },
      {
        test: /\.(png|svg|jpg|jpeg|gif|ico)$/,
        type: 'asset/resource',
        generator: {
          filename: 'assets/images/[name][ext]'
        }
      }
    ]
  },
  plugins: [
    new HtmlWebpackPlugin({
      template: './public/index.html',
      filename: 'popup.html',
      chunks: ['popup'],
      cache: false
    }),
    new HtmlWebpackPlugin({
      template: './public/index.html',
      filename: 'options.html',
      chunks: ['popup'],
      cache: false
    }),
    new CopyWebpackPlugin({
      patterns: [
        {
          from: path.resolve(__dirname, 'src/manifest.json'),
          to: path.resolve(__dirname, 'dist/manifest.json'),
          transform: function(content) {
            return Buffer.from(JSON.stringify({
              ...JSON.parse(content.toString()),
              icons: {
                "16": "assets/images/Smartflow_logo_16.png",
                "32": "assets/images/Smartflow_logo_32.png",
                "48": "assets/images/Smartflow_logo_48.png",
                "128": "assets/images/Smartflow_logo_128.png"
              },
              action: {
                default_popup: "popup.html",
                default_icon: {
                  "16": "assets/images/Smartflow_logo_16.png",
                  "32": "assets/images/Smartflow_logo_32.png",
                  "48": "assets/images/Smartflow_logo_48.png",
                  "128": "assets/images/Smartflow_logo_128.png"
                }
              },
              background: {
                "service_worker": "background.bundle.js",
                "type": "module"
              },
              content_scripts: [
                {
                  "matches": ["<all_urls>"],
                  "js": ["contentScript.bundle.js", "summarizer.bundle.js"]
                }
              ]
            }, null, 2))
          }
        },
        {
          from: path.resolve(__dirname, 'src/assets/images'),
          to: path.resolve(__dirname, 'dist/assets/images'),
          noErrorOnMissing: true
        },
        {
          from: 'public',
          to: '.',
          globOptions: {
            ignore: ['**/index.html']
          },
          noErrorOnMissing: true
        }
      ]
    })
  ],
  resolve: {
    extensions: ['.js', '.jsx']
  },
  devServer: {
    static: {
      directory: path.join(__dirname, 'dist')
    },
    compress: true,
    port: 3000,
    hot: true
  },
  devtool: process.env.NODE_ENV === 'production' ? false : 'inline-source-map',
  optimization: {
    splitChunks: {
      chunks: 'all',
    },
  },
  performance: {
    hints: false,
    maxEntrypointSize: 512000,
    maxAssetSize: 512000
  }
};
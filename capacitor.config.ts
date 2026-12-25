/**
 * Capacitor configuration for packaging DuoFeed into a native iOS / iPhone Duo app.
 *
 * Steps on macOS with Xcode 27.1 (iOS 27.1 SDK):
 *   1. npm install @capacitor/core @capacitor/cli @capacitor/ios
 *   2. npm run build
 *   3. npx cap add ios && npx cap sync ios
 *   4. npx cap open ios  -> Select iPhone Duo Simulator in Device Hub & Run
 *
 * Tip: Set VITE_API_BASE_URL to your hosted RSS proxy URL, or enable
 * CapacitorHttp in plugins below to fetch RSS/Atom XML directly on-device.
 */
const config = {
  appId: 'app.duofeed.reader',
  appName: 'DuoFeed',
  webDir: 'dist',
  ios: {
    contentInset: 'automatic',
    scrollEnabled: true,
    limitsNavigationsToAppBoundDomains: false,
  },
  plugins: {
    CapacitorHttp: {
      enabled: true,
    },
  },
};

export default config;

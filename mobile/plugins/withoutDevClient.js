// iOS: a build without Expo's dev client doesn't name it in its Info.plist either. The dev launcher has
// a build step for that, but Xcode writes the Info.plist only after it (seen in the logs of our
// builds), so its text and service stayed in.
const { withInfoPlist } = require('expo/config-plugins');

module.exports = (config) =>
  withInfoPlist(config, (c) => {
    delete c.modResults.NSLocalNetworkUsageDescription;
    delete c.modResults.NSBonjourServices;
    return c;
  });

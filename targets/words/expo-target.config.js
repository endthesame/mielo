module.exports = config => ({
  entitlements: {
    'com.apple.security.application-groups': config.ios.entitlements['com.apple.security.application-groups'],
  },
  type: 'widget',
  name: 'MieloWords',
  bundleIdentifier: '.words',
  deploymentTarget: '17.6',
  frameworks: ['SwiftUI', 'WidgetKit'],
});

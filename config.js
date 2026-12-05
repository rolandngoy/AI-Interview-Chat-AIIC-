// Public settings. Firebase web config values are not secrets; access is
// controlled by the Firestore rules in firestore.rules.
window.AIIC_CONFIG = {
  firebase: {
    apiKey: 'AIzaSyA5hYz0mWzu-7Ds2ASdMBSHIy9q72NKAz0',
    authDomain: 'ai-interview-chat-52c57.firebaseapp.com',
    projectId: 'ai-interview-chat-52c57',
    appId: '1:1045587072384:web:7c58911da084b98c819d65'
  },
  // Firebase's built-in Microsoft provider (an 'oidc.*' Entra External ID provider would need Identity Platform).
  entraProviderId: 'microsoft.com'
};

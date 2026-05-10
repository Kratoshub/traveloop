// This file is for debugging only - check what env vars Vite loaded
const env = import.meta.env;
console.log('All environment variables available:');
Object.entries(env).forEach(([key, value]) => {
  if (key.includes('FIREBASE') || key.includes('VITE')) {
    console.log(`${key}: ${value}`);
  }
});

console.log('\nSpecific Firebase vars:');
console.log('VITE_FIREBASE_API_KEY:', import.meta.env.VITE_FIREBASE_API_KEY);
console.log('VITE_FIREBASE_AUTH_DOMAIN:', import.meta.env.VITE_FIREBASE_AUTH_DOMAIN);
console.log('VITE_FIREBASE_PROJECT_ID:', import.meta.env.VITE_FIREBASE_PROJECT_ID);
console.log('VITE_FIREBASE_APP_ID:', import.meta.env.VITE_FIREBASE_APP_ID);

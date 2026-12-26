// Forwards API calls from the dev server to the backend, keeping session and CSRF cookies
// same-origin as they are in production. Override the target when agents run side by side.
export default {
  '/api': {
    target: process.env['KOOWAYY_API_URL'] ?? 'http://127.0.0.1:8080',
    changeOrigin: false,
  },
};

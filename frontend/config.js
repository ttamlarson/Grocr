// Grocr frontend API routing.
// Local development: frontend on :8080 and FastAPI on :8000.
// Hosted: Render API service. Set GI_API_OVERRIDE in the browser only for testing.
const localDev = ['localhost','127.0.0.1'].includes(location.hostname) && location.port === '8080';
const hostedApi = 'https://grocr-api.onrender.com';
window.GI_API = localDev ? 'http://127.0.0.1:8000' : hostedApi;

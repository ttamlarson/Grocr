// Local quick-start uses the separately served FastAPI port. Docker uses same-origin Nginx proxying.
const localDev = ['localhost','127.0.0.1'].includes(location.hostname) && location.port === '8080';
window.GI_API = localDev ? 'http://127.0.0.1:8000' : '';

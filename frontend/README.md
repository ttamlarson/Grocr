# Frontend

Static PWA. Serve this directory over HTTP(S); do not open `index.html` as a file. By default the app connects to `http://127.0.0.1:8000`. To override the API origin, run `localStorage.setItem('gi_api','https://your-api.example.com')` in the browser console before loading the app. In production, serve frontend and API over HTTPS and configure backend `CORS_ORIGINS` to the exact frontend origin.

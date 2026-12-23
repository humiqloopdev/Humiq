// src/lib/http.ts
import axios from 'axios';

// Production is served behind the same-origin /api proxy; ignore stale host overrides to avoid TLS/CORS failures.
const API_BASE_URL = import.meta.env.PROD ? '/api' : import.meta.env.VITE_API_URL || '/api';

// The backend (Auth.js) keeps the session in an HttpOnly cookie, so requests must carry credentials.
// There are no tokens to attach or refresh; a 401 simply means the session is gone.
const http = axios.create({
  baseURL: API_BASE_URL,
  headers: { 'Content-Type': 'application/json' },
  withCredentials: true,
});

export default http;

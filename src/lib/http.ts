// src/lib/http.ts
import axios from 'axios';

// Production builds use the same-origin /api proxy unless VITE_API_URL says otherwise; localhost is dev-only.
const API_BASE_URL = import.meta.env.VITE_API_URL || (import.meta.env.DEV ? 'http://localhost:4000/api' : '/api');

// The backend (Auth.js) keeps the session in an HttpOnly cookie, so requests must carry credentials.
// There are no tokens to attach or refresh; a 401 simply means the session is gone.
const http = axios.create({
  baseURL: API_BASE_URL,
  headers: { 'Content-Type': 'application/json' },
  withCredentials: true,
});

export default http;

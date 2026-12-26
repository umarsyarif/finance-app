import axios, { AxiosError, AxiosRequestConfig, AxiosResponse } from 'axios';

// Empty VITE_API_URL = same origin (API served under /api by the web server)
const baseURL = import.meta.env.VITE_API_URL ?? 'http://localhost:8000';

const axiosInstance = axios.create({
  baseURL,
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
  },
});

// Only these answers end a session. No answer, or an error of the server, says nothing about it.
export const isSignedOut = (error: unknown): boolean =>
  axios.isAxiosError(error) && (error.response?.status === 401 || error.response?.status === 403);

// Response interceptor — auto-refresh on 401/403
axiosInstance.interceptors.response.use(
  (response: AxiosResponse) => response,
  async (error: AxiosError) => {
    const originalRequest = error.config as AxiosRequestConfig & { _retry?: boolean };

    if (originalRequest.url?.includes('/api/auth/refresh')) {
      return Promise.reject(error);
    }

    if (isSignedOut(error) && !originalRequest._retry) {
      originalRequest._retry = true;
      try {
        await axiosInstance.get('/api/auth/refresh');
        return axiosInstance(originalRequest);
      } catch (refreshError) {
        if (!isSignedOut(refreshError)) return Promise.reject(refreshError);
        // Session is gone: drop the previous user's cached data from this device. Changes that were not sent stay:
        // each belongs to its user, and is sent when that user signs in again.
        localStorage.removeItem('finance-app-offline-data');
        if (!['/login', '/register'].includes(window.location.pathname)) {
          window.location.href = '/login';
        }
        return Promise.reject(refreshError);
      }
    }

    return Promise.reject(error);
  }
);

export default axiosInstance;

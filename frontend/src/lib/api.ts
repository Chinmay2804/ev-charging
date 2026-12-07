
import axios from "axios";

export const api = axios.create({
  baseURL: "/api/v1",
  timeout: 10000,
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem("voltmesh_token");

  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }

  return config;
});

export function saveToken(token: string) {
  localStorage.setItem("voltmesh_token", token);
}

export function clearToken() {
  localStorage.removeItem("voltmesh_token");
}

export function hasToken() {
  return Boolean(localStorage.getItem("voltmesh_token"));
}

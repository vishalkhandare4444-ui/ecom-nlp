const BASE_URL = process.env.REACT_APP_API_URL || "http://localhost:4000";
const USE_DUMMY = process.env.REACT_APP_USE_DUMMY === "true";

const fetchOpts = (method = "GET", body) => ({
  method,
  credentials: "include",
  headers: {
    "Content-Type": "application/json",
    Accept: "application/json",
  },
  ...(body && { body: JSON.stringify(body) }),
});

export const apiFetch = async (path, opts = {}) => {
  if (USE_DUMMY) return null;
  const url = `${BASE_URL}${path.startsWith("/") ? path : `/${path}`}`;
  const res = await fetch(url, opts);
  const data = await res.json().catch(() => ({}));
  if (res.status === 401) {
    if (path.includes("/auth/me")) return data;
    window.location.assign("/login");
    throw new Error("Unauthorized");
  }
  return data;
};

export const get = (path, params) => {
  const qs = params ? `?${new URLSearchParams(params)}` : "";
  return apiFetch(`${path}${qs}`, fetchOpts("GET"));
};

export const post = (path, body) => apiFetch(path, fetchOpts("POST", body));

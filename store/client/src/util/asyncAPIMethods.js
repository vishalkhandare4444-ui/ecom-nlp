import { getDummyResponse } from "../data/dummyData";

const BASE_URL = process.env.REACT_APP_API_URL || "http://localhost:4000";
const USE_DUMMY = process.env.REACT_APP_USE_DUMMY === "true";

const opts = (method, body) => ({
  method,
  credentials: "include",
  headers: { "Content-Type": "application/json", Accept: "application/json" },
  ...(body && { body: JSON.stringify(body) }),
});

export const getAPI = (url, params) => {
  const path = url.startsWith("/") ? url : `/${url}`;
  const dummy = getDummyResponse(path, params);
  if (USE_DUMMY && dummy != null) return Promise.resolve(dummy);
  const fullUrl = `${BASE_URL}${path}?${new URLSearchParams(params || {})}`;
  return fetch(fullUrl, opts("GET"))
    .then((res) => {
      if (res.status === 401 && !path.includes("/data/")) {
        window.location.assign("/login");
        return {};
      }
      return res.json();
    })
    .catch(() => (dummy ?? {}));
};

export const postAPI = (url, body) => {
  if (USE_DUMMY) return Promise.resolve({ status: 0, message: "Demo mode: no backend" });
  return fetch(`${BASE_URL}${url.startsWith("/") ? url : `/${url}`}`, opts("POST", body))
    .then((res) => {
      if (res.status === 401) {
        window.location.assign("/login");
        return {};
      }
      return res.json();
    })
    .catch((err) => console.log("error", err));
};

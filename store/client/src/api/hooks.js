import { useEffect } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { get, post } from "./client";
import { getDummyResponse } from "../data/dummyData";
import { useAuthStore } from "../stores/authStore";
import { useCartStore } from "../stores/cartStore";

const USE_DUMMY = process.env.REACT_APP_USE_DUMMY === "true";

// undefined (not false) when dummy mode is off, so `dummy(...) ?? get(...)` calls the API.
const dummy = (path, params) => (USE_DUMMY ? getDummyResponse(path, params) : undefined);

export const useAuth = () => {
  const { user, setUser } = useAuthStore();
  const queryClient = useQueryClient();

  const { data, isLoading, isFetched } = useQuery({
    queryKey: ["auth"],
    queryFn: () => get("/auth/me"),
    enabled: !user && !USE_DUMMY,
    retry: false,
    staleTime: 5 * 60 * 1000,
  });

  useEffect(() => {
    if (!isFetched) return;
    if (data?.status === 1) setUser(data.data);
    else setUser(null);
  }, [data, isFetched, setUser]);

  const logoutMutation = useMutation({
    mutationFn: () => post("/auth/logout", {}),
    onSuccess: () => {
      setUser(null);
      useCartStore.getState().clear();
      queryClient.clear();
    },
  });

  return {
    user: user ?? (data?.status === 1 ? data.data : null),
    isLoading: isLoading && !user,
    logout: () => logoutMutation.mutate(),
  };
};

export const useLogin = () => {
  const setUser = useAuthStore((s) => s.setUser);
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (body) => post("/users/login", body),
    onSuccess: (res) => {
      if (res?.status === 1) {
        setUser(res.data);
        queryClient.invalidateQueries({ queryKey: ["auth"] });
      }
    },
  });
};

export const useSignUp = () => {
  const setUser = useAuthStore((s) => s.setUser);

  return useMutation({
    mutationFn: (body) => post("/users/create", body),
    onSuccess: (res) => {
      if (res?.status === 1) setUser(res.data);
    },
  });
};

export const useUser = (userId) => {
  const { user } = useAuth();
  const id = userId || user?._id;
  return useQuery({
    queryKey: ["user", id],
    queryFn: () => get(`/user/${id}`),
    enabled: !!id && !USE_DUMMY,
  });
};

const toProductsResponse = (d) => ({
  data: Array.isArray(d?.data) ? d.data : [],
  totalPage: Number(d?.totalPage) || 0,
  answer: typeof d?.answer === "string" ? d.answer : "",
});

export const useProducts = (params) =>
  useQuery({
    queryKey: ["products", params],
    queryFn: () => dummy("/search", params) ?? get("/search", params),
    placeholderData: () => dummy("/search", params),
    select: toProductsResponse,
  });

export const useProduct = (id) =>
  useQuery({
    queryKey: ["product", id],
    queryFn: () => get(`/product/${id}`),
    enabled: !!id && !USE_DUMMY,
  });

export const useSimilarProducts = (id, preference) =>
  useQuery({
    queryKey: ["similar", id, preference],
    queryFn: () => get(`/product/${id}/similar`, preference ? { preference } : {}),
    enabled: !!id && !USE_DUMMY,
  });

const toArray = (d) => (Array.isArray(d) ? d : []);

export const useSlider = () =>
  useQuery({
    queryKey: ["slider"],
    queryFn: () => dummy("/data/slider") ?? get("/data/slider"),
    placeholderData: () => dummy("/data/slider"),
    select: toArray,
  });

export const useCategories = () =>
  useQuery({
    queryKey: ["categories"],
    queryFn: () => dummy("/data/category") ?? get("/data/category"),
    placeholderData: () => dummy("/data/category"),
    select: toArray,
  });

export const useFilter = (params) =>
  useQuery({
    queryKey: ["filter", params],
    queryFn: () => get("/data/filter", params),
    enabled: !!params && !USE_DUMMY,
  });

export const useAddToCart = () => {
  const queryClient = useQueryClient();
  const { user } = useAuth();

  return useMutation({
    mutationFn: (params) => get("/cart/add", params),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["user", user?._id] }),
  });
};

export const useRemoveFromCart = () => {
  const queryClient = useQueryClient();
  const { user } = useAuth();

  return useMutation({
    mutationFn: (params) => get("/cart/remove", params),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["user", user?._id] }),
  });
};

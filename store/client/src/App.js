import { lazy, Suspense } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import Announcement from "./components/Announcement";
import Navbar from "./components/Navbar";
import Footer from "./components/Footer";
import PrivateComponent from "./components/PrivateComponent";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { Loader } from "./util/loader";
import styled from "styled-components";
import { COLOR } from "./util/theme";

const HomePage = lazy(() => import("./pages/HomePage"));
const ProductPage = lazy(() => import("./pages/ProductPage"));
const AllProducts = lazy(() => import("./components/AllProducts"));
const LoginPage = lazy(() => import("./pages/LoginPage"));
const User = lazy(() => import("./components/User"));
const Admin = lazy(() => import("./components/Admin"));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: 1, staleTime: 60 * 1000 },
  },
});

const Container = styled.div`
  min-height: 100vh;
  margin-inline: 30px;
  h1, h2, h3, h4, h5, h6 {
    font-family: "Roboto Slab", serif;
    text-transform: capitalize;
  }
  .ant-table {
    font-size: 1.4rem;
    @media screen and (max-width: 800px) {
      font-size: 1rem;
    }
  }
  .nm {
    margin: 0px;
  }
  * {
    &::-webkit-scrollbar {
      width: 10px;
    }
    &::-webkit-scrollbar-track {
      border-radius: 10px;
    }
    &::-webkit-scrollbar-thumb {
      background: ${COLOR.LIGHT_GREY};
      border-radius: 10px;
    }
  }
  @media screen and (max-width: 800px) {
    margin-inline: 10px;
  }
`;

function App() {
  return (
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <BrowserRouter>
          <Announcement />
          <Navbar />
          <Container>
            <Suspense fallback={<Loader />}>
              <Routes>
                <Route path="/" element={<HomePage />} />
                <Route path="/product" element={<AllProducts />} />
                <Route path="/product/:id" element={<ProductPage />} />
                <Route element={<PrivateComponent />}>
                  <Route path="/user" element={<User />} />
                  <Route path="/admin" element={<Admin />} />
                </Route>
                <Route path="/login" element={<LoginPage />} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </Suspense>
          </Container>
          <Footer />
        </BrowserRouter>
      </QueryClientProvider>
    </ErrorBoundary>
  );
}

export default App;

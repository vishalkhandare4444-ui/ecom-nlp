import { Navigate, Outlet } from "react-router-dom";
import { useAuth } from "../../api/hooks";

const PrivateComponent = () => {
  const { user, isLoading } = useAuth();
  if (isLoading) return null;
  return user ? <Outlet /> : <Navigate to="/login" replace />;
};

export default PrivateComponent;

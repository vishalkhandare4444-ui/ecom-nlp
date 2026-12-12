import { Badge, Button } from "antd";
import { ShoppingCartOutlined, UserOutlined } from "@ant-design/icons";
import { useNavigate } from "react-router-dom";
import { NavbarContainer, Right, Left, Header, UserName } from "./styles";
import { useAuth, useUser } from "../../api/hooks";

const Navbar = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { data: userData } = useUser(user?._id);
  const cartCount = userData?.cart?.length ?? 0;

  return (
    <NavbarContainer>
      <Right>
        <Header onClick={() => navigate("/")}>FastWeb</Header>
        {user?.name === "admin" && (
          <Button type="primary" onClick={() => navigate("/admin")}>
            View Dashboard
          </Button>
        )}
      </Right>
      <Left onClick={() => navigate("/user")}>
        <UserOutlined style={{ fontSize: "20px" }} />
        <UserName>{user?.name ? <>Hey {user.name}</> : "Sign In"}</UserName>
        <Badge count={cartCount} size="small" showZero>
          <ShoppingCartOutlined style={{ fontSize: "20px" }} />
        </Badge>
      </Left>
    </NavbarContainer>
  );
};

export default Navbar;

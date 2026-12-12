import { Button, Table } from "antd";
import { DeleteOutlined, LinkOutlined } from "@ant-design/icons";
import { useNavigate } from "react-router-dom";
import styled from "styled-components";
import { useAuth, useUser, useRemoveFromCart } from "../../api/hooks";

const Container = styled.div`
  min-height: 85vh;
  display: grid;
  place-items: center;
  font-family: "Roboto Slab", serif;
  .container {
    padding: 10px;
    margin: 10px;
    min-height: 80vh;
    min-width: 80vw;
  }
  h1 {
    text-transform: capitalize;
  }
`;

const User = () => {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const { data: userData, refetch } = useUser(user?._id);
  const removeFromCart = useRemoveFromCart();

  const cartData = userData?.cart || [];
  const buy = userData?.buy || [];

  const columns = [
    { title: "Name", dataIndex: "name", key: "name" },
    { title: "Price", dataIndex: "price", key: "price", sorter: (a, b) => a.price - b.price },
    {
      title: "Link",
      dataIndex: "productId",
      key: "link",
      render: (text) => (
        <button type="button" onClick={() => navigate(`/product/${text}`)}>
          <LinkOutlined />
        </button>
      ),
    },
    {
      title: "Remove",
      dataIndex: "productId",
      key: "remove",
      render: (text) => (
        <button
          type="button"
          onClick={() =>
            removeFromCart.mutate(
              { productId: text },
              { onSuccess: () => refetch() }
            )
          }
        >
          <DeleteOutlined twoToneColor="red" />
        </button>
      ),
    },
  ];

  const buyColumns = [
    { title: "Name", dataIndex: "name", key: "name" },
    {
      title: "Link",
      dataIndex: "productId",
      key: "link",
      render: (text) => (
        <button type="button" onClick={() => navigate(`/product/${text}`)}>
          <LinkOutlined />
        </button>
      ),
    },
  ];

  return (
    <Container>
      <div className="container">
        <br />
        <h1>{user?.name},</h1>
        <h2>Your Shopping Cart</h2>
        <Table dataSource={cartData} columns={columns} rowKey="productId" />
        <br />
        <h2>Your Orders</h2>
        <Table dataSource={buy} columns={buyColumns} rowKey="productId" />
        <br />
        <Button onClick={() => navigate("/")} type="primary">
          Go To HomePage
        </Button>
        &nbsp;
        <Button onClick={() => { logout(); navigate("/login"); }}>
          Click to logout
        </Button>
        <br />
      </div>
    </Container>
  );
};

export default User;

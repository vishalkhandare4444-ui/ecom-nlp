import { useEffect, useState } from "react";
import { Button, Input, message, Tag } from "antd";
import { StarFilled } from "@ant-design/icons";
import { useNavigate, useParams } from "react-router-dom";
import { clearPreference, getPreference, setPreference } from "../../util/preferenceMemory";
import { postAPI } from "../../util/asyncAPIMethods";
import {
  useAddToCart,
  useAuth,
  useProduct,
  useRemoveFromCart,
  useSimilarProducts,
  useUser,
} from "../../api/hooks";
import { CardsContainer } from "../common";
import {
  Brand,
  Container,
  Desc,
  Image,
  ImageContainer,
  ImgContainer,
  InfoContainer,
  Name,
  Price,
  RatingContainer,
  SimilarProductsContainer,
} from "./styles";

const Stars = ({ rating, reviewLength }) => (
  <RatingContainer>
    {rating}
    <StarFilled style={{ color: "cornflowerblue" }} /> | {reviewLength}: Reviews
  </RatingContainer>
);

const Product = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { data: cardData = {} } = useProduct(id);
  const [preference, setPreferenceState] = useState(getPreference);
  const [preferenceInput, setPreferenceInput] = useState("");
  const [url, setUrl] = useState(window.location.pathname);

  const { data: similarData = [] } = useSimilarProducts(id, preference);
  const addToCart = useAddToCart();
  const removeFromCart = useRemoveFromCart();

  const { data: userData } = useUser(user?._id);
  const cart = userData?.cart || [];
  const isAlreadyInCart = cart.some((c) => c.productId === cardData._id);

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: "smooth" });
    setPreferenceState(getPreference());
  }, [url]);

  const handleSavePreference = () => {
    const val = preferenceInput.trim();
    if (val) {
      setPreference(val);
      setPreferenceState(val);
      setPreferenceInput("");
      message.success("Preference saved. Similar products will use it.");
    }
  };

  const handleClearPreference = () => {
    clearPreference();
    setPreferenceState(null);
    message.info("Preference cleared.");
  };

  const handleCartAdd = () => {
    if (!user?._id) {
      navigate("/login");
    } else {
      addToCart.mutate(
        { productId: cardData._id, name: cardData.name, price: cardData.price },
        {
          onSuccess: (res) => {
            if (res?.status) {
              message.info("Successfully Added to Cart");
            }
          },
        }
      );
    }
  };

  const handleCartRemove = () => {
    removeFromCart.mutate(
      { productId: cardData._id },
      {
        onSuccess: (res) => {
          if (res?.status) message.info("Removed from Cart");
        },
      }
    );
  };

  const handleBuy = () => {
    if (!user?._id) {
      navigate("/login");
      return;
    }
    if (cardData.items <= 0) return;
    postAPI("/buy/add", {
      productId: id,
      userId: user._id,
      status: 0,
      name: cardData?.name,
    }).then((res) => {
      if (res?.status) {
        postAPI("/buy/checkout", {
          items: [{ name: cardData.name, price: cardData.price, quantity: 1 }],
        }).then((r) => r?.url && window.open(r.url, "_self"));
      }
    });
  };

  const images = cardData.images || [];
  const similar = Array.isArray(similarData) ? similarData : similarData?.data || [];

  return (
    <>
      <Container>
        <ImageContainer>
          {images.map((val, idx) => (
            <ImgContainer key={idx}>
              <Image src={val} alt="" />
            </ImgContainer>
          ))}
        </ImageContainer>
        <InfoContainer>
          <Brand>{cardData.brand}</Brand>
          <Name>{cardData.name}</Name>
          <Price>Rs {cardData.price}/-</Price>&nbsp;&nbsp;
          <hr />
          <br />
          <Stars rating={cardData.rating} reviewLength={(cardData.review || []).length} />
          <br />
          <br />
          {!isAlreadyInCart ? (
            <Button type="primary" size="large" onClick={handleCartAdd} disabled={addToCart.isPending}>
              Add To Cart
            </Button>
          ) : (
            <Button size="large" onClick={handleCartRemove} disabled={removeFromCart.isPending}>
              Remove From Cart
            </Button>
          )}
          &nbsp;
          <Button type="primary" size="large" onClick={handleBuy}>
            Buy Now
          </Button>
          <br />
          <br />
          <Desc>{cardData.description}</Desc>
          <br />
        </InfoContainer>
      </Container>
      <SimilarProductsContainer>
        <h1>Similar Products</h1>
        <div style={{ marginBottom: 12 }}>
          <div style={{ marginBottom: 8, fontSize: 12, color: "#666" }}>
            Preference memory: personalize recommendations (e.g. &quot;casual cotton under 2000&quot;).
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
            <Input
              placeholder="e.g. casual, under 2000, cotton"
              value={preferenceInput}
              onChange={(e) => setPreferenceInput(e.target.value)}
              onPressEnter={handleSavePreference}
              style={{ maxWidth: 280 }}
            />
            <Button type="primary" size="small" onClick={handleSavePreference}>
              Save
            </Button>
            {preference && (
              <>
                <Tag color="blue">Using: {preference}</Tag>
                <Button type="link" size="small" onClick={handleClearPreference}>
                  Clear
                </Button>
              </>
            )}
          </div>
        </div>
        <CardsContainer data={similar} setUrl={setUrl} />
      </SimilarProductsContainer>
    </>
  );
};

export default Product;

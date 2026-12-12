import { useEffect, useState } from "react";
import { LeftOutlined, RightOutlined } from "@ant-design/icons";
import { useNavigate } from "react-router-dom";
import { useHover } from "../../util/customHook";
import { useSlider } from "../../api/hooks";
import {
  Arrow,
  Container,
  Dots,
  DotsContainer,
  Discount,
  Image,
  ImageContainer,
  InfoContainer,
  ShopButton,
  Slide,
  Title,
  Wrapper,
} from "./styles";

let SLIDER_DIRECTION = 1;

const Slider = () => {
  const navigate = useNavigate();
  const { data: sliderData = [] } = useSlider();
  const [shift, setShift] = useState(0);
  const [hovered, eventHandlers] = useHover();

  useEffect(() => {
    if (hovered || !sliderData.length) return;
    const id = setInterval(() => {
      setShift((val) => {
        if (val <= 0) SLIDER_DIRECTION = 1;
        else if (val >= sliderData.length - 1) SLIDER_DIRECTION = -1;
        return Math.max(0, Math.min(sliderData.length - 1, val + SLIDER_DIRECTION));
      });
    }, 2000);
    return () => clearInterval(id);
  }, [hovered, sliderData.length]);

  return (
    <Container {...eventHandlers}>
      <Arrow toShow={shift !== sliderData.length - 1} direction="left" onClick={() => setShift((s) => s + 1)}>
        <RightOutlined />
      </Arrow>
      <Wrapper>
        {sliderData.map((data, idx) => (
          <Slide key={idx} onClick={() => navigate(`product/?${data.link}`)} shift={shift * 100}>
            <ImageContainer>
              <Image src={data.imgUrl} alt="" />
            </ImageContainer>
            <InfoContainer>
              <Title>{data.title}</Title>
              <br />
              {data.discount ? (
                <>
                  <Discount>{data.discount}% Discount</Discount>
                  <br />
                </>
              ) : null}
              <ShopButton>SHOP NOW</ShopButton>
            </InfoContainer>
          </Slide>
        ))}
      </Wrapper>
      <Arrow toShow={shift !== 0} direction="right" onClick={() => setShift((s) => s - 1)}>
        <LeftOutlined />
      </Arrow>
      <DotsContainer>
        {sliderData.map((_, idx) => (
          <Dots key={idx} isActive={idx === shift} onClick={() => setShift(idx)} />
        ))}
      </DotsContainer>
    </Container>
  );
};

export default Slider;

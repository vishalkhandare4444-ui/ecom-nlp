import { useNavigate } from "react-router-dom";
import { useCategories } from "../../api/hooks";
import {
  CategoryContainer,
  CategoryItem,
  Container,
  Image,
  InfoContainer,
  ShopButton,
  SpaceDiv,
  Title,
  TopTitle,
} from "./styles";

const Categories = () => {
  const navigate = useNavigate();
  const { data: categoryData = [] } = useCategories();

  return (
    <Container>
      <TopTitle>TRENDING</TopTitle>
      <CategoryContainer>
        {categoryData.map((data, idx) => (
          <CategoryItem key={idx}>
            <Image src={data.imgUrl} alt="" />
            <InfoContainer>
              <SpaceDiv />
              <Title>{data.title}</Title>
              <ShopButton onClick={() => navigate(`/product/?${data.link}`)}>SHOP NOW</ShopButton>
            </InfoContainer>
          </CategoryItem>
        ))}
      </CategoryContainer>
    </Container>
  );
};

export default Categories;

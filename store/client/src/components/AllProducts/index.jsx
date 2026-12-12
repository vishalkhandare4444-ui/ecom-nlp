import { useEffect, useState } from "react";
import { Layout } from "antd";
import { LeftOutlined, RightOutlined } from "@ant-design/icons";
import { useProducts } from "../../api/hooks";
import { CardsContainer } from "../common";
import Filter from "../Filter";
import NoDataFound from "../../util/NoDataFound";
import { Loader } from "../../util/loader";
import { CustomPagination, Footer, Header, MainContainer } from "./styles";

const AllProducts = () => {
  const [isAdmin, setIsAdmin] = useState(false);
  const [searchValue, setSearchValue] = useState("");
  const [pageNo, setPageNo] = useState(1);
  const [filterState, setFilterStateFn] = useState({
    priceRange: [0, 20000],
    category: [],
    brand: [],
    color: [],
  });

  useEffect(() => {
    if (window.location.href.includes("admin")) setIsAdmin(true);
    const p = new URLSearchParams(window.location.search);
    const search = p.get("search") || "";
    if (search) setSearchValue(search);
  }, []);

  const params = {
    search: searchValue.trim(),
    pageNo,
    price: filterState.priceRange,
    category: filterState.category,
    brand: filterState.brand,
    color: filterState.color,
  };

  const { data = {}, isLoading, refetch } = useProducts(params);
  const { data: products = [], totalPage = 0 } = data;

  const paginationFn = (p) => (typeof p === "number" ? setPageNo(p) : refetch());

  const itemRender = (_, type, originalElement) => {
    if (type === "prev") {
      return (
        <button type="button" onClick={() => paginationFn(pageNo - 1)}>
          <LeftOutlined />
          <span className="iconText">Previous</span>
        </button>
      );
    }
    if (type === "next") {
      return (
        <button type="button" onClick={() => paginationFn(pageNo + 1)}>
          <span className="iconText">Next</span>
          <RightOutlined />
        </button>
      );
    }
    return originalElement;
  };

  return (
    <MainContainer>
      <Header>Products</Header>
      <Layout>
        <Layout.Sider breakpoint="md" width="300px" theme="light" collapsedWidth="0">
          <Filter
            setSearchValue={setSearchValue}
            paginationFn={paginationFn}
            setFilterStateFn={setFilterStateFn}
            filterState={filterState}
          />
        </Layout.Sider>
        <Layout.Content>
          {isLoading ? (
            <Loader />
          ) : products.length ? (
            <CardsContainer data={products} isAdmin={isAdmin} paginationFn={paginationFn} />
          ) : (
            <NoDataFound />
          )}
        </Layout.Content>
      </Layout>
      <Footer>
        <CustomPagination
          current={pageNo}
          itemRender={itemRender}
          showQuickJumper
          total={totalPage}
          pageSize={20}
          onChange={paginationFn}
          showSizeChanger={false}
        />
      </Footer>
    </MainContainer>
  );
};

export default AllProducts;

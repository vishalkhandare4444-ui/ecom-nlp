import { useEffect, useState } from "react";
import { Layout } from "antd";
import { LeftOutlined, RightOutlined } from "@ant-design/icons";
import { useProducts } from "../../api/hooks";
import { CardsContainer } from "../common";
import Filter from "../Filter";
import NoDataFound from "../../util/NoDataFound";
import { Loader } from "../../util/loader";
import { CustomPagination, Footer, Header, MainContainer } from "./styles";

// The search assistant's answer cites products as [<id>]; show their names instead.
const SearchAnswer = ({ text, products }) => {
  const names = new Map(products.map((p) => [String(p._id), p.name]));
  const parts = text.split(/(\[[A-Za-z0-9_-]{4,}\])/g).map((part, i) => {
    const id = part.match(/^\[([A-Za-z0-9_-]{4,})\]$/);
    return id && names.has(id[1]) ? <strong key={i}>{names.get(id[1])}</strong> : part;
  });
  return (
    <div style={{ margin: "0 16px 16px", padding: "12px 16px", borderLeft: "4px solid teal", background: "#f0fafa", borderRadius: 6, lineHeight: 1.5 }}>
      {parts}
    </div>
  );
};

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
  const { data: products = [], totalPage = 0, answer = "" } = data;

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
          {answer && !isLoading && pageNo === 1 ? <SearchAnswer text={answer} products={products} /> : null}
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

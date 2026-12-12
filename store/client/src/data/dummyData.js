// Dummy data for frontend-only hosting (no backend). Set REACT_APP_USE_DUMMY=true to enable.

const images = [
  "https://d3o2e4jr3mxnm3.cloudfront.net/Mens-Jake-Guitar-Vintage-Crusher-Tee_68382_1_lg.png",
  "https://www.prada.com/content/dam/pradanux_products/U/UCS/UCS319/1YOTF010O/UCS319_1YOT_F010O_S_182_SLF.png",
  "https://www.burdastyle.com/pub/media/catalog/product/cache/7bd3727382ce0a860b68816435d76e26/107/BUS-PAT-BURTE-1320516/1170x1470_BS_2016_05_132_front.png",
  "https://images.ctfassets.net/5gvckmvm9289/3BlDoZxSSjqAvv1jBJP7TH/65f9a95484117730ace42abf64e89572/Noissue-x-Creatsy-Tote-Bag-Mockup-Bundle-_4_-2.png",
  "https://d3o2e4jr3mxnm3.cloudfront.net/Rocket-Vintage-Chill-Cap_66374_1_lg.png",
  "https://www.pngarts.com/files/3/Women-Jacket-PNG-High-Quality-Image.png",
];

const products = [
  { _id: "d1", name: "Vintage Crusher Tee", price: 999, items: 5, brand: "Prada", description: "Classic vintage style cotton tee.", images: [images[0]], rating: 4.5 },
  { _id: "d2", name: "Silk Blouse", price: 2499, items: 3, brand: "Prada", description: "Elegant silk blouse for formal wear.", images: [images[1]], rating: 4.8 },
  { _id: "d3", name: "Floral Print Dress", price: 1899, items: 8, brand: "Burda", description: "Floral summer dress.", images: [images[2]], rating: 4.2 },
  { _id: "d4", name: "Canvas Tote Bag", price: 599, items: 12, brand: "Noissue", description: "Eco-friendly canvas tote.", images: [images[3]], rating: 4.6 },
  { _id: "d5", name: "Vintage Chill Cap", price: 449, items: 20, brand: "Rocket", description: "Comfortable vintage cap.", images: [images[4]], rating: 4.4 },
  { _id: "d6", name: "Women Jacket", price: 3299, items: 4, brand: "Premium", description: "Warm winter jacket.", images: [images[5]], rating: 4.7 },
];

export const DUMMY = {
  "/data/slider": [
    { imgUrl: images[0], title: "New Arrivals", discount: 20, link: "d1" },
    { imgUrl: images[1], title: "Summer Sale", discount: 30, link: "d2" },
    { imgUrl: images[2], title: "Best Sellers", discount: 15, link: "d3" },
  ],
  "/data/category": [
    { imgUrl: images[0], title: "Shirts", link: "d1" },
    { imgUrl: images[2], title: "Dresses", link: "d3" },
    { imgUrl: images[4], title: "Accessories", link: "d5" },
  ],
  "/data/filter": {
    checkBoxesData: {
      Brand: { Prada: 2, Burda: 1, Noissue: 1, Rocket: 1, Premium: 1 },
      Category: { Shirts: 2, Dresses: 1, Bags: 1, Accessories: 1, Jackets: 1 },
    },
    priceRange: [449, 3299],
  },
  "/search/": { data: products, pageNo: 1, totalPage: 1 },
  products,
};

export function getDummyResponse(url, params = {}) {
  const path = url.replace(/\?.*$/, "").replace(/\/$/, "") || "/";
  if (path === "/search" || path === "/search/") return DUMMY["/search/"];
  if (path === "/data/slider") return DUMMY["/data/slider"];
  if (path === "/data/category") return DUMMY["/data/category"];
  if (path === "/data/filter") return DUMMY["/data/filter"];
  const productMatch = path.match(/^\/product\/([^/]+)\/similar$/);
  if (productMatch) {
    const id = productMatch[1];
    return DUMMY.products.filter((p) => p._id !== id).slice(0, 6);
  }
  const singleMatch = path.match(/^\/product\/([^/]+)$/);
  if (singleMatch) {
    const p = DUMMY.products.find((x) => x._id === singleMatch[1]);
    return p || DUMMY.products[0];
  }
  if (path === "/product" || path === "/product/") {
    const q = typeof window !== "undefined" && new URLSearchParams(window.location.search);
    const first = q && [...q.entries()][0];
    const id = first ? (first[0] || first[1]) : null;
    const p = id && DUMMY.products.find((x) => x._id === id);
    return p || DUMMY.products[0];
  }
  return null;
}

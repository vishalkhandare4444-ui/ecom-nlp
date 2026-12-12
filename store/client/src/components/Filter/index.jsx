import { useEffect, useRef, useState } from "react";
import { Checkbox, Input } from "antd";
import { getAPI } from "../../util/asyncAPIMethods";
import { Box, ChildBody, ChildContainer, ChildHeader, Header, StyledSlider } from "./styles";

const Filter = ({ setSearchValue, paginationFn, filterState, setFilterStateFn }) => {
  const [filterData, setFilterData] = useState({ checkBoxesData: {}, priceRange: [0, 20000] });
  const fetchTimeoutRef = useRef(null);

  useEffect(() => {
    const params = {};
    if (filterState.brand?.length) params.brand = filterState.brand;
    if (filterState.category?.length) params.category = filterState.category;
    if (filterState.color?.length) params.color = filterState.color;
    if (filterState.priceRange?.length === 2) {
      const max = filterData.priceRange?.[1] ?? 20000;
      if (filterState.priceRange[0] > 0 || filterState.priceRange[1] < max) params.price = filterState.priceRange;
    }
    const doFetch = () => {
      getAPI("/data/filter", params).then((res) => {
        const hasCheckBoxes = res?.checkBoxesData && Object.keys(res.checkBoxesData).length > 0;
        const payload = {
          checkBoxesData: hasCheckBoxes ? res.checkBoxesData : filterData.checkBoxesData ?? {},
          priceRange: Array.isArray(res?.priceRange) && res.priceRange.length >= 2 ? res.priceRange : (filterData.priceRange ?? [0, 20000]),
        };
        setFilterData(payload);
        if (payload.priceRange?.length === 2 && (params.brand?.length || params.category?.length || params.color?.length) && setFilterStateFn) {
          setFilterStateFn((prev) => ({ ...prev, priceRange: payload.priceRange }));
        }
      });
    };
    if (fetchTimeoutRef.current) clearTimeout(fetchTimeoutRef.current);
    fetchTimeoutRef.current = setTimeout(doFetch, 250);
    return () => fetchTimeoutRef.current && clearTimeout(fetchTimeoutRef.current);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filterState.brand?.length, filterState.category?.length, filterState.color?.length]);

  const handleClick = (e, key = "") => {
    const arr = [...(filterState[key] || [])];
    if (e.target.checked) {
      if (arr.indexOf(e.target.value) === -1) arr.push(e.target.value);
    } else {
      const i = arr.indexOf(e.target.value);
      if (i !== -1) arr.splice(i, 1);
    }
    setFilterStateFn((prev) => ({ ...prev, [key]: arr }));
    paginationFn();
  };

  const { checkBoxesData = {} } = filterData;
  const priceMin = filterData.priceRange?.[0] ?? 0;
  const priceMax = filterData.priceRange?.[1] ?? 20000;
  const sliderValue = [
    Math.max(priceMin, Math.min(priceMax, filterState.priceRange?.[0] ?? priceMin)),
    Math.min(priceMax, Math.max(priceMin, filterState.priceRange?.[1] ?? priceMax)),
  ];

  return (
    <Box>
      <Header>Filters</Header>
      <br />
      <Input.Search
        placeholder="Search Name, Brand...."
        onChange={(e) => setSearchValue(e.target.value)}
        onSearch={() => paginationFn()}
        onPressEnter={() => paginationFn()}
      />
      <br />
      <br />
      <ChildHeader>Price</ChildHeader>
      <StyledSlider
        range={{ draggableTrack: true }}
        tooltip={{ placement: "bottom" }}
        marks={{ [priceMin]: String(priceMin), [priceMax]: String(priceMax) }}
        min={priceMin}
        max={priceMax}
        value={sliderValue}
        step={100}
        draggableTrack
        onAfterChange={(e) => {
          setFilterStateFn((prev) => ({ ...prev, priceRange: e }));
          paginationFn();
        }}
      />
      <ChildContainer>
        {Object.keys(checkBoxesData).map((header) => (
          <div key={header}>
            <ChildHeader>{header}</ChildHeader>
            <ChildBody>
              <span className="m-l-8" />
              {Object.keys(checkBoxesData[header]).map((option) => (
                <Checkbox key={`${header}-${option}`} onChange={(e) => handleClick(e, header)} value={option}>
                  {option} ({checkBoxesData[header][option]})
                </Checkbox>
              ))}
            </ChildBody>
          </div>
        ))}
      </ChildContainer>
    </Box>
  );
};

export default Filter;

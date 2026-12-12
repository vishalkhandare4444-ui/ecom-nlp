import { DeleteOutlined, EditOutlined } from "@ant-design/icons";
import { Modal, message } from "antd";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useCategories } from "../../../api/hooks";
import { postAPI } from "../../../util/asyncAPIMethods";
import { Container, StyledForm } from "./styles";

const categoryFields = ["title", "imgUrl", "link"];

const TopProducts = () => {
  const queryClient = useQueryClient();
  const { data: categoryData = [] } = useCategories();
  const [isModalVisible, setIsModalVisible] = useState(false);
  const [title, setTitle] = useState("");
  const [initialFields, setInitialFields] = useState({});
  const [formLink, setFormLink] = useState("");
  const [editId, setEditId] = useState("");

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["categories"] });

  const closeModal = () => setIsModalVisible(false);
  const showModal = () => setIsModalVisible(true);

  const handleAddCategory = () => {
    setEditId("");
    setFormLink("/data/category/add");
    setInitialFields({});
    showModal();
    setTitle("Add Top Products In HomePage");
  };

  const handleEditCategory = (e, data) => {
    showModal();
    setTitle("Edit category");
    setFormLink("/data/category/edit");
    setInitialFields(data);
    setEditId(data._id);
  };

  const handleDelete = (_id, link) => {
    postAPI(link, { _id }).then((res) => {
      if (res?.status === 1) {
        message.info("Operation Completed Successfully");
        closeModal();
        invalidate();
      } else message.info("Operation not completed");
    });
  };

  const handleFormSubmit = (e) => {
    e.preventDefault();
    const data = {};
    categoryFields.forEach((val) => (data[val] = e.target[val].value));
    if (editId) data._id = editId;
    postAPI(formLink, data).then((res) => {
      if (res?.status === 1) {
        message.info("Operation Completed Successfully");
        closeModal();
        invalidate();
      } else message.info("Operation not completed");
    });
  };

  return (
    <>
      <Modal visible={isModalVisible} footer={null} onCancel={closeModal} title={title}>
        <StyledForm onSubmit={handleFormSubmit}>
          {categoryFields.map((val, idx) => (
            <input key={idx} type="text" name={val} placeholder={val} defaultValue={initialFields[val]} required />
          ))}
          <input type="submit" value="Submit" />
        </StyledForm>
      </Modal>
      <br />
      <h1>Edit category</h1>
      <Container>
        {categoryData.map((data, idx) => (
          <div className="container" key={idx}>
            <img src={data.imgUrl} alt="category" />
            <div className="info">
              <ul>
                <li><h3>title: {data.title}</h3></li>
                <li><h3>link: {data.link}</h3></li>
              </ul>
              <div className="icons">
                <div className="icon-wrapper">
                  <EditOutlined onClick={(e) => handleEditCategory(e, data)} />
                </div>
                <div className="icon-wrapper">
                  <DeleteOutlined onDoubleClick={() => handleDelete(data._id, "/data/category/remove")} />
                </div>
              </div>
            </div>
          </div>
        ))}
        <div className="add-card" onClick={handleAddCategory}>
          <div>+</div>
        </div>
      </Container>
    </>
  );
};

export default TopProducts;

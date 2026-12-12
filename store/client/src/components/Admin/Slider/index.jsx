import { EditOutlined, DeleteOutlined } from "@ant-design/icons";
import { Modal, message } from "antd";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useSlider } from "../../../api/hooks";
import { postAPI } from "../../../util/asyncAPIMethods";
import { Container, SliderContainer, StyledForm } from "./styles";

const sliderFields = ["title", "discount", "imgUrl", "link"];

const AdminSlider = () => {
  const queryClient = useQueryClient();
  const { data: sliderData = [] } = useSlider();
  const [isModalVisible, setIsModalVisible] = useState(false);
  const [title, setTitle] = useState("Modal");
  const [formFields, setFormFields] = useState([]);
  const [initialFields, setInitialFields] = useState({});
  const [formLink, setFormLink] = useState("");
  const [editId, setEditId] = useState("");

  const closeModal = () => setIsModalVisible(false);
  const showModal = () => setIsModalVisible(true);

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["slider"] });

  const handleAddSlider = () => {
    showModal();
    setFormFields(sliderFields);
    setTitle("Add Slider In HomePage");
    setFormLink("/data/slider/add");
    setInitialFields({});
    setEditId("");
  };

  const handleEditSlider = (e, data) => {
    showModal();
    setFormFields(sliderFields);
    setTitle("Edit Slider");
    setFormLink("/data/slider/edit");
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
    formFields.forEach((val) => (data[val] = e.target[val].value));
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
    <Container>
      <Modal footer={null} visible={isModalVisible} onCancel={closeModal} title={title}>
        <StyledForm onSubmit={handleFormSubmit}>
          {formFields.map((val, idx) => (
            <input key={idx} type="text" name={val} placeholder={val} defaultValue={initialFields[val]} required />
          ))}
          <input type="submit" value="Submit" />
        </StyledForm>
      </Modal>
      <h1>Edit Slider</h1>
      <SliderContainer>
        {sliderData.map((data, idx) => (
          <div className="container" key={idx}>
            <img src={data.imgUrl} alt="slider" />
            <div className="info">
              <ul>
                <li><h3>discount: {data.discount}</h3></li>
                <li><h3>link: {data.link}</h3></li>
                <li><h3>title: {data.title}</h3></li>
              </ul>
              <div className="icons">
                <div className="icon-wrapper">
                  <EditOutlined onClick={(e) => handleEditSlider(e, data)} />
                </div>
                <div className="icon-wrapper">
                  <DeleteOutlined onDoubleClick={() => handleDelete(data._id, "/data/slider/remove")} />
                </div>
              </div>
            </div>
          </div>
        ))}
        <div className="add-card" onClick={handleAddSlider}>
          <div>+</div>
        </div>
      </SliderContainer>
      <br />
    </Container>
  );
};

export default AdminSlider;

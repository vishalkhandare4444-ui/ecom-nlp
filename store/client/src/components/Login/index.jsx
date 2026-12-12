import { useState } from "react";
import { message } from "antd";
import { useNavigate } from "react-router-dom";
import { Container, StyledTabs, StyledForm } from "./styles";
import { useAuth, useLogin, useSignUp } from "../../api/hooks";

const Login = () => {
  const navigate = useNavigate();
  const { user, logout } = useAuth();
  const loginMutation = useLogin();
  const signUpMutation = useSignUp();
  const [err, setErr] = useState("");

  const handleLogin = (e) => {
    e.preventDefault();
    setErr("");
    const data = {
      userNameEmail: e.target.usernameOrEmail.value,
      password: e.target.password.value,
    };
    loginMutation.mutate(data, {
      onSuccess: (res) => {
        if (res?.status === 1) {
          message.info("Logged in Successfully");
          navigate(res.data.name !== "admin" ? "/" : "/admin");
        } else setErr("Invalid Credentials");
      },
    });
  };

  const handleSignUp = (e) => {
    e.preventDefault();
    setErr("");
    if (e.target.reenterPassword.value !== e.target.password.value) {
      setErr("Password dont match");
      return;
    }
    const data = {
      name: e.target.username.value,
      email: e.target.email.value,
      password: e.target.password.value,
    };
    signUpMutation.mutate(data, {
      onSuccess: (res) => {
        if (res?.status === 1) {
          message.info("Account Created Successfully");
          navigate("/");
        } else setErr(res.msg);
      },
    });
  };

  const handleLogout = () => {
    logout();
    navigate("/login");
  };

  return (
    <Container>
      <StyledTabs defaultActiveKey="1">
        <StyledTabs.TabPane tab="Sign in" key="1">
          {user && (
            <div>
              You are already signed in <button type="button" onClick={handleLogout}>click to logout</button>
            </div>
          )}
          <StyledForm onSubmit={handleLogin}>
            <input type="text" name="usernameOrEmail" placeholder="Username or Email" required />
            <br />
            <input type="password" name="password" placeholder="Password" required />
            <br />
            {err ? <div className="err">{err}</div> : ""}
            <br />
            <input type="submit" value="Login" disabled={loginMutation.isPending} />
          </StyledForm>
        </StyledTabs.TabPane>
        <StyledTabs.TabPane tab="Sign Up" key="2">
          <StyledForm onSubmit={handleSignUp}>
            <input type="text" name="username" placeholder="Username" />
            <br />
            <input type="email" name="email" placeholder="Email Address" />
            <br />
            <input type="password" name="password" placeholder="Password" />
            <br />
            <input type="password" name="reenterPassword" placeholder="Reenter-Password" />
            <br />
            {err ? <div className="err">{err}</div> : ""}
            <br />
            <input type="submit" value="Sign Up" disabled={signUpMutation.isPending} />
          </StyledForm>
        </StyledTabs.TabPane>
      </StyledTabs>
    </Container>
  );
};

export default Login;

import React, { useState } from "react";
import { loginAdmin } from "../services/api";

const Login = ({ onLoginSuccess }) => {
  const [orgName, setOrgName] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");

    if (!username || !password) {
      setError("Username and password are required.");
      return;
    }

    setIsSubmitting(true);
    try {
      await loginAdmin({
        organization: orgName.trim(),
        username: username.trim(),
        password,
      });

      if (onLoginSuccess) onLoginSuccess();
    } catch (err) {
      setError(err.message || "Login failed. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="auth-page">
      <div className="auth-card">
        <img src="/images/MSL Logo.png" alt="Secure Locker Logo" className="auth-logo" />
        <h1 className="app-title">Secure Locker Admin</h1>
        <h2 className="auth-title">Admin Login</h2>

        <form className="auth-form" onSubmit={handleSubmit}>
          <div className="form-group">
            <label htmlFor="orgName">Organization Name</label>
            <input
              id="orgName"
              type="text"
              placeholder="Enter organization (optional for super admin)"
              value={orgName}
              onChange={(e) => setOrgName(e.target.value)}
            />
          </div>

          <div className="form-group">
            <label htmlFor="username">Username / Email</label>
            <input
              id="username"
              type="text"
              placeholder="Enter username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
            />
          </div>

          <div className="form-group">
            <label htmlFor="password">Password</label>
            <input
              id="password"
              type="password"
              placeholder="Enter password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>

          {error && <div className="error-message">{error}</div>}

          <button
            type="submit"
            className="primary-btn"
            disabled={isSubmitting}
          >
            {isSubmitting ? "Logging in..." : "Login"}
          </button>
        </form>

        <p className="hint-text">
          This portal is for <strong>administrators only</strong>
        </p>
        <p className="hint-text" style={{ marginTop: 16 }}>
          Guard?{" "}
          <a href="/guard/login" style={{ color: "var(--accent-primary, #6366f1)", textDecoration: "none" }}>
            Guard Login
          </a>
        </p>
      </div>
    </div>
  );
};

export default Login;


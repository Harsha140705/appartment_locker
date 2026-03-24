import React, { useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import { guardLogin, guardChangePassword } from "../services/api";

const GuardLoginPage = () => {
  const navigate = useNavigate();
  const [organization, setOrganization] = useState("");
  const [phone, setPhone]       = useState("");
  const [password, setPassword] = useState("");
  const [error, setError]       = useState("");
  const [loading, setLoading]   = useState(false);
  const [mustChangePw, setMustChangePw] = useState(false);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");

    if (mustChangePw) {
      if (!newPassword || newPassword !== confirmPassword) {
        setError("Passwords do not match or are empty.");
        return;
      }
      setLoading(true);
      try {
        await guardChangePassword({ new_password: newPassword });
        navigate("/guard/dashboard", { replace: true });
      } catch (err) {
        setError(err.message || "Failed to change password.");
      } finally {
        setLoading(false);
      }
      return;
    }

    if (!organization.trim() || !phone.trim() || !password) {
      setError("Organization, phone and password are required.");
      return;
    }
    setLoading(true);
    try {
      const res = await guardLogin({ organization: organization.trim(), phone: phone.trim(), password });
      if (res.must_change_password) {
        setMustChangePw(true);
      } else {
        navigate("/guard/dashboard", { replace: true });
      }
    } catch (err) {
      setError(err.message || "Login failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-page">
      <div className="auth-card">
        <img src="/images/MSL Logo.png" alt="Secure Locker Logo" className="auth-logo" />
        <h1 className="app-title">Secure Locker</h1>
        <h2 className="auth-title">{mustChangePw ? "Change Password" : "Guard Login"}</h2>

        <form className="auth-form" onSubmit={handleSubmit}>
          {!mustChangePw ? (
            <>
              <div className="form-group">
                <label htmlFor="guard-organization">Organization</label>
                <input
                  id="guard-organization"
                  type="text"
                  placeholder="Enter organization name"
                  value={organization}
                  onChange={(e) => setOrganization(e.target.value)}
                />
              </div>
              <div className="form-group">
                <label htmlFor="guard-phone">Phone Number</label>
                <input
                  id="guard-phone"
                  type="tel"
                  placeholder="Enter registered phone"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                />
              </div>

              <div className="form-group">
                <label htmlFor="guard-password">Password</label>
                <input
                  id="guard-password"
                  type="password"
                  placeholder="Enter password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </div>
            </>
          ) : (
            <>
              <p className="hint-text" style={{ marginBottom: "1rem" }}>
                This is your first login. You must change your password to continue.
              </p>
              <div className="form-group">
                <label htmlFor="guard-new-password">New Password</label>
                <input
                  id="guard-new-password"
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                />
              </div>

              <div className="form-group">
                <label htmlFor="guard-confirm-password">Confirm Password</label>
                <input
                  id="guard-confirm-password"
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                />
              </div>
            </>
          )}

          {error && <div className="error-message">{error}</div>}

          <button type="submit" className="primary-btn" disabled={loading}>
            {loading ? "Please wait..." : mustChangePw ? "Change Password" : "Guard Login"}
          </button>
        </form>

        {!mustChangePw && (
          <p className="hint-text" style={{ marginTop: 16 }}>
            Admin?{" "}
            <Link to="/login" style={{ color: "var(--accent-primary, #6366f1)", textDecoration: "none" }}>
              Admin Login
            </Link>
          </p>
        )}
      </div>
    </div>
  );
};

export default GuardLoginPage;

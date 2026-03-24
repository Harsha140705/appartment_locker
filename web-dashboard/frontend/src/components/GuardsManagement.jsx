import React, { useState, useEffect } from "react";
import { fetchGuards, createGuard, updateGuard, deleteGuard } from "../services/api";
import ConfirmModal from "./ConfirmModal";

const GuardsManagement = () => {
  const [guards, setGuards] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ id: null, name: "", phone: "" });
  const [submitting, setSubmitting] = useState(false);
  const [generatedPassword, setGeneratedPassword] = useState("");

  // Confirm Modal
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [confirmData, setConfirmData] = useState(null);

  useEffect(() => {
    loadGuards();
  }, []);

  const loadGuards = async () => {
    setLoading(true);
    try {
      const data = await fetchGuards();
      setGuards(data.guards || []);
    } catch (err) {
      setError(err.message || "Failed to load guards");
    } finally {
      setLoading(false);
    }
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setError("");
    setGeneratedPassword("");
    if (!form.name.trim() || !form.phone.trim()) {
      setError("Name and phone are required");
      return;
    }
    setSubmitting(true);
    try {
      if (form.id) {
        await updateGuard(form.id, { name: form.name.trim(), phone: form.phone.trim() });
      } else {
        const res = await createGuard({ name: form.name.trim(), phone: form.phone.trim() });
        if (res && res.generated_password) {
          setGeneratedPassword(res.generated_password);
        }
      }
      setShowForm(false);
      setForm({ id: null, name: "", phone: "" });
      loadGuards();
    } catch (err) {
      setError(err.message || "Failed to save guard");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (!confirmData) return;
    setConfirmOpen(false);
    try {
      await deleteGuard(confirmData.id);
      loadGuards();
    } catch (err) {
      setError(err.message || "Failed to delete guard");
    }
  };

  const openDeleteModal = (guard) => {
    setConfirmData(guard);
    setConfirmOpen(true);
  };

  return (
    <div className="card">
      <div className="card-header-row">
        <h3 className="card-title">Manage Guards</h3>
        <button
          className="ghost-btn btn-sm"
          onClick={() => {
            setGeneratedPassword("");
            setForm({ id: null, name: "", phone: "" });
            setShowForm(!showForm);
          }}
        >
          {showForm ? "Cancel" : "+ Add Guard"}
        </button>
      </div>

      {error && <div className="error-message" style={{ marginBottom: 16 }}>{error}</div>}
      {generatedPassword && (
        <div className="success-message" style={{ marginBottom: 16 }}>
          Guard created successfully. Temporary password: <strong>{generatedPassword}</strong>. The guard must change it on first login.
        </div>
      )}

      {showForm && (
        <form onSubmit={handleSave} className="sa-form" style={{ marginBottom: 24, paddingBottom: 24, borderBottom: "1px solid var(--border-color)" }}>
          <div className="form-row">
            <div className="form-group">
              <label>Name</label>
              <input
                type="text"
                placeholder="Guard's full name"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </div>
            <div className="form-group">
              <label>Phone Number (Login ID)</label>
              <input
                type="tel"
                placeholder="e.g. 9876543210"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
              />
            </div>
          </div>
          <button type="submit" className="primary-btn" disabled={submitting}>
            {submitting ? "Saving..." : form.id ? "Update Guard" : "Create Guard"}
          </button>
        </form>
      )}

      {loading ? (
        <p className="muted-text">Loading...</p>
      ) : guards.length === 0 ? (
        <p className="muted-text">No guards found.</p>
      ) : (
        <div className="table-wrapper">
          <table className="user-table">
            <thead>
              <tr>
                <th>ID</th>
                <th>Name</th>
                <th>Phone</th>
                <th>Shift Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {guards.map((guard) => (
                <tr key={guard.id}>
                  <td><code className="org-code-badge">#{guard.id}</code></td>
                  <td><strong>{guard.name}</strong></td>
                  <td>{guard.phone}</td>
                  <td>
                    {guard.shift_active ? (
                      <span className="status-badge status-active">Active Shift</span>
                    ) : (
                      <span className="status-badge status-inactive">Inactive</span>
                    )}
                  </td>
                  <td>
                    <button
                      className="ghost-btn btn-sm"
                      onClick={() => {
                        setGeneratedPassword("");
                        setForm({ id: guard.id, name: guard.name, phone: guard.phone });
                        setShowForm(true);
                        window.scrollTo({ top: 0, behavior: "smooth" });
                      }}
                    >
                      Edit
                    </button>
                    <button
                      className="danger-btn btn-sm"
                      style={{ marginLeft: 8 }}
                      onClick={() => openDeleteModal(guard)}
                    >
                      Delete
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <ConfirmModal
        open={confirmOpen}
        title="Delete Guard"
        message={`Are you sure you want to delete the guard "${confirmData?.name}"?`}
        onConfirm={handleDelete}
        onCancel={() => setConfirmOpen(false)}
      />
    </div>
  );
};

export default GuardsManagement;

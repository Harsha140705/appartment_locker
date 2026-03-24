import React, { useState, useEffect } from "react";
import { fetchFlats, updateFlat, deleteFlat } from "../services/api";
import ConfirmModal from "./ConfirmModal";

const FlatsManagement = () => {
  const [flats, setFlats] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ id: null, flat_number: "", owner_name: "" });
  const [submitting, setSubmitting] = useState(false);

  // Confirm Modal
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [confirmData, setConfirmData] = useState(null);

  useEffect(() => {
    loadFlats();
  }, []);

  const loadFlats = async () => {
    setLoading(true);
    try {
      const data = await fetchFlats();
      setFlats(data.flats || []);
    } catch (err) {
      setError(err.message || "Failed to load flats");
    } finally {
      setLoading(false);
    }
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setError("");
    if (!form.flat_number.trim()) {
      setError("Flat number is required");
      return;
    }
    if (!form.id) {
      setError("Adding flats is disabled. Add users with a flat number from Members > Add User.");
      return;
    }
    setSubmitting(true);
    try {
      await updateFlat(form.id, { flat_number: form.flat_number.trim(), owner_name: form.owner_name.trim() });
      setShowForm(false);
      setForm({ id: null, flat_number: "", owner_name: "" });
      loadFlats();
    } catch (err) {
      setError(err.message || "Failed to save flat");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (!confirmData) return;
    setConfirmOpen(false);
    try {
      await deleteFlat(confirmData.id);
      loadFlats();
    } catch (err) {
      setError(err.message || "Failed to delete flat");
    }
  };

  const openDeleteModal = (flat) => {
    setConfirmData(flat);
    setConfirmOpen(true);
  };

  return (
    <div className="card">
      <div className="card-header-row">
        <h3 className="card-title">Manage Flats</h3>
      </div>

      {error && <div className="error-message" style={{ marginBottom: 16 }}>{error}</div>}

      {showForm && (
        <form onSubmit={handleSave} className="sa-form" style={{ marginBottom: 24, paddingBottom: 24, borderBottom: "1px solid var(--border-color)" }}>
          <div className="form-row">
            <div className="form-group">
              <label>Flat Number</label>
              <input
                type="text"
                placeholder="e.g. A-101"
                value={form.flat_number}
                onChange={(e) => setForm({ ...form, flat_number: e.target.value })}
              />
            </div>
            <div className="form-group">
              <label>Owner Name</label>
              <input
                type="text"
                placeholder="Owner's full name"
                value={form.owner_name}
                onChange={(e) => setForm({ ...form, owner_name: e.target.value })}
              />
            </div>
          </div>
          <button type="submit" className="primary-btn" disabled={submitting}>
            {submitting ? "Saving..." : form.id ? "Update Flat" : "Create Flat"}
          </button>
        </form>
      )}

      {loading ? (
        <p className="muted-text">Loading...</p>
      ) : flats.length === 0 ? (
        <p className="muted-text">No flats found.</p>
      ) : (
        <div className="table-wrapper">
          <table className="user-table">
            <thead>
              <tr>
                <th>Flat Number</th>
                <th>Owner Name</th>
                <th>Residents</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {flats.map((flat) => (
                <tr key={flat.id}>
                  <td><strong>{flat.flat_number}</strong></td>
                  <td>{flat.owner_name || "—"}</td>
                  <td>{flat.resident_count || 0} / 3</td>
                  <td>
                    <button
                      className="ghost-btn btn-sm"
                      onClick={() => {
                        setForm({ id: flat.id, flat_number: flat.flat_number, owner_name: flat.owner_name || "" });
                        setShowForm(true);
                        window.scrollTo({ top: 0, behavior: "smooth" });
                      }}
                    >
                      Edit
                    </button>
                    <button
                      className="danger-btn btn-sm"
                      style={{ marginLeft: 8 }}
                      onClick={() => openDeleteModal(flat)}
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
        title="Delete Flat"
        message={`Are you sure you want to delete flat ${confirmData?.flat_number}? This will also delete all residents in this flat.`}
        onConfirm={handleDelete}
        onCancel={() => setConfirmOpen(false)}
      />
    </div>
  );
};

export default FlatsManagement;

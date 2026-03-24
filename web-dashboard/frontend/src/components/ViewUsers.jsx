import React, { useEffect, useState } from "react";
import { fetchResidents, deleteResident } from "../services/api";
import ConfirmModal from "./ConfirmModal";

const ViewUsers = ({ selectionEnabled = false, onSelect, onDeleted }) => {
  const [members, setMembers] = useState([]);
  const [selected, setSelected] = useState(new Set());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [deletingId, setDeletingId] = useState(null);

  const [confirmOpen, setConfirmOpen] = useState(false);
  const [confirmTitle, setConfirmTitle] = useState("");
  const [confirmMessage, setConfirmMessage] = useState("");
  const [confirmAction, setConfirmAction] = useState(null);

  const loadMembers = async () => {
    setLoading(true);
    setError("");
    try {
      const data = await fetchResidents();
      setMembers(Array.isArray(data) ? data : data.residents || []);
    } catch (err) {
      setError(err.message || "Failed to load residents.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadMembers();
  }, []);

  const getPersonId = (member) => member.id;

  const toggleRow = (member) => {
    if (onSelect) onSelect(member);
  };

  const requestDeleteSingle = (member) => {
    const pid = getPersonId(member);
    setConfirmTitle("Delete Resident");
    setConfirmMessage(`Are you sure you want to delete "${member.name}"?`);
    setConfirmAction(() => () => performDeleteSingle(pid));
    setConfirmOpen(true);
  };

  const performDeleteSingle = async (personId) => {
    setConfirmOpen(false);
    setDeletingId(personId);
    try {
      await deleteResident(personId);
      setMembers((prev) => prev.filter((m) => getPersonId(m) !== personId));
      if (onDeleted) onDeleted();
    } catch (err) {
      alert(err.message || "Failed to delete resident.");
    } finally {
      setDeletingId(null);
    }
  };

  const toggleSelect = (personId) => {
    setSelected((prev) => {
      const copy = new Set(prev);
      if (copy.has(personId)) copy.delete(personId);
      else copy.add(personId);
      return copy;
    });
  };

  const requestDeleteSelected = () => {
    if (selected.size === 0) return;
    setConfirmTitle("Delete Selected Residents");
    setConfirmMessage(`Are you sure you want to delete ${selected.size} selected resident(s)?`);
    setConfirmAction(() => () => performDeleteSelected());
    setConfirmOpen(true);
  };

  const performDeleteSelected = async () => {
    setConfirmOpen(false);
    try {
      for (const pid of Array.from(selected)) {
        await deleteResident(pid);
      }
      setMembers((prev) => prev.filter((m) => !selected.has(getPersonId(m))));
      setSelected(new Set());
      if (onDeleted) onDeleted();
    } catch (err) {
      alert(err.message || "Failed to delete selected residents");
    }
  };

  return (
    <div className="card view-users-card">
      <div className="card-header-row">
        <div>
          <h2 className="card-title">Residents</h2>
          <p className="user-count-badge">
            Total Residents: <strong>{members.length}</strong>
          </p>
        </div>
        <button className="ghost-btn" onClick={loadMembers} disabled={loading}>
          {loading ? "Refreshing..." : "Refresh"}
        </button>
      </div>
      {error && <div className="error-message">{error}</div>}

      <div className="view-users-table-area">
        {loading && !members.length ? (
          <p className="muted-text">Loading...</p>
        ) : members.length === 0 ? (
          <p className="muted-text">No residents found.</p>
        ) : (
          <div className="table-wrapper scrollable-list">
            <table className="user-table">
              <thead>
                <tr>
                  {selectionEnabled && <th></th>}
                  <th>ID</th>
                  <th>Name</th>
                  <th>Phone Number</th>
                  <th>Flat Number</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {members.map((m) => {
                  const pid = getPersonId(m);
                  return (
                    <tr key={pid} onClick={() => toggleRow(m)}>
                      {selectionEnabled && (
                        <td>
                          <input
                            type="checkbox"
                            checked={selected.has(pid)}
                            onChange={(e) => {
                              e.stopPropagation();
                              toggleSelect(pid);
                            }}
                            onClick={(e) => e.stopPropagation()}
                          />
                        </td>
                      )}
                      <td>{pid}</td>
                      <td><strong>{m.name}</strong></td>
                      <td>{m.phone}</td>
                      <td>{m.flat_number}</td>
                      <td>
                        <button
                          className="danger-btn btn-sm"
                          onClick={(e) => {
                            e.stopPropagation();
                            requestDeleteSingle(m);
                          }}
                          disabled={deletingId === pid}
                        >
                          {deletingId === pid ? "Deleting..." : "Delete"}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {selectionEnabled && (
              <div style={{ marginTop: 8 }}>
                <button
                  className="danger-btn"
                  onClick={requestDeleteSelected}
                  disabled={selected.size === 0}
                >
                  Delete Selected ({selected.size})
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      <ConfirmModal
        open={confirmOpen}
        title={confirmTitle}
        message={confirmMessage}
        onConfirm={() => { if (confirmAction) confirmAction(); }}
        onCancel={() => setConfirmOpen(false)}
      />
    </div>
  );
};

export default ViewUsers;


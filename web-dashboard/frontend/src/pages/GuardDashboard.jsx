import React, { useState, useEffect, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import {
  fetchGuardMe,
  guardSearchUsers,
  guardAllocateLocker,
  guardActiveParcels,
  clearGuardToken,
  isGuardAuthenticated,
} from "../services/api";

const GuardDashboard = () => {
  const navigate = useNavigate();

  /* ── State ─────────────────────────────────────────────── */
  const [guard, setGuard]           = useState(null);
  const [tab, setTab]               = useState("search"); // search | parcels
  const [loading, setLoading]       = useState(true);

  // Search
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState([]);
  const [searchError, setSearchError]     = useState("");
  const [searching, setSearching]         = useState(false);

  // Allocation
  const [selectedResident, setSelectedResident] = useState(null);
  const [lockerSize, setLockerSize]             = useState("medium");
  const [allocating, setAllocating]             = useState(false);
  const [allocResult, setAllocResult]           = useState(null);
  const [allocError, setAllocError]             = useState("");

  // Active parcels
  const [parcels, setParcels]     = useState([]);
  const [parcelsLoading, setParcelsLoading] = useState(false);

  /* ── Guard auth check ───────────────────────────────────────── */
  useEffect(() => {
    if (!isGuardAuthenticated()) {
      navigate("/guard/login", { replace: true });
      return;
    }
    fetchGuardMe()
      .then((g) => setGuard(g))
      .catch(() => { clearGuardToken(); navigate("/guard/login", { replace: true }); })
      .finally(() => setLoading(false));
  }, [navigate]);

  /* ── Load active parcels ──────────────────────────────────── */
  const loadParcels = useCallback(async () => {
    setParcelsLoading(true);
    try {
      const data = await guardActiveParcels();
      setParcels(data.parcels || []);
    } catch (_) {
      setParcels([]);
    } finally {
      setParcelsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (tab === "parcels") loadParcels();
  }, [tab, loadParcels]);

  /* ── Live search handler ─────────────────────────────────────── */
  useEffect(() => {
    if (tab !== "search") return;
    const q = searchQuery.trim();
    if (!q) {
      setSearchResults([]);
      setSearchError("");
      setSearching(false);
      return;
    }

    setSearching(true);
    setSearchError("");
    const t = setTimeout(async () => {
      try {
        const data = await guardSearchUsers({ q, limit: 20 });
        const residents = data.residents || [];
        setSearchResults(residents);
        if (!residents.length) setSearchError("No residents found.");
      } catch (err) {
        setSearchError(err.message || "Search failed");
      } finally {
        setSearching(false);
      }
    }, 220);

    return () => clearTimeout(t);
  }, [searchQuery, tab]);

  /* ── Allocate locker ────────────────────────────────────── */
  const handleAllocate = async () => {
    if (!selectedResident) return;
    setAllocating(true);
    setAllocResult(null);
    setAllocError("");
    try {
      const data = await guardAllocateLocker({ resident_id: selectedResident.id, locker_size: lockerSize });
      setAllocResult(data);
      setSelectedResident(null);
      setSearchResults([]);
      setSearchQuery("");
    } catch (err) {
      setAllocError(err.message || "Allocation failed");
    } finally {
      setAllocating(false);
    }
  };

  const handleLogout = () => {
    clearGuardToken();
    navigate("/guard/login", { replace: true });
  };

  /* ── Render ─────────────────────────────────────────────── */
  if (loading) {
    return (
      <div className="auth-page">
        <p className="muted-text">Loading...</p>
      </div>
    );
  }

  return (
    <div className="sl-page-root">
      {/* ── Navbar ── */}
      <header className="sl-navbar">
        <div className="sl-navbar-brand">
          <img src="/images/MSL Logo.png" alt="logo" style={{ height: 32, marginRight: 10 }} />
          <span>Parcel Locker</span>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          {guard && (
            <span className="muted-text" style={{ fontSize: 13 }}>
              🛡️ <strong>{guard.name}</strong>
              {guard.shift_active
                ? <span className="status-badge status-active" style={{ marginLeft: 6 }}>Shift Active</span>
                : <span className="status-badge status-inactive" style={{ marginLeft: 6 }}>Inactive</span>}
            </span>
          )}
          <button className="ghost-btn btn-sm" onClick={handleLogout}>Logout</button>
        </div>
      </header>

      {/* ── Tab Bar ── */}
      <div className="sl-nav" style={{ marginBottom: 0 }}>
        <div className="sl-nav-item-wrapper">
          <button
            className={`sl-nav-item ${tab === "search" ? "sl-nav-item-active" : ""}`}
            onClick={() => setTab("search")}
          >
            🔍 Search & Allocate
          </button>
        </div>
        <div className="sl-nav-item-wrapper">
          <button
            className={`sl-nav-item ${tab === "parcels" ? "sl-nav-item-active" : ""}`}
            onClick={() => setTab("parcels")}
          >
            📦 Active Parcels
          </button>
        </div>
      </div>

      <main className="sl-page-main">
        {/* ══════════════════════════════════════════════════
             SEARCH & ALLOCATE TAB
        ══════════════════════════════════════════════════ */}
        {tab === "search" && (
          <div>
            {/* Shift warning */}
            {guard && !guard.shift_active && (
              <div className="error-message" style={{ marginBottom: 16 }}>
                ⚠️ Your shift is currently inactive. You cannot allocate lockers.
              </div>
            )}

            {/* Allocation success banner */}
            {allocResult && (
              <div className="success-message" style={{ marginBottom: 16 }}>
                ✅ Locker <strong>#{allocResult.locker_number}</strong> ({allocResult.locker_size}) allocated to{" "}
                <strong>{allocResult.resident_name}</strong> in flat <strong>{allocResult.flat_number}</strong>.
                <br />
                <span className="muted-text">SMS notification sent (logged to console).</span>
                <br />
                <button className="ghost-btn btn-sm" style={{ marginTop: 8 }} onClick={() => setAllocResult(null)}>
                  Allocate Another
                </button>
              </div>
            )}

            {!allocResult && (
              <>
                {/* Search Form */}
                <div className="card" style={{ marginBottom: 16 }}>
                  <h3 className="card-title">Search Resident</h3>
                  <div className="sa-form">
                    <div className="form-group">
                      <label>Search users</label>
                      <input
                        type="text"
                        placeholder="Type name, phone, or flat number..."
                        value={searchQuery}
                        onChange={(e) => {
                          setSelectedResident(null);
                          setAllocResult(null);
                          setAllocError("");
                          setSearchQuery(e.target.value);
                        }}
                      />
                      {searching && <p className="muted-text" style={{ marginTop: 8 }}>Searching...</p>}
                    </div>
                  </div>
                </div>

                {searchError && <div className="error-message" style={{ marginBottom: 12 }}>{searchError}</div>}

                {/* Search Results */}
                {searchResults.length > 0 && !selectedResident && (
                  <div className="card" style={{ marginBottom: 16 }}>
                    <h3 className="card-title">Suggestions ({searchResults.length})</h3>
                    <div className="table-wrapper">
                      <table className="user-table">
                        <thead>
                          <tr>
                            <th>Name</th>
                            <th>Phone</th>
                            <th>Flat</th>
                            <th>Action</th>
                          </tr>
                        </thead>
                        <tbody>
                          {searchResults.map((r) => (
                            <tr key={r.id}>
                              <td><strong>{r.name}</strong></td>
                              <td>{r.phone || "—"}</td>
                              <td>
                                <code className="org-code-badge">{r.flat_number}</code>
                              </td>
                              <td>
                                <button
                                  className="ghost-btn btn-sm"
                                  onClick={() => { setSelectedResident(r); setAllocError(""); }}
                                >
                                  Select
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {/* Allocate Locker Panel */}
                {selectedResident && (
                  <div className="card sa-create-card">
                    <h3 className="card-title">Allocate Locker</h3>
                    <div className="admin-detail-grid" style={{ marginBottom: 16 }}>
                      <div>
                        <span className="detail-label">Resident</span>
                        <span className="detail-value"><strong>{selectedResident.name}</strong></span>
                      </div>
                      <div>
                        <span className="detail-label">Phone</span>
                        <span className="detail-value">{selectedResident.phone || "—"}</span>
                      </div>
                      <div>
                        <span className="detail-label">Flat</span>
                        <span className="detail-value">
                          <code className="org-code-badge">{selectedResident.flat_number}</code>
                        </span>
                      </div>
                    </div>

                    <div className="form-group" style={{ maxWidth: 240, marginBottom: 16 }}>
                      <label>Locker Size</label>
                      <select value={lockerSize} onChange={(e) => setLockerSize(e.target.value)}>
                        <option value="small">Small</option>
                        <option value="medium">Medium</option>
                        <option value="large">Large</option>
                      </select>
                    </div>

                    {allocError && <div className="error-message" style={{ marginBottom: 10 }}>{allocError}</div>}

                    <div style={{ display: "flex", gap: 8 }}>
                      <button className="primary-btn" onClick={handleAllocate} disabled={allocating}>
                        {allocating ? "Allocating..." : "🔒 Allocate Locker"}
                      </button>
                      <button className="ghost-btn" onClick={() => { setSelectedResident(null); setAllocError(""); }}>
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {/* ══════════════════════════════════════════════════
             ACTIVE PARCELS TAB
        ══════════════════════════════════════════════════ */}
        {tab === "parcels" && (
          <div className="card">
            <div className="card-header-row">
              <h3 className="card-title">Active Parcels</h3>
              <button className="ghost-btn btn-sm" onClick={loadParcels} disabled={parcelsLoading}>
                {parcelsLoading ? "Loading..." : "Refresh"}
              </button>
            </div>
            {parcelsLoading ? (
              <p className="muted-text">Loading...</p>
            ) : parcels.length === 0 ? (
              <p className="muted-text">No active parcels.</p>
            ) : (
              <div className="table-wrapper">
                <table className="user-table">
                  <thead>
                    <tr>
                      <th>ID</th>
                      <th>Resident</th>
                      <th>Flat</th>
                      <th>Locker #</th>
                      <th>Size</th>
                      <th>Allocated By</th>
                      <th>Time</th>
                    </tr>
                  </thead>
                  <tbody>
                    {parcels.map((p) => (
                      <tr key={p.id}>
                        <td><code className="org-code-badge">#{p.id}</code></td>
                        <td><strong>{p.resident_name}</strong></td>
                        <td>{p.flat_number}</td>
                        <td>#{p.locker_number}</td>
                        <td>
                          <span className="status-badge status-active">{p.locker_size}</span>
                        </td>
                        <td>{p.guard_name}</td>
                        <td className="muted-text" style={{ fontSize: 12 }}>
                          {new Date(p.created_at).toLocaleString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
};

export default GuardDashboard;

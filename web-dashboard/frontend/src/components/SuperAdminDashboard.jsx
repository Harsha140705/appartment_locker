import React, { useState, useEffect, useCallback } from "react";
import {
    fetchOrganizations,
    createOrganization,
    deleteOrganization,
    resetAdminPassword,
} from "../services/api";
import ConfirmModal from "./ConfirmModal";

const SuperAdminDashboard = () => {
    /* ─── State ───────────────────────────────────────────── */
    const [orgs, setOrgs] = useState([]);
    const [page, setPage] = useState(1);
    const [totalPages, setTotalPages] = useState(1);
    const [totalOrgs, setTotalOrgs] = useState(0);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    // Create org form — now includes daemon fields
    const [showForm, setShowForm] = useState(false);
    const [form, setForm] = useState({
        orgName: "",
        orgId: "",       // numeric daemon org ID
        mac: "",         // controller MAC address
        mode: false,     // false=public (member_id), true=private (employee_id)
        vaultCount: 10,  // total lockers
        smallLockers: 4,
        mediumLockers: 4,
        largeLockers: 2,
        adminName: "",
        adminPhone: "",
        adminEmail: "",
    });
    const [tempPassword, setTempPassword] = useState("");
    const [copied, setCopied] = useState(false);
    const [formError, setFormError] = useState("");
    const [formSuccess, setFormSuccess] = useState("");
    const [submitting, setSubmitting] = useState(false);

    // Wizard state
    const [currentStep, setCurrentStep] = useState(1);
    const [blocks, setBlocks] = useState([{ name: "Block 1", floors: 1, floorRooms: [1] }]);

    // Accordion expansion
    const [expandedOrgId, setExpandedOrgId] = useState(null);

    // Confirm modal
    const [confirmOpen, setConfirmOpen] = useState(false);
    const [confirmTitle, setConfirmTitle] = useState("");
    const [confirmMessage, setConfirmMessage] = useState("");
    const [confirmAction, setConfirmAction] = useState(null);

    // Inline reset password
    const [resetPwMap, setResetPwMap] = useState({});

    // Persistence flag
    const [isDraftRestored, setIsDraftRestored] = useState(false);

    /* ─── Form validity ───────────────────────────────────── */
    const macPattern = /^([0-9a-f]{2}:){5}[0-9a-f]{2}$/i;
    const isFormValid =
        form.orgName.trim().length > 0 &&
        form.orgId && parseInt(form.orgId) > 0 &&
        macPattern.test(form.mac.trim()) &&
        form.adminName.trim().length > 0 &&
        /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.adminEmail) &&
        blocks.length > 0 &&
        blocks.every(b => b.name.trim().length > 0);

    const validateForm = () => {
        const errors = [];
        if (!form.orgName.trim()) errors.push("Organization Name is missing. (Tab 1: Basic Information)");
        if (!form.orgId || parseInt(form.orgId) <= 0) errors.push("Valid Numeric Org ID is required. (Tab 1: Basic Information)");
        if (!macPattern.test(form.mac.trim())) errors.push("Invalid MAC Address format. (Tab 1: Basic Information)");
        if (!form.adminName.trim()) errors.push("Admin Name is required. (Tab 1: Basic Information)");
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.adminEmail)) errors.push("A valid Admin Email is required. (Tab 1: Basic Information)");
        
        if (blocks.length === 0) {
            errors.push("At least one block is required. (Tab 2: Blocks Configuration)");
        } else {
            blocks.forEach((b, idx) => {
                if (!b.name.trim()) errors.push(`Block ${idx + 1} name is missing. (Tab 2: Blocks Configuration)`);
                if (b.floors <= 0) errors.push(`${b.name || `Block ${idx+1}`} must have at least 1 floor. (Tab 3: Floors per Block)`);
                b.floorRooms.forEach((r, fIdx) => {
                    if (r <= 0) errors.push(`${b.name || `Block ${idx+1}`} Floor ${fIdx+1} room count is invalid. (Tab 4: Rooms for Each Floor)`);
                });
            });
        }
        return errors;
    };

    const isStep1Valid = () => 
        form.orgName.trim().length > 0 &&
        form.orgId && parseInt(form.orgId) > 0 &&
        macPattern.test(form.mac.trim()) &&
        form.adminName.trim().length > 0 &&
        /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.adminEmail);

    const isStep2Valid = () => 
        blocks.length > 0 &&
        blocks.every(b => b.name.trim().length > 0);

    const isStep3Valid = () => 
        isStep2Valid() && blocks.every(b => b.floors > 0);

    const isStep4Valid = () => 
        isStep3Valid() && blocks.every(b => b.floorRooms.every(r => r > 0));

    /* ─── Load orgs ───────────────────────────────────────── */
    const loadOrgs = useCallback(async (p = page) => {
        setLoading(true);
        setError("");
        try {
            const data = await fetchOrganizations(p, 20);
            setOrgs(data.organizations || []);
            setPage(data.page || 1);
            setTotalPages(data.pages || 1);
            setTotalOrgs(data.total || 0);
        } catch (err) {
            setError(err.message || "Failed to load organizations");
        } finally {
            setLoading(false);
        }
    }, [page]);

    useEffect(() => {
        loadOrgs(1);
    }, []);

    /* ─── Persistent Drafts ──────────────────────────────── */
    useEffect(() => {
        const draft = localStorage.getItem("SA_ORG_CREATION_DRAFTS");
        if (draft) {
            try {
                const { form: dForm, blocks: dBlocks, currentStep: dStep, showForm: dShow } = JSON.parse(draft);
                if (dForm) setForm(prev => ({ ...prev, ...dForm }));
                if (dBlocks) setBlocks(dBlocks);
                if (dStep) setCurrentStep(dStep);
                if (dShow) setShowForm(dShow);
            } catch (e) {
                console.error("Failed to parse draft", e);
            }
        }
        setIsDraftRestored(true);
    }, []);

    useEffect(() => {
        if (isDraftRestored && !formSuccess) {
            const draft = { form, blocks, currentStep, showForm };
            localStorage.setItem("SA_ORG_CREATION_DRAFTS", JSON.stringify(draft));
        }
    }, [form, blocks, currentStep, showForm, isDraftRestored, formSuccess]);

    const clearDraft = () => {
        localStorage.removeItem("SA_ORG_CREATION_DRAFTS");
    };

    /* ─── Helper functions ─── */
    const handlePhoneChange = (e) => {
        const raw = e.target.value.replace(/\D/g, "");
        setForm({ ...form, adminPhone: raw.slice(0, 10) });
    };

    const handleCopyPassword = () => {
        navigator.clipboard.writeText(tempPassword).then(() => {
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
        });
    };

    const requestDelete = (org) => {
        setConfirmTitle("Delete Organization");
        setConfirmMessage(
            `Are you sure you want to permanently delete "${org.organization}" (ID: ${org.organization_id})? This will remove all members and logs.`
        );
        setConfirmAction(() => async () => {
            setConfirmOpen(false);
            try {
                await deleteOrganization(org.organization_id);
                loadOrgs(page);
            } catch (err) {
                alert(err.message || "Failed to delete");
            }
        });
        setConfirmOpen(true);
    };

    const handleResetPassword = async (admin) => {
        try {
            const data = await resetAdminPassword(admin.id);
            setResetPwMap((prev) => ({
                ...prev,
                [admin.id]: { pw: data.temp_password || "", copied: false },
            }));
        } catch (err) {
            alert(err.message || "Failed to reset password");
        }
    };

    const handleCopyResetPw = (adminId) => {
        const entry = resetPwMap[adminId];
        if (!entry) return;
        navigator.clipboard.writeText(entry.pw).then(() => {
            setResetPwMap((prev) => ({
                ...prev,
                [adminId]: { ...prev[adminId], copied: true },
            }));
            setTimeout(() => {
                setResetPwMap((prev) => {
                    const next = { ...prev };
                    delete next[adminId];
                    return next;
                });
            }, 2000);
        });
    };

    const toggleExpand = (orgId) => {
        if (expandedOrgId === orgId) {
            const org = orgs.find((o) => o.organization_id === orgId);
            if (org && org.admins) {
                setResetPwMap((prev) => {
                    const next = { ...prev };
                    org.admins.forEach((a) => delete next[a.id]);
                    return next;
                });
            }
            setExpandedOrgId(null);
        } else {
            setExpandedOrgId(orgId);
        }
    };

    const handleNextStep = () => {
        if (currentStep === 1) {
            // Validate basic info
            if (!form.orgName || !form.orgId || !form.mac || !form.adminName || !form.adminEmail) {
                setFormError("Basic information is required.");
                return;
            }
        }
        setFormError("");
        setCurrentStep(prev => prev + 1);
    };

    const handlePrevStep = () => {
        setCurrentStep(prev => prev - 1);
    };

    const addBlock = () => {
        if (blocks.length >= 200) {
            setFormError("Maximum 200 blocks allowed.");
            return;
        }
        setBlocks([...blocks, { name: `Block ${blocks.length + 1}`, floors: 1, floorRooms: [1] }]);
        setFormError("");
    };

    const removeBlock = (index) => {
        if (blocks.length <= 1) {
            setFormError("An organization must have at least one block.");
            return;
        }
        setBlocks(blocks.filter((_, i) => i !== index));
        setFormError("");
    };

    const updateBlockName = (index, name) => {
        const newBlocks = [...blocks];
        newBlocks[index].name = name;
        setBlocks(newBlocks);
    };

    const updateBlockFloors = (index, delta) => {
        const newBlocks = [...blocks];
        const currentFloors = newBlocks[index].floors;
        const nextFloors = Math.max(1, currentFloors + delta);
        
        newBlocks[index].floors = nextFloors;
        if (nextFloors > currentFloors) {
            const lastVal = newBlocks[index].floorRooms[currentFloors - 1] || 1;
            for (let i = 0; i < nextFloors - currentFloors; i++) {
                newBlocks[index].floorRooms.push(lastVal);
            }
        } else {
            newBlocks[index].floorRooms = newBlocks[index].floorRooms.slice(0, nextFloors);
        }
        setBlocks(newBlocks);
    };

    const updateFloorRooms = (blockIdx, floorIdx, delta) => {
        const newBlocks = [...blocks];
        newBlocks[blockIdx].floorRooms[floorIdx] = Math.max(1, (newBlocks[blockIdx].floorRooms[floorIdx] || 1) + delta);
        setBlocks(newBlocks);
    };

    const setBlockFloorsManual = (index, val) => {
        const nextFloors = Math.max(1, parseInt(val, 10) || 1);
        const delta = nextFloors - blocks[index].floors;
        updateBlockFloors(index, delta);
    };

    /* ─── Create org ──────────────────────────────────────── */
    const handleCreate = async (e) => {
        if (e) e.preventDefault();
        setFormError("");
        setFormSuccess("");

        const errors = validateForm();
        if (errors.length > 0) {
            setFormError(
                <div style={{ textAlign: "left" }}>
                    <div style={{ fontWeight: 700, marginBottom: "4px" }}>Please fix the following:</div>
                    <ul style={{ margin: 0, paddingLeft: "20px" }}>
                        {errors.map((err, i) => <li key={i}>{err}</li>)}
                    </ul>
                </div>
            );
            return;
        }

        setSubmitting(true);
        try {
            const totalLockers = form.smallLockers + form.mediumLockers + form.largeLockers;
            const data = await createOrganization({
                orgName: form.orgName,
                orgId: parseInt(form.orgId),
                mac: form.mac.trim().toLowerCase(),
                mode: form.mode,
                vaultCount: totalLockers,
                smallLockers: parseInt(form.smallLockers),
                mediumLockers: parseInt(form.mediumLockers),
                largeLockers: parseInt(form.largeLockers),
                adminName: form.adminName,
                adminPhone: form.adminPhone ? `+91${form.adminPhone}` : undefined,
                adminEmail: form.adminEmail,
                structure: blocks, // The hierarchical structure
            });
            setTempPassword(data.temp_password || "");
            setFormSuccess(`Organization "${form.orgName}" created! Copy the temporary admin password below.`);
            clearDraft();
            loadOrgs(1);
        } catch (err) {
            setFormError(err.message || "Failed to create organization.");
        } finally {
            setSubmitting(false);
        }
    };

    const handleCloseForm = () => {
        setShowForm(false);
        setForm({
            orgName: "", orgId: "", mac: "", mode: false,
            vaultCount: 10, smallLockers: 4, mediumLockers: 4, largeLockers: 2,
            adminName: "", adminPhone: "", adminEmail: "",
        });
        setBlocks([{ name: "Block 1", floors: 1, floorRooms: [1] }]);
        setCurrentStep(1);
        clearDraft();
        setTempPassword("");
        setFormError("");
        setFormSuccess("");
        setCopied(false);
    };

    /* ─── Render Form Steps ─── */
    const renderStep1 = () => (
        <div key={currentStep} className="sa-form-container">
            <h4 className="card-subtitle">Tab 1: Basic Information</h4>
            <div className="form-row">
                <div className="form-group">
                    <label>Organization Name</label>
                    <input
                        type="text"
                        placeholder="e.g. ReddyLabs"
                        value={form.orgName}
                        onChange={(e) => setForm({ ...form, orgName: e.target.value })}
                    />
                </div>
            </div>
            <div className="form-row">
                <div className="form-group">
                    <label>Daemon Org ID (numeric)</label>
                    <input
                        type="number"
                        placeholder="e.g. 101"
                        min="1"
                        value={form.orgId}
                        onChange={(e) => setForm({ ...form, orgId: e.target.value })}
                    />
                </div>
                <div className="form-group">
                    <label>Controller MAC Address</label>
                    <input
                        type="text"
                        placeholder="aa:bb:cc:dd:ee:ff"
                        value={form.mac}
                        onChange={(e) => setForm({ ...form, mac: e.target.value.toLowerCase() })}
                    />
                </div>
            </div>
            <div className="form-row">
                <div className="form-group">
                    <label>Mode</label>
                    <select
                        value={form.mode ? "private" : "public"}
                        onChange={(e) => setForm({ ...form, mode: e.target.value === "private" })}
                    >
                        <option value="public">Public (Member ID)</option>
                        <option value="private">Private (Employee ID)</option>
                    </select>
                </div>
                <div className="form-group">
                    <label>Total Lockers</label>
                    <input
                        type="number"
                        readOnly
                        value={form.smallLockers + form.mediumLockers + form.largeLockers}
                    />
                </div>
            </div>
            <div className="form-row">
                <div className="form-group">
                    <label>Admin Name</label>
                    <input
                        type="text"
                        placeholder="Full name"
                        value={form.adminName}
                        onChange={(e) => setForm({ ...form, adminName: e.target.value })}
                    />
                </div>
                <div className="form-group">
                    <label>Admin Email</label>
                    <input
                        type="email"
                        placeholder="admin@org.com"
                        value={form.adminEmail}
                        onChange={(e) => setForm({ ...form, adminEmail: e.target.value })}
                    />
                </div>
            </div>
            <button type="button" className="primary-btn" onClick={handleNextStep}>Next: Block Configuration</button>
        </div>
    );

    const renderStep2 = () => (
        <div key={currentStep} className="sa-form-container">
            <h4 className="card-subtitle">Tab 2: Block Configuration</h4>
            <div className="blocks-list" style={{ display: 'flex', flexDirection: 'column', gap: '12px', marginBottom: '16px', maxHeight: '300px', overflowY: 'auto', paddingRight: '12px' }}>
                {blocks.map((block, idx) => (
                    <div key={idx} className="block-item-row" style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                        <div className="form-group" style={{ flex: 1, marginBottom: 0 }}>
                            <label style={{ fontSize: '11px', textTransform: 'uppercase', opacity: 0.7 }}>Block {idx + 1} Name</label>
                            <input
                                type="text"
                                value={block.name}
                                onChange={(e) => updateBlockName(idx, e.target.value)}
                                placeholder={`e.g. Block ${idx + 1}`}
                                style={{ padding: '8px 12px' }}
                            />
                        </div>
                        <button 
                            type="button" 
                            className="danger-btn" 
                            style={{ alignSelf: 'flex-end', padding: '8px 12px', height: '38px', marginTop: '20px' }}
                            onClick={() => removeBlock(idx)}
                        >
                            Delete
                        </button>
                    </div>
                ))}
            </div>
            <button type="button" className="ghost-btn" style={{ width: '100%', marginBottom: '16px', borderStyle: 'dashed', padding: '12px' }} onClick={addBlock}>
                + Add Another Block
            </button>
            <div className="form-actions-row">
                <button type="button" className="ghost-btn" onClick={handlePrevStep}>Back</button>
                <button type="button" className="primary-btn" onClick={handleNextStep} disabled={blocks.length === 0}>Next: Floors</button>
            </div>
        </div>
    );

    const renderStep3 = () => (
        <div key={currentStep} className="sa-form-container">
            <h4 className="card-subtitle">Tab 3: Floors per Block</h4>
            <div className="blocks-config-list" style={{ display: 'flex', flexDirection: 'column', gap: '16px', marginBottom: '16px', maxHeight: '360px', overflowY: 'auto', paddingRight: '12px' }}>
                {blocks.map((block, idx) => (
                    <div key={idx} className="config-item" style={{ background: 'rgba(0,0,0,0.02)', padding: '12px', borderRadius: '8px' }}>
                        <label style={{ fontWeight: 700, display: 'block', marginBottom: '12px', color: '#1E3A8A' }}>{block.name}</label>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                            <button type="button" className="ghost-btn btn-sm" style={{width: '36px', height: '36px', fontSize: '18px'}} onClick={() => updateBlockFloors(idx, -1)}>-</button>
                            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', minWidth: '80px' }}>
                                <input
                                    type="number"
                                    value={block.floors}
                                    onChange={(e) => setBlockFloorsManual(idx, e.target.value)}
                                    style={{ width: '60px', textAlign: 'center', fontSize: '18px', fontWeight: 800, border: 'none', background: 'transparent', padding: 0 }}
                                />
                                <span style={{ fontSize: '10px', textTransform: 'uppercase', color: '#64748B' }}>Total Floors</span>
                            </div>
                            <button type="button" className="ghost-btn btn-sm" style={{width: '36px', height: '36px', fontSize: '18px'}} onClick={() => updateBlockFloors(idx, 1)}>+</button>
                        </div>
                    </div>
                ))}
            </div>
            <div className="form-actions-row">
                <button type="button" className="ghost-btn" onClick={handlePrevStep}>Back</button>
                <button type="button" className="primary-btn" onClick={handleNextStep}>Next: Rooms Per Floor</button>
            </div>
        </div>
    );

    const renderStep4 = () => (
        <div key={currentStep} className="sa-form-container">
            <h4 className="card-subtitle">Tab 4: Rooms for Each Floor</h4>
            <div className="blocks-rooms-config" style={{ display: 'flex', flexDirection: 'column', gap: '24px', marginBottom: '16px', maxHeight: '420px', overflowY: 'auto', paddingRight: '12px' }}>
                {blocks.map((block, bIdx) => (
                    <div key={bIdx} className="block-room-section">
                        <h5 style={{ margin: '0 0 12px', color: '#1E3A8A', borderBottom: '2px solid #DBEAFE', paddingBottom: '4px' }}>
                            {block.name} Layout
                        </h5>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(130px, 1fr))', gap: '10px' }}>
                            {block.floorRooms.map((rooms, fIdx) => (
                                <div key={fIdx} style={{ background: '#fff', border: '1px solid #E2E8F0', padding: '8px', borderRadius: '6px' }}>
                                    <div style={{ fontSize: '10px', fontWeight: 600, color: '#64748B', marginBottom: '4px' }}>Floor {fIdx + 1}</div>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', justifyContent: 'center' }}>
                                        <button type="button" className="ghost-btn" style={{ padding: '0', width: '24px', height: '24px', minWidth: 'auto', fontSize: '12px' }} onClick={() => updateFloorRooms(bIdx, fIdx, -1)}>-</button>
                                        <input
                                            type="number"
                                            value={rooms}
                                            onChange={(e) => {
                                                const val = parseInt(e.target.value, 10) || 1;
                                                const delta = val - rooms;
                                                updateFloorRooms(bIdx, fIdx, delta);
                                            }}
                                            style={{ width: '30px', textAlign: 'center', fontSize: '14px', fontWeight: 700, border: 'none', background: 'transparent', padding: 0 }}
                                        />
                                        <button type="button" className="ghost-btn" style={{ padding: '0', width: '24px', height: '24px', minWidth: 'auto', fontSize: '12px' }} onClick={() => updateFloorRooms(bIdx, fIdx, 1)}>+</button>
                                    </div>
                                    <div style={{ fontSize: '9px', textAlign: 'center', marginTop: '2px', opacity: 0.6 }}>Rooms</div>
                                </div>
                            ))}
                        </div>
                    </div>
                ))}
            </div>
            <div className="form-actions-row">
                <button type="button" className="ghost-btn" onClick={handlePrevStep}>Back</button>
                <button type="button" className="primary-btn" onClick={handleCreate} disabled={submitting}>
                    {submitting ? "Creating..." : "Create Organization"}
                </button>
            </div>
        </div>
    );

    /* ─── Render ──────────────────────────────────────────── */
    return (
        <div className="sa-dashboard">
            <div className="sa-header">
                <h1 className="sa-title">Super Admin Dashboard</h1>
                <p className="muted-text">MicroSysLogic — System Administration</p>
            </div>

            <div className="sa-actions">
                <button
                    className={`ghost-btn ${showForm ? "tab-btn-active" : ""}`}
                    onClick={() => { showForm ? handleCloseForm() : setShowForm(true); }}
                >
                    {showForm ? "Close Form" : "+ Create Organization"}
                </button>
                <button className="ghost-btn" onClick={() => loadOrgs(page)} disabled={loading}>
                    {loading ? "Refreshing..." : "Refresh"}
                </button>
            </div>

            {showForm && (
                <div className="card sa-create-card">
                    <div className="wizard-progress">
                        {[
                            { id: 1, label: "Basic Info", valid: isStep1Valid() },
                            { id: 2, label: "Blocks", valid: isStep2Valid() },
                            { id: 3, label: "Floors", valid: isStep3Valid() },
                            { id: 4, label: "Rooms", valid: isStep4Valid() }
                        ].map(s => (
                            <div 
                                key={s.id} 
                                className={`wizard-progress-step ${currentStep === s.id ? "active" : ""} ${s.valid ? "completed" : ""}`}
                                onClick={() => setCurrentStep(s.id)}
                            >
                                <div className="step-circle">{s.valid ? "✓" : s.id}</div>
                                <div className="step-label">{s.label}</div>
                            </div>
                        ))}
                    </div>

                    {!formSuccess ? (
                        <div className="sa-form">
                            {currentStep === 1 && renderStep1()}
                            {currentStep === 2 && renderStep2()}
                            {currentStep === 3 && renderStep3()}
                            {currentStep === 4 && renderStep4()}
                            {formError && <div className="error-message" style={{marginTop: 15}}>{formError}</div>}
                        </div>
                    ) : (
                        <div className="success-message">
                            {formSuccess}
                            {tempPassword && (
                                <div className="pw-field-row" style={{ marginTop: 8 }}>
                                    <input
                                        type="text"
                                        readOnly
                                        value={tempPassword}
                                        className="pw-readonly-field"
                                    />
                                    <button
                                        type="button"
                                        className="ghost-btn btn-sm"
                                        onClick={handleCopyPassword}
                                    >
                                        {copied ? "Copied!" : "Copy"}
                                    </button>
                                </div>
                            )}
                            <button type="button" className="ghost-btn" style={{marginTop: 15}} onClick={handleCloseForm}>
                                Done — Close Form
                            </button>
                        </div>
                    )}
                </div>
            )}

            {/* ─── Org list ─── */}
            {error && <div className="error-message">{error}</div>}

            <div className="card">
                <div className="card-header-row">
                    <h2 className="card-title">
                        Organizations
                        <span className="muted-text" style={{ marginLeft: 8, fontSize: 13, fontWeight: 400 }}>
                            ({totalOrgs} total)
                        </span>
                    </h2>
                </div>

                {loading && !orgs.length ? (
                    <p className="muted-text">Loading...</p>
                ) : orgs.length === 0 ? (
                    <p className="muted-text">No organizations found.</p>
                ) : (
                    <>
                        <div className="table-wrapper scrollable-list">
                            <table className="user-table sa-org-table">
                                <thead>
                                    <tr>
                                        <th></th>
                                        <th>Name</th>
                                        <th>ID</th>
                                        <th>Mode</th>
                                        <th>Status</th>
                                        <th>Daemon</th>
                                        <th>Actions</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {orgs.map((org) => (
                                        <React.Fragment key={org.organization_id}>
                                            <tr
                                                className={`org-row ${expandedOrgId === org.organization_id ? "org-row-expanded" : ""}`}
                                                onClick={() => toggleExpand(org.organization_id)}
                                                style={{ cursor: "pointer" }}
                                            >
                                                <td style={{ width: 28 }}>
                                                    <span className={`expand-icon ${expandedOrgId === org.organization_id ? "expand-icon-open" : ""}`}>
                                                        ▶
                                                    </span>
                                                </td>
                                                <td><strong>{org.organization}</strong></td>
                                                <td>
                                                    <code className="org-code-badge">{org.organization_id}</code>
                                                </td>
                                                <td>
                                                    <span className="status-badge status-active">
                                                        {org.mode ? "Private" : "Public"}
                                                    </span>
                                                </td>
                                                <td>
                                                    <span className="status-badge status-active">Active</span>
                                                </td>
                                                <td>
                                                    <span className="status-badge status-active">✓ Registered</span>
                                                </td>
                                                <td onClick={(e) => e.stopPropagation()}>
                                                    <button
                                                        className="danger-btn btn-sm"
                                                        onClick={() => requestDelete(org)}
                                                    >
                                                        Delete
                                                    </button>
                                                </td>
                                            </tr>

                                            {/* ─── Expanded details ─── */}
                                            {expandedOrgId === org.organization_id && (
                                                <tr className="accordion-row">
                                                    <td colSpan={7}>
                                                        <div className="accordion-content">
                                                            {/* Daemon Info */}
                                                            <div style={{ marginBottom: 16 }}>
                                                                <h4 className="accordion-title">Daemon Info</h4>
                                                                <div className="admin-detail-grid">
                                                                    <div>
                                                                        <span className="detail-label">Org ID</span>
                                                                        <span className="detail-value">{org.organization_id}</span>
                                                                    </div>
                                                                    <div>
                                                                        <span className="detail-label">MAC Address</span>
                                                                        <span className="detail-value"><code>{org.mac}</code></span>
                                                                    </div>
                                                                    <div>
                                                                        <span className="detail-label">Mode</span>
                                                                        <span className="detail-value">{org.mode ? "Private (Employee ID)" : "Public (Member ID)"}</span>
                                                                    </div>
                                                                    <div>
                                                                        <span className="detail-label">Vault Count</span>
                                                                        <span className="detail-value">{org.vault_count}</span>
                                                                    </div>
                                                                </div>
                                                            </div>
                                                            {/* Organization Structure */}
                                                            {org.structure && org.structure.length > 0 && (
                                                                <div style={{ marginBottom: 16 }}>
                                                                    <h4 className="accordion-title">Building Structure</h4>
                                                                    <div className="admin-detail-grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))' }}>
                                                                        {org.structure.map((block, bIdx) => (
                                                                            <div key={bIdx} className="admin-detail-card" style={{ padding: '8px 12px', background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.1)' }}>
                                                                                <div style={{ fontWeight: 600, color: '#fff', marginBottom: 4 }}>{block.name}</div>
                                                                                <div className="muted-text" style={{ fontSize: 12 }}>
                                                                                    {block.floors} Floors × {block.roomsPerFloor} Rooms/Floor
                                                                                </div>
                                                                                <div className="muted-text" style={{ fontSize: 11, marginTop: 4 }}>
                                                                                    Total {block.floors * block.roomsPerFloor} Rooms
                                                                                </div>
                                                                            </div>
                                                                        ))}
                                                                    </div>
                                                                </div>
                                                            )}
                                                            <h4 className="accordion-title">Admin Details</h4>
                                                            {org.admins && org.admins.length > 0 ? (
                                                                org.admins.map((admin) => (
                                                                    <div key={admin.id} className="admin-detail-card">
                                                                        <div className="admin-detail-grid">
                                                                            <div>
                                                                                <span className="detail-label">Name</span>
                                                                                <span className="detail-value">{admin.name || "—"}</span>
                                                                            </div>
                                                                            <div>
                                                                                <span className="detail-label">Email</span>
                                                                                <span className="detail-value">{admin.email || admin.username || "—"}</span>
                                                                            </div>
                                                                            <div>
                                                                                <span className="detail-label">Phone</span>
                                                                                <span className="detail-value">{admin.phone || "—"}</span>
                                                                            </div>
                                                                            <div>
                                                                                <span className="detail-label">Created</span>
                                                                                <span className="detail-value">
                                                                                    {admin.created_at ? new Date(admin.created_at).toLocaleDateString() : "—"}
                                                                                </span>
                                                                            </div>
                                                                            <div>
                                                                                <span className="detail-label">Password Status</span>
                                                                                <span className="detail-value">
                                                                                    {admin.must_change_password ? (
                                                                                        <span className="status-badge status-inactive">Must Change</span>
                                                                                    ) : (
                                                                                        <span className="status-badge status-active">Set</span>
                                                                                    )}
                                                                                </span>
                                                                            </div>
                                                                        </div>
                                                                        <div className="admin-detail-actions">
                                                                            <button
                                                                                className="ghost-btn btn-sm"
                                                                                onClick={() => handleResetPassword(admin)}
                                                                                disabled={!!resetPwMap[admin.id]}
                                                                            >
                                                                                Reset Password
                                                                            </button>
                                                                            {resetPwMap[admin.id] && (
                                                                                <div className="inline-reset-pw">
                                                                                    <code className="inline-reset-pw-value">
                                                                                        {resetPwMap[admin.id].pw}
                                                                                    </code>
                                                                                    <button
                                                                                        className="ghost-btn btn-sm"
                                                                                        onClick={() => handleCopyResetPw(admin.id)}
                                                                                    >
                                                                                        {resetPwMap[admin.id].copied ? "Copied!" : "Copy"}
                                                                                    </button>
                                                                                </div>
                                                                            )}
                                                                        </div>
                                                                    </div>
                                                                ))
                                                            ) : (
                                                                <p className="muted-text">No admins found for this organization.</p>
                                                            )}
                                                        </div>
                                                    </td>
                                                </tr>
                                            )}
                                        </React.Fragment>
                                    ))}
                                </tbody>
                            </table>
                        </div>

                        {/* Pagination */}
                        {totalPages > 1 && (
                            <div className="sa-pagination">
                                <button
                                    className="ghost-btn btn-sm"
                                    disabled={page <= 1}
                                    onClick={() => loadOrgs(page - 1)}
                                >
                                    ← Prev
                                </button>
                                <span className="muted-text">
                                    Page {page} of {totalPages}
                                </span>
                                <button
                                    className="ghost-btn btn-sm"
                                    disabled={page >= totalPages}
                                    onClick={() => loadOrgs(page + 1)}
                                >
                                    Next →
                                </button>
                            </div>
                        )}
                    </>
                )}
            </div>

            {/* ─── Confirm Modal ─── */}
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

export default SuperAdminDashboard;

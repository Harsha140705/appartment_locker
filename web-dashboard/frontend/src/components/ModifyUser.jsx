import React, { useState, useEffect, useRef } from "react";
import {
  fetchMembers,
  updateMember,
  uploadMemberImages,
  fetchMemberImages,
  getMemberImageUrl,
  getOrgMode,
} from "../services/api";
import { scoreFrame } from "../services/face_capture";

const TARGET_FRAMES = 3;
const TOP_K = 3;
const MAX_DURATION_MS = 5000;

const ModifyUser = () => {
  const [members, setMembers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedMember, setSelectedMember] = useState(null);

  // Edit form state
  const [editName, setEditName] = useState("");
  const [editPhoneDigits, setEditPhoneDigits] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  // Image re-enrollment
  const [reEnroll, setReEnroll] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [capturedImages, setCapturedImages] = useState([]);
  const [captureStatus, setCaptureStatus] = useState("idle");
  const [captureMessage, setCaptureMessage] = useState("");
  const [captureStats, setCaptureStats] = useState({ total: 0, valid: 0, rejected: 0 });
  const [overallQuality, setOverallQuality] = useState(null);

  // Existing preview image
  const [previewUrl, setPreviewUrl] = useState(null);

  const videoRef = useRef(null);
  const canvasRef = useRef(null);

  const mode = getOrgMode();
  const idLabel = mode ? "Employee ID" : "Member ID";

  const loadMembers = async () => {
    setLoading(true);
    try {
      const data = await fetchMembers();
      setMembers(Array.isArray(data) ? data : data.members || []);
    } catch {
      setMembers([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadMembers();
  }, []);

  const getPersonId = (m) => m.person_id || m.member_id || m.employee_id;

  const selectMember = async (member) => {
    const pid = getPersonId(member);
    setSelectedMember(member);
    setEditName(member.name || "");

    // Extract digits from phone
    const raw = (member.phone_number || "").replace(/\D/g, "");
    setEditPhoneDigits(raw.startsWith("91") ? raw.slice(2) : raw);

    setMessage("");
    setError("");
    setReEnroll(false);
    setCapturedImages([]);
    setCaptureStatus("idle");
    setOverallQuality(null);
    setPreviewUrl(null);

    // Load existing preview image
    try {
      const imgData = await fetchMemberImages(pid);
      if (imgData.images && imgData.images.length > 0) {
        setPreviewUrl(getMemberImageUrl(pid, imgData.images[0]));
      }
    } catch {
      // no images
    }
  };

  const handlePhoneChange = (e) => {
    const raw = e.target.value.replace(/\D/g, "");
    setEditPhoneDigits(raw.slice(0, 10));
  };

  const handleSave = async () => {
    if (!selectedMember) return;
    setError("");
    setMessage("");

    if (!editName.trim()) {
      setError("Name is required.");
      return;
    }
    if (editPhoneDigits.length > 0 && editPhoneDigits.length !== 10) {
      setError("Phone must be exactly 10 digits.");
      return;
    }

    setSaving(true);
    const pid = getPersonId(selectedMember);

    try {
      // Update name/phone
      await updateMember(pid, {
        name: editName.trim(),
        phoneNumber: editPhoneDigits ? `+91${editPhoneDigits}` : undefined,
      });

      let imgMsg = "";

      // Upload new images if re-enrolled
      if (reEnroll && capturedImages.length > 0) {
        try {
          const result = await uploadMemberImages(
            pid,
            capturedImages.map((c) => c.dataUrl)
          );
          imgMsg = ` — ${result.face_metrics?.image_count || 0} images updated`;
        } catch (imgErr) {
          imgMsg = ` — image upload failed: ${imgErr.message}`;
        }
      }

      setMessage(`Member updated successfully${imgMsg}`);
      loadMembers();
    } catch (err) {
      setError(err.message || "Failed to update member.");
    } finally {
      setSaving(false);
    }
  };

  /* ─── Camera Logic (reused from AddUser) ─── */
  const openCamera = async () => {
    setCameraOpen(true);
    setCaptureStatus("idle");
    setCaptureMessage("");
    setCaptureStats({ total: 0, valid: 0, rejected: 0 });
    setOverallQuality(null);

    const constraints = [
      { video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: { ideal: "environment" } } },
      { video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: "user" } },
      { video: true },
    ];

    let stream = null;
    for (const constraint of constraints) {
      try {
        stream = await navigator.mediaDevices.getUserMedia(constraint);
        break;
      } catch { continue; }
    }

    if (!stream) {
      setError("Unable to access camera.");
      setCameraOpen(false);
      return;
    }

    if (videoRef.current) {
      videoRef.current.srcObject = stream;
      videoRef.current.play();
    }
  };

  const closeCamera = () => {
    setCameraOpen(false);
    setCaptureStatus("idle");
    setCaptureMessage("");
    if (videoRef.current && videoRef.current.srcObject) {
      videoRef.current.srcObject.getTracks().forEach((t) => t.stop());
      videoRef.current.srcObject = null;
    }
  };

  const capture = () => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas) return;

    setCaptureStatus("capturing");
    setCaptureMessage("Hold still… capturing frames");
    setCapturedImages([]);
    setCaptureStats({ total: 0, valid: 0, rejected: 0 });
    setOverallQuality(null);

    let topFrames = [];
    let totalCount = 0, validCount = 0, rejectedCount = 0;
    const startTime = performance.now();

    const grabFrame = () => {
      const elapsed = performance.now() - startTime;
      if (validCount >= TARGET_FRAMES || elapsed >= MAX_DURATION_MS) {
        if (topFrames.length === 0) {
          setCaptureStatus("failed");
          setCaptureMessage("No valid frames captured. Try better lighting.");
          return;
        }
        topFrames.sort((a, b) => b.score - a.score);
        topFrames = topFrames.slice(0, TOP_K);
        const meanScore = topFrames.reduce((s, f) => s + f.score, 0) / topFrames.length;
        setCapturedImages(topFrames);
        setOverallQuality(Math.round(meanScore * 100));
        setCaptureStatus("done");
        setCaptureMessage(`Capture Successful – Quality: ${Math.round(meanScore * 100)}%`);
        closeCamera();
        return;
      }

      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      canvas.getContext("2d").drawImage(video, 0, 0);
      const result = scoreFrame(canvas);
      totalCount++;

      if (result.valid && result.score > 0) {
        validCount++;
        const dataUrl = canvas.toDataURL("image/jpeg", 0.90);
        topFrames.push({ dataUrl, score: result.score, scores: result });
      } else {
        rejectedCount++;
      }

      setCaptureStats({ total: totalCount, valid: validCount, rejected: rejectedCount });
      requestAnimationFrame(grabFrame);
    };

    requestAnimationFrame(grabFrame);
  };

  return (
    <div className="sl-modify-page">
      <div className="sl-modify-layout">
        {/* Member List */}
        <div className="sl-modify-list-panel">
          <h3 className="sl-section-title">Select Member to Modify</h3>
          {loading ? (
            <p className="muted-text">Loading members...</p>
          ) : members.length === 0 ? (
            <p className="muted-text">No members found.</p>
          ) : (
            <div className="sl-member-list">
              {members.map((m) => {
                const pid = getPersonId(m);
                const isSelected = selectedMember && getPersonId(selectedMember) === pid;
                return (
                  <div
                    key={pid}
                    className={`sl-member-list-item ${isSelected ? "sl-member-selected" : ""}`}
                    onClick={() => selectMember(m)}
                  >
                    <div className="sl-member-list-name">{m.name}</div>
                    <div className="sl-member-list-id">{idLabel}: {pid}</div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Edit Panel */}
        <div className="sl-modify-edit-panel">
          {!selectedMember ? (
            <div className="sl-modify-placeholder">
              <p className="muted-text">Select a member from the list to edit their details.</p>
            </div>
          ) : (
            <div className="card">
              <h3 className="card-title">Edit Member — {idLabel}: {getPersonId(selectedMember)}</h3>

              {previewUrl && !reEnroll && (
                <div className="sl-modify-preview">
                  <img src={previewUrl} alt="Current face" />
                </div>
              )}

              <div className="vertical-form" style={{ marginTop: 16 }}>
                <div className="form-group">
                  <label>Name</label>
                  <input
                    type="text"
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    placeholder="Enter name"
                  />
                </div>

                <div className="form-group">
                  <label>Phone Number</label>
                  <div className="phone-input-wrapper">
                    <span className="phone-prefix">+91</span>
                    <input
                      type="tel"
                      className="phone-input-field"
                      placeholder="9876543210"
                      value={editPhoneDigits}
                      onChange={handlePhoneChange}
                      maxLength={10}
                    />
                  </div>
                </div>

                {/* Re-enrollment toggle */}
                <div className="form-group">
                  <label style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <input
                      type="checkbox"
                      checked={reEnroll}
                      onChange={(e) => setReEnroll(e.target.checked)}
                      style={{ width: "auto" }}
                    />
                    Re-enroll Face Images
                  </label>
                </div>

                {reEnroll && (
                  <div className="form-group">
                    {captureStatus === "done" && overallQuality !== null && (
                      <div className="capture-quality-banner">
                        ✅ Capture Successful – Quality: {overallQuality}%
                      </div>
                    )}

                    {capturedImages.length > 0 && (
                      <div className="capture-thumbnails">
                        {capturedImages.map((cap, i) => (
                          <div key={i} className="capture-thumb">
                            <img src={cap.dataUrl} alt={`frame ${i + 1}`} />
                          </div>
                        ))}
                      </div>
                    )}

                    {capturedImages.length === 0 && !cameraOpen && (
                      <button type="button" className="ghost-btn" onClick={openCamera} style={{ marginTop: 4 }}>
                        Open Camera
                      </button>
                    )}
                  </div>
                )}

                {error && <div className="error-message">{error}</div>}
                {message && <div className="success-message">{message}</div>}

                <button
                  className="primary-btn"
                  onClick={handleSave}
                  disabled={saving}
                  style={{ marginTop: 8 }}
                >
                  {saving ? "Saving..." : "Save Changes"}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Camera Modal */}
      {cameraOpen && (
        <div className="camera-modal">
          <div className="camera-content card" style={{ textAlign: "center" }}>
            <video ref={videoRef} className="camera-video-circle" autoPlay playsInline muted />
            <canvas ref={canvasRef} style={{ display: "none" }} />

            <div className="capture-guidelines">
              <p className="capture-guidelines-title">📋 Capture Guidelines</p>
              <ul>
                <li>Ensure reasonable lighting</li>
                <li>Center your face in the frame</li>
                <li>Remove glasses, caps, masks</li>
                <li>Neutral expression, look straight ahead</li>
              </ul>
            </div>

            {captureStatus === "capturing" && (
              <div className="capture-progress-bar">
                <div className="capture-progress-text">📸 {captureMessage}</div>
                <div className="capture-stats-row">
                  <span className="capture-stat capture-stat-valid">✅ {captureStats.valid} valid</span>
                  <span className="capture-stat capture-stat-rejected">❌ {captureStats.rejected} rejected</span>
                </div>
                <div className="capture-progress-track">
                  <div
                    className="capture-progress-fill"
                    style={{ width: `${Math.min((captureStats.valid / TARGET_FRAMES) * 100, 100)}%` }}
                  />
                </div>
              </div>
            )}

            {captureStatus === "failed" && (
              <div className="capture-error">⚠️ {captureMessage}</div>
            )}

            <div className="camera-actions">
              <button className="primary-btn" onClick={capture} disabled={captureStatus === "capturing"}>
                {captureStatus === "capturing" ? "Capturing…" : "Capture"}
              </button>
              <button className="ghost-btn" onClick={closeCamera}>Close</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ModifyUser;

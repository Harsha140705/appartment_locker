import React, { useState, useEffect, useRef } from "react";
import { createResident, uploadResidentImages } from "../services/api";
import { scoreFrame } from "../services/face_capture";

const TARGET_FRAMES = 3;     // collect 3 valid frames
const TOP_K = 3;              // keep best 3 for upload
const MAX_DURATION_MS = 5000; // 5-second max window

const AddUser = ({ onUserCreated, focus }) => {
  const [name, setName] = useState("");
  const [phoneDigits, setPhoneDigits] = useState("");
  const [flatNumber, setFlatNumber] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [cameraOpen, setCameraOpen] = useState(false);

  // Capture state
  const [capturedImages, setCapturedImages] = useState([]);
  const [captureStatus, setCaptureStatus] = useState("idle");
  const [captureMessage, setCaptureMessage] = useState("");
  const [captureStats, setCaptureStats] = useState({ total: 0, valid: 0, rejected: 0 });
  const [overallQuality, setOverallQuality] = useState(null);

  // Camera refs
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const nameRef = useRef(null);

  useEffect(() => {
    if (focus && nameRef.current) {
      nameRef.current.focus();
    }
  }, [focus]);

  /* ─── Phone input handler ─── */
  const handlePhoneChange = (e) => {
    const raw = e.target.value.replace(/\D/g, "");
    setPhoneDigits(raw.slice(0, 10));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setMessage("");

    if (!name.trim()) {
      setError("Name is required.");
      return;
    }
    if (!flatNumber.trim()) {
      setError("Flat Number is required.");
      return;
    }
    if (phoneDigits.length !== 10) {
      setError("Phone must be exactly 10 digits.");
      return;
    }

    if (capturedImages.length < 3) {
      setError("Please capture exactly 3 face images first.");
      return;
    }

    setIsSubmitting(true);
    try {
      const created = await createResident({
        name: name.trim(),
        flat_number: flatNumber.trim(),
        phone: phoneDigits,
      });

      try {
        await uploadResidentImages(
          created.resident.id,
          capturedImages.map(c => c.dataUrl)
        );
        setMessage(`Resident ${created.resident.name} created successfully! Images saved.`);
      } catch (captureErr) {
        setMessage(`Resident created, but image upload failed: ${captureErr.message}`);
      }

      setName("");
      setPhoneDigits("");
      setFlatNumber("");
      setCapturedImages([]);
      setCaptureStatus("idle");
      setCaptureStats({ total: 0, valid: 0, rejected: 0 });
      setOverallQuality(null);

      if (onUserCreated) onUserCreated(created.resident);
    } catch (err) {
      setError(err.message || "Failed to create resident.");
    } finally {
      setIsSubmitting(false);
    }
  };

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
      } catch (e) {
        continue;
      }
    }

    if (!stream) {
      setError("Unable to access camera. Please allow camera permissions.");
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
      const tracks = videoRef.current.srcObject.getTracks();
      tracks.forEach(t => t.stop());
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
    let totalCount = 0;
    let validCount = 0;
    let rejectedCount = 0;
    const startTime = performance.now();

    const grabFrame = () => {
      const elapsed = performance.now() - startTime;

      if (validCount >= TARGET_FRAMES || elapsed >= MAX_DURATION_MS) {
        if (topFrames.length === 0) {
          setCaptureStatus("failed");
          setCaptureMessage(
            `No valid frames from ${totalCount} captured. Try better lighting and center your face.`
          );
          return;
        }

        topFrames.sort((a, b) => b.score - a.score);
        topFrames = topFrames.slice(0, TOP_K);

        const meanScore = topFrames.reduce((sum, f) => sum + f.score, 0) / topFrames.length;
        const qualityPct = Math.round(meanScore * 100);

        setCapturedImages(topFrames);
        setOverallQuality(qualityPct);
        setCaptureStatus("done");
        setCaptureMessage(`Capture Successful – Quality: ${qualityPct}%`);
        closeCamera();
        return;
      }

      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(video, 0, 0);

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
      setCaptureMessage(
        `Capturing… ${validCount} valid / ${rejectedCount} rejected (${totalCount} total)`
      );

      requestAnimationFrame(grabFrame);
    };

    requestAnimationFrame(grabFrame);
  };

  const retake = () => {
    setCapturedImages([]);
    setCaptureStatus("idle");
    setCaptureStats({ total: 0, valid: 0, rejected: 0 });
    setOverallQuality(null);
    openCamera();
  };

  return (
    <div className="card">
      <h2 className="card-title">Add New Resident</h2>
      <p className="card-description">
        Create a new resident dynamically. Enter the flat number directly.
      </p>

      <form className="vertical-form" onSubmit={handleSubmit}>
        <div className="form-group">
          <label htmlFor="name">Name</label>
          <input
            id="name"
            ref={nameRef}
            type="text"
            placeholder="Enter name"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </div>

        <div className="form-group">
          <label htmlFor="phone">Phone Number</label>
          <div className="phone-input-wrapper">
            <span className="phone-prefix">+91</span>
            <input
              id="phone"
              type="tel"
              className="phone-input-field"
              placeholder="9876543210"
              value={phoneDigits}
              onChange={handlePhoneChange}
              maxLength={10}
            />
          </div>
          {phoneDigits.length > 0 && phoneDigits.length !== 10 && (
            <span className="field-hint field-hint-error">
              Contact Number must be 10 digits
            </span>
          )}
        </div>

        <div className="form-group">
          <label>Flat Number</label>
          <input
            type="text"
            placeholder="e.g. A-101"
            value={flatNumber}
            onChange={(e) => setFlatNumber(e.target.value)}
          />
        </div>

        {/* ─── Face Capture Section ─── */}
        <div className="form-group">
          <label>Face Capture</label>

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
            <div style={{ marginTop: 8, display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button type="button" className="primary-btn" onClick={openCamera}>
                Open Camera
              </button>
              <label className="ghost-btn" style={{ cursor: "pointer", margin: 0 }}>
                Upload Files
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  style={{ display: "none" }}
                  onChange={(e) => {
                    const files = Array.from(e.target.files);
                    if (!files.length) return;
                    const readers = files.slice(0, 5).map(
                      (file) =>
                        new Promise((resolve) => {
                          const reader = new FileReader();
                          reader.onload = (ev) =>
                            resolve({ dataUrl: ev.target.result, score: 1, scores: {} });
                          reader.readAsDataURL(file);
                        })
                    );
                    Promise.all(readers).then((imgs) => {
                      setCapturedImages(imgs);
                      setCaptureStatus("done");
                      setOverallQuality(100);
                      setCaptureMessage(`${imgs.length} image(s) loaded from files`);
                    });
                    e.target.value = "";
                  }}
                />
              </label>
            </div>
          )}

          {capturedImages.length > 0 && (
            <div style={{ marginTop: 4 }}>
              <button type="button" className="ghost-btn" onClick={retake}>
                Retake
              </button>
            </div>
          )}
        </div>

        {error && <div className="error-message">{error}</div>}
        {message && <div className="success-message">{message}</div>}

        <button
          type="submit"
          className="primary-btn"
          disabled={isSubmitting}
        >
          {isSubmitting ? "Creating..." : "Add Member"}
        </button>
      </form>

      {/* ─── Camera Modal ─── */}
      {cameraOpen && (
        <div className="camera-modal">
          <div className="camera-content card" style={{ textAlign: "center" }}>
            <video
              ref={videoRef}
              className="camera-video-circle"
              autoPlay
              playsInline
              muted
            />
            <canvas ref={canvasRef} style={{ display: "none" }} />

            <div className="capture-guidelines">
              <p className="capture-guidelines-title">📋 Capture Guidelines</p>
              <ul>
                <li>Ensure reasonable lighting (moderate is fine)</li>
                <li>Center your face in the frame</li>
                <li>Remove glasses, caps, masks</li>
                <li>Neutral expression, look straight ahead</li>
              </ul>
            </div>

            {captureStatus === "capturing" && (
              <div className="capture-progress-bar">
                <div className="capture-progress-text">📸 {captureMessage}</div>
                <div className="capture-stats-row">
                  <span className="capture-stat capture-stat-valid">
                    ✅ {captureStats.valid} valid
                  </span>
                  <span className="capture-stat capture-stat-rejected">
                    ❌ {captureStats.rejected} rejected
                  </span>
                  <span className="capture-stat">
                    📷 {captureStats.total} total
                  </span>
                </div>
                <div className="capture-progress-track">
                  <div
                    className="capture-progress-fill"
                    style={{
                      width: `${Math.min((captureStats.valid / TARGET_FRAMES) * 100, 100)}%`,
                      transition: "width 0.2s ease"
                    }}
                  />
                </div>
              </div>
            )}

            {captureStatus === "failed" && (
              <div className="capture-error">⚠️ {captureMessage}</div>
            )}

            <div className="camera-actions">
              <button
                className="primary-btn"
                onClick={capture}
                disabled={captureStatus === "capturing"}
              >
                {captureStatus === "capturing" ? "Capturing…" : "Capture"}
              </button>
              <button className="ghost-btn" onClick={closeCamera}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default AddUser;

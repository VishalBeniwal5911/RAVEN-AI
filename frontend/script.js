
"use strict";

// ========================================
// 1. HTML ELEMENTS
// ========================================

const imageInput = document.getElementById("imageInput");
const chooseImageBtn = document.getElementById("chooseImageBtn");
const fileName = document.getElementById("fileName");
const imagePreview = document.getElementById("imagePreview");
const imageContainer = document.getElementById("imageContainer");
const detectionCanvas = document.getElementById("detectionCanvas");

const detectBtn = document.getElementById("detectBtn");
const detectionStatus = document.getElementById("detectionStatus");
const resultsPanel = document.getElementById("detectionResults");
const resultSummary = document.getElementById("resultSummary");
const resultDetails = document.getElementById("resultDetails");
const detectionPlaceholder = document.getElementById("detectionPlaceholder");

const hazardsCount = document.getElementById("hazardsCount");
const trafficViolationsCount = document.getElementById("trafficViolationsCount");
const reportsCount = document.getElementById("reportsCount");
const mappedCount = document.getElementById("mappedCount");

const detectionModeSelect = document.getElementById("detectionMode");

// Camera elements
const startCameraBtn = document.getElementById("startCameraBtn");
const cameraPanel = document.getElementById("cameraPanel");
const cameraPreview = document.getElementById("cameraPreview");
const capturePhotoBtn = document.getElementById("capturePhotoBtn");
const closeCameraBtn = document.getElementById("closeCameraBtn");
const captureCanvas = document.getElementById("captureCanvas");

// GPS elements
const getLocationBtn = document.getElementById("getLocationBtn");
const locationStatus = document.getElementById("locationStatus");
const locationDetails = document.getElementById("locationDetails");

// Image preview modal
const imagePreviewModal = document.getElementById("imagePreviewModal");
const fullPreviewImage = document.getElementById("fullPreviewImage");
const closeImagePreview = document.getElementById("closeImagePreview");

// API endpoints
const API_BASE_URL = window.RAVEN_API_BASE_URL || "http://localhost:8081";

const POTHOLE_API_URL = `${API_BASE_URL}/api/detection/detect`;
const TRAFFIC_API_URL = `${API_BASE_URL}/api/detection/detect/traffic`;
const REPORTS_API_URL = `${API_BASE_URL}/api/reports`;

// Application state
let selectedImageUrl = null;
let latestResult = null;
let cameraStream = null;
let roadMap = null;
let currentLocation = null;

let detectionMode = detectionModeSelect?.value || "pothole";


// ========================================
// 2. IMAGE PREVIEW MODAL
// ========================================

function openImagePreview(imageUrl, imageName) {

    if (!imagePreviewModal || !fullPreviewImage || !imageUrl) {
        console.error("Image preview modal or image URL is unavailable.");
        return;
    }

    fullPreviewImage.src = imageUrl;
    fullPreviewImage.alt = imageName || "Report image";

    imagePreviewModal.hidden = false;

    document.body.style.overflow = "hidden";
}

function closePreview() {

    if (!imagePreviewModal || !fullPreviewImage) return;

    imagePreviewModal.hidden = true;
    fullPreviewImage.src = "";

    document.body.style.overflow = "";
}

if (closeImagePreview) {
    closeImagePreview.addEventListener("click", closePreview);
}

if (imagePreviewModal) {

    imagePreviewModal.addEventListener("click", event => {

        if (event.target === imagePreviewModal) {
            closePreview();
        }

    });
}

document.addEventListener("keydown", event => {

    if (
        event.key === "Escape" &&
        imagePreviewModal &&
        !imagePreviewModal.hidden
    ) {
        closePreview();
    }

});



// ========================================
// 3. DETECTION MODE
// ========================================

function setDetectionStatus(message, type = "info") {
    if (!detectionStatus) return;

    detectionStatus.textContent = message;
    detectionStatus.className = `detection-status status-${type}`;
}

function updateDetectionMode() {
    detectionMode = detectionModeSelect?.value || "pothole";

    detectBtn.textContent = detectionMode === "traffic"
        ? "Detect Traffic Violations"
        : "Detect Potholes";

    latestResult = null;

    clearDetectionCanvas();

    resultsPanel.hidden = true;
    detectionPlaceholder.hidden = false;

    setDetectionStatus(
        detectionMode === "traffic"
            ? "Traffic violation detection mode selected."
            : "Pothole detection mode selected.",
        "info"
    );
}

if (detectionModeSelect) {
    detectionModeSelect.addEventListener("change", updateDetectionMode);
}

updateDetectionMode();


// ========================================
// 4. IMAGE UPLOAD
// ========================================

chooseImageBtn.addEventListener("click", () => {
    imageInput.click();
});

imageInput.addEventListener("change", () => {
    const file = imageInput.files?.[0];

    if (!file) return;

    const allowedTypes = [
        "image/jpeg",
        "image/png",
        "image/webp"
    ];

    if (!allowedTypes.includes(file.type)) {
        setDetectionStatus(
            "Unsupported image format. Select JPG, PNG or WEBP.",
            "error"
        );

        imageInput.value = "";
        return;
    }

    if (file.size > 10 * 1024 * 1024) {
        setDetectionStatus(
            "Image size exceeds 10 MB. Please choose a smaller image.",
            "error"
        );

        imageInput.value = "";
        return;
    }

    if (selectedImageUrl) {
        URL.revokeObjectURL(selectedImageUrl);
    }

    selectedImageUrl = URL.createObjectURL(file);

    imagePreview.onload = () => {
        imageContainer.hidden = false;
        imageContainer.style.display = "block";

        clearDetectionCanvas();
    };

    imagePreview.onerror = () => {
        setDetectionStatus("Unable to preview this image.", "error");
    };

    imagePreview.src = selectedImageUrl;

    imageContainer.hidden = false;
    imageContainer.style.display = "block";

    fileName.textContent = `Selected: ${file.name}`;

    detectBtn.hidden = false;
    detectBtn.disabled = false;

    resultsPanel.hidden = true;
    detectionPlaceholder.hidden = false;

    resultDetails.replaceChildren();

    latestResult = null;

    clearDetectionCanvas();

    setDetectionStatus(
        `Image ready. Click "${detectBtn.textContent}" to start analysis.`,
        "success"
    );
});


// ========================================
// 5. CAMERA
// ========================================

startCameraBtn.addEventListener("click", async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
        setDetectionStatus(
            "Camera requires localhost or HTTPS.",
            "error"
        );
        return;
    }

    startCameraBtn.disabled = true;

    setDetectionStatus("Starting camera...", "loading");

    try {
        cameraStream = await navigator.mediaDevices.getUserMedia({
            video: {
                facingMode: {
                    ideal: "environment"
                }
            },
            audio: false
        });

        cameraPreview.srcObject = cameraStream;

        cameraPanel.hidden = false;

        await cameraPreview.play();

        setDetectionStatus(
            "Camera ready. Capture a road image when you're ready.",
            "success"
        );

    } catch (error) {
        console.error("Camera error:", error);

        stopCamera();

        if (error.name === "NotAllowedError") {
            setDetectionStatus(
                "Camera permission denied. Allow access in browser settings.",
                "error"
            );
        } else if (error.name === "NotFoundError") {
            setDetectionStatus(
                "No camera was found on this device.",
                "error"
            );
        } else {
            setDetectionStatus(
                "Unable to open camera. Check browser permissions.",
                "error"
            );
        }

    } finally {
        startCameraBtn.disabled = false;
    }
});


capturePhotoBtn.addEventListener("click", () => {
    if (
        !cameraStream ||
        cameraPreview.readyState < HTMLMediaElement.HAVE_CURRENT_DATA
    ) {
        setDetectionStatus(
            "Camera is not ready. Please wait and try again.",
            "warning"
        );
        return;
    }

    const width = cameraPreview.videoWidth;
    const height = cameraPreview.videoHeight;

    if (!width || !height) {
        setDetectionStatus(
            "Could not read the camera image.",
            "error"
        );
        return;
    }

    captureCanvas.width = width;
    captureCanvas.height = height;

    captureCanvas.getContext("2d").drawImage(
        cameraPreview,
        0,
        0,
        width,
        height
    );

    capturePhotoBtn.disabled = true;

    captureCanvas.toBlob(blob => {
        capturePhotoBtn.disabled = false;

        if (!blob) {
            setDetectionStatus(
                "Photo capture failed. Please try again.",
                "error"
            );
            return;
        }

        const capturedFile = new File(
            [blob],
            `raven-capture-${Date.now()}.jpg`,
            { type: "image/jpeg" }
        );

        const transfer = new DataTransfer();
        transfer.items.add(capturedFile);

        imageInput.files = transfer.files;

        imageInput.dispatchEvent(
            new Event("change", { bubbles: true })
        );

        stopCamera();

        setDetectionStatus(
            "Photo captured successfully. Ready for AI analysis.",
            "success"
        );

    }, "image/jpeg", 0.92);
});


closeCameraBtn.addEventListener("click", () => {
    stopCamera();

    setDetectionStatus("Camera closed.", "info");
});


function stopCamera() {
    if (cameraStream) {
        cameraStream.getTracks().forEach(track => track.stop());
        cameraStream = null;
    }

    cameraPreview.srcObject = null;
    cameraPanel.hidden = true;
}

window.addEventListener("pagehide", stopCamera);


// ========================================
// 6. AI DETECTION
// ========================================

detectBtn.addEventListener("click", async () => {
    const file = imageInput.files?.[0];

    if (!file) {
        setDetectionStatus(
            "Please upload or capture an image first.",
            "warning"
        );
        return;
    }

    const isTraffic = detectionMode === "traffic";

    const endpoint = isTraffic
        ? TRAFFIC_API_URL
        : POTHOLE_API_URL;

    const formData = new FormData();
    formData.append("file", file);

    detectBtn.disabled = true;

    const originalButtonText = isTraffic
        ? "Detect Traffic Violations"
        : "Detect Potholes";

    detectBtn.textContent = "Analyzing Image...";

    setDetectionStatus(
        "Uploading image to the AI engine. Please wait...",
        "loading"
    );

    resultsPanel.hidden = true;
    resultsPanel.style.display = "";
    detectionPlaceholder.hidden = true;

    clearDetectionCanvas();

    try {
        const response = await fetch(endpoint, {
            method: "POST",
            body: formData
        });

        if (!response.ok) {
            const errorText = await response.text();

            throw new Error(
                `AI service returned HTTP ${response.status}: ${errorText}`
            );
        }

        setDetectionStatus(
            "AI analysis completed. Processing detection results...",
            "loading"
        );

        const result = await response.json();

        if (!Array.isArray(result.detections)) {
            throw new Error(
                "Invalid AI response: detections array is missing."
            );
        }

        result.reportLocation = currentLocation ? {
            latitude: currentLocation.latitude,
            longitude: currentLocation.longitude,
            accuracy: currentLocation.accuracy
        } : null;

        result.reportTimestamp = new Date().toISOString();

        latestResult = result;

        console.log("AI detection response:", result);

        displayResults(result);

        const detectionCount = isTraffic
            ? (result.potential_violation_count ?? 0)
            : (result.detection_count ?? result.detections.length);

        if (detectionCount === 0) {
            setDetectionStatus(
                "Analysis complete. No detections found. No report was saved.",
                "warning"
            );
        } else {
            setDetectionStatus(
                `${detectionCount} ${
                    isTraffic ? "potential violation(s)" : "road hazard(s)"
                } detected. Saving report...`,
                "loading"
            );
        }

        try {
            await saveDetectionReport(
                result,
                file,
                isTraffic ? "TRAFFIC" : "POTHOLE"
            );
        } catch (saveError) {
            console.error("Report saving error:", saveError);

            setDetectionStatus(
                `Detection completed, but saving failed: ${saveError.message}`,
                "warning"
            );
        }

    } catch (error) {
        console.error("Detection error:", error);

        setDetectionStatus(
            `Detection failed: ${error.message}`,
            "error"
        );

        resultsPanel.hidden = true;
        detectionPlaceholder.hidden = false;

    } finally {
        detectBtn.disabled = false;
        detectBtn.textContent = originalButtonText;
    }
});


// ========================================
// 7. DISPLAY DETECTION RESULTS
// ========================================

function displayResults(result) {
    resultsPanel.hidden = false;
    resultsPanel.style.display = "";
    detectionPlaceholder.hidden = true;

    const detections = result.detections || [];
    const isTraffic = detectionMode === "traffic";

    const count = isTraffic
        ? (result.potential_violation_count ?? 0)
        : (result.detection_count ?? detections.length);

    resultSummary.replaceChildren();

    const summaryCard = document.createElement("div");
    summaryCard.className = "detection-summary-card";

    const summaryTitle = document.createElement("h3");
    summaryTitle.textContent = isTraffic
        ? "Traffic Analysis Summary"
        : "Road Hazard Analysis Summary";

    const summaryCount = document.createElement("strong");
    summaryCount.textContent = count;

    const summaryDescription = document.createElement("p");
    summaryDescription.textContent = isTraffic
        ? "Potential traffic violations"
        : "Detected road hazards";

    summaryCard.append(
        summaryTitle,
        summaryCount,
        summaryDescription
    );

    if (isTraffic) {
        const bikeInfo = document.createElement("p");
        bikeInfo.textContent = `Bikes detected: ${result.bike_count ?? 0}`;

        const riderInfo = document.createElement("p");
        riderInfo.textContent = `Riders detected: ${result.rider_count ?? 0}`;

        summaryCard.append(bikeInfo, riderInfo);
    }

    resultSummary.appendChild(summaryCard);

    resultDetails.replaceChildren();

    if (detections.length === 0) {
        const message = document.createElement("p");

        message.className = "no-detections-message";
        message.textContent = "No objects were detected in this image.";

        resultDetails.appendChild(message);
    }

    detections.forEach((detection, index) => {
        const card = document.createElement("div");
        card.className = "result-card detection-item-card";

        const heading = document.createElement("h4");

        heading.textContent =
            `${index + 1}. ${detection.class || "Unknown object"}`;

        const confidenceValue = Math.max(
            0,
            Math.min(100, Number(detection.confidence ?? 0) * 100)
        );

        const confidenceText = document.createElement("p");
        confidenceText.textContent =
            `Confidence: ${confidenceValue.toFixed(2)}%`;

        const confidenceTrack = document.createElement("div");
        confidenceTrack.className = "confidence-track";

        const confidenceFill = document.createElement("div");
        confidenceFill.className = "confidence-fill";
        confidenceFill.style.width = `${confidenceValue}%`;

        confidenceTrack.appendChild(confidenceFill);

        card.append(
            heading,
            confidenceText,
            confidenceTrack
        );

        if (isTraffic) {
            const violation = document.createElement("p");

            const isViolation =
                detection.potential_violation === true ||
                detection.is_violation === true;

            violation.className = isViolation
                ? "violation-warning"
                : "violation-neutral";

            violation.textContent = isViolation
                ? `Potential violation: ${
                    detection.violation_type || detection.class
                }`
                : "No violation flag for this detection.";

            card.appendChild(violation);
        }

        resultDetails.appendChild(card);
    });

    if (isTraffic) {
        const note = document.createElement("p");

        note.className = "detection-disclaimer";

        note.textContent =
            "AI detections are preliminary. Potential traffic violations require human verification.";

        resultDetails.appendChild(note);
    }

    if (
        typeof result.annotated_image === "string" &&
        result.annotated_image.startsWith("data:image/")
    ) {
        imagePreview.onload = () => {
            imageContainer.hidden = false;
            imageContainer.style.display = "block";
            clearDetectionCanvas();
        };

        imagePreview.src = result.annotated_image;

        imageContainer.hidden = false;
        imageContainer.style.display = "block";

    } else {
        drawDetections(result);
    }
}


// ========================================
// 8. DRAW DETECTION BOXES
// ========================================

function drawDetections(result) {
    if (
        !imagePreview.complete ||
        !imagePreview.naturalWidth ||
        !imagePreview.naturalHeight
    ) {
        return;
    }

    const imageWidth = imagePreview.naturalWidth;
    const imageHeight = imagePreview.naturalHeight;

    const displayWidth = imagePreview.clientWidth;
    const displayHeight = imagePreview.clientHeight;

    if (!displayWidth || !displayHeight) return;

    detectionCanvas.width = imageWidth;
    detectionCanvas.height = imageHeight;

    detectionCanvas.style.width = `${displayWidth}px`;
    detectionCanvas.style.height = `${displayHeight}px`;

    const context = detectionCanvas.getContext("2d");

    context.clearRect(0, 0, imageWidth, imageHeight);

    context.lineWidth = Math.max(2, imageWidth / 300);

    const fontSize = Math.max(14, imageWidth / 45);

    context.font = `${fontSize}px Arial`;

    (result.detections || []).forEach(detection => {
        const box = detection.box || detection.bbox;

        let x1, y1, x2, y2;

        if (Array.isArray(box) && box.length === 4) {
            [x1, y1, x2, y2] = box;
        } else if (box && typeof box === "object") {
            ({ x1, y1, x2, y2 } = box);
        } else {
            return;
        }

        [x1, y1, x2, y2] = [x1, y1, x2, y2].map(Number);

        if (![x1, y1, x2, y2].every(Number.isFinite)) return;

        const x = Math.max(0, Math.min(x1, imageWidth));
        const y = Math.max(0, Math.min(y1, imageHeight));

        const right = Math.max(0, Math.min(x2, imageWidth));
        const bottom = Math.max(0, Math.min(y2, imageHeight));

        const width = right - x;
        const height = bottom - y;

        if (width <= 0 || height <= 0) return;

        context.strokeStyle = "#ff2020";
        context.strokeRect(x, y, width, height);

        const confidence = Number(detection.confidence ?? 0) * 100;

        const label =
            `${detection.class || "Object"} ${confidence.toFixed(1)}%`;

        const padding = 6;
        const labelHeight = fontSize + padding * 2;
        const labelWidth =
            context.measureText(label).width + padding * 2;

        const labelY = Math.max(0, y - labelHeight);

        context.fillStyle = "#ff2020";

        context.fillRect(
            x,
            labelY,
            labelWidth,
            labelHeight
        );

        context.fillStyle = "#ffffff";

        context.fillText(
            label,
            x + padding,
            labelY + labelHeight / 2
        );
    });
}


function clearDetectionCanvas() {
    if (!detectionCanvas) return;

    const context = detectionCanvas.getContext("2d");

    context.clearRect(
        0,
        0,
        detectionCanvas.width,
        detectionCanvas.height
    );
}


// ========================================
// 9. GPS LOCATION
// ========================================

if (getLocationBtn) {

    getLocationBtn.addEventListener("click", () => {

        if (!navigator.geolocation) {

            locationStatus.textContent =
                "Geolocation is not supported by this browser.";

            return;
        }

        locationStatus.textContent =
            "Requesting your current location...";

        getLocationBtn.disabled = true;

        navigator.geolocation.getCurrentPosition(

            position => {

                currentLocation = {

                    latitude: position.coords.latitude,
                    longitude: position.coords.longitude,
                    accuracy: position.coords.accuracy,

                    timestamp: new Date(
                        position.timestamp
                    ).toISOString()
                };

                locationStatus.textContent =
                    "Location captured successfully.";

                locationDetails.replaceChildren();

                const coordinates = document.createElement("p");

                coordinates.textContent =
                    `Latitude: ${currentLocation.latitude.toFixed(6)}, ` +
                    `Longitude: ${currentLocation.longitude.toFixed(6)}`;

                const accuracy = document.createElement("p");

                accuracy.textContent =
                    `Accuracy: approximately ${
                        Math.round(currentLocation.accuracy)
                    } metres`;

                locationDetails.append(
                    coordinates,
                    accuracy
                );

                if (roadMap) {

                    const coords = [
                        currentLocation.latitude,
                        currentLocation.longitude
                    ];

                    roadMap.setView(coords, 16);

                    L.marker(coords)
                        .addTo(roadMap)
                        .bindPopup("Your current location")
                        .openPopup();
                }

                getLocationBtn.disabled = false;
            },

            error => {

                console.error("Location error:", error);

                const messages = {

                    1: "Location permission denied. Allow access in browser settings.",
                    2: "Your location is currently unavailable.",
                    3: "Location request timed out. Try again."
                };

                locationStatus.textContent =
                    messages[error.code] ||
                    "Unable to retrieve your location.";

                getLocationBtn.disabled = false;
            },

            {
                enableHighAccuracy: true,
                timeout: 15000,
                maximumAge: 0
            }
        );
    });
}


// ========================================
// 10. MAP INITIALIZATION AND FILTERS
// ========================================

const roadMapElement = document.getElementById("roadMap");

const reportMarkers = [];

let activeMapFilter = "all";

const mapFilterButtons = document.querySelectorAll(".map-filter");

function applyMapFilter() {

    if (!roadMap) return;

    reportMarkers.forEach(marker => {

        const markerType = marker.reportType;

        const shouldDisplay =
            activeMapFilter === "all" ||
            activeMapFilter === markerType;

        if (shouldDisplay) {

            if (!roadMap.hasLayer(marker)) {
                marker.addTo(roadMap);
            }

        } else {

            if (roadMap.hasLayer(marker)) {
                roadMap.removeLayer(marker);
            }
        }
    });

    mapFilterButtons.forEach(button => {

        button.classList.toggle(
            "active",
            button.dataset.filter === activeMapFilter
        );
    });
}

mapFilterButtons.forEach(button => {

    button.addEventListener("click", () => {

        activeMapFilter = button.dataset.filter;

        applyMapFilter();
    });
});

if (roadMapElement && typeof L !== "undefined") {

    roadMap = L.map("roadMap").setView(
        [28.6692, 77.4538],
        12
    );

    L.tileLayer(
        "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
        {
            attribution:
                '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',

            maxZoom: 19
        }
    ).addTo(roadMap);

    loadReportMarkers();

    setTimeout(() => {
        roadMap.invalidateSize();
    }, 200);
}


// ========================================
// 11. LOAD REPORT MARKERS
// ========================================

async function loadReportMarkers() {

    if (!roadMap) return;

    try {

        const response = await fetch(REPORTS_API_URL);

        if (!response.ok) {
            throw new Error(`HTTP ${response.status}`);
        }

        const reports = await response.json();

        reportMarkers.forEach(marker => {
            roadMap.removeLayer(marker);
        });

        reportMarkers.length = 0;

        const validReports = reports.filter(report =>

            report.latitude !== null &&
            report.longitude !== null &&

            Number.isFinite(Number(report.latitude)) &&
            Number.isFinite(Number(report.longitude)) &&

            Number(report.latitude) >= -90 &&
            Number(report.latitude) <= 90 &&

            Number(report.longitude) >= -180 &&
            Number(report.longitude) <= 180
        );

        validReports.forEach(report => {

            const isTraffic =
                (report.reportType || "").toUpperCase() === "TRAFFIC";

            const markerColor = isTraffic
                ? "#dc2626"
                : "#f59e0b";

            const marker = L.circleMarker(
                [
                    Number(report.latitude),
                    Number(report.longitude)
                ],
                {
                    radius: 9,
                    color: markerColor,
                    fillColor: markerColor,
                    fillOpacity: 0.85,
                    weight: 2
                }
            );

            marker.reportType = isTraffic
                ? "TRAFFIC"
                : "POTHOLE";

            let popupContent = "";

            if (isTraffic) {

                popupContent = `
                    <div style="min-width:180px">

                        <h3 style="color:#dc2626">
                            Traffic Violation Report
                        </h3>

                        <p>
                            <b>Violations:</b>
                            ${escapeMapText(
                                (report.violations || []).join(", ") || "None"
                            )}
                        </p>

                        <p>
                            <b>Potential Violations:</b>
                            ${Number(report.potentialViolationCount) || 0}
                        </p>

                        <p>
                            <b>Bikes:</b>
                            ${Number(report.bikeCount) || 0}
                        </p>

                        <p>
                            <b>Riders:</b>
                            ${Number(report.riderCount) || 0}
                        </p>
                `;

            } else {

                popupContent = `
                    <div style="min-width:180px">

                        <h3 style="color:#d97706">
                            Road Hazard Report
                        </h3>

                        <p>
                            <b>Potholes:</b>
                            ${Number(report.potholeCount) || 0}
                        </p>
                `;
            }

            const safeImageUrl = report.imageUrl &&
                /^https?:\/\//i.test(report.imageUrl)
                    ? report.imageUrl
                    : null;

            const imagePreviewHtml = safeImageUrl

                ? `
                    <div style="margin:12px 0;text-align:center;">

                        <img
                            src="${escapeMapText(safeImageUrl)}"
                            alt="${escapeMapText(report.imageName || "Report image")}"
                            style="
                                display:block;
                                width:100%;
                                max-width:280px;
                                max-height:120px;
                                object-fit:contain;
                                margin:0 auto 10px;
                                border-radius:8px;
                                background:#f3f4f6;
                            "
                            onerror="this.style.display='none';"
                        >

                        <a
                            href="${escapeMapText(safeImageUrl)}"
                            target="_blank"
                            rel="noopener noreferrer"
                            style="
                                display:inline-block;
                                padding:8px 14px;
                                background:#2563eb;
                                color:white;
                                text-decoration:none;
                                border-radius:6px;
                                font-size:13px;
                                font-weight:600;
                            "
                        >
                            View Full Image
                        </a>

                    </div>
                `

                : `
                    <p style="color:#777;font-size:12px;">
                        Image preview is unavailable for this report.
                    </p>
                `;

            popupContent += `

                    ${imagePreviewHtml}

                    <p>
                        <b>Image:</b>
                        ${escapeMapText(report.imageName || "Unknown")}
                    </p>

                    <p>
                        <b>Reported:</b>
                        ${
                            report.reportedAt
                                ? new Date(report.reportedAt).toLocaleString()
                                : "Unknown"
                        }
                    </p>

                    <p>
                        <b>GPS:</b>
                        ${Number(report.latitude).toFixed(6)},
                        ${Number(report.longitude).toFixed(6)}
                    </p>

                </div>
            `;

            marker.bindPopup(popupContent, {

                minWidth: 320,
                maxWidth: 440,
                maxHeight: 320,
                autoPan: true,
                autoPanPadding: [25, 25],
                keepInView: true,
                closeButton: true
            });

            reportMarkers.push(marker);
        });

        applyMapFilter();

        if (validReports.length > 0) {

            const bounds = L.latLngBounds(
                validReports.map(report => [
                    Number(report.latitude),
                    Number(report.longitude)
                ])
            );

            roadMap.fitBounds(
                bounds,
                {
                    padding: [40, 40],
                    maxZoom: 15
                }
            );
        }

        if (mappedCount) {
            mappedCount.textContent = validReports.length;
        }

        console.log(
            "Map markers loaded:",
            validReports.length
        );

    } catch (error) {

        console.error(
            "Could not load map reports:",
            error
        );
    }
}


// ========================================
// 12. HTML ESCAPING
// ========================================

function escapeMapText(value) {

    return String(value).replace(/[&<>"']/g, character => ({

        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"

    })[character]);
}


// ========================================
// 13. SAVED REPORTS
// ========================================

const refreshReportsBtn =
    document.getElementById("refreshReportsBtn");

const savedReportsStatus =
    document.getElementById("savedReportsStatus");

const savedReportsList =
    document.getElementById("savedReportsList");

// Display limit
const REPORTS_LIMIT = 5;

let showAllReports = false;

let allSavedReports = [];


// Create See More button dynamically

const seeMoreBtn = document.createElement("button");

seeMoreBtn.id = "seeMoreReportsBtn";

seeMoreBtn.className = "btn";

seeMoreBtn.style.marginTop = "15px";

seeMoreBtn.hidden = true;

if (savedReportsList) {
    savedReportsList.insertAdjacentElement("afterend", seeMoreBtn);
}


// ========================================
// LOAD SAVED REPORTS
// ========================================

async function loadSavedReports() {

    if (!savedReportsStatus || !savedReportsList) return;

    savedReportsStatus.textContent = "Loading saved reports...";

    savedReportsList.replaceChildren();

    try {

        const response = await fetch(REPORTS_API_URL);

        if (!response.ok) {
            throw new Error(`HTTP ${response.status}`);
        }

        const reports = await response.json();

        if (!Array.isArray(reports)) {
            throw new Error("Reports API did not return an array.");
        }

        allSavedReports = reports;

        const potholeReports = reports.filter(report =>
            (report.reportType || "POTHOLE").toUpperCase() === "POTHOLE"
        );

        const trafficReports = reports.filter(report =>
            (report.reportType || "").toUpperCase() === "TRAFFIC"
        );

        // Dashboard statistics

        const totalPotholes = potholeReports.reduce(
            (sum, report) =>
                sum + (Number(report.potholeCount) || 0),
            0
        );

        const totalViolations = trafficReports.reduce(
            (sum, report) =>
                sum + (Number(report.potentialViolationCount) || 0),
            0
        );

        const mappedReports = reports.filter(report =>

            report.latitude !== null &&
            report.longitude !== null &&

            Number.isFinite(Number(report.latitude)) &&
            Number.isFinite(Number(report.longitude))

        ).length;

        if (hazardsCount) {
            hazardsCount.textContent = totalPotholes;
        }

        if (trafficViolationsCount) {
            trafficViolationsCount.textContent = totalViolations;
        }

        if (reportsCount) {
            reportsCount.textContent = reports.length;
        }

        if (mappedCount) {
            mappedCount.textContent = mappedReports;
        }

        savedReportsStatus.textContent =
            `${reports.length} saved report(s): ` +
            `${potholeReports.length} pothole report(s), ` +
            `${trafficReports.length} traffic report(s).`;

        // Newest reports first

        allSavedReports.sort((a, b) =>
            new Date(b.reportedAt || 0) -
            new Date(a.reportedAt || 0)
        );

        renderSavedReports();

    } catch (error) {

        console.error("Could not load saved reports:", error);

        savedReportsStatus.textContent =
            "Unable to load reports. Check Spring Boot and MongoDB.";

        seeMoreBtn.hidden = true;
    }
}


// ========================================
// RENDER SAVED REPORTS
// ========================================

function renderSavedReports() {

    savedReportsList.replaceChildren();

    if (allSavedReports.length === 0) {

        const message = document.createElement("p");

        message.className = "empty-reports-message";

        message.textContent = "No saved reports yet.";

        savedReportsList.appendChild(message);

        seeMoreBtn.hidden = true;

        return;
    }

    const visibleReports = showAllReports
        ? allSavedReports
        : allSavedReports.slice(0, REPORTS_LIMIT);

    visibleReports.forEach(report => {

        const card = document.createElement("div");

        card.className = "result-card saved-report-card";

        card.style.marginBottom = "15px";

        const isTraffic =
            (report.reportType || "POTHOLE").toUpperCase() === "TRAFFIC";

        // Report type

        const type = document.createElement("p");

        type.textContent =
            `Report Type: ${isTraffic ? "TRAFFIC" : "POTHOLE"}`;

        // Heading

        const heading = document.createElement("h4");

        heading.textContent = isTraffic
            ? `${Number(report.potentialViolationCount) || 0} traffic violation(s) detected`
            : `${Number(report.potholeCount) || 0} pothole(s) detected`;

        // Image name

        const imageName = document.createElement("p");

        imageName.textContent =
            `Image: ${report.imageName || "Unknown"}`;

        // Timestamp

        const timestamp = document.createElement("p");

        timestamp.textContent =
            `Reported: ${
                report.reportedAt
                    ? new Date(report.reportedAt).toLocaleString()
                    : "Unknown"
            }`;

        card.append(type, heading, imageName, timestamp);

        // Report thumbnail

        if (report.imageUrl) {

            const thumbnail = document.createElement("img");

            thumbnail.src = report.imageUrl;

            thumbnail.alt = report.imageName || "Report image";

            thumbnail.style.width = "180px";

            thumbnail.style.maxHeight = "120px";

            thumbnail.style.objectFit = "contain";

            thumbnail.style.borderRadius = "8px";

            thumbnail.style.margin = "8px 0";

            thumbnail.classList.add("saved-report-thumbnail");

            thumbnail.title = "Click to view full image";

            thumbnail.addEventListener("click", () => {

                openImagePreview(
                    report.imageUrl,
                    report.imageName
                );

            });

            thumbnail.onerror = () => thumbnail.remove();

            card.appendChild(thumbnail);
        }

        // Traffic details

        if (isTraffic) {

            const trafficDetails = document.createElement("p");

            trafficDetails.textContent =
                `Bikes: ${Number(report.bikeCount) || 0} | ` +
                `Riders: ${Number(report.riderCount) || 0}`;

            const violations = document.createElement("p");

            violations.textContent =
                `Violations: ${
                    (report.violations || []).join(", ") || "None"
                }`;

            card.append(trafficDetails, violations);

        } else {

            const potholeDetails = document.createElement("p");

            potholeDetails.textContent =
                `Potholes detected: ${Number(report.potholeCount) || 0}`;

            card.appendChild(potholeDetails);
        }

        // GPS details

        if (

            report.latitude !== null &&
            report.longitude !== null &&

            Number.isFinite(Number(report.latitude)) &&
            Number.isFinite(Number(report.longitude))

        ) {

            const location = document.createElement("p");

            location.textContent =
                `Location: ${Number(report.latitude).toFixed(6)}, ` +
                `${Number(report.longitude).toFixed(6)}`;

            card.appendChild(location);

        } else {

            const noLocation = document.createElement("p");

            noLocation.textContent =
                "GPS location was not recorded.";

            card.appendChild(noLocation);
        }

        // Report ID

        const reportId = document.createElement("p");

        reportId.textContent =
            `Report ID: ${report.id || report._id || "N/A"}`;

        card.appendChild(reportId);


        // ========================================
        // DELETE BUTTON
        // ========================================

        const deleteBtn = document.createElement("button");

        deleteBtn.type = "button";

        deleteBtn.className = "btn delete-report-btn";

        deleteBtn.textContent = "Delete Report";

        deleteBtn.style.background = "#dc2626";

        deleteBtn.style.color = "#ffffff";

        deleteBtn.style.marginTop = "10px";

        const id = report.id || report._id;

        deleteBtn.disabled = !id;

        deleteBtn.addEventListener("click", async () => {

            if (!id) return;

            await deleteSavedReport(id, deleteBtn);

        });

        card.appendChild(deleteBtn);

        savedReportsList.appendChild(card);
    });


    // ========================================
    // SEE MORE / SEE LESS BUTTON
    // ========================================

    if (allSavedReports.length > REPORTS_LIMIT) {

        seeMoreBtn.hidden = false;

        seeMoreBtn.textContent = showAllReports
            ? "See Less"
            : `See More (${allSavedReports.length - REPORTS_LIMIT} more)`;

    } else {

        seeMoreBtn.hidden = true;
    }
}


// ========================================
// SEE MORE / SEE LESS
// ========================================

seeMoreBtn.addEventListener("click", () => {

    showAllReports = !showAllReports;

    renderSavedReports();

});


// ========================================
// DELETE SAVED REPORT
// ========================================

async function deleteSavedReport(reportId, deleteBtn) {

    const confirmed = confirm(
        "Are you sure you want to permanently delete this report?"
    );

    if (!confirmed) return;

    deleteBtn.disabled = true;

    deleteBtn.textContent = "Deleting...";

    try {

        const response = await fetch(
            `${REPORTS_API_URL}/${encodeURIComponent(reportId)}`,
            {
                method: "DELETE"
            }
        );

        if (!response.ok) {

            const errorText = await response.text();

            throw new Error(
                `Delete failed (HTTP ${response.status}): ${errorText}`
            );
        }

        savedReportsStatus.textContent =
            "Report deleted successfully.";

        // Refresh reports and dashboard

        await loadSavedReports();

        // Refresh map markers

        await loadReportMarkers();

    } catch (error) {

        console.error("Delete report error:", error);

        alert(
            "Could not delete report. Please check the backend connection."
        );

        deleteBtn.disabled = false;

        deleteBtn.textContent = "Delete Report";
    }
}


// ========================================
// REFRESH REPORTS
// ========================================

if (refreshReportsBtn) {

    refreshReportsBtn.addEventListener("click", async () => {

        refreshReportsBtn.disabled = true;

        refreshReportsBtn.textContent = "Refreshing...";

        try {

            await loadSavedReports();

            await loadReportMarkers();

        } finally {

            refreshReportsBtn.disabled = false;

            refreshReportsBtn.textContent = "Refresh Reports";
        }
    });
}


// Initial loading

loadSavedReports();


// ========================================
// 14. WINDOW RESIZE
// ========================================

window.addEventListener("resize", () => {

    if (
        latestResult &&
        !latestResult.annotated_image &&
        imagePreview.complete
    ) {

        drawDetections(latestResult);
    }

    if (roadMap) {
        roadMap.invalidateSize();
    }
});


// ========================================
// 15. IMAGE UPLOAD TO SPRING BOOT
// ========================================

function dataUrlToFile(dataUrl, fileName) {

    const parts = dataUrl.split(",");

    const mimeMatch =
        parts[0].match(/data:(.*?);base64/);

    if (!mimeMatch || !parts[1]) {

        throw new Error(
            "The annotated image format is invalid."
        );
    }

    const mimeType = mimeMatch[1];

    const binaryString = atob(parts[1]);

    const bytes = new Uint8Array(binaryString.length);

    for (let i = 0; i < binaryString.length; i++) {

        bytes[i] = binaryString.charCodeAt(i);
    }

    return new File(
        [bytes],
        fileName,
        {
            type: mimeType
        }
    );
}


// ========================================
// UPLOAD IMAGE TO SPRING BOOT
// ========================================

async function uploadReportImage(file) {

    const formData = new FormData();

    formData.append("file", file);

    const response = await fetch(
        `${REPORTS_API_URL}/upload-image`,
        {
            method: "POST",
            body: formData
        }
    );

    if (!response.ok) {

        const errorText = await response.text();

        throw new Error(
            `Image upload failed (HTTP ${response.status}): ${errorText}`
        );
    }

    const uploadResult = await response.json();

    if (!uploadResult.imageUrl) {

        throw new Error(
            "Image upload response did not contain imageUrl."
        );
    }

    return uploadResult.imageUrl;
}


// ========================================
// 16. SAVE POTHOLE AND TRAFFIC REPORTS
// ========================================

async function saveDetectionReport(result, file, reportType) {

    const isTraffic = reportType === "TRAFFIC";

    const detections = result.detections ?? [];

    // Check whether any detection exists

    const hasDetection = isTraffic

        ? detections.length > 0 ||
          (result.potential_violation_count ?? 0) > 0

        : detections.length > 0 ||
          (result.detection_count ?? 0) > 0;

    if (!hasDetection) {

        detectionStatus.textContent =
            "No detections found. Report was not saved.";

        return;
    }


    // Use annotated image when available

    let imageToUpload = file;

    if (
        typeof result.annotated_image === "string" &&
        result.annotated_image.startsWith("data:image/")
    ) {

        const extension = result.annotated_image.match(
            /^data:image\/(jpeg|jpg|png|webp);/
        )?.[1] || "jpg";

        imageToUpload = dataUrlToFile(

            result.annotated_image,

            `${isTraffic ? "traffic" : "pothole"}-annotated-${Date.now()}.${extension}`
        );
    }


    // Upload image

    detectionStatus.textContent =
        "Uploading report image...";

    const imageUrl = await uploadReportImage(imageToUpload);


    // Prepare report

    const report = {

        reportType: reportType,

        imageName: imageToUpload.name,

        imageUrl: imageUrl,

        potholeCount: isTraffic
            ? 0
            : (result.detection_count ?? detections.length),

        bikeCount: isTraffic
            ? (result.bike_count ?? 0)
            : 0,

        riderCount: isTraffic
            ? (result.rider_count ?? 0)
            : 0,

        potentialViolationCount: isTraffic
            ? (result.potential_violation_count ?? 0)
            : 0,

        violations: isTraffic
            ? (result.violations ?? [])
            : [],

        detections: detections.map(detection => ({

            className: detection.class,

            confidence: detection.confidence,

            bbox: detection.bbox ?? detection.box ?? null

        })),

        latitude: currentLocation?.latitude ?? null,

        longitude: currentLocation?.longitude ?? null,

        locationAccuracy: currentLocation?.accuracy ?? null
    };


    console.log(
        `Saving ${reportType} report:`,
        report
    );


    // Save report in MongoDB

    const response = await fetch(
        REPORTS_API_URL,
        {
            method: "POST",

            headers: {
                "Content-Type": "application/json"
            },

            body: JSON.stringify(report)
        }
    );

    if (!response.ok) {

        const error = await response.text();

        throw new Error(
            `Report saving failed (HTTP ${response.status}): ${error}`
        );
    }

    const savedReport = await response.json();

    console.log(
        "Report saved successfully:",
        savedReport
    );


    // Refresh dashboard and map

    await loadSavedReports();

    await loadReportMarkers();


    detectionStatus.textContent =
        `${isTraffic ? "Traffic" : "Pothole"} report and annotated image saved successfully.`;
}

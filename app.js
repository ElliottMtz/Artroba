const CHANNELS = [
  { key: "c", short: "C", name: "Cian", angleId: "angleC", statId: "statC" },
  { key: "m", short: "M", name: "Magenta", angleId: "angleM", statId: "statM" },
  { key: "y", short: "Y", name: "Amarillo", angleId: "angleY", statId: "statY" },
  { key: "k", short: "K", name: "Negro", angleId: "angleK", statId: "statK" },
];

const DEFAULTS = {
  mode: "halftone",
  film: "positive",
  transparentBg: true,
  registrationMarks: true,
  maxSize: 1800,
  dpi: 300,
  lpi: 55,
  blackGeneration: 90,
  undercolor: 85,
  totalInk: 300,
  dotGain: 12,
  contrast: 100,
  brightness: 0,
  minDot: 3,
  maxDot: 96,
  angleC: 15,
  angleM: 75,
  angleY: 0,
  angleK: 45,
};

const $ = (id) => document.getElementById(id);
const clamp = (value, min = 0, max = 1) => Math.min(max, Math.max(min, value));
const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve));

const els = {
  fileInput: $("fileInput"),
  dropZone: $("dropZone"),
  previewCanvas: $("previewCanvas"),
  emptyState: $("emptyState"),
  previewStage: $("previewStage"),
  downloadActive: $("downloadActive"),
  downloadAll: $("downloadAll"),
  resetButton: $("resetButton"),
  fileName: $("fileName"),
  imageSize: $("imageSize"),
  screenInfo: $("screenInfo"),
  processStatus: $("processStatus"),
  tabs: [...document.querySelectorAll(".tab")],
};

const controlIds = [
  "maxSize",
  "dpi",
  "lpi",
  "blackGeneration",
  "undercolor",
  "totalInk",
  "dotGain",
  "contrast",
  "brightness",
  "minDot",
  "maxDot",
  "angleC",
  "angleM",
  "angleY",
  "angleK",
  "transparentBg",
  "registrationMarks",
];

const state = {
  image: null,
  originalName: "",
  safeName: "imagen",
  sourceCanvas: document.createElement("canvas"),
  channels: null,
  plates: {},
  compositeCanvas: null,
  activeView: "composite",
  runId: 0,
  debounceId: 0,
  lastSettings: { ...DEFAULTS },
};

function init() {
  applyDefaults();
  bindEvents();
  updateLabels(getSettings());
}

function bindEvents() {
  els.fileInput.addEventListener("change", (event) => {
    const file = event.target.files?.[0];
    if (file) loadFile(file);
  });

  ["dragenter", "dragover"].forEach((eventName) => {
    els.dropZone.addEventListener(eventName, (event) => {
      event.preventDefault();
      els.dropZone.classList.add("is-dragging");
    });
  });

  ["dragleave", "drop"].forEach((eventName) => {
    els.dropZone.addEventListener(eventName, (event) => {
      event.preventDefault();
      els.dropZone.classList.remove("is-dragging");
    });
  });

  els.dropZone.addEventListener("drop", (event) => {
    const file = event.dataTransfer?.files?.[0];
    if (file) loadFile(file);
  });

  for (const id of controlIds) {
    const input = $(id);
    const eventName = input.type === "range" ? "input" : "change";
    input.addEventListener(eventName, () => {
      const settings = getSettings();
      updateLabels(settings);
      queueProcess();
    });
  }

  document.querySelectorAll('input[name="mode"], input[name="film"]').forEach((input) => {
    input.addEventListener("change", () => {
      const settings = getSettings();
      updateLabels(settings);
      queueProcess();
    });
  });

  els.tabs.forEach((tab) => {
    tab.addEventListener("click", () => {
      setActiveView(tab.dataset.view);
    });
  });

  els.downloadActive.addEventListener("click", downloadActiveView);
  els.downloadAll.addEventListener("click", downloadAllSeparations);
  els.resetButton.addEventListener("click", () => {
    applyDefaults();
    updateLabels(getSettings());
    queueProcess(true);
  });
}

function applyDefaults() {
  for (const [key, value] of Object.entries(DEFAULTS)) {
    const input = $(key);
    if (input) {
      if (input.type === "checkbox") input.checked = Boolean(value);
      else input.value = value;
    }
  }

  document.querySelector(`input[name="mode"][value="${DEFAULTS.mode}"]`).checked = true;
  document.querySelector(`input[name="film"][value="${DEFAULTS.film}"]`).checked = true;
}

function getSettings() {
  const numeric = (id) => Number($(id).value);
  return {
    mode: document.querySelector('input[name="mode"]:checked').value,
    film: document.querySelector('input[name="film"]:checked').value,
    transparentBg: $("transparentBg").checked,
    registrationMarks: $("registrationMarks").checked,
    maxSize: numeric("maxSize"),
    dpi: numeric("dpi"),
    lpi: numeric("lpi"),
    blackGeneration: numeric("blackGeneration"),
    undercolor: numeric("undercolor"),
    totalInk: numeric("totalInk"),
    dotGain: numeric("dotGain"),
    contrast: numeric("contrast"),
    brightness: numeric("brightness"),
    minDot: numeric("minDot"),
    maxDot: numeric("maxDot"),
    angleC: clamp(numeric("angleC"), 0, 180),
    angleM: clamp(numeric("angleM"), 0, 180),
    angleY: clamp(numeric("angleY"), 0, 180),
    angleK: clamp(numeric("angleK"), 0, 180),
  };
}

function updateLabels(settings) {
  const percentIds = [
    "blackGeneration",
    "undercolor",
    "totalInk",
    "dotGain",
    "contrast",
    "minDot",
    "maxDot",
  ];

  $("maxSizeValue").textContent = `${settings.maxSize} px`;
  $("dpiValue").textContent = String(settings.dpi);
  $("lpiValue").textContent = String(settings.lpi);
  $("brightnessValue").textContent = String(settings.brightness);

  for (const id of percentIds) {
    $(`${id}Value`).textContent = `${settings[id]}%`;
  }

  const cell = settings.mode === "halftone" ? `${formatNumber(settings.dpi / settings.lpi)} px/punto` : "gris";
  els.screenInfo.textContent = `${settings.lpi} LPI · ${cell}`;
}

async function loadFile(file) {
  setStatus("Cargando...");
  try {
    state.image = await readImage(file);
    state.originalName = file.name || "imagen";
    state.safeName = sanitizeFileName(state.originalName);
    els.fileName.textContent = state.originalName;
    await processImage();
  } catch (error) {
    console.error(error);
    setStatus("Error al cargar");
    window.alert("No pude leer esa imagen. Prueba con PNG, JPG o WEBP.");
  }
}

async function readImage(file) {
  if ("createImageBitmap" in window) {
    try {
      return await createImageBitmap(file, { imageOrientation: "from-image" });
    } catch (error) {
      console.warn("createImageBitmap fallo, usando elemento img.", error);
    }
  }

  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = "async";
    img.src = url;
    await img.decode();
    return img;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function queueProcess(immediate = false) {
  window.clearTimeout(state.debounceId);
  if (!state.image) return;
  setStatus("Ajustando...");
  state.debounceId = window.setTimeout(processImage, immediate ? 0 : 180);
}

async function processImage() {
  if (!state.image) return;

  const runId = ++state.runId;
  const settings = getSettings();
  state.lastSettings = settings;

  setStatus("Separando...");
  await nextFrame();

  const { width, height } = drawSource(settings);
  if (runId !== state.runId) return;

  const result = buildChannels(state.sourceCanvas, settings);
  state.channels = result.channels;
  state.compositeCanvas = createCompositeCanvas(result.channels, width, height);

  updateStats(result.stats);
  els.imageSize.textContent = `${width} × ${height}px`;

  state.plates = {};
  for (const channel of CHANNELS) {
    if (runId !== state.runId) return;
    setStatus(`Placa ${channel.short}...`);
    await nextFrame();
    state.plates[channel.key] = createPlateCanvas(
      result.channels[channel.key],
      width,
      height,
      channel,
      settings
    );
  }

  if (runId !== state.runId) return;
  renderPreview();
  els.downloadActive.disabled = false;
  els.downloadAll.disabled = false;
  setStatus("Listo");
}

function drawSource(settings) {
  const source = state.sourceCanvas;
  const ctx = source.getContext("2d", { willReadFrequently: true });
  const imageWidth = state.image.naturalWidth || state.image.width;
  const imageHeight = state.image.naturalHeight || state.image.height;
  const scale = Math.min(1, settings.maxSize / Math.max(imageWidth, imageHeight));
  const width = Math.max(1, Math.round(imageWidth * scale));
  const height = Math.max(1, Math.round(imageHeight * scale));

  source.width = width;
  source.height = height;
  ctx.clearRect(0, 0, width, height);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(state.image, 0, 0, width, height);
  return { width, height };
}

function buildChannels(sourceCanvas, settings) {
  const { width, height } = sourceCanvas;
  const ctx = sourceCanvas.getContext("2d", { willReadFrequently: true });
  const data = ctx.getImageData(0, 0, width, height).data;
  const length = width * height;
  const channels = {
    c: new Float32Array(length),
    m: new Float32Array(length),
    y: new Float32Array(length),
    k: new Float32Array(length),
  };

  const stats = { c: 0, m: 0, y: 0, k: 0 };
  const blackGeneration = settings.blackGeneration / 100;
  const undercolor = settings.undercolor / 100;
  const totalInkLimit = settings.totalInk / 100;
  const contrast = settings.contrast / 100;
  const brightness = settings.brightness / 100;

  for (let pixel = 0, offset = 0; pixel < length; pixel += 1, offset += 4) {
    const alpha = data[offset + 3] / 255;
    let r = (data[offset] / 255) * alpha + (1 - alpha);
    let g = (data[offset + 1] / 255) * alpha + (1 - alpha);
    let b = (data[offset + 2] / 255) * alpha + (1 - alpha);

    r = adjustTone(r, contrast, brightness);
    g = adjustTone(g, contrast, brightness);
    b = adjustTone(b, contrast, brightness);

    const cyanPrime = 1 - r;
    const magentaPrime = 1 - g;
    const yellowPrime = 1 - b;
    let k = Math.min(cyanPrime, magentaPrime, yellowPrime) * blackGeneration;
    const removal = k * undercolor;
    let c = clamp(cyanPrime - removal);
    let m = clamp(magentaPrime - removal);
    let y = clamp(yellowPrime - removal);

    const total = c + m + y + k;
    if (total > totalInkLimit) {
      const factor = totalInkLimit / total;
      c *= factor;
      m *= factor;
      y *= factor;
      k *= factor;
    }

    c = applyPrintCurve(c, settings);
    m = applyPrintCurve(m, settings);
    y = applyPrintCurve(y, settings);
    k = applyPrintCurve(k, settings);

    channels.c[pixel] = c;
    channels.m[pixel] = m;
    channels.y[pixel] = y;
    channels.k[pixel] = k;

    stats.c += c;
    stats.m += m;
    stats.y += y;
    stats.k += k;
  }

  stats.c /= length;
  stats.m /= length;
  stats.y /= length;
  stats.k /= length;
  return { channels, stats };
}

function adjustTone(value, contrast, brightness) {
  return clamp((value - 0.5) * contrast + 0.5 + brightness);
}

function applyPrintCurve(value, settings) {
  let curved = clamp(value);
  const dotGain = settings.dotGain / 100;
  if (dotGain > 0) {
    curved = clamp(curved - dotGain * Math.sin(Math.PI * curved));
  }

  const minDot = settings.minDot / 100;
  const maxDot = settings.maxDot / 100;
  if (curved <= minDot) return 0;
  if (curved >= maxDot) return 1;
  return curved;
}

function createCompositeCanvas(channels, width, height) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  const image = ctx.createImageData(width, height);
  const data = image.data;

  for (let pixel = 0, offset = 0; pixel < channels.c.length; pixel += 1, offset += 4) {
    const c = channels.c[pixel];
    const m = channels.m[pixel];
    const y = channels.y[pixel];
    const k = channels.k[pixel];
    data[offset] = Math.round(255 * (1 - c) * (1 - k));
    data[offset + 1] = Math.round(255 * (1 - m) * (1 - k));
    data[offset + 2] = Math.round(255 * (1 - y) * (1 - k));
    data[offset + 3] = 255;
  }

  ctx.putImageData(image, 0, 0);
  return canvas;
}

function createPlateCanvas(values, width, height, channel, settings) {
  const margin = settings.registrationMarks ? 72 : 0;
  const labelHeight = settings.registrationMarks ? 30 : 0;
  const canvas = document.createElement("canvas");
  canvas.width = width + margin * 2;
  canvas.height = height + margin * 2 + labelHeight;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });

  if (!settings.transparentBg) {
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  } else {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  }

  ctx.save();
  ctx.translate(margin, margin);
  ctx.beginPath();
  ctx.rect(0, 0, width, height);
  ctx.clip();

  if (settings.mode === "continuous") {
    const grayCanvas = createContinuousPlate(values, width, height, settings);
    ctx.drawImage(grayCanvas, 0, 0);
  } else {
    const angle = settings[channel.angleId];
    drawHalftone(ctx, values, width, height, settings, angle);
  }

  ctx.restore();

  if (settings.registrationMarks) {
    drawRegistrationMarks(ctx, width, height, margin, labelHeight, channel, settings);
  }

  return canvas;
}

function createContinuousPlate(values, width, height, settings) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  const image = ctx.createImageData(width, height);
  const data = image.data;

  for (let pixel = 0, offset = 0; pixel < values.length; pixel += 1, offset += 4) {
    const coverage = settings.film === "positive" ? values[pixel] : 1 - values[pixel];
    if (settings.transparentBg) {
      data[offset] = 0;
      data[offset + 1] = 0;
      data[offset + 2] = 0;
      data[offset + 3] = Math.round(coverage * 255);
    } else {
      const gray = Math.round(255 * (1 - coverage));
      data[offset] = gray;
      data[offset + 1] = gray;
      data[offset + 2] = gray;
      data[offset + 3] = 255;
    }
  }

  ctx.putImageData(image, 0, 0);
  return canvas;
}

function drawHalftone(ctx, values, width, height, settings, angleDegrees) {
  const cell = clamp(settings.dpi / settings.lpi, 3, 34);
  const angle = ((angleDegrees % 180) * Math.PI) / 180;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const corners = [
    rotatePoint(0, 0, cos, sin),
    rotatePoint(width, 0, cos, sin),
    rotatePoint(0, height, cos, sin),
    rotatePoint(width, height, cos, sin),
  ];
  const minU = Math.min(...corners.map((point) => point.u)) - cell;
  const maxU = Math.max(...corners.map((point) => point.u)) + cell;
  const minV = Math.min(...corners.map((point) => point.v)) - cell;
  const maxV = Math.max(...corners.map((point) => point.v)) + cell;
  const startU = Math.floor(minU / cell) * cell;
  const startV = Math.floor(minV / cell) * cell;
  const endU = Math.ceil(maxU / cell) * cell;
  const endV = Math.ceil(maxV / cell) * cell;

  ctx.fillStyle = "black";
  ctx.beginPath();
  let pathDots = 0;

  for (let u = startU; u <= endU; u += cell) {
    for (let v = startV; v <= endV; v += cell) {
      const x = u * cos - v * sin;
      const y = u * sin + v * cos;
      if (x < -cell || x > width + cell || y < -cell || y > height + cell) continue;

      const sample = sampleCoverage(values, width, height, x, y, cell);
      const coverage = settings.film === "positive" ? sample : 1 - sample;
      if (coverage <= 0.004) continue;

      const radius = coverage >= 0.995 ? cell * 0.72 : Math.sqrt(coverage / Math.PI) * cell * 1.03;
      ctx.moveTo(x + radius, y);
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      pathDots += 1;

      if (pathDots >= 3500) {
        ctx.fill();
        ctx.beginPath();
        pathDots = 0;
      }
    }
  }

  ctx.fill();
}

function rotatePoint(x, y, cos, sin) {
  return {
    u: x * cos + y * sin,
    v: -x * sin + y * cos,
  };
}

function sampleCoverage(values, width, height, x, y, cell) {
  const span = Math.max(1, cell * 0.32);
  const points = [
    [0, 0, 4],
    [span, 0, 1],
    [-span, 0, 1],
    [0, span, 1],
    [0, -span, 1],
    [span, span, 0.75],
    [-span, span, 0.75],
    [span, -span, 0.75],
    [-span, -span, 0.75],
  ];
  let sum = 0;
  let weight = 0;

  for (const [dx, dy, pointWeight] of points) {
    const px = Math.round(clamp(x + dx, 0, width - 1));
    const py = Math.round(clamp(y + dy, 0, height - 1));
    sum += values[py * width + px] * pointWeight;
    weight += pointWeight;
  }

  return sum / weight;
}

function drawRegistrationMarks(ctx, width, height, margin, labelHeight, channel, settings) {
  const left = margin;
  const top = margin;
  const right = margin + width;
  const bottom = margin + height;
  const centerX = margin + width / 2;
  const centerY = margin + height / 2;
  const markOffset = margin / 2;

  ctx.save();
  ctx.strokeStyle = "black";
  ctx.fillStyle = "black";
  ctx.lineWidth = 1.6;
  ctx.font = "700 16px Inter, Arial, sans-serif";
  ctx.textBaseline = "middle";

  drawMark(ctx, markOffset, markOffset);
  drawMark(ctx, right + markOffset, markOffset);
  drawMark(ctx, markOffset, bottom + markOffset);
  drawMark(ctx, right + markOffset, bottom + markOffset);
  drawMark(ctx, centerX, markOffset);
  drawMark(ctx, centerX, bottom + markOffset);
  drawMark(ctx, markOffset, centerY);
  drawMark(ctx, right + markOffset, centerY);

  ctx.strokeRect(left + 0.5, top + 0.5, width, height);
  const angle = settings[channel.angleId];
  const label = `${channel.short} ${channel.name} | ${width}x${height}px | ${settings.lpi} LPI | ${angle}°`;
  ctx.fillText(label, left, bottom + margin + labelHeight / 2);
  ctx.restore();
}

function drawMark(ctx, x, y) {
  ctx.beginPath();
  ctx.arc(x, y, 9, 0, Math.PI * 2);
  ctx.moveTo(x - 18, y);
  ctx.lineTo(x + 18, y);
  ctx.moveTo(x, y - 18);
  ctx.lineTo(x, y + 18);
  ctx.stroke();
}

function setActiveView(view) {
  state.activeView = view;
  els.tabs.forEach((tab) => {
    tab.classList.toggle("active", tab.dataset.view === view);
  });
  renderPreview();
}

function renderPreview() {
  const source = getActiveCanvas();
  if (!source) {
    els.previewCanvas.classList.remove("is-visible");
    els.emptyState.classList.remove("is-hidden");
    return;
  }

  const ctx = els.previewCanvas.getContext("2d");
  els.previewCanvas.width = source.width;
  els.previewCanvas.height = source.height;
  ctx.clearRect(0, 0, source.width, source.height);
  ctx.drawImage(source, 0, 0);

  const showTransparent = state.activeView !== "composite" && state.lastSettings.transparentBg;
  els.previewCanvas.style.background = showTransparent ? "transparent" : "white";
  els.previewCanvas.classList.add("is-visible");
  els.emptyState.classList.add("is-hidden");
}

function getActiveCanvas() {
  if (state.activeView === "composite") return state.compositeCanvas;
  return state.plates[state.activeView];
}

function updateStats(stats) {
  for (const channel of CHANNELS) {
    $(channel.statId).textContent = `${Math.round(stats[channel.key] * 100)}%`;
  }
}

function setStatus(text) {
  els.processStatus.textContent = text;
}

async function downloadActiveView() {
  const canvas = getActiveCanvas();
  if (!canvas) return;

  const suffix = state.activeView === "composite" ? "preview_cmyk" : `placa_${state.activeView.toUpperCase()}`;
  await downloadCanvas(canvas, `${state.safeName}_${suffix}.png`);
}

async function downloadAllSeparations() {
  for (const channel of CHANNELS) {
    const canvas = state.plates[channel.key];
    if (canvas) {
      await downloadCanvas(canvas, `${state.safeName}_placa_${channel.short}.png`);
      await sleep(160);
    }
  }
}

function downloadCanvas(canvas, filename) {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        resolve();
        return;
      }
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => {
        URL.revokeObjectURL(url);
        resolve();
      }, 100);
    }, "image/png");
  });
}

function sanitizeFileName(filename) {
  const withoutExtension = filename.replace(/\.[^.]+$/, "");
  const normalized = withoutExtension.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  return normalized.replace(/[^a-z0-9_-]+/gi, "_").replace(/^_+|_+$/g, "") || "imagen";
}

function formatNumber(value) {
  return new Intl.NumberFormat("es-MX", {
    maximumFractionDigits: 1,
    minimumFractionDigits: value < 10 ? 1 : 0,
  }).format(value);
}

function sleep(ms) {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

init();

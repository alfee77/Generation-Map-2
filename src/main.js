import Chart from "chart.js/auto";
import { LeafletMap, TileLayer, CircleMarker, LayerGroup } from "leaflet";
import { initialiseTurbineLayer } from "./turbines.js";

import "leaflet/dist/leaflet.css";

// ============================================================
// CONFIGURATION
// ============================================================

const JSON_URL =
  "https://raw.githubusercontent.com/alfee77/Generation-Map/main/public/generators.json";

// Primary fuel colours

const colours = {
  Gas: "#E67E22",
  Nuclear: "#8E44AD",
  Wind: "#27AE60",
  Hydro: "#2980B9",
  "Pumped Storage": "#00BCD4",
  Biomass: "#8D6E63",
  Solar: "#F1C40F",
  Coal: "#34495E",
  Oil: "#7F8C8D",
  Other: "#95A5A6",
};

// ============================================================
// CREATE MAP
// ============================================================

const generationMap = new LeafletMap("map").setView([55.5, -3], 5);

// ========================================
// CAPACITY AND OUTPUT FOREGROUND PANE
// ========================================

if (!generationMap.getPane("generationPane")) {
  generationMap.createPane("generationPane");
}

generationMap.getPane("generationPane").style.zIndex = 450;
// OpenStreetMap background

new TileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
  attribution: "&copy; OpenStreetMap contributors",
  maxZoom: 19,
}).addTo(generationMap);

// ============================================================
// FUEL LAYERS
// ============================================================

// One Leaflet layer group per primary fuel

const fuelLayers = new Map();

// Store station data for capacity calculations
let allStations = [];

// Lookup of station records and their Leaflet circles
const stationMarkers = new Map();

// ============================================================
// CIRCLE SIZING WITH ZOOM SCALING
// ============================================================

const REFERENCE_ZOOM = 5;
const ZOOM_GROWTH = 1.25;

function circleRadius(mw) {
  const value = Number(mw);

  if (!Number.isFinite(value) || value <= 0) {
    return 0;
  }

  // Base radius proportional to square root of MW
  const baseRadius = 0.6 * Math.sqrt(value);

  // Increase circle size as map zooms in
  const zoom = generationMap.getZoom();

  const zoomScale = Math.pow(ZOOM_GROWTH, zoom - REFERENCE_ZOOM);

  return baseRadius * zoomScale;
}

// ============================================================
// UPDATE CIRCLE SIZES ON ZOOM
// ============================================================

function updateCircleSizes() {
  // Resize installed capacity circles
  stationMarkers.forEach((circle, station) => {
    const capacity = Number(station.installedCapacity);

    circle.setRadius(circleRadius(capacity));
  });

  // Resize adjusted generation circles
  outputCircles.forEach((circle, station) => {
    const capacity = Number(station.installedCapacity);

    const bmus = Array.isArray(station.bmus) ? [...new Set(station.bmus)] : [];

    let totalAdjusted = 0;

    bmus.forEach((bmu) => {
      const position = adjustedBMUPositions.get(bmu);

      if (position?.adjustedMW != null) {
        totalAdjusted += position.adjustedMW;
      }
    });

    const displayedMW = Math.min(capacity, Math.max(0, totalAdjusted));

    circle.setRadius(circleRadius(displayedMW));
  });
}

// ============================================================
// LOAD EXTERNAL JSON
// ============================================================

async function loadStations() {
  try {
    const response = await fetch(JSON_URL);

    if (!response.ok) {
      throw new Error(`HTTP error: ${response.status}`);
    }

    const stations = await response.json();

    if (!Array.isArray(stations)) {
      throw new Error("JSON data must contain an array of stations");
    }

    console.log(`Loaded ${stations.length} stations`);

    return stations;
  } catch (error) {
    console.error("Failed to load station data:", error);

    return [];
  }
}

// ============================================================
// GENERATE COMBINED STATION POPUP
// ============================================================

function createStationPopup(station, generationInfo = null) {
  const capacity = Number(station.installedCapacity);
  const primaryFuel = station.primaryFuel || "Other";

  // Valid BMUs
  const bmus = Array.isArray(station.bmus)
    ? [
        ...new Set(
          station.bmus
            .filter((bmu) => typeof bmu === "string" && bmu.trim() !== "")
            .map((bmu) => bmu.trim()),
        ),
      ]
    : [];

  // Whole-number MW formatting
  const formatMW = (value) =>
    value.toLocaleString("en-GB", {
      maximumFractionDigits: 0,
    });

  // ----------------------------------------------------------
  // GENERATION OUTPUT SECTION
  // ----------------------------------------------------------

  let generationHTML = "";

  if (bmus.length === 0) {
    generationHTML = `
      <span style="color:#777;">
        No BMUs registered
      </span>
    `;
  } else if (generationInfo === null || generationInfo.reportingBMUs === 0) {
    generationHTML = `
      <span style="color:#777;">
        No generation data available
      </span>
    `;
  } else {
    const { totalPN, totalAdjusted, reportingBMUs, pnReportingBMUs } =
      generationInfo;

    // Difference between adjusted output and PN
    const differenceMW = totalAdjusted - totalPN;

    let constraintHTML = "";

    // Only compare when PN coverage is complete
    if (pnReportingBMUs === reportingBMUs) {
      if (differenceMW < -0.001) {
        constraintHTML = `
          <div style="color:#C0392B; margin-top:6px;">
            ▼ Turn down ${formatMW(Math.abs(differenceMW))} MW
          </div>
        `;
      } else if (differenceMW > 0.001) {
        constraintHTML = `
          <div style="color:#27AE60; margin-top:6px;">
            ▲ Turn up ${formatMW(differenceMW)} MW
          </div>
        `;
      }
    } else {
      constraintHTML = `
        <div style="color:#777; margin-top:6px;">
          PN comparison unavailable
        </div>
      `;
    }

    generationHTML = `
      <div style="
        font-size:22px;
        font-weight:bold;
        margin:8px 0;
      ">
        ${formatMW(totalAdjusted)} MW
      </div>

      ${constraintHTML}
    `;
  }

  // ----------------------------------------------------------
  // BMU SECTION
  // ----------------------------------------------------------

  const bmuList = bmus.length ? bmus.join("<br>") : "None registered";

  // ----------------------------------------------------------
  // BUILD POPUP
  // ----------------------------------------------------------

  return `
    <div class="station-popup">

      <h3>
        ${station.siteName ?? "Unknown station"}
      </h3>

      <b>Primary fuel:</b>
      ${primaryFuel}
      <br>

      <b>Installed capacity:</b>
      ${formatMW(capacity)} MW
      <br>

      <b>Commissioned:</b>
      ${station.yearCommissioned ?? "Unknown"}

      <hr>

      <b>Generation output</b>

      ${generationHTML}

      <hr>

      <b>BMUs:</b>

      <div class="bmu-list">
        ${bmuList}
      </div>

    </div>
  `;
}

// ============================================================
// STATION HOVER POPUPS - LEAFLET 2
// ============================================================

function enableHoverPopup(marker) {
  marker.on("pointerover", () => {
    marker.openPopup();
  });

  marker.on("pointerout", () => {
    marker.closePopup();
  });

  // Clicking opens the history panel, not the popup
  marker.on("click", () => {
    marker.closePopup();
  });
}

// ============================================================
// DRAW GENERATION STATIONS
// ============================================================

function drawStations(stations) {
  // Remove existing fuel layers

  fuelLayers.forEach((layer) => {
    generationMap.removeLayer(layer);
  });

  fuelLayers.clear();

  stationMarkers.clear();

  stations.forEach((station) => {
    const capacity = Number(station.installedCapacity);
    const lat = Number(station.lat);
    const lon = Number(station.lon);

    // Validate station data

    if (
      !Number.isFinite(capacity) ||
      capacity <= 0 ||
      !Number.isFinite(lat) ||
      !Number.isFinite(lon) ||
      lat < -90 ||
      lat > 90 ||
      lon < -180 ||
      lon > 180
    ) {
      console.warn("Skipping invalid station:", station);

      return;
    }

    // Primary fuel

    const primaryFuel = station.primaryFuel || "Other";

    // Fuel colour

    const colour = colours[primaryFuel] || "#808080";

    // Create fuel layer if it does not exist

    if (!fuelLayers.has(primaryFuel)) {
      fuelLayers.set(primaryFuel, new LayerGroup());
    }

    const layer = fuelLayers.get(primaryFuel);

    // Create installed capacity circle

    const circle = new CircleMarker([lat, lon], {
      radius: circleRadius(capacity),

      pane: "generationPane",

      // Thin grey capacity outline
      color: "#808080",
      weight: 0.5,
      opacity: 0.8,

      // Completely transparent interior
      fillOpacity: 0,
    });

    // Initially bind the combined popup.
    // PN information will be added when Elexon data arrives.

    circle.bindPopup(createStationPopup(station), {
      closeButton: false,
      autoPan: false,
    });

    enableHoverPopup(circle);

    circle.on("click", () => {
      openStationHistory(station);
    });

    // Add circle to fuel layer

    circle.addTo(layer);

    stationMarkers.set(station, circle);
  });

  // Display all fuel layers initially

  fuelLayers.forEach((layer) => {
    layer.addTo(generationMap);
  });

  // Create filter controls

  createFuelFilters();
}

// ============================================================
// CREATE PRIMARY FUEL FILTERS
// ============================================================

function createFuelFilters() {
  const container = document.getElementById("fuel-filters");

  container.innerHTML = "";

  // Get available primary fuels

  const fuels = Array.from(fuelLayers.keys()).sort();

  fuels.forEach((primaryFuel) => {
    const colour = colours[primaryFuel] || "#808080";

    // Label

    const label = document.createElement("label");

    label.className = "fuel-filter";

    // Checkbox

    const checkbox = document.createElement("input");

    checkbox.type = "checkbox";
    checkbox.checked = true;
    checkbox.dataset.fuel = primaryFuel;

    // Colour indicator

    const colourIndicator = document.createElement("span");

    colourIndicator.className = "fuel-colour";

    colourIndicator.style.backgroundColor = colour;

    // Fuel name

    const text = document.createElement("span");

    text.textContent = primaryFuel;

    // Checkbox event

    checkbox.addEventListener("change", () => {
      const layer = fuelLayers.get(primaryFuel);

      if (checkbox.checked) {
        layer.addTo(generationMap);
      } else {
        generationMap.removeLayer(layer);
      }

      updateCapacitySummary();
    });

    // Assemble filter

    label.appendChild(checkbox);
    label.appendChild(colourIndicator);
    label.appendChild(text);

    container.appendChild(label);
  });
}

// ============================================================
// SELECT ALL / CLEAR ALL
// ============================================================

function setAllFuels(visible) {
  const checkboxes = document.querySelectorAll(
    "#fuel-filters input[type='checkbox']",
  );

  checkboxes.forEach((checkbox) => {
    checkbox.checked = visible;

    const primaryFuel = checkbox.dataset.fuel;

    const layer = fuelLayers.get(primaryFuel);

    if (visible) {
      layer.addTo(generationMap);
    } else {
      generationMap.removeLayer(layer);
    }
  });
  updateCapacitySummary();
}

// ============================================================
// UPDATE CAPACITY SUMMARY
// ============================================================

function updateCapacitySummary() {
  const selectedFuels = new Set();

  // Identify currently visible fuel layers
  fuelLayers.forEach((layer, fuel) => {
    if (generationMap.hasLayer(layer)) {
      selectedFuels.add(fuel);
    }
  });

  let visibleStations = 0;
  let totalCapacity = 0;

  const capacityByFuel = new Map();

  allStations.forEach((station) => {
    const fuel = station.primaryFuel || "Other";
    const capacity = Number(station.installedCapacity);

    if (!selectedFuels.has(fuel)) {
      return;
    }

    if (!Number.isFinite(capacity) || capacity <= 0) {
      return;
    }

    visibleStations++;
    totalCapacity += capacity;

    capacityByFuel.set(fuel, (capacityByFuel.get(fuel) || 0) + capacity);
  });

  // Update summary cards

  document.getElementById("visible-stations").textContent =
    visibleStations.toLocaleString();

  document.getElementById("total-capacity").textContent =
    `${totalCapacity.toLocaleString("en-GB", {
      maximumFractionDigits: 0,
    })} MW`;

  document.getElementById("selected-fuels").textContent = selectedFuels.size;

  // Update fuel breakdown

  const breakdown = document.getElementById("capacity-breakdown");

  breakdown.innerHTML = "";

  Array.from(capacityByFuel.entries())
    .sort((a, b) => b[1] - a[1])
    .forEach(([fuel, capacity]) => {
      const item = document.createElement("div");
      item.className = "fuel-capacity";

      const colour = document.createElement("span");
      colour.className = "fuel-capacity-colour";

      colour.style.backgroundColor = colours[fuel] || "#808080";

      const label = document.createElement("span");

      label.textContent = `${fuel}: ${capacity.toLocaleString("en-GB", {
        maximumFractionDigits: 0,
      })} MW`;

      item.appendChild(colour);
      item.appendChild(label);

      breakdown.appendChild(item);
    });
}

// ============================================================
// STATION SEARCH
// ============================================================

function initialiseStationSearch() {
  const searchInput = document.getElementById("station-search");

  const resultsContainer = document.getElementById("search-results");

  function hideResults() {
    resultsContainer.style.display = "none";
    resultsContainer.innerHTML = "";
  }

  function selectStation(station) {
    const marker = stationMarkers.get(station);

    if (!marker) {
      console.warn("No marker found for station:", station);
      return;
    }

    const primaryFuel = station.primaryFuel || "Other";

    const fuelLayer = fuelLayers.get(primaryFuel);

    // Enable the station's fuel layer if currently hidden
    if (fuelLayer && !generationMap.hasLayer(fuelLayer)) {
      fuelLayer.addTo(generationMap);

      // Update corresponding checkbox
      const checkboxes = document.querySelectorAll(
        "#fuel-filters input[type='checkbox']",
      );

      checkboxes.forEach((checkbox) => {
        if (checkbox.dataset.fuel === primaryFuel) {
          checkbox.checked = true;
        }
      });

      updateCapacitySummary();
    }

    // Move map to station
    generationMap.setView(marker.getLatLng(), 11);

    // Open station popup
    openStationHistory(station);

    // Update search field
    searchInput.value = station.siteName || "";

    hideResults();
  }

  function searchStations(query) {
    const searchText = query.trim().toLowerCase();

    if (!searchText) {
      hideResults();
      return;
    }

    const matches = allStations
      .filter((station) => {
        const name = (station.siteName || "").toLowerCase();

        const company = (station.companyName || "").toLowerCase();

        const bmus = Array.isArray(station.bmus)
          ? station.bmus.join(" ").toLowerCase()
          : "";

        return (
          name.includes(searchText) ||
          company.includes(searchText) ||
          bmus.includes(searchText)
        );
      })
      .slice(0, 20);

    resultsContainer.innerHTML = "";

    if (matches.length === 0) {
      const noResults = document.createElement("div");

      noResults.className = "search-result";
      noResults.textContent = "No matching stations";

      resultsContainer.appendChild(noResults);
    } else {
      matches.forEach((station) => {
        const result = document.createElement("div");

        result.className = "search-result";

        const name = document.createElement("strong");

        name.textContent = station.siteName || "Unknown station";

        const details = document.createElement("small");

        details.textContent =
          `${station.primaryFuel || "Other"} | ` +
          `${station.companyName || "Unknown company"}`;

        result.appendChild(name);
        result.appendChild(details);

        result.addEventListener("click", () => {
          selectStation(station);
        });

        resultsContainer.appendChild(result);
      });
    }

    resultsContainer.style.display = "block";
  }

  searchInput.addEventListener("input", () => {
    searchStations(searchInput.value);
  });

  // Hide results when clicking outside search panel
  document.addEventListener("click", (event) => {
    if (
      !document.getElementById("station-search-panel").contains(event.target)
    ) {
      hideResults();
    }
  });
}

// ============================================================
// INITIALISE
// ============================================================
// ============================================================
// INITIALISE FILTER BUTTONS
// ============================================================

function initialiseFilterButtons() {
  const selectAllButton = document.getElementById("select-all");

  const clearAllButton = document.getElementById("clear-all");

  if (!selectAllButton || !clearAllButton) {
    console.error("Filter buttons not found. Check index.html.");
    return;
  }

  selectAllButton.addEventListener("click", () => {
    setAllFuels(true);
  });

  clearAllButton.addEventListener("click", () => {
    setAllFuels(false);
  });
}

// ============================================================
// FIVE-MINUTE TIME SELECTOR
// ============================================================

// Selected time stored internally as a UTC Date
let selectedGenerationTime = null;

// UK time formatter
const ukTimeFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/London",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

const ukZoneFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/London",
  timeZoneName: "short",
});

function getUKTimeZone(date) {
  const parts = ukZoneFormatter.formatToParts(date);

  const zone = parts.find((part) => part.type === "timeZoneName")?.value;

  return zone || "UK";
}

// Convert UTC Date to UK datetime-local string
function toUKDateTimeLocal(date) {
  const parts = ukTimeFormatter.formatToParts(date);

  const get = (type) => parts.find((p) => p.type === type)?.value;

  return (
    `${get("year")}-${get("month")}-${get("day")}` +
    `T${get("hour")}:${get("minute")}`
  );
}

// Round current time down to previous five-minute boundary
function roundToFiveMinutes(date) {
  const interval = 5 * 60 * 1000;

  return new Date(Math.floor(date.getTime() / interval) * interval);
}

// Update the controls and display
function updateTimeDisplay() {
  const input = document.getElementById("generation-time");

  const display = document.getElementById("selected-time-display");

  const zone = getUKTimeZone(selectedGenerationTime);

  input.value = toUKDateTimeLocal(selectedGenerationTime);

  display.textContent = `${ukTimeFormatter.format(selectedGenerationTime)} ${zone}`;
}

// Change time by a number of minutes
function stepTime(minutes) {
  selectedGenerationTime = new Date(
    selectedGenerationTime.getTime() + minutes * 60 * 1000,
  );

  updateTimeDisplay();

  onGenerationTimeChanged();
}

// Handle manual date/time input
function handleManualTimeChange(event) {
  const value = event.target.value;

  if (!value) {
    return;
  }

  // Convert selected local time to Date
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return;
  }

  selectedGenerationTime = roundToFiveMinutes(date);

  updateTimeDisplay();

  onGenerationTimeChanged();
}

// Jump to current time
function jumpToNow() {
  selectedGenerationTime = roundToFiveMinutes(new Date());

  updateTimeDisplay();

  onGenerationTimeChanged();
}

// Placeholder for future Elexon integration
// ============================================================
// HANDLE GENERATION TIME CHANGES
// ============================================================

let adjustedBMUPositions = new Map();

let generationRequestId = 0;

async function onGenerationTimeChanged() {
  // Refresh charts for the currently selected station
  const historyPanel = document.getElementById("generation-history");

  if (selectedHistoryStation && historyPanel && !historyPanel.hidden) {
    void openStationHistory(selectedHistoryStation);
  }

  const requestId = ++generationRequestId;

  const selectedTime = new Date(selectedGenerationTime);

  try {
    // Retrieve PN and BOALF data
    await Promise.all([
      fetchPNData(selectedTime),
      fetchBOALFData(selectedTime),
    ]);

    // Ignore an outdated request
    if (requestId !== generationRequestId) {
      return;
    }

    // Calculate adjusted BMU positions
    adjustedBMUPositions = calculateAdjustedBMUPositions(selectedTime);

    // Update map circles and popups
    updateGenerationCircles();
  } catch (error) {
    if (requestId === generationRequestId) {
      console.error("Failed to update generation positions:", error);
    }
  }

  // ----------------------------------------------------------
  // REFRESH HISTORICAL CHARTS
  // ----------------------------------------------------------

  if (selectedHistoryStation && historyPanel && !historyPanel.hidden) {
    openStationHistory(selectedHistoryStation);
  }
}

// Initialise time selector
function initialiseTimeSelector() {
  selectedGenerationTime = roundToFiveMinutes(new Date());

  document.getElementById("time-back").addEventListener("click", () => {
    stepTime(-5);
  });

  document.getElementById("time-forward").addEventListener("click", () => {
    stepTime(5);
  });

  document.getElementById("time-now").addEventListener("click", jumpToNow);

  // document
  //   .getElementById("generation-time")
  //   .addEventListener("change", handleManualTimeChange);

  const timeInput = document.getElementById("generation-time");

  // Apply rounding when the user finishes editing
  timeInput.addEventListener("blur", handleManualTimeChange);

  // Also apply when Enter is pressed
  timeInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      timeInput.blur();
    }
  });

  updateTimeDisplay();
}

// ============================================================
// ELEXON PN INTEGRATION
// ============================================================

const ELEXON_BASE_URL = "https://data.elexon.co.uk/bmrs/api/v1";

let pnData = [];

// Keep references to PN circles
const outputCircles = new Map();

// Fetch PN data around the selected time
async function fetchPNData(selectedTime) {
  const from = new Date(selectedTime.getTime() - 30 * 60 * 1000);

  const to = new Date(selectedTime.getTime() + 30 * 60 * 1000);

  const url = new URL(`${ELEXON_BASE_URL}/datasets/PN/stream`);

  url.searchParams.set("from", from.toISOString());
  url.searchParams.set("to", to.toISOString());

  console.log("Fetching PN data:", url.toString());

  const response = await fetch(url);

  if (!response.ok) {
    throw new Error(`Elexon API error: ${response.status}`);
  }

  const data = await response.json();

  pnData = Array.isArray(data) ? data : (data.data ?? []);
}

// ============================================================
// ELEXON BOALF INTEGRATION
// ============================================================

// Store retrieved BOALF records
let boalfData = [];

// Fetch BOALF data around the selected time
async function fetchBOALFData(selectedTime) {
  const from = new Date(selectedTime.getTime() - 30 * 60 * 1000);

  const to = new Date(selectedTime.getTime() + 30 * 60 * 1000);

  const url = new URL(`${ELEXON_BASE_URL}/datasets/BOALF/stream`);

  url.searchParams.set("from", from.toISOString());
  url.searchParams.set("to", to.toISOString());

  console.log("Fetching BOALF data:", url.toString());

  const response = await fetch(url);

  if (!response.ok) {
    throw new Error(`Elexon BOALF API error: ${response.status}`);
  }

  const data = await response.json();

  // Support both streaming and standard response structures
  const records = Array.isArray(data) ? data : (data.data ?? []);

  if (!Array.isArray(records)) {
    throw new Error("Invalid BOALF response format");
  }

  boalfData = records;

  // Count unique BMUs
  const uniqueBMUs = new Set(boalfData.map((record) => record.bmUnit));

  // Count unique acceptances per BMU
  const uniqueAcceptances = new Set(
    boalfData.map((record) => `${record.bmUnit}:${record.acceptanceNumber}`),
  );

  // Count segments covering selected time
  const selectedTimestamp = selectedTime.getTime();

  const activeSegments = boalfData.filter((record) => {
    const start = Date.parse(record.timeFrom);
    const end = Date.parse(record.timeTo);

    return selectedTimestamp >= start && selectedTimestamp < end;
  });

  console.log("Unique BOALF BMUs:", uniqueBMUs.size);

  console.log("Unique BOALF acceptances:", uniqueAcceptances.size);

  console.log("BOALF segments covering selected time:", activeSegments.length);

  console.table(activeSegments.slice(0, 20));

  return boalfData;
}

// ============================================================
// CALCULATE BOALF POSITIONS BY BMU
// ============================================================

function calculateBMUBOALFs(selectedTime) {
  const selectedTimestamp = selectedTime.getTime();

  // Store applicable BOALF segments by BMU
  const segmentsByBMU = new Map();

  // ----------------------------------------------------------
  // STEP 1: Identify segments covering selected time
  // ----------------------------------------------------------

  boalfData.forEach((record) => {
    const bmu = record.bmUnit ?? record.elexonBmUnit;

    if (!bmu) return;

    const start = Date.parse(record.timeFrom);
    const end = Date.parse(record.timeTo);

    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) {
      return;
    }

    // Segment must cover selected timestamp
    if (selectedTimestamp < start || selectedTimestamp >= end) {
      return;
    }

    const levelFrom = Number(record.levelFrom);
    const levelTo = Number(record.levelTo);

    if (!Number.isFinite(levelFrom) || !Number.isFinite(levelTo)) {
      return;
    }

    // Calculate interpolated BOALF level
    const fraction = (selectedTimestamp - start) / (end - start);

    const interpolatedMW = levelFrom + fraction * (levelTo - levelFrom);

    const segment = {
      ...record,
      interpolatedMW,
      start,
      end,
    };

    if (!segmentsByBMU.has(bmu)) {
      segmentsByBMU.set(bmu, []);
    }

    segmentsByBMU.get(bmu).push(segment);
  });

  // ----------------------------------------------------------
  // STEP 2: Resolve overlapping acceptances
  // ----------------------------------------------------------

  const boalfByBMU = new Map();

  segmentsByBMU.forEach((segments, bmu) => {
    // Sort newest acceptance first
    segments.sort((a, b) => {
      const timeA = Date.parse(a.acceptanceTime);
      const timeB = Date.parse(b.acceptanceTime);

      const validA = Number.isFinite(timeA);
      const validB = Number.isFinite(timeB);

      // Prefer records with valid acceptance times
      if (validA !== validB) {
        return validB - validA;
      }

      if (validA && timeA !== timeB) {
        return timeB - timeA;
      }

      // Tie-break using acceptance number
      const numberA = Number(a.acceptanceNumber);
      const numberB = Number(b.acceptanceNumber);

      return numberB - numberA;
    });

    // Latest applicable acceptance
    const selected = segments[0];

    boalfByBMU.set(bmu, {
      mw: selected.interpolatedMW,
      acceptanceNumber: selected.acceptanceNumber,
      acceptanceTime: selected.acceptanceTime,
      timeFrom: selected.timeFrom,
      timeTo: selected.timeTo,
      levelFrom: selected.levelFrom,
      levelTo: selected.levelTo,
      overlappingSegments: segments.length,
    });
  });
  return boalfByBMU;
}

// ============================================================
// CALCULATE ADJUSTED BMU GENERATION POSITIONS
// ============================================================

function calculateAdjustedBMUPositions(selectedTime) {
  // Calculate PN positions
  const pnByBMU = calculateBMUPNs(selectedTime);

  // Calculate accepted BOALF positions
  const boalfByBMU = calculateBMUBOALFs(selectedTime);

  // Combined BMU results
  const adjustedByBMU = new Map();

  // Include BMUs appearing in either dataset
  const allBMUs = new Set([...pnByBMU.keys(), ...boalfByBMU.keys()]);

  allBMUs.forEach((bmu) => {
    const hasPN = pnByBMU.has(bmu);
    const hasBOALF = boalfByBMU.has(bmu);

    const pnMW = hasPN ? pnByBMU.get(bmu) : null;

    const boalfInfo = hasBOALF ? boalfByBMU.get(bmu) : null;

    const boalfMW = boalfInfo ? boalfInfo.mw : null;

    let adjustedMW = null;
    let source = "Unavailable";

    // --------------------------------------------------------
    // Determine adjusted generation position
    // --------------------------------------------------------

    if (hasBOALF) {
      // Active BOALF takes precedence over PN
      adjustedMW = boalfMW;

      source = "BOALF";
    } else if (hasPN) {
      // No active BOALF: use PN
      adjustedMW = pnMW;

      source = "PN";
    }

    // --------------------------------------------------------
    // Calculate deviation from PN
    // --------------------------------------------------------

    const deviationMW =
      pnMW !== null && adjustedMW !== null ? adjustedMW - pnMW : null;

    // --------------------------------------------------------
    // Store combined result
    // --------------------------------------------------------

    adjustedByBMU.set(bmu, {
      bmu,

      pnMW,

      boalfMW,

      adjustedMW,

      deviationMW,

      constrained: hasBOALF,

      source,

      acceptanceNumber: boalfInfo?.acceptanceNumber ?? null,

      acceptanceTime: boalfInfo?.acceptanceTime ?? null,
    });
  });

  return adjustedByBMU;
}

// Calculate interpolated PN at selected time
function interpolatePN(record, selectedTime) {
  const start = new Date(record.timeFrom).getTime();
  const end = new Date(record.timeTo).getTime();
  const time = selectedTime.getTime();

  if (
    !Number.isFinite(start) ||
    !Number.isFinite(end) ||
    end <= start ||
    time < start ||
    time >= end
  ) {
    return null;
  }

  const levelFrom = Number(record.levelFrom);
  const levelTo = Number(record.levelTo);

  if (!Number.isFinite(levelFrom) || !Number.isFinite(levelTo)) {
    return null;
  }

  const fraction = (time - start) / (end - start);

  return levelFrom + fraction * (levelTo - levelFrom);
}

// Calculate PN by BMU
function calculateBMUPNs(selectedTime) {
  const pnByBMU = new Map();

  pnData.forEach((record) => {
    const bmu = record.bmUnit ?? record.elexonBmUnit;

    if (!bmu) return;

    const value = interpolatePN(record, selectedTime);

    if (value === null) return;

    pnByBMU.set(bmu, value);
  });

  return pnByBMU;
}

// ============================================================
// UPDATE ADJUSTED GENERATION CIRCLES
// ============================================================

function updateGenerationCircles() {
  allStations.forEach((station) => {
    const outerCircle = stationMarkers.get(station);

    if (!outerCircle) return;

    // --------------------------------------------------------
    // GET VALID BMUs
    // --------------------------------------------------------

    const bmus = Array.isArray(station.bmus)
      ? [
          ...new Set(
            station.bmus
              .filter((bmu) => typeof bmu === "string" && bmu.trim() !== "")
              .map((bmu) => bmu.trim()),
          ),
        ]
      : [];

    // --------------------------------------------------------
    // CALCULATE STATION GENERATION
    // --------------------------------------------------------

    let totalPN = 0;
    let totalAdjusted = 0;

    let reportingBMUs = 0;
    let pnReportingBMUs = 0;
    let constrainedBMUs = 0;

    bmus.forEach((bmu) => {
      const position = adjustedBMUPositions.get(bmu);

      if (!position) return;

      // Physical Notification
      if (position.pnMW !== null) {
        totalPN += position.pnMW;
        pnReportingBMUs++;
      }

      // Adjusted generation
      if (position.adjustedMW !== null) {
        totalAdjusted += position.adjustedMW;

        reportingBMUs++;
      }

      // Active BOALF
      if (position.constrained) {
        constrainedBMUs++;
      }
    });

    // --------------------------------------------------------
    // BUILD COMBINED POPUP
    // --------------------------------------------------------

    const generationInfo = {
      totalPN,
      totalAdjusted,
      reportingBMUs,
      pnReportingBMUs,
      constrainedBMUs,
    };

    const popupContent = createStationPopup(station, generationInfo);

    // Update installed capacity popup
    outerCircle.setPopupContent(popupContent);

    // --------------------------------------------------------
    // REMOVE PREVIOUS OUTPUT CIRCLE
    // --------------------------------------------------------

    const existingCircle = outputCircles.get(station);

    if (existingCircle) {
      existingCircle.remove();

      outputCircles.delete(station);
    }

    // No generation data available
    if (reportingBMUs === 0) return;

    // --------------------------------------------------------
    // CALCULATE DISPLAYED OUTPUT
    // --------------------------------------------------------

    const capacity = Number(station.installedCapacity);

    const primaryFuel = station.primaryFuel || "Other";

    const colour = colours[primaryFuel] || "#808080";

    // Limit circle size to installed capacity
    const displayedMW = Math.min(capacity, Math.max(0, totalAdjusted));

    // --------------------------------------------------------
    // CREATE ADJUSTED GENERATION CIRCLE
    // --------------------------------------------------------

    const outputCircle = new CircleMarker(outerCircle.getLatLng(), {
      pane: "generationPane",
      radius: circleRadius(displayedMW),

      color: colour,
      weight: 1,
      opacity: 0.9,

      fillColor: colour,
      fillOpacity: 0.65,
    });

    outputCircle.on("click", () => {
      openStationHistory(station);
    });

    // --------------------------------------------------------
    // ADD TO FUEL LAYER
    // --------------------------------------------------------

    const fuelLayer = fuelLayers.get(primaryFuel);

    outputCircle.addTo(fuelLayer);

    // Bind combined popup
    outputCircle.bindPopup(popupContent, {
      closeButton: false,
      autoPan: false,
    });

    enableHoverPopup(outputCircle);

    // Keep installed capacity outline visible
    outerCircle.bringToFront();

    // Store output circle
    outputCircles.set(station, outputCircle);
  });
}

// ============================================================
// 24-HOUR GENERATION HISTORY
// ============================================================

const HISTORY_INTERVAL_MS = 5 * 60 * 1000;
const HISTORY_DURATION_MS = 24 * 60 * 60 * 1000;

// Extra lookback to capture segments beginning before the chart.
// This is a provisional buffer, not a guarantee of completeness.
const HISTORY_LOOKBACK_MS = 48 * 60 * 60 * 1000;

// ============================================================
// FETCH HISTORICAL DATA
// ============================================================

async function fetchHistoryDataset(dataset, from, to, bmus) {
  const url = new URL(`${ELEXON_BASE_URL}/datasets/${dataset}/stream`);

  url.searchParams.set("from", from.toISOString());
  url.searchParams.set("to", to.toISOString());

  // Request only the station's BMUs
  bmus.forEach((bmu) => {
    url.searchParams.append("bmUnit", bmu);
  });

  const response = await fetch(url);

  if (!response.ok) {
    throw new Error(`${dataset} history request failed: ${response.status}`);
  }

  const result = await response.json();

  const records = Array.isArray(result) ? result : result.data;

  if (!Array.isArray(records)) {
    throw new Error(`Invalid ${dataset} history response`);
  }

  return records;
}

// ============================================================
// FETCH STATION GENERATION HISTORY
// ============================================================

async function fetchGenerationHistory(station, endTime) {
  const bmus = Array.isArray(station.bmus)
    ? [
        ...new Set(
          station.bmus
            .filter((bmu) => typeof bmu === "string" && bmu.trim())
            .map((bmu) => bmu.trim()),
        ),
      ]
    : [];

  if (bmus.length === 0) {
    return {
      station,
      bmus,
      pnRecords: [],
      boalfRecords: [],
      startTime: null,
      endTime: null,
    };
  }

  const end = new Date(endTime);

  if (!Number.isFinite(end.getTime())) {
    throw new Error("Invalid history end time");
  }

  const start = new Date(end.getTime() - HISTORY_DURATION_MS);

  const fetchFrom = new Date(start.getTime() - HISTORY_LOOKBACK_MS);

  // Fetch historical datasets independently of live map data
  const [pnRecords, boalfRecords] = await Promise.all([
    fetchHistoryDataset("PN", fetchFrom, end, bmus),

    fetchHistoryDataset("BOALF", fetchFrom, end, bmus),
  ]);

  return {
    station,
    bmus,
    pnRecords,
    boalfRecords,
    startTime: start,
    endTime: end,
  };
}

// ============================================================
// SELECT APPLICABLE BOALF SEGMENT
// ============================================================

function getHistoricalBOALF(bmu, selectedTime, records) {
  const timestamp = selectedTime.getTime();

  const applicable = records.filter((record) => {
    const recordBMU = record.bmUnit ?? record.elexonBmUnit;

    if (recordBMU !== bmu) return false;

    const start = Date.parse(record.timeFrom);
    const end = Date.parse(record.timeTo);

    return (
      Number.isFinite(start) &&
      Number.isFinite(end) &&
      end > start &&
      timestamp >= start &&
      timestamp < end &&
      Number.isFinite(Number(record.levelFrom)) &&
      Number.isFinite(Number(record.levelTo)) &&
      record.levelFrom != null &&
      record.levelTo != null
    );
  });

  if (applicable.length === 0) {
    return null;
  }

  // Newest acceptance takes precedence at this timestamp
  applicable.sort((a, b) => {
    const timeA = Date.parse(a.acceptanceTime);
    const timeB = Date.parse(b.acceptanceTime);

    const validA = Number.isFinite(timeA);
    const validB = Number.isFinite(timeB);

    if (validA !== validB) {
      return Number(validB) - Number(validA);
    }

    if (validA && timeA !== timeB) {
      return timeB - timeA;
    }

    return Number(b.acceptanceNumber ?? 0) - Number(a.acceptanceNumber ?? 0);
  });

  const selected = applicable[0];

  const start = Date.parse(selected.timeFrom);
  const end = Date.parse(selected.timeTo);

  const fraction = (timestamp - start) / (end - start);

  const levelFrom = Number(selected.levelFrom);
  const levelTo = Number(selected.levelTo);

  const mw = levelFrom + fraction * (levelTo - levelFrom);

  return {
    mw,
    acceptanceNumber: selected.acceptanceNumber,
    acceptanceTime: selected.acceptanceTime,
  };
}

// ============================================================
// CALCULATE INDIVIDUAL BMU HISTORY
// ============================================================

function calculateBMUHistory(bmu, startTime, endTime, pnRecords, boalfRecords) {
  const start = new Date(startTime).getTime();
  const end = new Date(endTime).getTime();

  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) {
    throw new Error("Invalid history time range");
  }

  const bmuPNRecords = pnRecords.filter(
    (record) => (record.bmUnit ?? record.elexonBmUnit) === bmu,
  );

  const bmuBOALFRecords = boalfRecords.filter(
    (record) => (record.bmUnit ?? record.elexonBmUnit) === bmu,
  );

  const history = [];

  // Start inclusive, end exclusive: 288 samples over 24 hours
  for (
    let timestamp = start;
    timestamp < end;
    timestamp += HISTORY_INTERVAL_MS
  ) {
    const selectedTime = new Date(timestamp);

    // --------------------------------------------------------
    // CALCULATE PN
    // --------------------------------------------------------

    let pnMW = null;

    for (const record of bmuPNRecords) {
      const value = interpolatePN(record, selectedTime);

      if (value !== null) {
        pnMW = value;
      }
    }

    // --------------------------------------------------------
    // CALCULATE BOALF
    // --------------------------------------------------------

    const boalf = getHistoricalBOALF(bmu, selectedTime, bmuBOALFRecords);

    const boalfMW = boalf?.mw ?? null;

    // --------------------------------------------------------
    // CALCULATE ADJUSTED GENERATION
    // --------------------------------------------------------

    const adjustedMW = boalfMW !== null ? boalfMW : pnMW;

    const differenceMW =
      pnMW !== null && adjustedMW !== null ? adjustedMW - pnMW : null;

    history.push({
      time: selectedTime,
      bmu,
      pnMW,
      boalfMW,
      adjustedMW,
      differenceMW,
      constrained: boalf !== null,
      acceptanceNumber: boalf?.acceptanceNumber ?? null,
    });
  }

  return history;
}

// ============================================================
// CALCULATE STATION GENERATION HISTORY
// ============================================================

function calculateStationHistory(station, bmuHistories) {
  const bmus = Array.isArray(station.bmus)
    ? [
        ...new Set(
          station.bmus
            .filter((bmu) => typeof bmu === "string" && bmu.trim())
            .map((bmu) => bmu.trim()),
        ),
      ]
    : [];

  if (bmus.length === 0) {
    return [];
  }

  const referenceHistory = bmuHistories.get(bmus[0]);

  if (!referenceHistory) {
    return [];
  }

  return referenceHistory.map((point, index) => {
    let totalPN = 0;
    let totalAdjusted = 0;

    let pnCount = 0;
    let adjustedCount = 0;
    let constrainedBMUs = 0;

    bmus.forEach((bmu) => {
      const bmuPoint = bmuHistories.get(bmu)?.[index];

      if (!bmuPoint) return;

      if (bmuPoint.pnMW !== null) {
        totalPN += bmuPoint.pnMW;
        pnCount++;
      }

      if (bmuPoint.adjustedMW !== null) {
        totalAdjusted += bmuPoint.adjustedMW;
        adjustedCount++;
      }

      if (bmuPoint.constrained) {
        constrainedBMUs++;
      }
    });

    // Only publish a station total when every BMU has data
    const pnComplete = pnCount === bmus.length;
    const adjustedComplete = adjustedCount === bmus.length;

    const pnMW = pnComplete ? totalPN : null;

    const adjustedMW = adjustedComplete ? totalAdjusted : null;

    const differenceMW =
      pnMW !== null && adjustedMW !== null ? adjustedMW - pnMW : null;

    return {
      time: point.time,
      pnMW,
      adjustedMW,
      differenceMW,
      constrainedBMUs,
      pnReportingBMUs: pnCount,
      reportingBMUs: adjustedCount,
      totalBMUs: bmus.length,
    };
  });
}

// ============================================================
// BUILD COMPLETE STATION HISTORY
// ============================================================

async function buildStationGenerationHistory(station, endTime) {
  const data = await fetchGenerationHistory(station, endTime);

  const bmuHistories = new Map();

  for (const bmu of data.bmus) {
    const history = calculateBMUHistory(
      bmu,
      data.startTime,
      data.endTime,
      data.pnRecords,
      data.boalfRecords,
    );

    bmuHistories.set(bmu, history);
  }

  const stationHistory = calculateStationHistory(station, bmuHistories);

  return {
    station,
    startTime: data.startTime,
    endTime: data.endTime,
    stationHistory,
    bmuHistories,
  };
}

// ============================================================
// CHART.JS GENERATION HISTORY
// ============================================================

// Store Chart.js instances so they can be destroyed
// before drawing replacement charts.

let stationHistoryChart = null;

const bmuHistoryCharts = new Map();

// ============================================================
// CHART FORMATTING
// ============================================================

function formatChartMW(value) {
  return Number(value).toLocaleString("en-GB", {
    maximumFractionDigits: 0,
  });
}

// Format timestamps in UK local time

function formatChartTime(date) {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/London",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(date);
}

// ============================================================
// CREATE GENERATION HISTORY CHART
// ============================================================

// ============================================================
// STYLED GENERATION HISTORY CHART
// ============================================================

function createGenerationChart(canvas, history) {
  const labels = history.map((point) => formatChartTime(point.time));

  const pnValues = history.map((point) => point.pnMW);

  const adjustedValues = history.map((point) => point.adjustedMW);

  return new Chart(canvas, {
    type: "line",

    data: {
      labels,

      datasets: [
        // Physical Notification
        {
          label: "Physical Notification",
          data: pnValues,

          borderColor: "#94A3B8",
          borderWidth: 1.5,
          borderDash: [5, 4],

          pointRadius: 0,
          pointHoverRadius: 3,

          tension: 0,
          fill: false,
          spanGaps: false,
        },

        // Adjusted generation
        {
          label: "Adjusted generation",
          data: adjustedValues,

          borderColor: "#2563EB",
          borderWidth: 2.5,

          pointRadius: 0,
          pointHoverRadius: 4,
          pointHoverBackgroundColor: "#2563EB",

          tension: 0,
          spanGaps: false,

          fill: {
            target: 0,

            above: "rgba(34, 197, 94, 0.16)",
            below: "rgba(239, 68, 68, 0.16)",
          },
        },
      ],
    },

    options: {
      responsive: true,
      maintainAspectRatio: false,

      animation: {
        duration: 350,
      },

      interaction: {
        mode: "index",
        intersect: false,
      },

      plugins: {
        legend: {
          position: "top",
          align: "start",

          labels: {
            usePointStyle: true,
            pointStyle: "line",
            boxWidth: 28,
            padding: 16,

            color: "#475569",

            font: {
              size: 11,
              weight: "500",
            },
          },
        },

        tooltip: {
          backgroundColor: "#1E293B",
          titleColor: "#FFFFFF",
          bodyColor: "#E2E8F0",

          padding: 12,
          cornerRadius: 8,

          displayColors: true,

          callbacks: {
            title(items) {
              if (!items.length) return "";

              const index = items[0].dataIndex;

              return formatChartTime(history[index].time);
            },

            label(context) {
              const value = context.parsed.y;

              if (value === null) {
                return `${context.dataset.label}: Unavailable`;
              }

              return (
                `${context.dataset.label}: ` + `${formatChartMW(value)} MW`
              );
            },

            afterBody(items) {
              if (!items.length) return "";

              const index = items[0].dataIndex;
              const difference = history[index].differenceMW;

              if (difference === null) return "";

              if (difference < -0.001) {
                return (
                  `\n▼ Turn down ` + `${formatChartMW(Math.abs(difference))} MW`
                );
              }

              if (difference > 0.001) {
                return `\n▲ Turn up ` + `${formatChartMW(difference)} MW`;
              }

              return "\nNo balancing adjustment";
            },
          },
        },
      },

      scales: {
        x: {
          grid: {
            display: false,
          },

          border: {
            display: false,
          },

          ticks: {
            color: "#94A3B8",
            maxTicksLimit: 8,
            maxRotation: 0,

            font: {
              size: 10,
            },
          },
        },

        y: {
          grid: {
            color: "rgba(148, 163, 184, 0.12)",
          },

          border: {
            display: false,
            dash: [3, 3],
          },

          ticks: {
            color: "#94A3B8",

            font: {
              size: 10,
            },

            callback(value) {
              return formatChartMW(value);
            },
          },

          title: {
            display: true,
            text: "MW",
            color: "#64748B",
          },
        },
      },
    },
  });
}

// ============================================================
// INITIALISE HISTORY PANEL CONTROLS
// ============================================================

function initialiseHistoryPanelControls() {
  const panel = document.getElementById("generation-history");
  const toggleButton = document.getElementById("toggle-history");
  const closeButton = document.getElementById("close-history");

  if (!panel || !toggleButton || !closeButton) {
    console.error("History panel controls not found");
    return;
  }

  // ----------------------------------------------------------
  // COLLAPSE / EXPAND
  // ----------------------------------------------------------

  toggleButton.addEventListener("click", () => {
    const collapsed = panel.classList.toggle("collapsed");

    toggleButton.textContent = collapsed ? "+" : "−";

    toggleButton.title = collapsed ? "Expand charts" : "Collapse charts";

    toggleButton.setAttribute(
      "aria-label",
      collapsed ? "Expand charts" : "Collapse charts",
    );

    toggleButton.setAttribute("aria-expanded", String(!collapsed));

    // Resize charts when expanded
    if (!collapsed) {
      requestAnimationFrame(() => {
        stationHistoryChart?.resize();

        bmuHistoryCharts.forEach((chart) => {
          chart.resize();
        });
      });
    }
  });

  // ----------------------------------------------------------
  // CLOSE PANEL
  // ----------------------------------------------------------

  closeButton.addEventListener("click", () => {
    historyRequestId++;

    selectedHistoryStation = null;

    panel.hidden = true;
  });
}

// ============================================================
// RENDER STATION HISTORY CHART
// ============================================================

function renderStationHistoryChart(historyData) {
  const canvas = document.getElementById("station-history-chart");

  if (!canvas) {
    console.error("Station history canvas not found");
    return;
  }

  // Destroy previous chart
  if (stationHistoryChart) {
    stationHistoryChart.destroy();

    stationHistoryChart = null;
  }

  stationHistoryChart = createGenerationChart(
    canvas,
    historyData.stationHistory,
  );
}

// ============================================================
// RENDER INDIVIDUAL BMU CHARTS
// ============================================================

function renderBMUHistoryCharts(historyData) {
  const container = document.getElementById("bmu-history-charts");

  if (!container) {
    console.error("BMU chart container not found");
    return;
  }

  // Destroy existing BMU charts
  bmuHistoryCharts.forEach((chart) => {
    chart.destroy();
  });

  bmuHistoryCharts.clear();

  container.innerHTML = "";

  // Create a chart for each BMU
  historyData.bmuHistories.forEach((history, bmu) => {
    // Chart heading
    const heading = document.createElement("h4");

    heading.textContent = bmu;

    // Chart wrapper
    const wrapper = document.createElement("div");

    wrapper.className = "bmu-chart-container";

    // Canvas
    const canvas = document.createElement("canvas");

    wrapper.appendChild(canvas);

    container.appendChild(heading);
    container.appendChild(wrapper);

    // Create Chart.js chart
    const chart = createGenerationChart(canvas, history);

    bmuHistoryCharts.set(bmu, chart);
  });
}

// ============================================================
// OPEN GENERATION HISTORY PANEL
// ============================================================

let historyRequestId = 0;

// Currently selected station for historical charts
let selectedHistoryStation = null;

async function openStationHistory(station) {
  selectedHistoryStation = station;

  const requestId = ++historyRequestId;

  const panel = document.getElementById("generation-history");

  const heading = document.getElementById("history-station-name");

  const period = document.getElementById("history-period");

  if (!panel || !heading || !period) {
    console.error("Generation history panel not found");
    return;
  }

  // Show panel
  panel.hidden = false;

  heading.textContent = station.siteName || "Unknown station";

  period.textContent = "Loading generation history...";

  try {
    const historyData = await buildStationGenerationHistory(
      station,
      new Date(selectedGenerationTime),
    );

    // Ignore results from an earlier station selection
    if (requestId !== historyRequestId) return;

    period.textContent =
      `${formatChartTime(historyData.startTime)} to ` +
      `${formatChartTime(historyData.endTime)}`;

    // Draw station chart
    renderStationHistoryChart(historyData);

    // Draw individual BMU charts
    renderBMUHistoryCharts(historyData);
  } catch (error) {
    if (requestId !== historyRequestId) return;

    console.error("Failed to load generation history:", error);

    period.textContent = "Unable to load generation history";
  }
}

async function initialiseStations() {
  initialiseFilterButtons();
  initialiseTimeSelector();
  initialiseHistoryPanelControls();

  const stations = await loadStations();

  allStations = stations;

  drawStations(stations);

  updateCapacitySummary();

  // Resize generation circles whenever zoom changes
  generationMap.on("zoomend", updateCircleSizes);

  initialiseStationSearch();

  await onGenerationTimeChanged();
  // Initialise individual wind turbine locations
  await initialiseTurbineLayer(generationMap);
}

initialiseStations();

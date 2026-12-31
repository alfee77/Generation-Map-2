import { GeoJSON, CircleMarker } from "leaflet";

// ============================================================
// TURBINE CONFIGURATION
// ============================================================

const TURBINE_MIN_ZOOM = 10;

const TURBINE_COLOUR = "#27AE60";

// Vite-aware URL for GitHub Pages
const TURBINE_DATA_URL = `${import.meta.env.BASE_URL}turbines/moray-east.geojson`;

// ============================================================
// FORMAT TURBINE INFORMATION
// ============================================================

function createTurbineTooltip(properties) {
  const {
    sourceId,
    windFarm,
    manufacturer,
    model,
    ratedCapacityMW,
    rotorDiameterM,
    hubHeightM,
  } = properties;

  return `
    <div class="turbine-tooltip">

      <strong>${windFarm ?? "Unknown windfarm"}</strong>

      <br>

      Turbine record: ${sourceId ?? "Unknown"}

      <br>

      Model: ${manufacturer ?? ""} ${model ?? "Unknown"}

      <br>

      Rated capacity: ${ratedCapacityMW ?? "Unknown"} MW

      <br>

      Rotor diameter: ${rotorDiameterM ?? "Unknown"} m

      <br>

      Hub height: ${hubHeightM ?? "Unknown"} m

    </div>
  `;
}

// ============================================================
// CREATE TURBINE LAYER
// ============================================================

function createTurbineLayer(geojson) {
  return new GeoJSON(geojson, {
    // Convert each GeoJSON point into a CircleMarker
    pointToLayer(feature, latlng) {
      return new CircleMarker(latlng, {
        radius: 4,

        color: "#145A32",
        weight: 1,

        fillColor: TURBINE_COLOUR,
        fillOpacity: 0.85,

        opacity: 1,
      });
    },

    // Attach turbine information
    onEachFeature(feature, layer) {
      const properties = feature.properties ?? {};

      layer.bindTooltip(createTurbineTooltip(properties), {
        direction: "top",
        offset: [0, -5],
        opacity: 0.95,
      });
    },
  });
}

// ============================================================
// LOAD TURBINE DATA
// ============================================================

export async function initialiseTurbineLayer(map) {
  try {
    const response = await fetch(TURBINE_DATA_URL);

    if (!response.ok) {
      throw new Error(`Turbine GeoJSON request failed: ${response.status}`);
    }

    const geojson = await response.json();

    if (
      geojson.type !== "FeatureCollection" ||
      !Array.isArray(geojson.features)
    ) {
      throw new Error("Invalid turbine GeoJSON");
    }

    const turbineLayer = createTurbineLayer(geojson);

    // --------------------------------------------------------
    // CONTROL TURBINE VISIBILITY
    // --------------------------------------------------------

    function updateTurbineVisibility() {
      const zoom = map.getZoom();

      if (zoom >= TURBINE_MIN_ZOOM) {
        if (!map.hasLayer(turbineLayer)) {
          turbineLayer.addTo(map);
        }
      } else {
        if (map.hasLayer(turbineLayer)) {
          map.removeLayer(turbineLayer);
        }
      }
    }

    // Update visibility whenever zoom changes
    map.on("zoomend", updateTurbineVisibility);

    // Set initial visibility
    updateTurbineVisibility();

    console.log(`Loaded ${geojson.features.length} turbine records`);

    return turbineLayer;
  } catch (error) {
    console.error("Failed to initialise turbine layer:", error);

    return null;
  }
}

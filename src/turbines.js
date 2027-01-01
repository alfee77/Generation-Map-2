// ============================================================
// TURBINES.JS
// Wind Turbines and Wind Farm Boundaries
// Leaflet 2.0
// ============================================================

import { GeoJSON, CircleMarker, LayerGroup } from "leaflet";

// ============================================================
// CONFIGURATION
// ============================================================

const TURBINE_MIN_ZOOM = 10;

const GEOJSON_PATH = `${import.meta.env.BASE_URL}turbines/wind_generation.geojson`;

// ============================================================
// MODULE VARIABLES
// ============================================================

let windGenerationLayer = null;
let turbineLayer = null;
let windFarmLayer = null;

let activeMap = null;
let zoomHandler = null;

// ============================================================
// INITIALISE TURBINE LAYER
// ============================================================

export async function initialiseTurbineLayer(map) {
  if (!map) {
    console.error("Turbine layer: Map instance not provided");

    return null;
  }

  try {
    // ----------------------------------------------------
    // LOAD GEOJSON
    // ----------------------------------------------------

    const response = await fetch(GEOJSON_PATH);

    if (!response.ok) {
      throw new Error(`Failed to load wind GeoJSON: ${response.status}`);
    }

    const geojson = await response.json();

    if (
      geojson.type !== "FeatureCollection" ||
      !Array.isArray(geojson.features)
    ) {
      throw new Error("Invalid GeoJSON FeatureCollection");
    }

    // ----------------------------------------------------
    // REMOVE PREVIOUS LAYERS AND EVENT HANDLERS
    // ----------------------------------------------------

    if (activeMap && zoomHandler) {
      activeMap.off("zoomend", zoomHandler);
    }

    if (activeMap && windGenerationLayer) {
      activeMap.removeLayer(windGenerationLayer);
    }

    activeMap = map;
    zoomHandler = null;

    // ----------------------------------------------------
    // CREATE MAP PANES
    // ----------------------------------------------------

    // Wind farm polygons
    if (!map.getPane("windFarmPane")) {
      map.createPane("windFarmPane");
    }

    map.getPane("windFarmPane").style.zIndex = 410;

    // Turbine points
    if (!map.getPane("windTurbinePane")) {
      map.createPane("windTurbinePane");
    }

    map.getPane("windTurbinePane").style.zIndex = 420;

    // ----------------------------------------------------
    // SEPARATE GEOJSON FEATURES
    // ----------------------------------------------------

    const turbines = geojson.features.filter(
      (feature) => feature.geometry?.type === "Point",
    );

    const windFarms = geojson.features.filter(
      (feature) =>
        feature.geometry?.type === "Polygon" ||
        feature.geometry?.type === "MultiPolygon",
    );

    const cables = geojson.features.filter(
      (feature) =>
        feature.geometry?.type === "LineString" ||
        feature.geometry?.type === "MultiLineString",
    );

    // ----------------------------------------------------
    // CREATE WIND FARM POLYGON LAYER
    // ----------------------------------------------------

    windFarmLayer = new GeoJSON(
      {
        type: "FeatureCollection",
        features: windFarms,
      },
      {
        pane: "windFarmPane",

        style: function (feature) {
          return {
            color: "#B0B0B0",
            weight: 1,
            opacity: 1,

            fillColor: "#B0B0B0",
            fillOpacity: 0.12,

            interactive: true,
          };
        },
      },
    );

    function getTurbineRadius(zoom) {
      const REFERENCE_ZOOM = 15;
      const REFERENCE_RADIUS = 2;

      return REFERENCE_RADIUS * Math.pow(2, zoom - REFERENCE_ZOOM);
    }

    // ----------------------------------------------------
    // CREATE TURBINE POINT LAYER
    // ----------------------------------------------------

    turbineLayer = new GeoJSON(
      {
        type: "FeatureCollection",
        features: turbines,
      },
      {
        pointToLayer: function (feature, latlng) {
          return new CircleMarker(latlng, {
            pane: "windTurbinePane",

            radius: getTurbineRadius(map.getZoom()),

            color: "#000000",

            weight: 0,

            opacity: 1,

            fillColor: "#000000",

            fillOpacity: 1,

            interactive: true,
          });
        },
      },
    );

    // ----------------------------------------------------
    // CREATE CABLE LAYER
    // ----------------------------------------------------

    const cableLayer = new GeoJSON(
      {
        type: "FeatureCollection",
        features: cables,
      },
      {
        style: {
          color: "#B0B0B0",
          weight: 1,
          opacity: 0.5,
        },
      },
    );

    // ----------------------------------------------------
    // COMBINE LAYERS
    // ----------------------------------------------------

    // Polygons first, turbines second.
    // Separate panes guarantee the drawing order.

    windGenerationLayer = new LayerGroup([windFarmLayer, turbineLayer]);

    // Wind farm polygons always visible
    windFarmLayer.addTo(map);

    // Cable always visible
    cableLayer.addTo(map);

    // ----------------------------------------------------
    // ZOOM-DEPENDENT VISIBILITY
    // ----------------------------------------------------

    function updateTurbineVisibility() {
      const zoom = map.getZoom();

      // ========================================
      // 1. CONTROL TURBINE VISIBILITY
      // ========================================

      if (zoom >= TURBINE_MIN_ZOOM) {
        if (!map.hasLayer(turbineLayer)) {
          turbineLayer.addTo(map);
        }
      } else {
        if (map.hasLayer(turbineLayer)) {
          map.removeLayer(turbineLayer);
        }
      }

      // ========================================
      // 2. UPDATE TURBINE CIRCLE SIZES
      // ========================================

      if (zoom >= TURBINE_MIN_ZOOM) {
        const radius = getTurbineRadius(zoom);

        turbineLayer.eachLayer((layer) => {
          if (layer instanceof CircleMarker) {
            layer.setRadius(radius);
          }
        });
      }
    }

    // Apply visibility immediately
    updateTurbineVisibility();

    // Update whenever the map zoom changes
    zoomHandler = updateTurbineVisibility;

    map.on("zoomend", zoomHandler);

    // ----------------------------------------------------
    // CONSOLE OUTPUT
    // ----------------------------------------------------

    console.log("=================================");
    console.log("Wind Generation Layer Loaded");
    console.log("=================================");

    console.log("Turbines:", turbines.length);

    console.log("Wind Farm Polygons:", windFarms.length);

    console.log("Total Features:", geojson.features.length);

    console.log("Minimum Zoom:", TURBINE_MIN_ZOOM);

    console.log("Current Zoom:", map.getZoom());

    // ----------------------------------------------------
    // RETURN LAYER
    // ----------------------------------------------------

    return windGenerationLayer;
  } catch (error) {
    console.error("Error initialising turbine layer:", error);

    return null;
  }
}

// ============================================================
// GET WIND GENERATION LAYER
// ============================================================

export function getTurbineLayer() {
  return windGenerationLayer;
}

// ============================================================
// GET INDIVIDUAL TURBINE LAYER
// ============================================================

export function getIndividualTurbineLayer() {
  return turbineLayer;
}

// ============================================================
// GET WIND FARM POLYGON LAYER
// ============================================================

export function getWindFarmLayer() {
  return windFarmLayer;
}

// ============================================================
// END TURBINES.JS
// ============================================================

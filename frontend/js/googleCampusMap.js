const BENGALURU = { lat: 12.9716, lng: 77.5946 };

export class GoogleCampusMap {
  constructor({ mapEl, emptyEl, searchEl, badgeEl, titleEl, subtitleEl, routeTitleEl, routeSummaryEl, stepsEl }) {
    Object.assign(this, { mapEl, emptyEl, searchEl, badgeEl, titleEl, subtitleEl, routeTitleEl, routeSummaryEl, stepsEl });
    this.map = null;
    this.selectedPlace = null;
    this.currentPosition = null;
    this.routePolylines = [];
    this.destinationMarker = null;
    this.originMarker = null;
    this.streetViewService = null;
  }

  async initialize(apiKey) {
    if (!apiKey) {
      this.showUnavailable(
        "Google Maps key required",
        "Search a Bengaluru college in live Google Maps.",
        "This opens Google Maps directly, so live maps and GPS walking navigation work without adding an API key to this app. The embedded map needs a key to run inside this page.",
      );
      return false;
    }
    try {
      window.gm_authFailure = () => this.showUnavailable(
        "Google Maps key rejected",
        "Google rejected the configured browser key.",
        "Check the key’s HTTP referrer restrictions and make sure Maps JavaScript API, Places API (New), and Routes API are enabled.",
      );
      await this.loadGoogleMaps(apiKey);
      const [{ Map }, { PlaceAutocompleteElement }] = await Promise.all([
        google.maps.importLibrary("maps"), google.maps.importLibrary("places"),
      ]);
      this.map = new Map(this.mapEl, {
        center: BENGALURU, zoom: 12, mapTypeControl: false, fullscreenControl: true,
        streetViewControl: true, mapTypeId: "roadmap", gestureHandling: "greedy",
      });
      const autocomplete = new PlaceAutocompleteElement({ includedRegionCodes: ["in"] });
      autocomplete.placeholder = "Search colleges in Bengaluru";
      autocomplete.locationRestriction = new google.maps.LatLngBounds(
        { lat: 12.72, lng: 77.36 }, { lat: 13.20, lng: 77.86 },
      );
      autocomplete.addEventListener("gmp-select", async ({ placePrediction }) => {
        try {
          const place = placePrediction.toPlace();
          await place.fetchFields({ fields: ["displayName", "formattedAddress", "location", "viewport", "id"] });
          if (!place.location) throw new Error("This result has no map location.");
          this.selectCollege(place);
        } catch (error) { this.showError(error); }
      });
      this.searchEl.replaceChildren(autocomplete);
      this.searchEl.closest(".google-map-search").classList.remove("hidden");
      document.getElementById("btn-map-center").disabled = false;
      this.badgeEl.textContent = "Google Maps · Bengaluru";
      this.emptyEl.classList.add("hidden");
      return true;
    } catch (error) {
      this.showError(error);
      return false;
    }
  }

  loadGoogleMaps(apiKey) {
    if (window.google?.maps?.importLibrary) return Promise.resolve();
    if (window.googleMapsLoading) return window.googleMapsLoading;
    window.googleMapsLoading = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(apiKey)}&v=weekly&loading=async`;
      script.async = true;
      script.onload = resolve;
      script.onerror = () => {
        window.googleMapsLoading = null;
        script.remove();
        reject(new Error("Google Maps failed to load. Check the key and enabled APIs."));
      };
      document.head.append(script);
    });
    return window.googleMapsLoading;
  }

  selectCollege(place) {
    this.selectedPlace = place;
    this.clearRoute();
    this.destinationMarker?.setMap(null);
    this.originMarker?.setMap(null);
    this.destinationMarker = null;
    this.originMarker = null;
    this.titleEl.textContent = place.displayName?.text || "Selected college";
    this.subtitleEl.textContent = place.formattedAddress || "Bengaluru, Karnataka";
    this.routeTitleEl.textContent = `Directions to ${place.displayName?.text || "college"}`;
    this.routeSummaryEl.textContent = "Choose Walk there to calculate a live Google walking route from your location.";
    this.map.panTo(place.location);
    if (place.viewport) this.map.fitBounds(place.viewport);
    else this.map.setZoom(16);
    this.destinationMarker = new google.maps.Marker({ map: this.map, position: place.location, title: place.displayName?.text || "College" });
    document.getElementById("btn-map-location").disabled = false;
    document.getElementById("btn-map-streetview").disabled = false;
    document.getElementById("btn-route-google").disabled = false;
  }

  centerCampus() {
    if (this.selectedPlace?.location) { this.map.panTo(this.selectedPlace.location); this.map.setZoom(16); }
    else this.map?.panTo(BENGALURU);
  }

  async routeFromLocation() {
    if (!this.selectedPlace) return;
    const button = document.getElementById("btn-route-google");
    button.disabled = true;
    this.routeSummaryEl.textContent = "Finding your location and calculating a walking route…";
    try {
      const position = await new Promise((resolve, reject) => {
        if (!navigator.geolocation) return reject(new Error("Location is unavailable in this browser."));
        navigator.geolocation.getCurrentPosition(resolve, () => reject(new Error("Location permission was denied or unavailable.")), { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 });
      });
      this.currentPosition = { lat: position.coords.latitude, lng: position.coords.longitude };
      const { Route } = await google.maps.importLibrary("routes");
      const { routes = [] } = await Route.computeRoutes({
        origin: this.currentPosition, destination: this.selectedPlace.location,
        travelMode: "WALK", fields: ["path", "legs.steps.instructions", "distanceMeters", "durationMillis", "viewport"],
      });
      if (!routes.length) throw new Error("Google Maps found no walking route for these locations.");
      this.clearRoute();
      const route = routes[0];
      this.routePolylines = route.createPolylines({ strokeColor: "#1769e0", strokeOpacity: 0.9, strokeWeight: 6 });
      this.routePolylines.forEach((line) => line.setMap(this.map));
      if (!this.originMarker) this.originMarker = new google.maps.Marker({ map: this.map, title: "Your location" });
      this.originMarker.setPosition(this.currentPosition);
      this.originMarker.setMap(this.map);
      if (route.viewport) this.map.fitBounds(route.viewport);
      const leg = route.legs?.[0];
      const distance = route.distanceMeters >= 1000 ? `${(route.distanceMeters / 1000).toFixed(1)} km` : `${route.distanceMeters} m`;
      const duration = route.durationMillis ? `${Math.round(route.durationMillis / 60000)} min` : "";
      this.routeSummaryEl.textContent = [distance, duration, "Walking route · Google Maps"].filter(Boolean).join(" · ");
      this.stepsEl.replaceChildren(...(leg?.steps || []).map((step) => {
        const li = document.createElement("li");
        li.textContent = step.instructions || step.navigationInstruction?.instructions || "Continue along the route";
        return li;
      }));
      if (!leg?.steps?.length) this.stepsEl.innerHTML = "<li>Follow the blue route shown on the map.</li>";
    } catch (error) { this.showError(error); }
    finally { button.disabled = false; }
  }

  async openStreetView() {
    if (!this.map) return;
    try {
      const [{ StreetViewService }, { StreetViewStatus }] = await Promise.all([
        google.maps.importLibrary("streetView"), google.maps.importLibrary("maps"),
      ]);
      const location = this.currentPosition || this.selectedPlace?.location || this.map.getCenter();
      const service = new StreetViewService();
      service.getPanorama({ location, radius: 120 }, (data, status) => {
        if (status !== StreetViewStatus.OK || !data?.location?.pano) {
          this.routeSummaryEl.textContent = "Street View imagery is not available near this location. Drag Pegman to any blue coverage line to explore available imagery.";
          return;
        }
        const panorama = this.map.getStreetView();
        panorama.setPano(data.location.pano);
        panorama.setVisible(true);
      });
    } catch (error) { this.showError(error); }
  }

  clearRoute() {
    this.routePolylines.forEach((line) => line.setMap(null));
    this.routePolylines = [];
    this.stepsEl.replaceChildren();
  }

  showError(error) {
    console.error("Google Maps feature error:", error);
    this.badgeEl.textContent = "Map service unavailable";
    this.routeSummaryEl.textContent = error?.message || "Google Maps could not complete this request.";
    if (!this.map) {
      this.showUnavailable(
        "Google Maps couldn’t start",
        "Check the Google Maps key and API configuration.",
        "The key must allow this app’s local address and have Maps JavaScript API, Places API (New), and Routes API enabled.",
      );
    }
  }

  showUnavailable(title, message, detail) {
    this.badgeEl.textContent = title;
    this.emptyEl.replaceChildren();
    const icon = document.createElement("span");
    icon.className = "google-map-empty-icon";
    icon.setAttribute("aria-hidden", "true");
    icon.textContent = "⌖";
    const heading = document.createElement("strong");
    heading.textContent = message;
    const explanation = document.createElement("p");
    explanation.textContent = detail;
    const form = document.createElement("form");
    form.className = "google-map-fallback-form";
    const input = document.createElement("input");
    input.type = "search";
    input.name = "college";
    input.placeholder = "College name, e.g. RNS Institute of Technology";
    input.setAttribute("aria-label", "Bengaluru college name");
    input.required = true;
    const search = document.createElement("button");
    search.type = "submit";
    search.className = "btn btn-secondary";
    search.textContent = "Find college";
    const directions = document.createElement("button");
    directions.type = "button";
    directions.className = "btn btn-primary";
    directions.textContent = "Start walking directions";
    directions.addEventListener("click", () => {
      if (!input.reportValidity()) return;
      this.openExternalGoogleMaps(input.value, "directions");
    });
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      if (!input.reportValidity()) return;
      this.openExternalGoogleMaps(input.value, "search");
    });
    form.append(input, search, directions);
    const setup = document.createElement("small");
    setup.className = "google-map-key-note";
    setup.textContent = "For the embedded map: configure GOOGLE_MAPS_API_KEY in backend/.env and restart the server.";
    this.emptyEl.append(icon, heading, explanation, form, setup);
    this.emptyEl.classList.remove("hidden");
    this.searchEl.replaceChildren();
    this.searchEl.closest(".google-map-search").classList.add("hidden");
    document.getElementById("btn-map-center").disabled = true;
    document.getElementById("btn-map-location").disabled = true;
    document.getElementById("btn-map-streetview").disabled = true;
    document.getElementById("btn-route-google").disabled = true;
    this.routeSummaryEl.textContent = "Live maps and directions are unavailable until Google Maps is configured.";
  }

  openExternalGoogleMaps(query, mode) {
    const destination = `${query.trim()}, Bengaluru, Karnataka, India`;
    const url = mode === "directions"
      ? `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destination)}&travelmode=walking&dir_action=navigate`
      : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(destination)}`;
    window.open(url, "_blank", "noopener,noreferrer");
  }

  // Compatibility for existing local indoor navigation code.
  initOrUpdate() {
    if (this.map) this.centerCampus();
  }
  setGraph() {}
  setRoute() {}
  setUserPosition(position) {
    this.currentPosition = position;
    this.originMarker?.setPosition(position);
  }
}


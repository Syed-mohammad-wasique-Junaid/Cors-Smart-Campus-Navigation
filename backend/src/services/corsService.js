const { NtripClient } = require("../../../gnss/ntripClient");

/**
 * Coordinates Survey of India CORS connectivity status and external GNSS rover verification.
 */
class CorsService {
  constructor(env = process.env) {
    this.ntripClient = new NtripClient({
      enabled: String(env.SOI_CORS_ENABLED).toLowerCase() === "true",
      host: env.SOI_CORS_HOST || "",
      port: Number(env.SOI_CORS_PORT || 2101),
      mountpoint: env.SOI_CORS_MOUNTPOINT || "",
      user: env.SOI_CORS_USER || "",
      password: env.SOI_CORS_PASSWORD || "",
      rtcmVersion: env.SOI_CORS_RTCM_VERSION || "3.2",
    });

    this.roverBridge = {
      enabled: String(env.GNSS_ROVER_ENABLED).toLowerCase() === "true",
      host: env.GNSS_ROVER_HOST || null,
      port: env.GNSS_ROVER_PORT ? Number(env.GNSS_ROVER_PORT) : null,
      connected: false,
      lastNmeaFixQuality: null,
      lastUpdateAt: null,
    };
  }

  startIfConfigured() {
    if (this.ntripClient.isConfigured()) {
      this.ntripClient.connect();
    }
  }

  stop() {
    this.ntripClient.disconnect();
  }

  /**
   * Returns true only when an external rover + verified RTCM stream are actively confirmed.
   */
  isVerifiedRoverFixAllowed() {
    return (
      this.ntripClient.headerVerified &&
      this.ntripClient.rtcmFramesReceived > 0 &&
      this.roverBridge.enabled &&
      this.roverBridge.connected
    );
  }

  getStatus() {
    return {
      portalReference: "https://cors.surveyofindia.gov.in",
      ntrip: this.ntripClient.getStatus(),
      roverBridge: {
        ...this.roverBridge,
      },
      rtkCapableRightNow: this.isVerifiedRoverFixAllowed(),
    };
  }
}

module.exports = { CorsService };


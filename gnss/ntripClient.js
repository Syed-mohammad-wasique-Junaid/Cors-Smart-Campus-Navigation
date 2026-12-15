const net = require("net");

/**
 * Parses RTCM3 frames from a Buffer chunk.
 * RTCM3 frame: 0xD3 | 6 reserved bits + 10-bit payload length | payload (12-bit msg type first) | 24-bit CRC
 */
function extractRtcm3MessageTypes(buffer) {
  const types = [];
  let offset = 0;

  while (offset + 6 <= buffer.length) {
    if (buffer[offset] !== 0xd3) {
      offset += 1;
      continue;
    }
    const len = ((buffer[offset + 1] & 0x03) << 8) | buffer[offset + 2];
    const totalFrameLen = 3 + len + 3;
    if (len > 1023 || offset + totalFrameLen > buffer.length) {
      break;
    }
    if (len >= 2) {
      const msgType = (buffer[offset + 3] << 4) | (buffer[offset + 4] >> 4);
      types.push(msgType);
    }
    offset += totalFrameLen;
  }

  return types;
}

/**
 * NTRIP Client for Survey of India CORS caster streams.
 * Strictly configured via environment variables; never fabricates corrections or RTK fixes.
 */
class NtripClient {
  constructor(config = {}) {
    this.enabled = Boolean(config.enabled);
    this.host = config.host || "";
    this.port = Number(config.port || 2101);
    this.mountpoint = config.mountpoint || "";
    this.user = config.user || "";
    this.password = config.password || "";
    this.rtcmVersion = config.rtcmVersion || "3.2";

    this.socket = null;
    this.status = this.isConfigured() ? "DISCONNECTED" : "NOT_CONFIGURED";
    this.lastError = null;
    this.bytesReceived = 0;
    this.rtcmFramesReceived = 0;
    this.observedMessageTypes = new Set();
    this.lastPacketAt = null;
    this.headerVerified = false;
  }

  isConfigured() {
    return Boolean(this.enabled && this.host && this.mountpoint && this.user && this.password);
  }

  getStatus() {
    return {
      configured: this.isConfigured(),
      enabled: this.enabled,
      host: this.host ? `${this.host}:${this.port}` : null,
      mountpoint: this.mountpoint || null,
      rtcmVersion: this.rtcmVersion,
      status: this.status,
      headerVerified: this.headerVerified,
      bytesReceived: this.bytesReceived,
      rtcmFramesReceived: this.rtcmFramesReceived,
      observedMessageTypes: Array.from(this.observedMessageTypes).sort((a, b) => a - b),
      lastPacketAt: this.lastPacketAt,
      lastError: this.lastError,
      note: this.isConfigured()
        ? "RTCM stream alone does not establish RTK Fixed; a compatible GNSS rover must solve carrier-phase ambiguities."
        : "SOI CORS credentials/mountpoint not configured. Running in standard GNSS + indoor QR fallback mode.",
    };
  }

  connect() {
    if (!this.isConfigured()) {
      this.status = "NOT_CONFIGURED";
      return false;
    }
    if (this.socket) {
      return true;
    }

    this.status = "CONNECTING";
    this.lastError = null;
    this.headerVerified = false;

    const auth = Buffer.from(`${this.user}:${this.password}`).toString("base64");
    const request = [
      `GET /${this.mountpoint.replace(/^\/+/, "")} HTTP/1.0`,
      "User-Agent: NTRIP SmartCampusNav/1.0",
      "Accept: */*",
      "Connection: close",
      `Authorization: Basic ${auth}`,
      "",
      "",
    ].join("\r\n");

    const socket = net.createConnection({ host: this.host, port: this.port });
    this.socket = socket;

    socket.setTimeout(15000);

    socket.on("connect", () => {
      socket.write(request);
    });

    socket.on("data", (chunk) => {
      if (!this.headerVerified) {
        const text = chunk.toString("ascii", 0, Math.min(chunk.length, 256));
        if (text.includes("ICY 200 OK") || text.includes("200 OK")) {
          this.headerVerified = true;
          this.status = "STREAMING_RTCM_NO_ROVER";
          return;
        }
        if (text.includes("401") || text.includes("Unauthorized")) {
          this.status = "AUTH_FAILED";
          this.lastError = "NTRIP caster rejected credentials (401 Unauthorized).";
          this.disconnect();
          return;
        }
        if (text.includes("SOURCETABLE")) {
          this.status = "INVALID_MOUNTPOINT";
          this.lastError = "Caster returned SOURCETABLE; verify mountpoint name.";
          this.disconnect();
          return;
        }
      }

      this.bytesReceived += chunk.length;
      this.lastPacketAt = new Date().toISOString();
      const types = extractRtcm3MessageTypes(chunk);
      if (types.length > 0) {
        this.rtcmFramesReceived += types.length;
        for (const t of types) {
          this.observedMessageTypes.add(t);
        }
      }
    });

    socket.on("timeout", () => {
      this.status = "DISCONNECTED";
      this.lastError = "NTRIP socket timeout.";
      this.disconnect();
    });

    socket.on("error", (err) => {
      this.status = "ERROR";
      this.lastError = err.message;
      this.socket = null;
    });

    socket.on("close", () => {
      if (this.status === "CONNECTING" || this.status === "STREAMING_RTCM_NO_ROVER") {
        this.status = "DISCONNECTED";
      }
      this.socket = null;
    });

    return true;
  }

  disconnect() {
    if (this.socket) {
      this.socket.destroy();
      this.socket = null;
    }
    if (this.isConfigured() && this.status !== "ERROR" && this.status !== "AUTH_FAILED") {
      this.status = "DISCONNECTED";
    }
  }
}

module.exports = {
  NtripClient,
  extractRtcm3MessageTypes,
};


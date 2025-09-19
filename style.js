import express from "express";
import bodyParser from "body-parser";
import fs from "fs";
import mqtt from "mqtt";

const app = express();
app.use(bodyParser.json());

let claimedDevices = {}; // { deviceId: owner }
let doctorWebhook = "";  // configurable

// Claim device (unique ownership)
app.post("/api/claim", (req, res) => {
  const { deviceId, owner } = req.body;
  if (claimedDevices[deviceId]) {
    return res.status(400).json({ error: "Device already claimed" });
  }
  claimedDevices[deviceId] = owner;
  return res.json({ status: "claimed", owner });
});

// Set doctor alert webhook
app.post("/api/doctor", (req, res) => {
  doctorWebhook = req.body.webhook;
  res.json({ status: "saved", webhook: doctorWebhook });
});

// Log data endpoint
app.post("/api/data", (req, res) => {
  const { deviceId, hr, spo2 } = req.body;

  // Anomaly check
  const anomaly = hr > 180 || spo2 < 85;

  const logEntry = {
    deviceId,
    hr,
    spo2,
    anomaly,
    ts: new Date().toISOString()
  };

  fs.appendFileSync("./backend/data/logs.json", JSON.stringify(logEntry) + "\n");

  if (anomaly && doctorWebhook) {
    console.log(`⚠ Alert! Sending doctor alert for ${deviceId}`);
    // Example: forward to webhook
    fetch(doctorWebhook, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(logEntry)
    });
  }

  res.json({ status: "ok", anomaly });
});

app.listen(4000, () => {
  console.log("✅ Backend running on http://localhost:4000");
});

// MQTT integration
const mqttClient = mqtt.connect("wss://test.mosquitto.org:8081");

mqttClient.on("connect", () => {
  console.log("📡 Connected to MQTT broker");
  mqttClient.subscribe("wearable/data");
});

mqttClient.on("message", (topic, message) => {
  const payload = JSON.parse(message.toString());
  console.log("📥 MQTT data:", payload);

  // Forward to API internally
  fetch("http://localhost:4000/api/data", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  });
});

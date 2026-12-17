import type { CapacitorConfig } from "@capacitor/cli";

const isCapacitorDev = process.env.CAPACITOR_DEV === "true";

const config: CapacitorConfig = {
  appId: "in.kanak.turnkey",
  appName: "Turnkey 360°",
  webDir: "dist/public",
  server: {
    androidScheme: "https",
    cleartext: isCapacitorDev,
  },
  plugins: {
    CapacitorHttp: {
      enabled: true,
    },
  },
  android: {
    allowMixedContent: isCapacitorDev,
    backgroundColor: "#0f172a",
  },
};

export default config;

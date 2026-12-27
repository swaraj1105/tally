import type { NextConfig } from "next";

// The browser talks to /api/*; Next forwards it to the Python API.
// That keeps one origin (no CORS) and keeps the API address out of the client.
const API = process.env.TALLY_API_URL ?? "http://127.0.0.1:8000";

const config: NextConfig = {
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${API}/:path*` }];
  },
};

export default config;

import express from "express";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { registerFraudRoutes } from "./routes";

describe("fraud route integration", () => {
  it("injects a flash-sale scenario through HTTP and returns a critical blocked incident", async () => {
    const app = express();
    app.use(express.json());
    registerFraudRoutes(app);
    const response = await request(app).post("/api/demo/scenario").send({ scenario: "flash_sale", count: 140 });
    expect(response.status).toBe(200);
    expect(response.body.ok).toBe(true);
    expect(response.body.snapshot.incidents.some((incident: { severity: string; circuitBreaker: { state: string } }) => incident.severity === "CRITICAL" && incident.circuitBreaker.state === "TEMPORARY BLOCK")).toBe(true);
  });
});

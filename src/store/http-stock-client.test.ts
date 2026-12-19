import assert from "node:assert/strict";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { describe, it } from "node:test";
import { HttpStockClient } from "./http-stock-client.js";

async function withServer(
  handler: (req: IncomingMessage, res: ServerResponse) => void,
  run: (baseUrl: string) => Promise<void>,
): Promise<void> {
  const server = createServer(handler);
  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve());
  });
  const address = server.address();
  if (!address || typeof address === "string") {
    throw new Error("server address missing");
  }
  try {
    await run(`http://127.0.0.1:${address.port}`);
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  }
}

describe("HttpStockClient", () => {
  it("returns true when health is ok", async () => {
    await withServer((req, res) => {
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify({ status: "ok" }));
    }, async (baseUrl) => {
      const client = new HttpStockClient({ baseUrl, sleep: async () => undefined });
      assert.equal(await client.health(), true);
    });
  });

  it("returns false when health fails", async () => {
    await withServer((_req, res) => {
      res.statusCode = 503;
      res.end(JSON.stringify({ error: "service_unavailable" }));
    }, async (baseUrl) => {
      const client = new HttpStockClient({
        baseUrl,
        attempts: 1,
        sleep: async () => undefined,
      });
      assert.equal(await client.health(), false);
    });
  });

  it("reads a successful stock batch", async () => {
    await withServer((req, res) => {
      res.setHeader("Content-Type", "application/json");
      res.end(
        JSON.stringify({
          items: [
            {
              part_number: "RL104165",
              warehouses: { DAL: 25, PHX: 28, ATL: 0 },
              as_of: "2026-10-12T08:00:00-05:00",
            },
          ],
          not_found: [],
        }),
      );
    }, async (baseUrl) => {
      const client = new HttpStockClient({ baseUrl, sleep: async () => undefined });
      const readings = await client.getStock(["RL104165"]);
      assert.equal(readings[0]?.status, "ok");
      assert.equal(readings[0]?.warehouses.DAL, 25);
    });
  });

  it("maps a 404 response to not_found", async () => {
    await withServer((_req, res) => {
      res.statusCode = 404;
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify({ error: "not_found", part_number: "RL000000" }));
    }, async (baseUrl) => {
      const client = new HttpStockClient({ baseUrl, sleep: async () => undefined });
      const readings = await client.getStock(["RL000000"]);
      assert.equal(readings[0]?.status, "not_found");
    });
  });

  it("maps missing parts to not_found", async () => {
    await withServer((_req, res) => {
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify({ items: [], not_found: ["RL000000"] }));
    }, async (baseUrl) => {
      const client = new HttpStockClient({ baseUrl, sleep: async () => undefined });
      const readings = await client.getStock(["RL000000"]);
      assert.equal(readings[0]?.status, "not_found");
    });
  });

  it("marks stock unavailable after retries are exhausted", async () => {
    await withServer((_req, res) => {
      res.statusCode = 503;
      res.end(JSON.stringify({ error: "service_unavailable", retry_after_seconds: 0 }));
    }, async (baseUrl) => {
      const client = new HttpStockClient({
        baseUrl,
        attempts: 3,
        sleep: async () => undefined,
      });
      const readings = await client.getStock(["RL104165"]);
      assert.equal(readings[0]?.status, "unavailable");
    });
  });
});

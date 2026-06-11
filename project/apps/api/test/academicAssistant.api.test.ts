import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/app";

const app = createApp();
const walletAddress = "0x0000000000000000000000000000000000000001";

async function devSession() {
  const response = await request(app)
    .post("/api/auth/dev-session")
    .send({ walletAddress })
    .expect(201);
  return response.body.session.accessToken as string;
}

describe("Academic Assistant API", () => {
  it("reports health and blockchain integration status", async () => {
    const response = await request(app).get("/api/health").expect(200);

    expect(response.body.status).toBe("ok");
    expect(response.body.blockchain.contracts).toBeTruthy();
  });

  it("rejects unauthenticated protected endpoints", async () => {
    await request(app).get("/api/announcements").expect(401);
  });

  it("creates a developer session outside production", async () => {
    const response = await request(app)
      .post("/api/auth/dev-session")
      .send({ walletAddress })
      .expect(201);

    expect(response.body.session.accessToken).toBeTruthy();
    expect(response.body.session.principal.walletAddress).toBe(walletAddress);
  });

  it("lists permitted announcements and answers chat from permitted context", async () => {
    const token = await devSession();

    const feed = await request(app)
      .get("/api/announcements")
      .set("Authorization", `Bearer ${token}`)
      .expect(200);
    expect(feed.body.announcements.length).toBeGreaterThan(0);

    const chat = await request(app)
      .post("/api/chat")
      .set("Authorization", `Bearer ${token}`)
      .send({ message: "When is the midterm exam?" })
      .expect(200);

    expect(chat.body.answer).toMatch(/midterm|exam/i);
    expect(chat.body.permission.filteredBeforeRetrieval).toBe(true);
  });

  it("publishes announcements, acknowledges them, and registers documents", async () => {
    const token = await devSession();

    const created = await request(app)
      .post("/api/announcements")
      .set("Authorization", `Bearer ${token}`)
      .send({
        title: "Room change",
        body: "Tomorrow's lecture is in room A102.",
        groupIds: ["MF1"],
        category: "schedule",
      })
      .expect(201);

    expect(created.body.announcement.metadata.contentHash).toMatch(/^sha256:/);

    const ack = await request(app)
      .post(`/api/acknowledgments/${created.body.announcement.id}`)
      .set("Authorization", `Bearer ${token}`)
      .expect(201);
    expect(ack.body.acknowledgment.subjectId).toBe(
      created.body.announcement.id,
    );

    const document = await request(app)
      .post("/api/documents")
      .set("Authorization", `Bearer ${token}`)
      .send({
        title: "Exercise sheet",
        description: "Merkle tree exercises",
        groupIds: ["MF1"],
        checksum:
          "sha256:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
      })
      .expect(201);

    const verification = await request(app)
      .post("/api/documents/verify")
      .set("Authorization", `Bearer ${token}`)
      .send({
        documentId: document.body.document.id,
        checksum: document.body.document.checksum,
      })
      .expect(200);

    expect(verification.body.verification.status).toBe("valid");
  });

  it("validates malformed chat payloads", async () => {
    const token = await devSession();

    await request(app)
      .post("/api/chat")
      .set("Authorization", `Bearer ${token}`)
      .send({ message: "" })
      .expect(400);
  });
});

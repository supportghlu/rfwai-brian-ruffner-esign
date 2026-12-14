import express from "express";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const config = JSON.parse(fs.readFileSync(path.join(__dirname, "config.json"), "utf8"));
const STATE_PATH = path.join(__dirname, "data", "state.json");
const AGREEMENT = fs.readFileSync(path.join(__dirname, "agreement-snippet.html"), "utf8");
const LAYOUT = fs.readFileSync(path.join(__dirname, "views", "layout.html"), "utf8");

function readState() {
  return JSON.parse(fs.readFileSync(STATE_PATH, "utf8"));
}
function writeState(s) {
  fs.writeFileSync(STATE_PATH, JSON.stringify(s, null, 2));
}
function esc(s) {
  return String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
function render(title, body) {
  return LAYOUT.replaceAll("{{TITLE}}", esc(title)).replaceAll("{{BODY}}", body);
}
function renderSignatures(state) {
  const clientSig =
    state.status === "completed" && state.clientSignature
      ? '<img src="' + state.clientSignature + '" alt="Brian signature"/>'
      : '<span class="small">Awaiting signature</span>';
  let clientDate = "______________________";
  if (state.status === "completed" && state.clientSignedAt) {
    clientDate =
      new Date(state.clientSignedAt).toLocaleString("en-US", {
        timeZone: "America/New_York",
        dateStyle: "long",
        timeStyle: "short",
      }) + " ET";
  }
  const clientTitle = state.clientTitle || "______________________";
  return (
    "<h2>Signatures</h2>" +
    "<p>By signing below, the Parties agree to the terms of this Agreement.</p>" +
    '<div class="sigs">' +
    '<div class="sig"><div class="lbl">Client</div><div class="co">' +
    esc(config.client.company) +
    '</div><div class="sigbox">' +
    clientSig +
    '</div><div class="small">Signature</div><div class="row">Name: ' +
    esc(config.client.name) +
    '</div><div class="row">Title: ' +
    esc(clientTitle) +
    '</div><div class="row">Date: ' +
    esc(clientDate) +
    '</div><div class="row small">Email: ' +
    esc(config.client.email) +
    "</div></div>" +
    '<div class="sig"><div class="lbl">Service provider</div><div class="co">' +
    esc(config.company.company) +
    '</div><div class="sigbox"><img src="' +
    config.orienSignatureDataUrl +
    '" alt="Orien Daly signature"/></div><div class="small">Signed electronically</div><div class="row">Name: ' +
    esc(config.company.name) +
    '</div><div class="row">Title: ' +
    esc(config.company.title) +
    '</div><div class="row">Date: ' +
    esc(config.company.signedDisplay) +
    "</div></div></div>"
  );
}

const app = express();
app.use(express.json({ limit: "2mb" }));
app.use("/public", express.static(path.join(__dirname, "public")));

app.get("/", (_req, res) => {
  res.type("html").send(
    render(
      "RankFirstWithAI eSign",
      '<div class="card ui"><h1 class="home-title">Signing portal</h1><p>Use the private signing link that was sent to you.</p></div>'
    )
  );
});

app.get("/sign/:token", (req, res) => {
  if (req.params.token !== config.signToken) {
    return res
      .status(404)
      .type("html")
      .send(
        render(
          "Not found",
          '<div class="card ui"><h1 class="home-title">Link not found</h1><p>This signing link is invalid or expired.</p></div>'
        )
      );
  }
  const state = readState();
  if (state.status === "completed") return res.redirect("/completed/" + config.signToken);
  let panel = fs.readFileSync(path.join(__dirname, "views", "sign-panel.html"), "utf8");
  panel = panel
    .replaceAll("{{CLIENT_NAME}}", esc(config.client.name))
    .replaceAll("{{CLIENT_COMPANY}}", esc(config.client.company))
    .replaceAll("{{CLIENT_EMAIL}}", esc(config.client.email));
  const body =
    '<div class="card"><span class="badge wait">Awaiting your signature</span>' +
    '<p class="ui" style="margin-top:12px">Hi Brian — please read the full agreement below, then sign. The document is fully readable on this page (no blur / no broken gate).</p>' +
    AGREEMENT +
    renderSignatures(state) +
    "</div>" +
    panel +
    "<script>window.__SIGN_TOKEN__=" +
    JSON.stringify(config.signToken) +
    ";window.__SIGN_EMAIL__=" +
    JSON.stringify(config.client.email) +
    ';</script><script src="/public/sign.js"></script>';
  res.type("html").send(render("Sign · Domain and Hosting Ownership Agreement", body));
});

app.get("/completed/:token", (req, res) => {
  if (req.params.token !== config.signToken) return res.status(404).send("Not found");
  const state = readState();
  if (state.status !== "completed") return res.redirect("/sign/" + config.signToken);
  const body =
    '<div class="card"><span class="badge">Completed</span>' +
    '<p class="ui" style="margin-top:12px">This agreement has been signed by both parties. A completed copy is saved below with both signatures, the signer email, and the signing timestamp.</p>' +
    AGREEMENT +
    renderSignatures(state) +
    '<p class="meta">Signer email: ' +
    esc(config.client.email) +
    " · Signed at: " +
    esc(state.clientSignedAt) +
    " · Typed name: " +
    esc(state.clientTypedName) +
    "</p></div>";
  res.type("html").send(render("Completed · Domain and Hosting Ownership Agreement", body));
});

app.post("/api/sign/:token", (req, res) => {
  if (req.params.token !== config.signToken) return res.status(404).json({ error: "Not found" });
  const state = readState();
  if (state.status === "completed") return res.status(409).json({ error: "Already signed" });
  const { typedName, title, signature, consent, email } = req.body || {};
  if (!consent) return res.status(400).json({ error: "Consent required" });
  if (!typedName || !String(typedName).trim()) return res.status(400).json({ error: "Name required" });
  if (!signature || typeof signature !== "string" || !signature.startsWith("data:image/")) {
    return res.status(400).json({ error: "Signature image required" });
  }
  if (signature.length > 1500000) return res.status(400).json({ error: "Signature too large" });
  const next = {
    status: "completed",
    clientSignature: signature,
    clientSignedAt: new Date().toISOString(),
    clientTitle: title || "",
    clientTypedName: String(typedName).trim(),
    email: email || config.client.email,
    ip: req.headers["x-forwarded-for"] || req.socket.remoteAddress || null,
    userAgent: req.headers["user-agent"] || null,
  };
  writeState(next);
  const snap =
    render(
      "Completed Agreement",
      '<div class="card">' +
        AGREEMENT +
        renderSignatures(next) +
        '<p class="meta">Signer email: ' +
        esc(next.email) +
        " · Signed at: " +
        esc(next.clientSignedAt) +
        " · Typed name: " +
        esc(next.clientTypedName) +
        "</p></div>"
    );
  fs.writeFileSync(path.join(__dirname, "data", "completed.html"), snap);
  fs.writeFileSync(path.join(__dirname, "data", "completed.json"), JSON.stringify(next, null, 2));
  res.json({ ok: true, signedAt: next.clientSignedAt });
});

app.post("/api/reset/:admin", (req, res) => {
  if (req.params.admin !== config.adminToken) return res.status(404).json({ error: "Not found" });
  writeState({
    status: "pending",
    clientSignature: null,
    clientSignedAt: null,
    clientTitle: null,
    clientTypedName: null,
    ip: null,
    userAgent: null,
  });
  for (const f of ["completed.html", "completed.json"]) {
    const p = path.join(__dirname, "data", f);
    if (fs.existsSync(p)) fs.unlinkSync(p);
  }
  res.json({ ok: true, status: "pending" });
});

app.get("/api/status/:admin", (req, res) => {
  if (req.params.admin !== config.adminToken) return res.status(404).json({ error: "Not found" });
  const state = readState();
  res.json({
    status: state.status,
    clientSignedAt: state.clientSignedAt,
    clientTypedName: state.clientTypedName,
    email: state.email || config.client.email,
    signPath: "/sign/" + config.signToken,
  });
});

app.listen(config.port, "0.0.0.0", () => {
  console.log("esign listening on", config.port);
  console.log("SIGN_PATH=/sign/" + config.signToken);
  console.log("ADMIN=" + config.adminToken);
});

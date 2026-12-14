(function () {
  var cfg = window.__ESIGN__;
  var mode = "draw";
  var hasInk = false;
  var canvas = document.getElementById("sigCanvas");
  var ctx = canvas.getContext("2d");
  ctx.strokeStyle = "#111";
  ctx.lineWidth = 2.2;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  function showMsg(text, isErr) {
    var msg = document.getElementById("msg");
    msg.style.display = "block";
    msg.className = isErr ? "err" : "okmsg";
    msg.style.color = isErr ? "#b42318" : "#0a7a3e";
    msg.textContent = text;
  }

  function setCompleted(payload) {
    document.body.classList.add("is-completed");
    document.getElementById("pendingBadge").style.display = "none";
    document.getElementById("doneBadge").style.display = "inline-block";
    document.getElementById("completedBanner").style.display = "block";
    var box = document.getElementById("clientSigBox");
    box.innerHTML = "";
    var img = document.createElement("img");
    img.src = payload.clientSignature;
    img.alt = "Brian signature";
    box.appendChild(img);
    document.getElementById("clientTitleView").textContent = payload.clientTitle || "______________________";
    var d = payload.clientSignedAt
      ? new Date(payload.clientSignedAt).toLocaleString("en-US", {
          timeZone: "America/New_York",
          dateStyle: "long",
          timeStyle: "short",
        }) + " ET"
      : "______________________";
    document.getElementById("clientDateView").textContent = d;
  }

  function pos(e) {
    var r = canvas.getBoundingClientRect();
    var t = e.touches ? e.touches[0] : e;
    return {
      x: (t.clientX - r.left) * (canvas.width / r.width),
      y: (t.clientY - r.top) * (canvas.height / r.height),
    };
  }
  var drawing = false;
  function start(e) {
    e.preventDefault();
    drawing = true;
    var p = pos(e);
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
  }
  function move(e) {
    if (!drawing) return;
    e.preventDefault();
    var p = pos(e);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
    hasInk = true;
  }
  function end() {
    drawing = false;
  }
  canvas.addEventListener("mousedown", start);
  canvas.addEventListener("mousemove", move);
  window.addEventListener("mouseup", end);
  canvas.addEventListener("touchstart", start, { passive: false });
  canvas.addEventListener("touchmove", move, { passive: false });
  canvas.addEventListener("touchend", end);

  function setMode(m) {
    mode = m;
    document.getElementById("tabDraw").classList.toggle("on", m === "draw");
    document.getElementById("tabType").classList.toggle("on", m === "type");
    document.getElementById("drawWrap").style.display = m === "draw" ? "block" : "none";
    document.getElementById("typeWrap").style.display = m === "type" ? "block" : "none";
    if (m === "type") {
      document.getElementById("typeWrap").textContent =
        document.getElementById("typedName").value || "";
    }
  }
  document.getElementById("tabDraw").onclick = function () {
    setMode("draw");
  };
  document.getElementById("tabType").onclick = function () {
    setMode("type");
  };
  document.getElementById("typedName").addEventListener("input", function () {
    if (mode === "type") document.getElementById("typeWrap").textContent = this.value || "";
  });
  document.getElementById("clearBtn").onclick = function () {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    hasInk = false;
    document.getElementById("typeWrap").textContent =
      document.getElementById("typedName").value || "";
  };
  document.getElementById("consent").addEventListener("change", function () {
    document.getElementById("submitBtn").disabled = !this.checked;
  });

  function typedToDataUrl() {
    var c = document.createElement("canvas");
    c.width = 800;
    c.height = 160;
    var g = c.getContext("2d");
    g.fillStyle = "#fff";
    g.fillRect(0, 0, 800, 160);
    g.fillStyle = "#111";
    g.font = "48px 'Segoe Script', 'Bradley Hand', cursive";
    g.fillText(document.getElementById("typedName").value || "", 24, 95);
    return c.toDataURL("image/png");
  }

  async function loadExisting() {
    try {
      var local = localStorage.getItem(cfg.storageKey);
      if (local) {
        var parsed = JSON.parse(local);
        if (parsed && parsed.status === "completed" && parsed.clientSignature) {
          setCompleted(parsed);
          return;
        }
      }
    } catch (e) {}
    try {
      var res = await fetch(cfg.statusUrl + "?t=" + Date.now(), { cache: "no-store" });
      if (res.ok) {
        var remote = await res.json();
        if (remote.status === "completed" && remote.clientSignature) {
          setCompleted(remote);
          localStorage.setItem(cfg.storageKey, JSON.stringify(remote));
        }
      }
    } catch (e) {}
  }

  async function submitSign() {
    var consent = document.getElementById("consent").checked;
    if (!consent) {
      showMsg("Please tick the consent box to enable signing.", true);
      return;
    }
    var typedName = (document.getElementById("typedName").value || "").trim();
    if (!typedName) {
      showMsg("Please type your full legal name.", true);
      return;
    }
    var signature;
    if (mode === "draw") {
      if (!hasInk) {
        showMsg("Please draw your signature, or switch to Type.", true);
        return;
      }
      signature = canvas.toDataURL("image/png");
    } else {
      signature = typedToDataUrl();
    }
    var title = (document.getElementById("title").value || "").trim();
    var payload = {
      status: "completed",
      token: cfg.token,
      clientTypedName: typedName,
      clientTitle: title,
      clientSignature: signature,
      clientSignedAt: new Date().toISOString(),
      email: cfg.email,
      agreement: "Domain and Hosting Ownership Agreement",
      parties: "RankFirstWithAI and NoLIMIT Performance, LLC",
    };
    var btn = document.getElementById("submitBtn");
    btn.disabled = true;
    btn.textContent = "Submitting…";
    var saved = false;
    var saveErrors = [];

    // 1) Email RankFirstWithAI a copy (FormSubmit)
    try {
      var formBody = {
        _subject: "SIGNED: Brian Ruffner Domain and Hosting Ownership Agreement",
        _template: "table",
        name: typedName,
        email: cfg.email,
        title: title,
        signedAt: payload.clientSignedAt,
        token: cfg.token,
        signatureDataUrl: signature.slice(0, 1500) + "…(truncated for email; full image in JSON attachment field)",
        signatureFull: signature,
        message:
          "Brian D. Ruffner signed the Domain and Hosting Ownership Agreement. Full signature image is in signatureFull.",
      };
      var fr = await fetch(cfg.formEndpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify(formBody),
      });
      if (fr.ok) {
        saved = true;
      } else {
        var ft = await fr.text();
        saveErrors.push("formsubmit HTTP " + fr.status + " " + ft.slice(0, 180));
      }
    } catch (e) {
      saveErrors.push("formsubmit " + (e && e.message ? e.message : String(e)));
    }

    // 2) Always persist locally so the completed view is durable in this browser
    try {
      localStorage.setItem(cfg.storageKey, JSON.stringify(payload));
    } catch (e) {}

    // 3) Also stash a downloadable completed JSON for the signer / RFWAI
    try {
      var blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
      var a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "Brian-Ruffner-Domain-Hosting-Agreement-SIGNED.json";
      a.rel = "noopener";
      // Auto-download so a file exists outside the page
      a.click();
      URL.revokeObjectURL(a.href);
      saved = true;
    } catch (e) {
      saveErrors.push("download " + (e && e.message ? e.message : String(e)));
    }

    if (!saved) {
      showMsg("Could not save the signature. " + saveErrors.join(" | "), true);
      btn.disabled = false;
      btn.textContent = "Sign agreement";
      return;
    }

    setCompleted(payload);
    showMsg(
      "Signed and saved. A JSON copy downloaded, and RankFirstWithAI was notified by email." +
        (saveErrors.length ? " Notes: " + saveErrors.join(" | ") : ""),
      false
    );
  }

  document.getElementById("submitBtn").onclick = submitSign;
  loadExisting();
})();

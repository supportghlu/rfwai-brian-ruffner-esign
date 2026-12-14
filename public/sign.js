(function () {
  const token = window.__SIGN_TOKEN__;
  const email = window.__SIGN_EMAIL__;
  let mode = "draw";
  const canvas = document.getElementById("sigCanvas");
  const ctx = canvas.getContext("2d");
  let drawing = false, hasInk = false;
  ctx.strokeStyle = "#111";
  ctx.lineWidth = 2.2;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  function pos(e) {
    const r = canvas.getBoundingClientRect();
    const t = e.touches ? e.touches[0] : e;
    return {
      x: (t.clientX - r.left) * (canvas.width / r.width),
      y: (t.clientY - r.top) * (canvas.height / r.height),
    };
  }
  function start(e) {
    e.preventDefault();
    drawing = true;
    const p = pos(e);
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
  }
  function move(e) {
    if (!drawing) return;
    e.preventDefault();
    const p = pos(e);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
    hasInk = true;
  }
  function end() { drawing = false; }
  canvas.addEventListener("mousedown", start);
  canvas.addEventListener("mousemove", move);
  window.addEventListener("mouseup", end);
  canvas.addEventListener("touchstart", start, { passive: false });
  canvas.addEventListener("touchmove", move, { passive: false });
  canvas.addEventListener("touchend", end);

  window.setMode = function (m) {
    mode = m;
    document.getElementById("tabDraw").classList.toggle("on", m === "draw");
    document.getElementById("tabType").classList.toggle("on", m === "type");
    document.getElementById("drawWrap").style.display = m === "draw" ? "block" : "none";
    document.getElementById("typeWrap").style.display = m === "type" ? "block" : "none";
    if (m === "type") {
      document.getElementById("typeWrap").textContent =
        document.getElementById("typedName").value || "";
    }
  };
  document.getElementById("typedName").addEventListener("input", function () {
    if (mode === "type") {
      document.getElementById("typeWrap").textContent = this.value || "";
    }
  });
  window.clearSig = function () {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    hasInk = false;
    document.getElementById("typeWrap").textContent =
      document.getElementById("typedName").value || "";
  };
  function typedToDataUrl() {
    const c = document.createElement("canvas");
    c.width = 800;
    c.height = 160;
    const g = c.getContext("2d");
    g.fillStyle = "#fff";
    g.fillRect(0, 0, 800, 160);
    g.fillStyle = "#111";
    g.font = "48px 'Segoe Script', 'Bradley Hand', cursive";
    g.fillText(document.getElementById("typedName").value || "", 24, 95);
    return c.toDataURL("image/png");
  }
  window.submitSign = async function () {
    const msg = document.getElementById("msg");
    msg.style.display = "none";
    if (!document.getElementById("consent").checked) {
      msg.textContent = "Please tick the consent box to continue.";
      msg.className = "err";
      msg.style.display = "block";
      return;
    }
    const typedName = (document.getElementById("typedName").value || "").trim();
    if (!typedName) {
      msg.textContent = "Please type your full legal name.";
      msg.className = "err";
      msg.style.display = "block";
      return;
    }
    let signature;
    if (mode === "draw") {
      if (!hasInk) {
        msg.textContent = "Please draw your signature, or switch to Type.";
        msg.className = "err";
        msg.style.display = "block";
        return;
      }
      signature = canvas.toDataURL("image/png");
    } else {
      signature = typedToDataUrl();
    }
    const btn = document.getElementById("submitBtn");
    btn.disabled = true;
    btn.textContent = "Submitting…";
    try {
      const r = await fetch("/api/sign/" + token, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          typedName: typedName,
          title: (document.getElementById("title").value || "").trim(),
          signature: signature,
          consent: true,
          email: email,
        }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "Sign failed");
      location.href = "/completed/" + token;
    } catch (e) {
      msg.textContent = e.message || String(e);
      msg.className = "err";
      msg.style.display = "block";
      btn.disabled = false;
      btn.textContent = "Sign agreement";
    }
  };
})();

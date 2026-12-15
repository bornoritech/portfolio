(function () {
        "use strict";
        var reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

        /* ==========================================================
           Motor de springs — parâmetros da Apple:
           damping ratio + response (s). Integração semi-implícita
           com substeps; anima SEMPRE do valor atual em tela e pode
           ser re-direcionado no meio do voo sem salto (a velocidade
           é carregada através do re-target).
           ========================================================== */
        function Spring(response, dampingRatio, onUpdate) {
          this.x = 0; this.v = 0; this.target = 0;
          this.onUpdate = onUpdate || null;
          this.raf = null; this.last = 0;
          this.setParams(response, dampingRatio);
        }
        Spring.prototype.setParams = function (response, dampingRatio) {
          var omega = (2 * Math.PI) / response;
          this.k = omega * omega;          // massa = 1
          this.c = 2 * dampingRatio * omega;
        };
        Spring.prototype.setTarget = function (target, velocity) {
          if (typeof velocity === "number") this.v = velocity;
          this.target = target;
          this.start();
        };
        Spring.prototype.snap = function (value) {
          this.stop(); this.x = value; this.v = 0; this.target = value;
          if (this.onUpdate) this.onUpdate(this.x);
        };
        Spring.prototype.stop = function () {
          if (this.raf !== null) { cancelAnimationFrame(this.raf); this.raf = null; }
        };
        Spring.prototype.start = function () {
          if (this.raf !== null || reducedMotion.matches) {
            if (reducedMotion.matches) { this.x = this.target; this.v = 0; if (this.onUpdate) this.onUpdate(this.x); }
            return;
          }
          var self = this;
          this.last = performance.now();
          var frame = function (now) {
            var dt = Math.min((now - self.last) / 1000, 0.034);
            self.last = now;
            var steps = 3, h = dt / steps, i;
            for (i = 0; i < steps; i++) {
              var force = -self.k * (self.x - self.target) - self.c * self.v;
              self.v += force * h;
              self.x += self.v * h;
            }
            if (self.onUpdate) self.onUpdate(self.x);
            if (Math.abs(self.x - self.target) < 0.0008 && Math.abs(self.v) < 0.0008) {
              self.x = self.target; self.v = 0; self.raf = null;
              if (self.onUpdate) self.onUpdate(self.x);
              return;
            }
            self.raf = requestAnimationFrame(frame);
          };
          this.raf = requestAnimationFrame(frame);
        };

        /* ---------- Feedback imediato no pointer-down ---------- */
        document.querySelectorAll(".btn, .contact-item, .nav-links a").forEach(function (el) {
          el.addEventListener("pointerdown", function () { el.classList.add("pressed"); }, { passive: true });
          ["pointerup", "pointercancel", "pointerleave"].forEach(function (type) {
            el.addEventListener(type, function () { el.classList.remove("pressed"); }, { passive: true });
          });
        });

        /* ---------- Nav: scroll edge (sombra surge ao rolar) ---------- */
        var nav = document.getElementById("siteNav");
        var onScroll = function () { nav.classList.toggle("scrolled", window.scrollY > 10); };
        window.addEventListener("scroll", onScroll, { passive: true });
        onScroll();

        /* ---------- Reveal com spring interrompível ----------
           O spring pode ser re-direcionado no meio do voo e o input
           nunca é travado. A revelação NÃO depende só do
           IntersectionObserver: uma varredura por posição (init,
           scroll, resize, load) revela tudo o que está na tela, já
           passou dela ou está prestes a entrar — e um failsafe por
           tempo garante que nenhum conteúdo fique invisível. */
        var revealEls = Array.prototype.slice.call(document.querySelectorAll("[data-reveal]"));
        if (reducedMotion.matches) {
          revealEls.forEach(function (el) { el.classList.add("rv-static"); el.style.opacity = "1"; });
        } else {
          var revealPending = [];
          revealEls.forEach(function (el, index) {
            el.classList.add("rv");
            el.style.transform = "translateY(26px)";
            var spring = new Spring(0.42, 1.0, function (p) {
              el.style.opacity = String(Math.max(0, Math.min(1, p)));
              el.style.transform = "translateY(" + ((1 - p) * 26).toFixed(2) + "px)";
            });
            spring.x = 0; spring.target = 0;
            el._spring = spring;
            el._revealed = false;
            el._delay = (index % 4) * 55;
            revealPending.push(el);
          });
          var revealOne = function (el) {
            if (el._revealed) return;
            el._revealed = true;
            var delay = el._delay || 0;
            if (delay > 0) setTimeout(function () { el._spring.setTarget(1); }, delay);
            else el._spring.setTarget(1);
          };
          var scanReveals = function () {
            var limit = window.innerHeight * 1.9; // tela + folga generosa abaixo
            revealPending = revealPending.filter(function (el) {
              var r = el.getBoundingClientRect();
              if (r.top < limit && r.bottom > -240) { revealOne(el); return false; }
              return true;
            });
          };
          var scanQueued = false;
          var queueScan = function () {
            if (scanQueued) return;
            scanQueued = true;
            requestAnimationFrame(function () { scanQueued = false; scanReveals(); });
          };
          scanReveals();
          window.addEventListener("scroll", queueScan, { passive: true });
          window.addEventListener("resize", queueScan, { passive: true });
          window.addEventListener("load", queueScan);
          setTimeout(scanReveals, 600);
          // Failsafe: após 3,5s, nada permanece escondido.
          setTimeout(function () {
            revealPending.forEach(revealOne);
            revealPending = [];
          }, 3500);
          reducedMotion.addEventListener && reducedMotion.addEventListener("change", function () {
            if (reducedMotion.matches) {
              revealPending.forEach(function (el) {
                if (el._spring) el._spring.stop();
                el.style.opacity = "1"; el.style.transform = "none";
              });
              revealPending = [];
            }
          });
        }

        /* ---------- Toast com spring (materialize, não só fade) ---------- */
        var toast = document.getElementById("toast");
        var toastTimer = null;
        var toastSpring = new Spring(0.36, 1.0, function (p) {
          toast.style.opacity = String(Math.max(0, Math.min(1, p)));
          toast.style.transform = "translate(-50%, " + ((1 - p) * 18).toFixed(2) + "px) scale(" + (0.96 + 0.04 * p).toFixed(3) + ")";
          toast.style.backdropFilter = "blur(" + (20 * p).toFixed(1) + "px) saturate(180%)";
        });
        function showToast(msg) {
          toast.textContent = msg;
          toastSpring.setTarget(1); // re-chamar no meio reverte do valor atual
          clearTimeout(toastTimer);
          toastTimer = setTimeout(function () { toastSpring.setTarget(0); }, 3200);
        }

        /* ---------- Copiar e-mail ---------- */
        function fallbackCopy(text) {
          var ta = document.createElement("textarea");
          ta.value = text;
          ta.style.position = "fixed"; ta.style.opacity = "0";
          document.body.appendChild(ta);
          ta.select();
          try { document.execCommand("copy"); } catch (e) {}
          document.body.removeChild(ta);
        }
        document.querySelectorAll("[data-copy]").forEach(function (el) {
          el.addEventListener("click", function () {
            var text = el.getAttribute("data-copy");
            function done() { showToast("E-mail copiado: " + text); }
            if (navigator.clipboard && navigator.clipboard.writeText) {
              navigator.clipboard.writeText(text).then(done, function () { fallbackCopy(text); done(); });
            } else { fallbackCopy(text); done(); }
          });
        });
      })();

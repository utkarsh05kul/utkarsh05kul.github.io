document.addEventListener("DOMContentLoaded", () => {
    // 1. Create the custom light-theme cursor circle
    const cursor = document.createElement("div");
    cursor.className = "cursor";
    document.body.appendChild(cursor);

    const pcb = document.getElementById("pcb");
    let highlight = null;
    let lastHx = "-100px";
    let lastHy = "-100px";

    // 2. Clone #pcb as a red overlay layer so only the hovered circle turns red
    function syncHighlight() {
        if (!pcb) return;
        if (highlight) highlight.remove();

        highlight = pcb.cloneNode(true);
        highlight.id = "pcb-highlight";
        highlight.setAttribute("aria-hidden", "true");
        // Clear inline dash offsets added by pcb.draw(duration) so cloned paths stay visible
        highlight.querySelectorAll("path").forEach((p) => {
            p.style.strokeDasharray = "";
            p.style.strokeDashoffset = "";
        });
        // Drop moving dots from the red hover clone
        highlight.querySelectorAll(".pcb-pulse").forEach((dot) => dot.remove());
        // Preserve active switch/lamp state when rebuilt on resize/zoom
        if (document.body.classList.contains("lamp-on")) {
            highlight.querySelectorAll(".pcb-component-switch, .pcb-component-led, .pcb-component-lamp")
                .forEach((el) => el.classList.add("active"));
        }
        highlight.style.setProperty("--hx", lastHx);
        highlight.style.setProperty("--hy", lastHy);
        pcb.after(highlight);
    }

    syncHighlight();
    document.addEventListener("pcb:redrawn", syncHighlight);

    const root = document.documentElement;
    const PCB_SELECTOR = "#pcb .pcb-wire path, #pcb .pcb-component, #pcb .pcb-component *";

    function hitWireAt(px, py) {
        return document.elementsFromPoint(px, py).some((el) => el.matches(PCB_SELECTOR));
    }

    function isCircleTouchingWire(cx, cy, r) {
        if (hitWireAt(cx, cy)) return true;

        // Check 12 points around the circle perimeter + 6 inner points
        for (let i = 0; i < 12; i++) {
            const a = (i * Math.PI) / 6;
            if (hitWireAt(cx + Math.cos(a) * r, cy + Math.sin(a) * r)) return true;
        }
        for (let i = 0; i < 6; i++) {
            const a = (i * Math.PI) / 3;
            if (hitWireAt(cx + Math.cos(a) * (r * 0.5), cy + Math.sin(a) * (r * 0.5))) return true;
        }
        return false;
    }

    document.addEventListener("mousemove", (e) => {
        const x = e.clientX;
        const y = e.clientY;

        // Move the custom cursor
        cursor.style.opacity = "1";
        cursor.style.left = `${x}px`;
        cursor.style.top = `${y}px`;

        // Shift wire shadow away from the cursor (light source effect)
        const nx = (x / window.innerWidth - 0.5) * 2;
        const ny = (y / window.innerHeight - 0.5) * 2;

        root.style.setProperty("--wire-sx", `${(-nx * 10).toFixed(1)}px`);
        root.style.setProperty("--wire-sy", `${(-ny * 10).toFixed(1)}px`);
        root.style.setProperty("--wire-hx", `${(nx * 1.5).toFixed(1)}px`);
        root.style.setProperty("--wire-hy", `${(ny * 1.5).toFixed(1)}px`);

        // Drive fluid background glow & parallax from mouse position
        root.style.setProperty("--mouse-x", `${x}px`);
        root.style.setProperty("--mouse-y", `${y}px`);
        root.style.setProperty("--bg-mx", `${(nx * 45).toFixed(1)}px`);
        root.style.setProperty("--bg-my", `${(ny * 45).toFixed(1)}px`);

        // Position the red clip-path spotlight on #pcb-highlight (page coordinates)
        lastHx = `${e.pageX}px`;
        lastHy = `${e.pageY}px`;
        if (highlight) {
            highlight.style.setProperty("--hx", lastHx);
            highlight.style.setProperty("--hy", lastHy);
        }

        // Trigger when any part of the circle touches a wire or component
        const radius = document.body.classList.contains("wire-hover") ? 24 : 16;
        document.body.classList.toggle("wire-hover", isCircleTouchingWire(x, y, radius));
    });

    // Forward clicks to the PCB switch even when transparent z-index: 2 wrappers sit above it
    document.addEventListener("click", (e) => {
        const switchSelector = "#pcb .pcb-component-switch, #pcb-mobile .pcb-component-switch";
        if (e.target.closest(`a, button, input, textarea, select, ${switchSelector}`)) return;

        const hit = document.elementsFromPoint(e.clientX, e.clientY)
            .find((el) => el.closest(switchSelector));

        const sw = hit?.closest(switchSelector);
        if (sw) {
            sw.dispatchEvent(new MouseEvent("click", { bubbles: true }));
        }
    });

    document.addEventListener("mouseleave", () => {
        cursor.style.opacity = "0";
        document.body.classList.remove("wire-hover");
    });

    // 3. Scroll-reveal animation for lower sections and project cards
    const revealTargets = document.querySelectorAll("#wiam, #wido, #mp, #tech, #reach, .project-card");
    revealTargets.forEach((el) => el.classList.add("reveal"));

    const observer = new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
            if (!entry.isIntersecting) return;
            entry.target.classList.add("visible");
            observer.unobserve(entry.target);
        });
    }, { threshold: 0.12 });

    revealTargets.forEach((el) => observer.observe(el));

    // 4. Simple client-side feedback for the Reach form
    const reachForm = document.getElementById("reach-form");
    const reachStatus = document.getElementById("reach-status");
    if (reachForm && reachStatus) {
        reachForm.addEventListener("submit", (e) => {
            e.preventDefault();
            reachStatus.textContent = "Message sent! Thanks for reaching out.";
            reachForm.reset();
        });
    }

    // 5. 0/1 ASCII Robo-Pet Screen
    const roboFace = document.getElementById("robo-face");
    if (roboFace) {
        const FACES = {
            idle: [
                "0000000000000000000000",
                "0000000000000000000000",
                "0000111000000001110000",
                "0001111100000011111000",
                "0000111000000001110000",
                "0000000000000000000000",
                "0000001000000001000000",
                "0000000111111110000000",
                "0000000000000000000000",
                "0000000000000000000000"
            ],
            blink: [
                "0000000000000000000000",
                "0000000000000000000000",
                "0000000000000000000000",
                "0001111100000011111000",
                "0000000000000000000000",
                "0000000000000000000000",
                "0000001000000001000000",
                "0000000111111110000000",
                "0000000000000000000000",
                "0000000000000000000000"
            ],
            happy: [
                "0000000000000000000000",
                "0000010000000000100000",
                "0000101000000001010000",
                "0001000100000010001000",
                "0000000000000000000000",
                "0000000000000000000000",
                "0000010000000000100000",
                "0000001111111111000000",
                "0000000000000000000000",
                "0000000000000000000000"
            ],
            wink: [
                "0000000000000000000000",
                "0000000000000000000000",
                "0000111000000000000000",
                "0001111100000011111000",
                "0000111000000000000000",
                "0000000000000000000000",
                "0000001000000001000000",
                "0000000111111110000000",
                "0000000000000000000000",
                "0000000000000000000000"
            ]
        };

        const renderFace = (name) => {
            roboFace.innerHTML = FACES[name].join("\n").replace(/1/g, "<b>1</b>");
        };

        const baseFace = () => document.body.classList.contains("lamp-on") ? "happy" : "idle";

        renderFace(baseFace());

        // Natural periodic blink / wink
        setInterval(() => {
            const expr = Math.random() < 0.25 ? "wink" : "blink";
            renderFace(expr);
            setTimeout(() => renderFace(baseFace()), 180);
        }, 3200);

        // React when clicked or when switch toggles
        roboFace.closest(".robo-screen").addEventListener("click", () => {
            renderFace("happy");
            setTimeout(() => renderFace(baseFace()), 1200);
        });

        document.addEventListener("componentClick", (e) => {
            if (e.detail.name === "switch") {
                setTimeout(() => renderFace(baseFace()), 0);
            }
        });
    }

    // 6. Reliable section-by-section scrolling (precision trackpad + mouse wheel)
    const sections = Array.from(document.querySelectorAll(".hero-section, #wiam, #wido, #mp, #tech, #reach, .site-footer"));
    let currentIdx = 0;
    let isAnimating = false;
    let inGesture = false;
    let wheelSum = 0;
    let lastWheelTime = 0;
    let lastAbsDelta = 0;
    let lastDir = 0;
    let animToken = 0;

    function getTargetY(idx) {
        const maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
        if (idx <= 0) return 0;
        if (idx >= sections.length - 1) return maxScroll;
        const rect = sections[idx].getBoundingClientRect();
        const y = Math.round(rect.top + window.scrollY - 60);
        return Math.max(0, Math.min(maxScroll, y));
    }

    function syncCurrentIdxFromScroll() {
        if (sections.length === 0) return;
        const probe = window.scrollY + window.innerHeight * 0.35;
        let idx = 0;
        sections.forEach((sec, i) => {
            const top = sec.getBoundingClientRect().top + window.scrollY;
            if (top <= probe) idx = i;
        });
        currentIdx = idx;
    }

    function scrollToSection(idx) {
        if (sections.length === 0) return;
        const clamped = Math.max(0, Math.min(sections.length - 1, idx));
        currentIdx = clamped;

        const startY = window.scrollY;
        const targetY = getTargetY(clamped);
        const diff = targetY - startY;

        if (Math.abs(diff) < 2) {
            window.scrollTo(0, targetY);
            return;
        }

        const token = ++animToken;
        isAnimating = true;
        wheelSum = 0;
        const duration = 560;
        const startTime = performance.now();

        function step(now) {
            if (token !== animToken) return;
            const t = Math.min(1, (now - startTime) / duration);
            const ease = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
            window.scrollTo(0, startY + diff * ease);

            if (t < 1) {
                requestAnimationFrame(step);
            } else {
                window.scrollTo(0, targetY);
                isAnimating = false;
                wheelSum = 0;
            }
        }

        requestAnimationFrame(step);
    }

    syncCurrentIdxFromScroll();

    window.addEventListener("wheel", (e) => {
        if (sections.length === 0) return;
        e.preventDefault();

        const now = performance.now();
        const dy = e.deltaY;
        if (dy === 0) return;

        const absDy = Math.abs(dy);
        const dir = dy > 0 ? 1 : -1;
        const gap = now - lastWheelTime;
        lastWheelTime = now;

        if (isAnimating) {
            lastAbsDelta = absDy;
            lastDir = dir;
            wheelSum = 0;
            return;
        }

        // Stay locked for the entire inertia tail of a swipe (even >1s on big trackpad swipes),
        // unlocking only when there's a real pause (>=150ms), direction reversal, or sharp new flick.
        if (inGesture) {
            const newImpulse = absDy > Math.max(lastAbsDelta * 1.8, 30);
            if (gap >= 150 || dir !== lastDir || newImpulse) {
                inGesture = false;
                wheelSum = 0;
            } else {
                lastAbsDelta = absDy;
                return;
            }
        } else if (gap > 140 || dir !== lastDir) {
            wheelSum = 0;
        }

        lastAbsDelta = absDy;
        lastDir = dir;
        wheelSum += dy;

        if (Math.abs(wheelSum) >= 18) {
            wheelSum = 0;
            const nextIdx = Math.max(0, Math.min(sections.length - 1, currentIdx + dir));
            if (nextIdx !== currentIdx) {
                inGesture = true;
                scrollToSection(nextIdx);
            }
        }
    }, { passive: false });

    // Keep index in sync if the user drags the scrollbar manually, and toggle glass navbar on scroll
    let scrollSyncTimer = null;
    const syncNavbarGlass = () => {
        document.body.classList.toggle("scrolled", window.scrollY > 40);
    };
    syncNavbarGlass();
    window.addEventListener("scroll", () => {
        syncNavbarGlass();
        if (isAnimating) return;
        clearTimeout(scrollSyncTimer);
        scrollSyncTimer = setTimeout(syncCurrentIdxFromScroll, 120);
    }, { passive: true });

    // Sync navbar clicks with the section scroller
    document.querySelectorAll('.nav a[href^="#"]').forEach((link) => {
        link.addEventListener("click", (e) => {
            const href = link.getAttribute("href");
            e.preventDefault();
            if (href === "#") {
                scrollToSection(0);
            } else {
                const target = document.querySelector(href);
                const idx = sections.indexOf(target);
                if (idx !== -1) scrollToSection(idx);
            }
        });
    });

    // Keyboard arrow / PageUp / PageDown support
    window.addEventListener("keydown", (e) => {
        if (e.target.closest("input, textarea")) return;
        if (e.key === "ArrowDown" || e.key === "PageDown") {
            e.preventDefault();
            if (!isAnimating) scrollToSection(currentIdx + 1);
        } else if (e.key === "ArrowUp" || e.key === "PageUp") {
            e.preventDefault();
            if (!isAnimating) scrollToSection(currentIdx - 1);
        }
    });

    // 7. Realistic slowly rotating 0/1 ASCII gears across sections
    function mountAsciiGear(gearCanvas, { size = 240, teeth = 12, holes = 6, speed = 0.35 } = {}) {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        gearCanvas.width = size * dpr;
        gearCanvas.height = size * dpr;
        const gctx = gearCanvas.getContext("2d");
        gctx.scale(dpr, dpr);

        const scale = size / 240;
        const cellW = 6.5 * Math.max(0.85, scale);
        const cellH = 8.5 * Math.max(0.85, scale);
        const cols = Math.floor(size / cellW);
        const rows = Math.floor(size / cellH);
        const half = size / 2;

        const gearFont = `700 ${Math.round(8 * Math.max(0.85, scale))}px "Consolas", monospace`;
        gctx.font = gearFont;
        if (document.fonts && document.fonts.load) {
            document.fonts.load(gearFont).catch(() => {});
        }
        gctx.textAlign = "center";
        gctx.textBaseline = "middle";

        let angle = Math.random() * Math.PI * 2;
        let lastTime = performance.now();
        let visible = true;

        function drawGear(now) {
            const dt = Math.min(0.05, (now - lastTime) / 1000);
            lastTime = now;
            if (visible) {
                angle += dt * speed;
                gctx.clearRect(0, 0, size, size);

                const cosA = Math.cos(angle);
                const sinA = Math.sin(angle);

                for (let row = 0; row < rows; row++) {
                    const py = (row + 0.5) * cellH;
                    const ny = (py - half) / (half * 0.94);

                    for (let col = 0; col < cols; col++) {
                        const px = (col + 0.5) * cellW;
                        const nx = (px - half) / (half * 0.94);

                        const r = Math.hypot(nx, ny);
                        if (r > 1.02) continue;

                        const lx = nx * cosA + ny * sinA;
                        const ly = -nx * sinA + ny * cosA;
                        const theta = Math.atan2(ly, lx);

                        // Trapezoidal involute-style tooth profile
                        const wave = Math.cos(teeth * theta);
                        const tooth = Math.max(0, Math.min(1, (wave + 0.28) / 0.55));
                        const outerR = 0.74 + tooth * 0.21;
                        if (r > outerR) continue;

                        // Central axle bore with rectangular keyway notch
                        const inKeyway = ly < -0.11 && ly > -0.22 && Math.abs(lx) < 0.055;
                        if (r < 0.16 || inKeyway) continue;

                        // Circular lightening holes around the web
                        let inHole = false;
                        for (let h = 0; h < holes; h++) {
                            const ha = (h * Math.PI * 2) / holes;
                            const hx = Math.cos(ha) * 0.47;
                            const hy = Math.sin(ha) * 0.47;
                            if (Math.hypot(lx - hx, ly - hy) < 0.115) {
                                inHole = true;
                                break;
                            }
                        }
                        if (inHole) continue;

                        // Metallic shading in screen space (light from top-left)
                        const len = r || 1;
                        const lightDot = (-nx * 0.62 - ny * 0.78) / len;
                        let shade = 0.42 + lightDot * 0.28;

                        if (r > 0.29 && r < 0.63) shade -= 0.14;
                        if (r > outerR - 0.07) shade += 0.22;
                        if (Math.abs(r - 0.65) < 0.035 || Math.abs(r - 0.27) < 0.03) shade += 0.18;
                        if (r < 0.20) shade += 0.16;

                        const grain = Math.sin(theta * 24 + r * 18) * 0.04;
                        shade = Math.max(0.12, Math.min(1, shade + grain));

                        const bit = (shade > 0.56 || ((row + col) % 3 === 0 && shade > 0.42)) ? "1" : "0";
                        const v = Math.round(48 + shade * 180);
                        const alpha = (0.35 + shade * 0.62).toFixed(2);
                        gctx.fillStyle = `rgba(${v - 6}, ${v}, ${v + 10}, ${alpha})`;
                        gctx.fillText(bit, px, py);
                    }
                }
            }
            requestAnimationFrame(drawGear);
        }

        // Pause drawing when scrolled off-screen to save CPU
        const gearObserver = new IntersectionObserver((entries) => {
            visible = entries[0].isIntersecting;
        }, { threshold: 0.01 });
        gearObserver.observe(gearCanvas);

        requestAnimationFrame(drawGear);
    }

    document.querySelectorAll(".ascii-gear").forEach((el) => {
        mountAsciiGear(el, {
            size: Number(el.dataset.size) || 240,
            teeth: Number(el.dataset.teeth) || 12,
            holes: Number(el.dataset.holes) || 6,
            speed: Number(el.dataset.speed) || 0.35
        });
    });
});

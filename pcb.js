/*!
 * pcb.js v2 — turtle-style SVG circuit drawer
 *
 * Mental model
 *   - A "pen" walks across the SVG. forward()/right()/left() move it.
 *   - Wires are drawn while the pen is down.
 *   - A component occupies the space from the pen's position to
 *     (pen + length) along the current heading. The pen then continues
 *     from the component's far terminal. No manual centring needed.
 *   - Battery: negative terminal at the start, positive at the end.
 *   - Diode/LED: current flows from start (anode) to end (cathode).
 *
 * Quick example
 *   const pcb = new PCB("pcb");
 *   pcb.moveTo(100, 300).penDown().mark("start");
 *   pcb.forward(40).resistor("R1").forward(40).led("D1").forward(40);
 *   pcb.right(90).forward(40).battery("B1", 2).forward(40);
 *   pcb.right(90).forward(280).right(90).forward(160);
 *   pcb.draw(3);
 */

const PCB_NS = "http://www.w3.org/2000/svg";
const pcbRound = (v, p = 1000) => Math.round(v * p) / p;
const pcbFmt = (v) => pcbRound(v, 100);

class PCB {
    constructor(svgId, options = {}) {
        this.svg = typeof svgId === "string" ? document.getElementById(svgId) : svgId;

        if (!this.svg) {
            throw new Error(`SVG element with id "${svgId}" not found.`);
        }

        this.svgNS = PCB_NS;

        this.x = options.x ?? 100;
        this.y = options.y ?? 100;
        this.angle = options.angle ?? 0;

        this.color = options.color ?? "#193451";
        this.width = options.width ?? 2.5;
        this.gridSize = options.gridSize ?? 10;
        this.fontSize = options.fontSize ?? 13;
        this.background = options.background ?? "#ffffff";
        this.activeColor = options.activeColor ?? "#e63946";
        this.glowColor = options.glowColor ?? "#ffd23f";
        this.snapToGrid = options.snapToGrid ?? false;
        this.showGrid = options.showGrid ?? false;

        this.animationEnabled = options.animationEnabled ?? true;

        this.penIsDown = options.penDown ?? false;
        this.currentPath = null;
        this.items = [];
        this.marks = {};
        this.last = null;
        this.finished = Promise.resolve();
        this._anims = [];

        this.svg.setAttribute("xmlns", this.svgNS);
        this.svg.setAttribute("viewBox", options.viewBox ?? "0 0 1200 800");
        this.svg.setAttribute("preserveAspectRatio", "xMidYMid meet");
        this.svg.style.setProperty("--pcb-active", this.activeColor);
        this.svg.style.setProperty("--pcb-glow", this.glowColor);

        PCB.injectStyles();
    }

    // -----------------------------
    // INTERNAL HELPERS
    // -----------------------------

    _norm(angle) {
        return ((angle % 360) + 360) % 360;
    }

    _snap(v) {
        return this.snapToGrid ? this.snap(v) : v;
    }

    // -----------------------------
    // BASIC MOVEMENT
    // -----------------------------

    moveTo(x, y) {
        const wasDown = this.penIsDown;

        if (wasDown) this.finishPath();

        this.x = pcbRound(this._snap(x));
        this.y = pcbRound(this._snap(y));

        if (wasDown) this.startPath();

        return this;
    }

    forward(distance) {
        const radians = this.angle * Math.PI / 180;

        const newX = pcbRound(this.x + Math.cos(radians) * distance);
        const newY = pcbRound(this.y + Math.sin(radians) * distance);

        if (this.penIsDown) {
            this.addPoint(newX, newY);
        } else {
            this.x = newX;
            this.y = newY;
        }

        return this;
    }

    backward(distance) {
        return this.forward(-distance);
    }

    right(degrees) {
        this.angle = this._norm(this.angle + degrees);
        return this;
    }

    left(degrees) {
        this.angle = this._norm(this.angle - degrees);
        return this;
    }

    setHeading(degrees) {
        this.angle = this._norm(degrees);
        return this;
    }

    penUp() {
        this.finishPath();
        this.penIsDown = false;
        return this;
    }

    penDown() {
        this.penIsDown = true;
        this.startPath();
        return this;
    }

    // -----------------------------
    // MARKS (come back to a point)
    // -----------------------------

    mark(name) {
        this.marks[name] = { x: this.x, y: this.y, angle: this.angle };
        return this;
    }

    // Draw (if pen is down) a straight line back to a saved mark
    goTo(name) {
        const m = this.marks[name];
        if (!m) throw new Error(`Mark "${name}" does not exist.`);
        return this.lineTo(m.x, m.y);
    }

    // Move to a saved mark without drawing, restoring its heading
    jumpTo(name) {
        const m = this.marks[name];
        if (!m) throw new Error(`Mark "${name}" does not exist.`);
        this.moveTo(m.x, m.y);
        this.angle = m.angle;
        return this;
    }

    // -----------------------------
    // PATH MANAGEMENT
    // -----------------------------

    startPath() {
        if (!this.currentPath) {
            this.currentPath = {
                type: "wire",
                d: `M ${this.x} ${this.y}`,
                count: 1,
                color: this.color,
                width: this.width
            };
        }
    }

    addPoint(x, y) {
        if (!this.currentPath) {
            this.startPath();
        }

        this.currentPath.d += ` L ${x} ${y}`;
        this.currentPath.count++;

        this.x = x;
        this.y = y;
    }

    finishPath() {
        // Ignore paths that never moved (single point)
        if (this.currentPath && this.currentPath.count > 1) {
            this.items.push(this.currentPath);
        }
        this.currentPath = null;
    }

    lineTo(x, y) {
        x = pcbRound(this._snap(x));
        y = pcbRound(this._snap(y));

        const dx = x - this.x;
        const dy = y - this.y;

        if (this.penIsDown) {
            this.addPoint(x, y);
        } else {
            this.x = x;
            this.y = y;
        }

        if (dx !== 0 || dy !== 0) {
            this.angle = this._norm(Math.atan2(dy, dx) * 180 / Math.PI);
        }

        return this;
    }

    wire(pathData) {
        this.finishPath();

        this.items.push({
            type: "wire",
            d: pathData,
            count: 2,
            color: this.color,
            width: this.width
        });

        return this;
    }

    route(...points) {
        this.finishPath();

        if (points.length < 2) return this;

        points = points.map(([x, y]) => [pcbRound(this._snap(x)), pcbRound(this._snap(y))]);

        let d = `M ${points[0][0]} ${points[0][1]}`;

        for (let i = 1; i < points.length; i++) {
            d += ` L ${points[i][0]} ${points[i][1]}`;
        }

        this.items.push({
            type: "wire",
            d,
            count: points.length,
            color: this.color,
            width: this.width
        });

        const last = points[points.length - 1];
        const previous = points[points.length - 2];

        this.x = last[0];
        this.y = last[1];
        this.angle = this._norm(Math.atan2(
            last[1] - previous[1],
            last[0] - previous[0]
        ) * 180 / Math.PI);

        if (this.penIsDown) this.startPath();

        return this;
    }

    // -----------------------------
    // JUNCTIONS AND TERMINALS
    // -----------------------------

    junction(radius = Math.max(4, this.width * 1.6)) {
        const resume = this.penIsDown;
        this.finishPath();

        this.items.push({
            type: "circle",
            x: this.x,
            y: this.y,
            radius,
            color: this.color
        });

        if (resume) this.startPath();

        return this;
    }

    terminal(radius = 6) {
        const resume = this.penIsDown;
        this.finishPath();

        this.items.push({
            type: "terminal",
            x: this.x,
            y: this.y,
            radius,
            color: this.color,
            width: this.width,
            fill: this.background
        });

        if (resume) this.startPath();

        return this;
    }

    // -----------------------------
    // COMPONENT PLACEMENT
    // -----------------------------

    /**
     * Places a registered part at the pen. The part spans from the pen
     * position to pen + length along the heading, and the pen ends up at
     * the far terminal. Single-terminal parts (ground) hang off the pen.
     */
    component(name, label = "", options = {}) {
        const def = PCB.parts[name];

        if (!def) {
            throw new Error(`Unknown component "${name}". Add it with PCB.register().`);
        }

        const min = typeof def.minLength === "function"
            ? def.minLength(options)
            : (def.minLength ?? 40);

        const length = Math.max(options.length ?? def.length ?? 80, min);

        const resume = this.penIsDown;
        this.finishPath();

        const rad = this.angle * Math.PI / 180;
        const dx = Math.cos(rad);
        const dy = Math.sin(rad);

        const single = !!def.singleTerminal;
        const start = { x: this.x, y: this.y };
        const span = single ? 0 : length;

        const end = {
            x: pcbRound(start.x + dx * span),
            y: pcbRound(start.y + dy * span)
        };

        const origin = single
            ? start
            : {
                x: pcbRound(start.x + dx * length / 2),
                y: pcbRound(start.y + dy * length / 2)
            };

        this.items.push({
            type: "component",
            name,
            label,
            x: origin.x,
            y: origin.y,
            angle: this.angle,
            length,
            options: { ...options },
            start,
            end,
            color: this.color,
            width: this.width
        });

        this.x = end.x;
        this.y = end.y;
        this.last = { name, label, start, end, angle: this.angle };

        if (resume) this.startPath();

        return this;
    }

    resistor(label = "R1", length) {
        return this.component("resistor", label, { length });
    }

    // Negative terminal at start, positive at end
    battery(label = "1.5V", cells = 1, length) {
        return this.component("battery", label, { cells, length });
    }

    diode(label = "D1", length) {
        return this.component("diode", label, { length });
    }

    led(label = "LED", length) {
        return this.component("led", label, { length });
    }

    capacitor(label = "C1", length) {
        return this.component("capacitor", label, { length });
    }

    inductor(label = "L1", length) {
        return this.component("inductor", label, { length });
    }

    switchComponent(label = "SW1", length) {
        return this.component("switch", label, { length });
    }

    // Alias
    switch(label = "SW1", length) {
        return this.switchComponent(label, length);
    }

    pushButton(label = "SW1", length) {
        return this.component("pushButton", label, { length });
    }

    // Ground hangs off the pen in the current heading (draw a wire down, then ground)
    ground(label = "GND") {
        return this.component("ground", label);
    }

    fuse(label = "F1", length) {
        return this.component("fuse", label, { length });
    }

    lamp(label = "L1", length) {
        return this.component("lamp", label, { length });
    }

    motor(label = "M1", length) {
        return this.component("motor", label, { length });
    }

    buzzer(label = "BZ1", length) {
        return this.component("buzzer", label, { length });
    }

    // -----------------------------
    // STYLING
    // -----------------------------

    setColor(color) {
        this.color = color;
        return this;
    }

    setWidth(width) {
        this.width = width;
        return this;
    }

    setGrid(size) {
        this.gridSize = size;
        return this;
    }

    setBackground(color) {
        this.background = color;
        return this;
    }

    snap(value) {
        return Math.round(value / this.gridSize) * this.gridSize;
    }

    glow(color = this.color) {
        this.svg.style.filter = `drop-shadow(0 0 5px ${color})`;
        return this;
    }

    // -----------------------------
    // SVG CREATION
    // -----------------------------

    createSVG(tag) {
        return document.createElementNS(this.svgNS, tag);
    }

    createPath(item) {
        const group = this.createSVG("g");
        group.setAttribute("class", "pcb-wire");

        const path = this.createSVG("path");

        path.setAttribute("d", item.d);
        path.setAttribute("fill", "none");
        path.setAttribute("stroke", item.color);
        path.setAttribute("stroke-width", item.width);
        path.setAttribute("stroke-linecap", "round");
        path.setAttribute("stroke-linejoin", "round");

        group.appendChild(path);

        return { group, path };
    }

    _text(parent, x, y, str, { size = this.fontSize, anchor = "middle", cls = "", color = this.color } = {}) {
        const t = this.createSVG("text");

        t.setAttribute("class", `pcb-text ${cls}`.trim());
        t.setAttribute("x", pcbFmt(x));
        t.setAttribute("y", pcbFmt(y));
        t.setAttribute("text-anchor", anchor);
        t.setAttribute("dominant-baseline", "central");
        t.setAttribute("fill", color);
        t.setAttribute("stroke", "none");
        t.setAttribute("font-family", '"Space Grotesk", "Inter", sans-serif');
        t.setAttribute("font-size", size);
        t.textContent = str;

        parent.appendChild(t);
        return t;
    }

    // -----------------------------
    // COMPONENT RENDERING
    // -----------------------------

    renderComponent(item) {
        const def = PCB.parts[item.name];

        const rad = item.angle * Math.PI / 180;
        const cos = Math.cos(rad);
        const sin = Math.sin(rad);
        const rot = (x, y) => ({ x: x * cos - y * sin, y: x * sin + y * cos });

        // Choose which side of the part the label sits on so it stays
        // below / to the right instead of flipping upside down.
        const lbl = def.label ?? { x: 0, y: 30 };
        const score = (s) => {
            const w = rot(lbl.x, s * lbl.y);
            return w.x + w.y;
        };
        const side = score(1) >= score(-1) ? 1 : -1;

        const group = this.createSVG("g");
        group.setAttribute("class", `pcb-component pcb-component-${item.name}`);
        group.setAttribute("transform", `translate(${item.x}, ${item.y})`);
        group.setAttribute("role", "button");
        group.setAttribute("aria-label", `${item.name} ${item.label || ""}`.trim());

        // Rotated layer: hit area + symbol
        const rotated = this.createSVG("g");
        rotated.setAttribute("transform", `rotate(${pcbFmt(item.angle)})`);

        const hit = def.hit ?? { x: -item.length / 2, y: -26, w: item.length, h: 52 };
        const hitRect = this.createSVG("rect");
        hitRect.setAttribute("class", "pcb-hit");
        hitRect.setAttribute("x", hit.x);
        hitRect.setAttribute("y", hit.y);
        hitRect.setAttribute("width", hit.w);
        hitRect.setAttribute("height", hit.h);
        rotated.appendChild(hitRect);

        const symbol = this.createSVG("g");
        symbol.setAttribute("class", "pcb-symbol");

        const out = def.draw(item.length, { opts: item.options, side });

        const parsed = new DOMParser().parseFromString(
            `<svg xmlns="${this.svgNS}">${out.svg}</svg>`,
            "image/svg+xml"
        );

        if (parsed.querySelector("parsererror")) {
            console.error("Invalid component SVG:", item.name);
        } else {
            Array.from(parsed.documentElement.childNodes).forEach((node) => {
                symbol.appendChild(document.importNode(node, true));
            });
        }

        symbol.querySelectorAll("path, circle, rect, line, polygon, polyline").forEach((el) => {
            const mult = parseFloat(el.getAttribute("data-sw")) || 1;

            if (!el.hasAttribute("fill")) el.setAttribute("fill", "none");

            el.setAttribute("stroke", item.color);
            el.setAttribute("stroke-width", pcbFmt(item.width * mult));
            el.setAttribute("stroke-linecap", "round");
            el.setAttribute("stroke-linejoin", "round");
        });

        rotated.appendChild(symbol);
        group.appendChild(rotated);

        // Upright text (never rotates with the part)
        for (const t of out.texts ?? []) {
            const p = rot(t.x, t.y);
            this._text(group, p.x, p.y, t.text, {
                size: t.size ?? this.fontSize,
                cls: "pcb-mark",
                color: item.color
            });
        }

        if (item.label) {
            const p = rot(lbl.x, side * lbl.y);
            const sideways = Math.abs(p.x) > Math.abs(p.y) * 0.6;

            this._text(group, p.x, p.y, item.label, {
                anchor: sideways ? (p.x > 0 ? "start" : "end") : "middle",
                cls: "pcb-label",
                color: item.color
            });
        }

        const isButton = item.name === "pushButton";

        group.addEventListener("click", () => {
            if (item.name !== "switch") return;

            group.classList.toggle("active");

            group.dispatchEvent(new CustomEvent("componentClick", {
                bubbles: true,
                detail: {
                    name: item.name,
                    label: item.label,
                    active: group.classList.contains("active")
                }
            }));
        });

        if (isButton) {
            const release = () => group.classList.remove("pressed");

            group.addEventListener("pointerdown", () => group.classList.add("pressed"));
            group.addEventListener("pointerup", release);
            group.addEventListener("pointerleave", release);
            group.addEventListener("pointercancel", release);
        }

        return group;
    }

    // -----------------------------
    // OTHER ELEMENTS
    // -----------------------------

    renderCircle(item) {
        const circle = this.createSVG("circle");

        circle.setAttribute("class", "pcb-junction");
        circle.setAttribute("cx", item.x);
        circle.setAttribute("cy", item.y);
        circle.setAttribute("r", item.radius);
        circle.setAttribute("fill", item.color);
        circle.setAttribute("stroke", item.color);

        return circle;
    }

    // Filled with the background so the wire visibly ends at the ring
    renderTerminal(item) {
        const circle = this.createSVG("circle");

        circle.setAttribute("class", "pcb-terminal");
        circle.setAttribute("cx", item.x);
        circle.setAttribute("cy", item.y);
        circle.setAttribute("r", item.radius);
        circle.setAttribute("fill", item.fill ?? this.background);
        circle.setAttribute("stroke", item.color);
        circle.setAttribute("stroke-width", item.width);

        return circle;
    }

    _renderGrid() {
        if (!this.showGrid) return;

        const vb = this.svg.viewBox.baseVal;
        const id = `pcb-grid-${this.svg.id || "svg"}`;
        const size = this.gridSize * 2;

        const defs = this.createSVG("defs");
        const pattern = this.createSVG("pattern");

        pattern.setAttribute("id", id);
        pattern.setAttribute("width", size);
        pattern.setAttribute("height", size);
        pattern.setAttribute("patternUnits", "userSpaceOnUse");

        const dot = this.createSVG("circle");
        dot.setAttribute("cx", 0);
        dot.setAttribute("cy", 0);
        dot.setAttribute("r", 1);
        dot.setAttribute("fill", this.color);
        dot.setAttribute("opacity", "0.25");

        pattern.appendChild(dot);
        defs.appendChild(pattern);
        this.svg.appendChild(defs);

        const rect = this.createSVG("rect");
        rect.setAttribute("x", vb.x);
        rect.setAttribute("y", vb.y);
        rect.setAttribute("width", vb.width);
        rect.setAttribute("height", vb.height);
        rect.setAttribute("fill", `url(#${id})`);
        rect.style.pointerEvents = "none";

        this.svg.appendChild(rect);
    }

    // -----------------------------
    // DRAW
    // -----------------------------

    draw(duration = 5) {
        this.finishPath();
        this._cancelAnimations();

        this.svg.replaceChildren();
        this._renderGrid();

        const entries = [];

        for (const item of this.items) {
            if (item.type === "wire") {
                const { group, path } = this.createPath(item);
                group.style.pointerEvents = "none";
                this.svg.appendChild(group);
                entries.push({ kind: "wire", el: group, path });
            } else if (item.type === "component") {
                const el = this.renderComponent(item);
                this.svg.appendChild(el);
                entries.push({ kind: "part", el, weight: 60 });
            } else if (item.type === "circle") {
                const el = this.renderCircle(item);
                this.svg.appendChild(el);
                entries.push({ kind: "part", el, weight: 15 });
            } else if (item.type === "terminal") {
                const el = this.renderTerminal(item);
                this.svg.appendChild(el);
                entries.push({ kind: "part", el, weight: 15 });
            }
        }

        this.finished = Promise.resolve();

        if (!this.animationEnabled || duration <= 0 || entries.length === 0) {
            return this;
        }

        // Animate in the order things were added: wires draw themselves,
        // parts fade in, each taking time proportional to its size.
        for (const e of entries) {
            if (e.kind === "wire") {
                e.weight = Math.max(e.path.getTotalLength(), 1);
            }
        }

        const total = entries.reduce((sum, e) => sum + e.weight, 0);
        const msPerUnit = duration * 1000 / total;

        let t = 0;
        const anims = [];

        for (const e of entries) {
            const d = e.weight * msPerUnit;

            if (e.kind === "wire") {
                const len = e.weight;

                e.path.style.strokeDasharray = len;
                e.path.style.strokeDashoffset = len;

                anims.push(e.path.animate(
                    [{ strokeDashoffset: len }, { strokeDashoffset: 0 }],
                    { duration: d, delay: t, easing: "linear", fill: "both" }
                ));
            } else {
                anims.push(e.el.animate(
                    [{ opacity: 0 }, { opacity: 1 }],
                    { duration: d, delay: t, easing: "ease-out", fill: "both" }
                ));
            }

            t += d;
        }

        this._anims = anims;

        this.finished = Promise.all(anims.map((a) => a.finished))
            .then(() => {
                // Remove dash leftovers so wires end as clean solid lines
                for (const e of entries) {
                    if (e.kind === "wire") {
                        e.path.style.strokeDasharray = "";
                        e.path.style.strokeDashoffset = "";
                    }
                }
                anims.forEach((a) => a.cancel());
                this._anims = [];
            })
            .catch(() => {});

        return this;
    }

    _cancelAnimations() {
        this._anims.forEach((a) => {
            try { a.cancel(); } catch (e) { /* ignore */ }
        });
        this._anims = [];
    }

    // -----------------------------
    // CLEAR
    // -----------------------------

    clear() {
        this._cancelAnimations();

        this.items = [];
        this.marks = {};
        this.last = null;
        this.currentPath = null;
        this.penIsDown = false;

        this.svg.replaceChildren();

        return this;
    }

    // -----------------------------
    // ANIMATION CONTROL
    // -----------------------------

    instant() {
        this.animationEnabled = false;
        return this;
    }

    animated() {
        this.animationEnabled = true;
        return this;
    }

    // -----------------------------
    // EXPORT
    // -----------------------------

    toSVGString() {
        const clone = this.svg.cloneNode(true);
        clone.setAttribute("xmlns", this.svgNS);
        return new XMLSerializer().serializeToString(clone);
    }

    downloadSVG(filename = "circuit.svg") {
        const blob = new Blob([this.toSVGString()], { type: "image/svg+xml" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");

        a.href = url;
        a.download = filename;
        a.click();

        URL.revokeObjectURL(url);
        return this;
    }

    // -----------------------------
    // STATIC: STYLES + PART REGISTRY
    // -----------------------------

    static injectStyles() {
        if (document.getElementById("pcb-js-styles")) return;

        const style = document.createElement("style");
        style.id = "pcb-js-styles";
        style.textContent = `
.pcb-component { -webkit-tap-highlight-color: transparent; }
.pcb-component-switch { cursor: pointer; }
.pcb-component .pcb-hit { fill: transparent; stroke: none; pointer-events: all; }
.pcb-component .pcb-symbol { transition: opacity .15s; }
.pcb-component:hover .pcb-symbol { opacity: .7; }
.pcb-text { user-select: none; -webkit-user-select: none; pointer-events: none; }

.pcb-component.active .pcb-symbol path,
.pcb-component.active .pcb-symbol circle,
.pcb-component.active .pcb-symbol rect { stroke: var(--pcb-active, #e63946); }
.pcb-component.active .pcb-label { fill: var(--pcb-active, #e63946); }

.pcb-component-led.active .pcb-body,
.pcb-component-lamp.active .pcb-body { fill: var(--pcb-glow, #ffd23f); }
.pcb-component-led.active .pcb-symbol,
.pcb-component-lamp.active .pcb-symbol { filter: drop-shadow(0 0 5px var(--pcb-glow, #ffd23f)); }

.pcb-component-switch.active .pcb-blade-closed { display: inline !important; }
.pcb-component-switch.active .pcb-blade-open { display: none; }

.pcb-plunger { transition: transform .08s; }
.pcb-component.pressed .pcb-plunger { transform: translateY(8px); }
`;
        document.head.appendChild(style);
    }

    /**
     * Add your own part:
     *   PCB.register("zener", {
     *     length: 80,
     *     minLength: 50,                 // number or (options) => number
     *     label: { x: 0, y: 30 },        // label anchor in local coords
     *     draw: (len, { opts, side }) => ({
     *       svg: `<path d="M ${-len/2} 0 H ${len/2}" />`,
     *       texts: [{ x: 0, y: -20, text: "Z" }]
     *     })
     *   });
     * Local coords: part centred at (0,0), terminals at (±len/2, 0), +x is the heading.
     */
    static register(name, def) {
        PCB.parts[name] = def;
    }
}

// ------------------------------------------------------------------
// PART LIBRARY
// ------------------------------------------------------------------

(function () {
    const f = pcbFmt;

    // Left lead runs -len/2 -> -a, right lead runs b -> len/2
    const leads = (len, a, b = a) =>
        `<path d="M ${f(-len / 2)} 0 H ${-a} M ${b} 0 H ${f(len / 2)}" />`;

    // Line with a proper arrow head
    const arrow = (x1, y1, x2, y2, size = 6) => {
        const a = Math.atan2(y2 - y1, x2 - x1);
        const s = 0.5;
        const p1 = [x2 - size * Math.cos(a - s), y2 - size * Math.sin(a - s)];
        const p2 = [x2 - size * Math.cos(a + s), y2 - size * Math.sin(a + s)];

        return `M ${f(x1)} ${f(y1)} L ${f(x2)} ${f(y2)} ` +
               `M ${f(p1[0])} ${f(p1[1])} L ${f(x2)} ${f(y2)} L ${f(p2[0])} ${f(p2[1])}`;
    };

    PCB.parts = {
        resistor: {
            length: 80,
            minLength: 60,
            draw: (len) => ({
                svg: `${leads(len, 24)}
                      <path d="M -24 0 L -18 -10 L -6 10 L 6 -10 L 18 10 L 24 0" />`
            })
        },

        inductor: {
            length: 80,
            minLength: 60,
            label: { x: 0, y: 28 },
            draw: (len) => ({
                svg: `${leads(len, 24)}
                      <path d="M -24 0 A 6 6 0 0 1 -12 0 A 6 6 0 0 1 0 0 A 6 6 0 0 1 12 0 A 6 6 0 0 1 24 0" />`
            })
        },

        capacitor: {
            length: 80,
            minLength: 40,
            draw: (len) => ({
                svg: `${leads(len, 6)}
                      <path d="M -6 -16 V 16 M 6 -16 V 16" />`
            })
        },

        // Negative terminal at start (short, thick plate), positive at end (long plate)
        battery: {
            length: 80,
            minLength: (o) => Math.max(1, o.cells ?? 1) * 16 + 30,
            label: { x: 0, y: 32 },
            draw: (len, { opts, side }) => {
                const cells = Math.max(1, opts.cells ?? 1);
                const pitch = 16;
                const left = -((cells - 1) * pitch + 6) / 2;
                const right = left + (cells - 1) * pitch + 6;

                let shortPlates = "";
                let longPlates = "";
                let links = "";

                for (let i = 0; i < cells; i++) {
                    const x = left + i * pitch;
                    shortPlates += `M ${f(x)} -9 V 9 `;
                    longPlates += `M ${f(x + 6)} -16 V 16 `;
                    if (i < cells - 1) links += `M ${f(x + 6)} 0 H ${f(x + pitch)} `;
                }

                return {
                    svg: `<path d="M ${f(-len / 2)} 0 H ${f(left)} M ${f(right)} 0 H ${f(len / 2)} ${links}" />
                          <path data-sw="1.8" d="${shortPlates}" />
                          <path d="${longPlates}" />`,
                    texts: [
                        { x: left - 9, y: -side * 26, text: "\u2212" },
                        { x: right + 9, y: -side * 26, text: "+" }
                    ]
                };
            }
        },

        diode: {
            length: 80,
            minLength: 50,
            draw: (len) => ({
                svg: `${leads(len, 12)}
                      <path class="pcb-body" d="M -12 -14 L 12 0 L -12 14 Z" />
                      <path d="M 12 -14 V 14" />`
            })
        },

        led: {
            length: 80,
            minLength: 50,
            label: { x: 0, y: 46 },
            draw: (len) => ({
                svg: `${leads(len, 12)}
                      <path class="pcb-body" d="M -12 -14 L 12 0 L -12 14 Z" />
                      <path d="M 12 -14 V 14" />
                      <path d="${arrow(-4, -12, 8, -24)} ${arrow(4, -8, 16, -20)}" />`
            })
        },

        switch: {
            length: 80,
            minLength: 50,
            draw: (len) => ({
                svg: `${leads(len, 17)}
                      <circle cx="-14" cy="0" r="3" />
                      <circle cx="14" cy="0" r="3" />
                      <path class="pcb-blade-open" d="M -14 0 L 12 -17" />
                      <path class="pcb-blade-closed" style="display:none" d="M -14 0 L 14 0" />`
            })
        },

        pushButton: {
            length: 80,
            minLength: 50,
            draw: (len) => ({
                svg: `${leads(len, 17)}
                      <circle cx="-14" cy="0" r="3" />
                      <circle cx="14" cy="0" r="3" />
                      <g class="pcb-plunger">
                          <path d="M -14 -9 H 14 M 0 -9 V -24 M -8 -24 H 8" />
                      </g>`
            })
        },

        // One terminal: hangs off the pen along the current heading
        ground: {
            singleTerminal: true,
            length: 24,
            label: { x: 14, y: 34 },
            hit: { x: 0, y: -22, w: 28, h: 44 },
            draw: () => ({
                svg: `<path d="M 0 0 H 12 M 12 -18 V 18 M 18 -12 V 12 M 24 -6 V 6" />`
            })
        },

        fuse: {
            length: 80,
            minLength: 50,
            draw: (len) => ({
                svg: `${leads(len, 18)}
                      <rect x="-18" y="-7" width="36" height="14" />
                      <path d="M -18 0 H 18" />`
            })
        },

        lamp: {
            length: 80,
            minLength: 40,
            label: { x: 0, y: 34 },
            draw: (len) => ({
                svg: `${leads(len, 14)}
                      <circle class="pcb-body" cx="0" cy="0" r="14" />
                      <path d="M -9.9 -9.9 L 9.9 9.9 M 9.9 -9.9 L -9.9 9.9" />`
            })
        },

        motor: {
            length: 80,
            minLength: 44,
            label: { x: 0, y: 36 },
            draw: (len) => ({
                svg: `${leads(len, 16)}
                      <circle cx="0" cy="0" r="16" />`,
                texts: [{ x: 0, y: 1, text: "M", size: 16 }]
            })
        },

        buzzer: {
            length: 80,
            minLength: 50,
            label: { x: 0, y: 40 },
            draw: (len) => ({
                svg: `${leads(len, 13)}
                      <rect x="-13" y="-14" width="12" height="28" />
                      <path d="M -1 -14 L 13 -26 V 26 L -1 14" />`
            })
        }
    };
})();

if (typeof window !== "undefined") window.PCB = PCB;

// ------------------------------------------------------------------
// DEMO — runs only if <svg id="pcb"> / <svg id="pcb1"> exist.
// Delete this block when you use the library in your own pages.
// ------------------------------------------------------------------

function positionSwitchAlert() {
    let badge = document.getElementById("switch-alert");
    if (document.body.classList.contains("switch-clicked") || document.body.classList.contains("lamp-on")) {
        if (badge) badge.classList.add("hidden");
        return;
    }

    const isMobile = window.innerWidth <= 780;
    const sw = document.querySelector(isMobile ? "#pcb-mobile .pcb-component-switch" : "#pcb .pcb-component-switch");
    if (!sw) return;

    const rect = sw.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) return;

    if (!badge) {
        badge = document.createElement("div");
        badge.id = "switch-alert";
        badge.className = "switch-alert";
        badge.setAttribute("aria-hidden", "true");
        badge.innerHTML = "<span>!</span>";
        document.body.appendChild(badge);
    }

    const cx = rect.left + rect.width / 2 + window.scrollX;
    const top = rect.top + window.scrollY - 50;
    badge.style.left = `${cx}px`;
    badge.style.top = `${top}px`;
    badge.classList.remove("hidden");
}

function bindSwitchHandler(svgEl) {
    if (!svgEl || svgEl.dataset.switchBound === "1") return;
    svgEl.dataset.switchBound = "1";

    svgEl.addEventListener("componentClick", (e) => {
        if (e.detail.name === "switch") {
            const on = e.detail.active;
            document.body.classList.add("switch-clicked");
            document.body.classList.toggle("lamp-on", on);
            const badge = document.getElementById("switch-alert");
            if (badge) badge.classList.add("hidden");

            document.querySelectorAll(
                "#pcb .pcb-component-led, #pcb .pcb-component-lamp, " +
                "#pcb-mobile .pcb-component-led, #pcb-mobile .pcb-component-lamp, " +
                "#pcb-highlight .pcb-component-led, #pcb-highlight .pcb-component-lamp"
            ).forEach((el) => el.classList.toggle("active", on));
            document.querySelectorAll(
                "#pcb .pcb-component-switch, #pcb-mobile .pcb-component-switch, #pcb-highlight .pcb-component-switch"
            ).forEach((el) => el.classList.toggle("active", on));

            document.querySelectorAll("#wido .wido-line").forEach((line) => {
                if (!line.dataset.sw) line.dataset.sw = line.innerHTML;
                line.innerHTML = on ? (line.dataset.hw || line.dataset.sw) : line.dataset.sw;
            });

            const miniEl = document.getElementById("mini-pcb");
            if (miniEl) {
                if (on) {
                    runMiniCircuit(miniEl);
                } else {
                    miniEl.classList.remove("running");
                    miniEl.replaceChildren();
                }
            }
        }
    });
}

function attachPulseDots(pcb, delayStep = 0.4) {
    pcb.finished.then(() => {
        pcb.svg.querySelectorAll(".pcb-wire path").forEach((path, idx) => {
            const d = path.getAttribute("d");
            const len = path.getTotalLength();
            if (!d || len < 10) return;

            const dot = pcb.createSVG("circle");
            dot.setAttribute("class", "pcb-pulse");
            dot.setAttribute("r", "4");
            dot.style.offsetPath = `path("${d}")`;
            dot.style.animationDuration = `${Math.max(2.8, len / 65).toFixed(2)}s`;
            dot.style.animationDelay = `${(idx * delayStep).toFixed(2)}s`;
            pcb.svg.appendChild(dot);
        });
    });
}

function syncCircuitState(svgEl) {
    if (!svgEl || !document.body.classList.contains("lamp-on")) return;
    svgEl.querySelectorAll(".pcb-component-switch, .pcb-component-led, .pcb-component-lamp")
        .forEach((el) => el.classList.add("active"));
}

function drawCircuit() {
    const svgEl = document.getElementById("pcb");
    if (!svgEl) return;

    const pcb = new PCB("pcb", {
        viewBox: "0 0 1440 900",   // your design canvas: 1440 wide, tall enough for the hero
        color: "#313238",
        width: 6,
        activeColor: "#313238"
    });

    pcb.svg.setAttribute("preserveAspectRatio", "xMinYMin meet");

    // Main Body

    pcb.moveTo(250, 0).penDown().mark("start");
    pcb.right(135).forward(220).left(45).forward(200).resistor("");
    pcb.forward(100).left(45).forward(100).left(45);
    pcb.forward(100).resistor("").forward(500).diode("").forward(350);
    pcb.right(45).forward(100).right(45).forward(100).resistor("").forward(100).right(45).forward(100).right(45).forward(500).left(45).forward(100).left(45).forward(100).switch("Click").forward(50).lamp("").forward(100).left(45).forward(100).left(45).forward(180).diode("").forward(250).right(45).forward(100).right(45).forward(50).resistor("").forward(50).left(45).forward(100).left(45).forward(100).right(90);
    pcb.penUp();

    // Left Edge

    pcb.moveTo(200, 0).penDown().mark("start 2");
    pcb.right(45).forward(190).right(45).forward(100).left(90).forward(450).left(90).forward(70).right(45).forward(100).right(45).forward(100).resistor("r1").forward(100).right(45).forward(100).right(45).forward(100).right(180);
    pcb.penUp();

    // Top Right Corner

    // pcb.moveTo(850, 0).penDown().mark("start 3");
    // pcb.left(90).forward(30).left(45).forward(50).left(45).forward(300).left(45).forward(50).left(45).forward(50);

    // LEFT EDGE 2

    pcb.moveTo(0, 1500).penDown().mark("start 3");
    pcb.forward(30).right(45).forward(60).right(45).forward(200).resistor("").forward(50).resistor("").forward(50).diode("").forward(100).right(45).forward(60).right(45).forward(50);

    pcb.draw(3.5);
    attachPulseDots(pcb, 0.4);
    syncCircuitState(pcb.svg);

    const box = pcb.svg.getBBox();
    const H = Math.ceil(box.y + box.height + 20);     // +20 = stroke/safety padding
    pcb.svg.setAttribute("viewBox", `0 0 1440 ${H}`);
    pcb.svg.style.width = "100%";
    pcb.svg.style.height = "auto";
    pcb.svg.style.aspectRatio = `1440 / ${H}`;

    document.dispatchEvent(new CustomEvent("pcb:redrawn"));
    bindSwitchHandler(pcb.svg);
}

// Dedicated vertical PCB layout for mobile view (<= 780px)
let mobileSwitchY = null;

function getMobileLayoutTop(el) {
    let y = 0;
    for (let n = el; n; n = n.offsetParent) y += n.offsetTop;
    return y;
}

function computeMobileSwitchY(svgEl) {
    const svgWidth = svgEl.getBoundingClientRect().width || window.innerWidth;
    const scale = 480 / svgWidth;
    const widoEl = document.getElementById("wido");
    const mpEl = document.getElementById("mp");

    if (widoEl && mpEl) {
        const widoBottom = getMobileLayoutTop(widoEl) + widoEl.offsetHeight;
        const mpTop = getMobileLayoutTop(mpEl);
        return Math.round(((widoBottom + mpTop) / 2) * scale);
    }

    return 2240;
}

function drawMobileCircuit({ instant = false } = {}) {
    const svgEl = document.getElementById("pcb-mobile");
    if (!svgEl) return;

    const switchY = computeMobileSwitchY(svgEl);
    mobileSwitchY = switchY;

    const pcb = new PCB("pcb-mobile", {
        viewBox: "0 0 480 3600",
        color: "#313238",
        width: 4.5,
        fontSize: 12,
        activeColor: "#313238"
    });

    if (instant) pcb.instant();

    pcb.svg.setAttribute("preserveAspectRatio", "xMidYMin meet");

    // Upper hero PCB layout kept identical, with switch and lamp removed
    pcb.moveTo(95, 0).setHeading(90).penDown().mark("m-start");
    pcb.forward(55).right(45).forward(70).left(45).forward(180).resistor("").forward(90);
    pcb.left(45).forward(90).left(45).forward(110).diode("").forward(110);
    pcb.right(45).forward(45).right(45).forward(130); // arrives around (412, 755)
    pcb.right(45).forward(45).right(45); // arrives around (352, 815), heading 180 (left)
    pcb.forward(280); // plain trace (switch and lamp removed from hero)
    pcb.left(45).forward(45).left(45); // heading 90 (down) along left edge
    pcb.forward(380).diode("").forward(120);
    pcb.left(45).forward(70).left(45).forward(160).resistor("").forward(60);
    pcb.right(45).forward(55).right(45).forward(300).capacitor("").forward(360);
    pcb.forward(280).diode("").forward(180);
    pcb.right(45).forward(55).right(45).forward(120);
    pcb.penUp();

    // Upper-right edge trace balancing the portrait
    pcb.moveTo(385, 0).setHeading(90).penDown().mark("m-right");
    pcb.forward(45).left(45).forward(70).right(45).forward(150).capacitor("C1").forward(90);
    pcb.right(45).forward(75).left(45).forward(80);
    pcb.penUp();

    // Dedicated interactive switch + lamp trace centered right after #wido and its robo-screen
    pcb.moveTo(0, switchY - 40).setHeading(0).penDown().mark("m-switch");
    pcb.forward(25).right(45).forward(56.57).left(45);
    pcb.forward(60).lamp("").forward(45).switch("Click").forward(60);
    pcb.right(45).forward(56.57).left(45).forward(50);
    pcb.penUp();

    // Lower-left edge accent framing projects section (#mp)
    const mpTraceY = Math.max(switchY + 120, 2320);
    pcb.moveTo(0, mpTraceY).setHeading(0).penDown().mark("m-mp");
    pcb.forward(24).right(45).forward(42).right(45).forward(180).resistor("").forward(150);
    pcb.left(45).forward(42).left(45).forward(90);
    pcb.penUp();

    // Minimal right-edge trace strictly BELOW #tech jar (never overlapping the jar), exiting left above footer
    const techEl = document.getElementById("tech");
    const footerEl = document.querySelector(".site-footer");
    const svgScale = 480 / (svgEl.getBoundingClientRect().width || window.innerWidth);
    const techBottomY = techEl
        ? Math.round((getMobileLayoutTop(techEl) + techEl.offsetHeight + 18) * svgScale)
        : Math.max(mpTraceY + 560, 2880);
    const reachTraceY = Math.max(mpTraceY + 560, techBottomY);
    const bottomRailY = footerEl
        ? Math.max(reachTraceY + 260, Math.round((getMobileLayoutTop(footerEl) - 18) * svgScale))
        : reachTraceY + 520;
    const totalSpan = Math.max(260, bottomRailY - reachTraceY);
    const seg1Len = Math.max(32, Math.round(totalSpan * 0.28));
    const reenterY = reachTraceY + Math.round(totalSpan * 0.50);
    const seg2Avail = Math.max(90, bottomRailY - reenterY - 82);
    const seg2PartA = Math.max(22, Math.round(seg2Avail * 0.26));
    const seg2PartB = Math.max(22, Math.round(seg2Avail * 0.26));

    // Segment 1: enters tightly near right edge, resistor on short drop, turns out off-screen right
    pcb.moveTo(480, reachTraceY).setHeading(180).penDown().mark("m-reach-top");
    pcb.forward(12).left(45).forward(26).left(45);
    pcb.forward(seg1Len * 0.45).resistor("").forward(seg1Len * 0.55);
    pcb.left(45).forward(26).left(45).forward(28);
    pcb.penUp();

    // Segment 2: re-enters tightly from right edge, capacitor + small jog + diode, exits cleanly off left edge above footer
    pcb.moveTo(480, reenterY).setHeading(180).penDown().mark("m-reach-bottom");
    pcb.forward(12).left(45).forward(26).left(45);
    pcb.forward(seg2PartA).forward(seg2PartB);
    pcb.right(45).forward(18).left(45);
    pcb.forward(22).diode("").forward(40);
    pcb.right(45).forward(28).right(45).forward(440);
    pcb.penUp();

    pcb.draw(instant ? 0 : 3.0);
    attachPulseDots(pcb, 0.35);
    syncCircuitState(pcb.svg);

    const box = pcb.svg.getBBox();
    const maxDocH = Math.ceil((document.documentElement.scrollHeight - 40) * (480 / (svgEl.getBoundingClientRect().width || window.innerWidth)));
    const H = Math.min(Math.max(maxDocH, 1200), Math.ceil(box.y + box.height + 24));
    pcb.svg.setAttribute("viewBox", `0 0 480 ${H}`);
    pcb.svg.style.width = "100%";
    pcb.svg.style.height = "auto";
    pcb.svg.style.aspectRatio = `480 / ${H}`;

    bindSwitchHandler(pcb.svg);
}

function runMiniCircuit(svgEl) {
    svgEl.classList.remove("running");

    const mini = new PCB(svgEl, {
        viewBox: "0 0 560 340",
        color: "#6b7280",
        width: 2.5,
        fontSize: 11,
        background: "#0a0c10",
        glowColor: "#ffd23f"
    });

    // Outer power loop with inductor, diode, LED, lamp & battery
    mini.moveTo(50, 60).penDown().forward(30).junction().resistor("R1").junction().mark("nodeA");
    mini.forward(30).inductor("L1").junction().mark("nodeB");
    mini.forward(30).diode("D1").forward(30).junction().mark("nodeC");
    mini.forward(100).right(90).forward(40).led("LED1").forward(20).lamp("L2").right(90);
    mini.forward(460).right(90).forward(70).battery("5V", 2).forward(70).penUp();

    // Parallel branches: capacitor, resistor, motor & ground
    mini.jumpTo("nodeA").setHeading(90).penDown().forward(70).capacitor("C1").forward(70).junction().penUp();
    mini.jumpTo("nodeB").setHeading(90).penDown().forward(70).resistor("R2").forward(70).junction().penUp();
    mini.jumpTo("nodeC").setHeading(90).penDown().forward(70).motor("M1").forward(70).junction().penUp();
    mini.moveTo(270, 280).setHeading(90).penDown().forward(22).ground("GND").penUp();

    mini.draw(1.6);

    mini.finished.then(() => {
        if (!document.body.classList.contains("lamp-on")) return;
        svgEl.querySelectorAll(".pcb-component-led, .pcb-component-lamp").forEach((el) => el.classList.add("active"));
        svgEl.classList.add("running");
    });
}

function initResponsiveCircuit() {
    const mobileMQ = window.matchMedia("(max-width: 780px)");
    let desktopDrawn = false;
    let mobileDrawn = false;

    const renderForViewport = () => {
        if (mobileMQ.matches) {
            if (!mobileDrawn) {
                mobileDrawn = true;
                drawMobileCircuit();
            } else {
                syncCircuitState(document.getElementById("pcb-mobile"));
            }
        } else {
            if (!desktopDrawn) {
                desktopDrawn = true;
                drawCircuit();
            } else {
                syncCircuitState(document.getElementById("pcb"));
                document.dispatchEvent(new CustomEvent("pcb:redrawn"));
            }
        }
        requestAnimationFrame(positionSwitchAlert);
    };

    renderForViewport();
    if (mobileMQ.addEventListener) {
        mobileMQ.addEventListener("change", renderForViewport);
    } else if (mobileMQ.addListener) {
        mobileMQ.addListener(renderForViewport);
    }

    // Re-center the mobile switch/lamp once async portrait finishes sizing the page
    const relayoutMobile = () => {
        if (mobileMQ.matches && mobileDrawn) {
            const svgEl = document.getElementById("pcb-mobile");
            if (svgEl) {
                const nextY = computeMobileSwitchY(svgEl);
                if (mobileSwitchY === null || Math.abs(nextY - mobileSwitchY) > 12) {
                    drawMobileCircuit({ instant: true });
                }
            }
        }
        requestAnimationFrame(positionSwitchAlert);
    };
    window.addEventListener("pcb:relayout", relayoutMobile);
    window.addEventListener("resize", relayoutMobile);
    window.addEventListener("load", () => requestAnimationFrame(positionSwitchAlert));
    document.addEventListener("pcb:redrawn", () => requestAnimationFrame(positionSwitchAlert));
}

if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initResponsiveCircuit);
} else {
    initResponsiveCircuit();
}


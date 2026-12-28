import {
    ARMS,
    BACK,
    BODY,
    BUGS,
    type Building,
    CAUGHT,
    FOLK,
    type Friend,
    HEAD,
    HELLO,
    HOLE,
    LADDER,
    LAMPS,
    type Pixel,
    SHORE,
    T,
    TOWN,
    TREES,
    WH,
    WW,
    door,
    free,
    lightAt,
    phaseAt,
} from './world';

interface Point {
    x: number;
    y: number;
}
interface Bug extends Point {
    hx: number;
    hy: number;
    i: number;
}
interface Spark extends Point {
    vx: number;
    vy: number;
    c: string;
    t: number;
}
type PointerLike = { clientX: number; clientY: number };
type Rect = (x: number, y: number, w: number, h: number, c: string) => void;
type Key = 'u' | 'd' | 'l' | 'r';

/** A place that can be entered: the button under the map leads there. */
export type Place = { go: string; href: string };

export interface TownState {
    who: string;
    line: string;
    /** How many letters of the line are typed out so far. */
    n: number;
    place: Place | null;
    bugs: number;
    /** Minute of the day in town. */
    min: number;
}

interface Parts {
    scene: HTMLElement;
    canvas: HTMLCanvasElement;
    signs: HTMLElement;
    onState: (state: TownState) => void;
    /** Enter was pressed on the map. */
    onEnter: () => void;
}

const KEYS: Record<string, Key> = {
    ArrowUp: 'u',
    w: 'u',
    ArrowDown: 'd',
    s: 'd',
    ArrowLeft: 'l',
    a: 'l',
    ArrowRight: 'r',
    d: 'r',
};

/** The town keeps Gading's hours (GMT+7), wherever the visitor is. */
export function townMinute(): number {
    const d = new Date();

    return (d.getUTCHours() * 60 + d.getUTCMinutes() + 420) % 1440;
}

/** The walkable pixel town of the footer: one canvas, drawn only while it is on screen. */
export class Town {
    /** Building whose sign is lit because a link to it is hovered or focused; -1 for none. */
    pin = -1;
    private state: TownState;
    private scene: HTMLElement;
    private cv: HTMLCanvasElement;
    private signs: HTMLElement;
    private shade = document.createElement('canvas');
    private ground: HTMLCanvasElement;
    private p = { x: LADDER.tx, y: 2, face: -1, up: false, step: 0, still: 0, climb: true };
    private path: Point[] = [];
    private keys: Partial<Record<Key, number>> = {};
    private bits: Spark[] = [];
    private glow: Pixel[] = [];
    private near: Point | null = null;
    private chase: Bug | null | undefined = null;
    private bugs: Bug[] = BUGS.map(([x, y], i) => ({ hx: x, hy: y, x, y, i }));
    private folk: (Friend & { told: number })[] = FOLK.map((f) => ({ ...f, told: 0 }));
    private cam: Point = { x: 0, y: 0 };
    private px = 3;
    private W = 0;
    private H = 0;
    private dark = 0;
    private beat = 0;
    private party = 0;
    private last = 0;
    private raf = 0;
    private typer: ReturnType<typeof setInterval> | undefined;
    private clock: ReturnType<typeof setInterval>;
    private calm = window.matchMedia('(prefers-reduced-motion: reduce)');
    private ro: ResizeObserver;
    private io: IntersectionObserver;

    constructor(private parts: Parts) {
        this.scene = parts.scene;
        this.cv = parts.canvas;
        this.signs = parts.signs;
        const min = townMinute(),
            hello = HELLO[phaseAt(min)];
        this.state = { who: 'Gading', line: hello, n: hello.length, place: null, bugs: 0, min };
        parts.onState(this.state);
        this.clock = setInterval(() => {
            const now = townMinute();
            if (now !== this.state.min) this.set({ min: now });
        }, 1000);
        this.ground = this.paintGround();
        this.ro = new ResizeObserver(() => this.size());
        this.ro.observe(this.scene);
        this.size();
        this.io = new IntersectionObserver(([v]) => {
            cancelAnimationFrame(this.raf);
            this.last = 0;
            if (v.isIntersecting) this.raf = requestAnimationFrame(this.tick);
        });
        this.io.observe(this.scene);
    }

    destroy() {
        cancelAnimationFrame(this.raf);
        clearInterval(this.typer);
        clearInterval(this.clock);
        this.ro.disconnect();
        this.io.disconnect();
    }

    pointerDown(e: PointerLike) {
        this.tap(this.cell(e));
    }
    pointerMove(e: PointerLike) {
        const c = this.cell(e),
            i = this.house(c),
            hit = i >= 0 || this.friend(c) || this.bugAt(c);
        this.pin = i;
        this.cv.style.cursor = hit ? 'pointer' : 'crosshair';
    }
    keyDown(e: { key: string; metaKey: boolean; ctrlKey: boolean; preventDefault: () => void }) {
        const k = KEYS[e.key];
        if (k && !e.metaKey && !e.ctrlKey) {
            e.preventDefault();
            this.keys[k] = 1;
            this.path = [];
            this.chase = null;
        } else if ((e.key === 'Enter' || e.key === ' ') && this.state.place) {
            e.preventDefault();
            this.parts.onEnter();
        } else if (e.key === 'Escape') this.cv.blur();
    }
    keyUp(e: { key: string }) {
        const k = KEYS[e.key];
        if (k) delete this.keys[k];
    }
    blur() {
        this.keys = {};
    }

    private set(patch: Partial<TownState>) {
        this.state = { ...this.state, ...patch };
        this.parts.onState(this.state);
    }
    private size() {
        const w = this.scene.offsetWidth,
            h = this.scene.offsetHeight;
        this.px = Math.max(3, Math.ceil(w / WW));
        this.W = Math.ceil(w / this.px);
        this.H = Math.ceil(h / this.px);
        this.cv.width = this.W;
        this.cv.height = this.H;
        this.shade.width = this.W;
        this.shade.height = this.H;
        this.cv.style.width = this.W * this.px + 'px';
        this.cv.style.height = this.H * this.px + 'px';
        ([...this.signs.children] as HTMLElement[]).forEach((s, i) => {
            const b = TOWN[i];
            s.style.left = (b.x + b.w / 2) * this.px + 'px';
            s.style.top = (b.y - b.h - (i === 2 ? 4 : 2)) * this.px + 'px';
        });
        this.draw(0);
    }
    private cell(e: PointerLike) {
        const r = this.cv.getBoundingClientRect();
        return { x: ((e.clientX - r.left) / r.width) * this.W + this.cam.x, y: ((e.clientY - r.top) / r.height) * this.H + this.cam.y };
    }
    private house(c: Point) {
        return TOWN.findIndex((b) => c.x > b.x - 2 && c.x < b.x + b.w + 2 && c.y > b.y - b.h - 10 && c.y < b.y + 2);
    }
    private friend(c: Point) {
        return this.folk.find((f) =>
            f.go
                ? Math.abs(c.x - 404) < 7 && c.y < 66
                : f.who === 'Rubber duck'
                  ? Math.abs(c.x - 158) < 26 && Math.abs(c.y - 116) < 13
                  : Math.abs(c.x - f.x) < 9 && c.y > f.y - 12 && c.y < f.y + 5,
        );
    }
    private bugAt(c: Point) {
        return this.bugs.find((b) => Math.hypot(b.x - c.x, b.y - 2 - c.y) < 9);
    }
    private tap(c: Point) {
        if (this.p.climb) return;
        this.p.still = 0;
        this.near = null;
        if (this.state.place) this.set({ place: null });
        this.chase = this.bugAt(c);
        const h = this.house(c),
            f = this.friend(c);
        if (this.chase) return this.walk(this.chase);
        if (h >= 0) this.walk(door(TOWN[h]));
        else if (f) this.walk({ x: f.tx, y: f.ty });
        else {
            if (c.y > SHORE && !free(c.x, c.y)) this.say('Gading', 'That is water. I am a full-stack developer, not a boat.');
            this.walk(c);
        }
    }
    private walk(goal: Point) {
        const cols = Math.ceil(WW / T),
            rows = Math.ceil(WH / T),
            mid = (i: number) => i * T + T / 2,
            ok = (i: number, j: number) => i >= 0 && j >= 0 && i < cols && j < rows && free(mid(i), mid(j));
        let gi = Math.floor(goal.x / T),
            gj = Math.floor(goal.y / T),
            best = 1e9;
        if (!ok(gi, gj)) {
            const ti = gi,
                tj = gj;
            for (let i = 0; i < cols; i++)
                for (let j = 0; j < rows; j++) {
                    const d = Math.hypot(i - ti, j - tj);
                    if (d < best && ok(i, j)) {
                        best = d;
                        gi = i;
                        gj = j;
                    }
                }
        }
        const start = Math.floor(this.p.y / T) * cols + Math.floor(this.p.x / T),
            end = gj * cols + gi,
            from = new Map([[start, -1]]),
            line = [start];
        for (let q = 0; q < line.length && !from.has(end); q++) {
            const i = line[q] % cols,
                j = Math.floor(line[q] / cols);
            for (const [a, b] of [
                [1, 0],
                [-1, 0],
                [0, 1],
                [0, -1],
                [1, 1],
                [1, -1],
                [-1, 1],
                [-1, -1],
            ]) {
                const k = (j + b) * cols + i + a;
                if (ok(i + a, j + b) && !from.has(k) && (!a || !b || (ok(i + a, j) && ok(i, j + b)))) {
                    from.set(k, line[q]);
                    line.push(k);
                }
            }
        }
        this.path = [];
        if (from.has(end)) for (let k = end; k !== start; k = from.get(k)!) this.path.unshift({ x: mid(k % cols), y: mid(Math.floor(k / cols)) });
        if (this.calm.matches && this.path.length) this.path = this.path.slice(-1);
    }
    private say(who: string, line: string, place: Place | null = null) {
        clearInterval(this.typer);
        if (this.calm.matches) {
            this.set({ who, line, place, n: line.length });
            return;
        }
        this.set({ who, line, place, n: 0 });
        this.typer = setInterval(() => {
            const n = this.state.n + 1;
            this.set({ n });
            if (n >= line.length) clearInterval(this.typer);
        }, 18);
    }
    private burst(x: number, y: number, many = 12) {
        const c = ['#ff6d33', '#efeeea', '#c5bafd', '#ffd36b'];
        for (let i = 0; i < many; i++)
            this.bits.push({
                x,
                y,
                vx: Math.cos(i * 2.4) * (0.4 + (i % 4) * 0.3),
                vy: Math.sin(i * 2.4) * (0.4 + (i % 3) * 0.35),
                c: c[i % 4],
                t: 34 + (i % 9),
            });
    }
    private squash(b: Bug) {
        this.bugs = this.bugs.filter((q) => q !== b);
        this.chase = null;
        this.path = [];
        this.near = null;
        const n = BUGS.length - this.bugs.length;
        this.burst(b.x, b.y);
        this.set({ bugs: n });
        this.say('Gading', CAUGHT[n - 1]);
        if (n === BUGS.length) this.party = 420;
    }
    private tick = (now: number) => {
        this.raf = requestAnimationFrame(this.tick);
        if (now - this.last < 15) return;
        this.last = now;
        const p = this.p,
            calm = this.calm.matches;
        if (p.climb) {
            p.y += calm ? 99 : 0.7;
            p.step += 0.12;
            if (p.y >= LADDER.ty) {
                p.y = LADDER.ty;
                p.climb = false;
                p.step = 0;
                p.still = 0;
                this.near = { x: LADDER.tx, y: LADDER.ty };
            }
        } else {
            let dx = (this.keys.r || 0) - (this.keys.l || 0),
                dy = (this.keys.d || 0) - (this.keys.u || 0);
            const speed = 1.35;
            if (this.chase && (this.beat = (this.beat || 0) + 1) % 14 === 0) this.walk(this.chase);
            if (!dx && !dy && this.path.length) {
                const g = this.path[0];
                dx = g.x - p.x;
                dy = g.y - p.y;
                if (Math.hypot(dx, dy) <= speed || calm) {
                    p.x = g.x;
                    p.y = g.y;
                    this.path.shift();
                    dx = dy = 0;
                    p.still = 0;
                }
            }
            const d = Math.hypot(dx, dy);
            if (d) {
                const vx = (dx / d) * speed,
                    vy = (dy / d) * speed,
                    auto = this.path.length > 0;
                if (auto || free(p.x + vx, p.y)) p.x += vx;
                if (auto || free(p.x, p.y + vy)) p.y += vy;
                if (Math.abs(vx) > 0.4) p.face = Math.sign(vx);
                p.up = vy < -0.9;
                p.step += 0.2;
                p.still = 0;
                if (this.state.place && this.near && Math.hypot(this.near.x - p.x, this.near.y - p.y) > 14) {
                    this.near = null;
                    this.set({ place: null });
                }
            } else p.still++;
            const caught = this.bugs.find((b) => Math.hypot(b.x - p.x, b.y - p.y) < 7);
            if (caught) this.squash(caught);
            if (Math.hypot(HOLE.x - p.x, HOLE.y - p.y) < 5) {
                this.burst(p.x, p.y);
                this.path = [];
                this.keys = {};
                this.near = null;
                Object.assign(p, { x: LADDER.tx, y: 2, climb: true, face: -1 });
                this.say('404', 'Building not found. You have been redirected to the ladder.');
            }
            if (p.still === 5) this.greet();
            if (p.still === 1100 && !this.state.place) this.say('Gading', 'Take your time. I wait for builds professionally.');
        }
        if (!calm)
            this.bugs.forEach((b) => {
                const dx = b.x - p.x,
                    dy = b.y - p.y,
                    d = Math.hypot(dx, dy) || 1;
                if (d < 26) {
                    b.x += (dx / d) * 0.55;
                    b.y += (dy / d) * 0.55;
                } else {
                    b.x += (b.hx + Math.sin(now / 700 + b.i * 2) * 7 - b.x) * 0.04;
                    b.y += (b.hy + Math.cos(now / 900 + b.i) * 4 - b.y) * 0.04;
                }
                const r = Math.hypot(b.x - b.hx, b.y - b.hy);
                if (r > 11) {
                    b.x = b.hx + ((b.x - b.hx) * 11) / r;
                    b.y = b.hy + ((b.y - b.hy) * 11) / r;
                }
            });
        if (this.party > 0 && !calm && this.party-- % 26 === 0)
            this.burst(this.cam.x + 30 + ((this.party * 53) % (this.W - 60)), this.cam.y + 20 + ((this.party * 31) % 70), 22);
        this.bits = this.bits.filter((b) => {
            b.x += b.vx;
            b.y += b.vy;
            b.vy += 0.02;
            return --b.t > 0;
        });
        this.draw(calm ? 0 : now);
    };
    private greet() {
        const p = this.p,
            hit = (x: number, y: number) => Math.hypot(x - p.x, y - p.y) < 10;
        const b = TOWN.find((q) => hit(door(q).x, door(q).y)),
            f = b ? undefined : this.folk.find((q) => hit(q.tx, q.ty));
        if (!b && !f) return;
        const at = b ? door(b) : { x: f!.tx, y: f!.ty };
        if (this.near && this.near.x === at.x && this.near.y === at.y) return;
        this.near = at;
        p.up = !!b;
        const night = phaseAt(townMinute()) === 'night',
            lines = (night && f && f.night) || (f && f.lines) || [];
        if (b) this.say('Gading', (night && b.night) || b.line, b);
        else if (f) this.say(f.who, lines[f.told++ % lines.length], f.go ? { go: f.go, href: f.href! } : null);
    }
    private paintGround() {
        const o = document.createElement('canvas');
        o.width = WW;
        o.height = WH;
        const g = o.getContext('2d')!,
            r: Rect = (x, y, w, h, c) => {
                g.fillStyle = c;
                g.fillRect(x, y, w, h);
            };
        r(0, 0, WW, WH, '#6fae62');
        for (let i = 0; i < 520; i++) {
            const x = ((i * 97.3) % WW) | 0,
                y = ((Math.abs(Math.sin(i * 12.9898) * 43758.5) % 1) * (SHORE - 6)) | 0;
            r(x, y, 1, 2, '#8cc474');
            r(x + 2, y + 1, 1, 1, '#8cc474');
            if (i % 13 === 0) r(x, y - 1, 2, 2, ['#c5bafd', '#ff6d33', '#efeeea'][i % 3]);
        }
        const road = (x: number, y: number, w: number, h: number) => {
            r(x - 1, y - 1, w + 2, h + 2, '#4f8a52');
            r(x, y, w, h, '#dbb483');
        };
        [
            [0, 72, WW, 13],
            [8, 137, WW - 16, 12],
            [100, 76, 12, 70],
            [200, 76, 12, 70],
            [308, 76, 12, 70],
            [398, 60, 12, 100],
            [58, 128, 12, 14],
        ].forEach(([x, y, w, h]) => road(x, y, w, h));
        [
            [0, 72, WW, 13],
            [8, 137, WW - 16, 12],
            [100, 76, 12, 70],
            [200, 76, 12, 70],
            [308, 76, 12, 70],
            [398, 60, 12, 100],
        ].forEach(([x, y, w, h]) => {
            r(x, y, w, h, '#dbb483');
            for (let i = 0; i < (w * h) / 26; i++)
                r(x + (((i * 37.7) % (w - 2)) | 0), y + (((i * 11.3) % (h - 1)) | 0), 2, 1, i % 2 ? '#c99f6e' : '#e8c79b');
        });
        r(0, SHORE - 4, WW, 4, '#f0d9a8');
        r(0, SHORE, WW, WH - SHORE, '#4b8fd6');
        r(0, SHORE, WW, 1, '#e6f4ff');
        // pond
        r(130, 106, 56, 20, '#f0d9a8');
        r(134, 103, 48, 26, '#f0d9a8');
        r(132, 107, 52, 18, '#4b8fd6');
        r(136, 105, 44, 22, '#4b8fd6');
        // dock
        r(398, SHORE - 6, 14, 26, '#6b4329');
        for (let y = SHORE - 6; y < WH; y += 3) r(398, y, 14, 2, '#8a5a3a');
        // the hole
        for (let k = 0; k < 9; k++) r(HOLE.x - 9 + k * 2, HOLE.y - 6, 2, 12, k % 2 ? '#17171b' : '#ffd36b');
        r(HOLE.x - 7, HOLE.y - 4, 14, 8, '#6b4a33');
        r(HOLE.x - 6, HOLE.y - 3, 12, 6, '#0b0b0d');
        r(HOLE.x - 5, HOLE.y - 4, 10, 8, '#0b0b0d');
        return o;
    }
    private draw(now: number) {
        const g = this.cv.getContext('2d')!,
            p = this.p,
            blink = (now / 400) | 0,
            { rgb, dark } = lightAt(townMinute()),
            night = dark > 0.7;
        this.dark = dark;
        this.glow = [];
        const clamp = (v: number, view: number, world: number) => (view >= world ? (world - view) / 2 : Math.max(0, Math.min(world - view, v)));
        this.cam = { x: Math.round(clamp(p.x - this.W / 2, this.W, WW)), y: Math.round(clamp(p.y - this.H / 2, this.H, WH)) };
        this.signs.style.transform = 'translate(' + -this.cam.x * this.px + 'px,' + -this.cam.y * this.px + 'px)';
        ([...this.signs.children] as HTMLElement[]).forEach((s, i) => s.toggleAttribute('data-pin', i === this.pin || TOWN[i] === this.state.place));
        const r: Rect = (x, y, w, h, c) => {
            g.fillStyle = c;
            g.fillRect(Math.round(x), Math.round(y), w, h);
        };
        g.setTransform(1, 0, 0, 1, 0, 0);
        r(0, 0, this.W, this.H, '#6fae62');
        g.setTransform(1, 0, 0, 1, -this.cam.x, -this.cam.y);
        g.drawImage(this.ground, 0, 0);
        for (let i = 0; i < 34; i++)
            if ((blink + i) % 4)
                r((i * 71 + (((now / 300) | 0) % 3)) % WW, SHORE + 4 + ((i * 13) % 18), 4 + (i % 3), 1, i % 3 ? '#73aee6' : '#a9d0f2');
        // boat
        const by = SHORE + 10 + (blink % 4 === 0 ? 1 : 0);
        r(356, by, 30, 3, '#ff6d33');
        r(359, by + 3, 24, 3, '#c9481a');
        r(369, by - 14, 1, 14, '#efeeea');
        r(371, by - 13, 8, 9, '#efeeea');
        r(371, by - 4, 3, 2, '#efeeea');
        this.glow.push([384, by - 3, 2, 3, '#ffd36b']);
        // ladder down from the page above
        r(LADDER.tx - 5, 0, 1, 64, '#6b4329');
        r(LADDER.tx + 4, 0, 1, 64, '#6b4329');
        for (let y = 2; y < 63; y += 4) r(LADDER.tx - 4, y, 8, 1, '#d09a6b');

        const items: [depth: number, paint: () => void][] = TOWN.map((b, i) => [b.y, () => this.drawHouse(r, b, i, now)]);
        TREES.forEach(([x, y]) =>
            items.push([
                y,
                () => {
                    r(x - 1, y - 6, 3, 6, '#6b4329');
                    r(x - 7, y - 16, 15, 9, '#2f7a4a');
                    r(x - 5, y - 20, 11, 15, '#2f7a4a');
                    r(x - 5, y - 18, 8, 6, '#44975a');
                    r(x - 3, y - 19, 4, 3, '#62b56c');
                },
            ]),
        );
        LAMPS.forEach(([x, y]) =>
            items.push([
                y,
                () => {
                    r(x, y - 15, 1, 15, '#17171b');
                    r(x - 2, y - 19, 5, 4, dark > 0.3 ? '#ffd36b' : '#efeeea');
                    r(x - 2, y - 20, 5, 1, '#17171b');
                    this.glow.push([x - 2, y - 19, 5, 4, '#ffd36b']);
                },
            ]),
        );
        this.bugs.forEach((b) =>
            items.push([
                b.y,
                () => {
                    const s = blink % 2;
                    this.glow.push([b.x - 3, b.y - 3, 2, 2, '#ff8a4d']);
                    r(b.x - 2, b.y - 3, 4, 3, '#e2452f');
                    r(b.x, b.y - 3, 1, 3, '#17171b');
                    r(b.x + 2, b.y - 2, 1, 1, '#17171b');
                    r(b.x - 2 + s, b.y, 1, 1, '#17171b');
                    r(b.x + s, b.y, 1, 1, '#17171b');
                },
            ]),
        );
        const [cat, duck, sign] = this.folk;
        items.push([
            cat.y,
            () => {
                const x = cat.x,
                    y = cat.y,
                    o = '#ff8a4d';
                if (night) {
                    r(x - 4, y - 3, 8, 3, o);
                    r(x + 1, y - 4, 4, 3, o);
                    r(x + 1, y - 5, 1, 1, o);
                    r(x + 4, y - 5, 1, 1, o);
                    r(x + 2, y - 3, 2, 1, '#17171b');
                    const z = ((now / 500) | 0) % 6;
                    [
                        [0, 0, 3],
                        [2, 1, 1],
                        [1, 2, 1],
                        [0, 3, 3],
                    ].forEach(([a, b, w]) => this.glow.push([x + 6 + a, y - 9 - z + b, w, 1, '#efeeea']));
                    return;
                }
                r(x - 3, y - 3, 6, 3, o);
                r(x + 1, y - 6, 4, 3, o);
                r(x + 1, y - 7, 1, 1, o);
                r(x + 4, y - 7, 1, 1, o);
                if ((now / 2600) % 1 < 0.94) {
                    r(x + 2, y - 5, 1, 1, '#17171b');
                    r(x + 4, y - 5, 1, 1, '#17171b');
                }
                r(x - 4 - (blink % 2), y - 6, 1, 4, o);
                r(x - 1, y - 3, 1, 1, '#c9481a');
            },
        ]);
        items.push([
            duck.y,
            () => {
                if (!night) duck.x = 158 + Math.sin(now / 2400) * 14;
                const x = duck.x,
                    y = duck.y,
                    f = Math.cos(now / 2400) >= 0 ? 1 : -1;
                r(x - 3, y - 3, 6, 3, '#ffd36b');
                r(x + (f > 0 ? 1 : -4), y - 6, 3, 3, '#ffd36b');
                r(x + (f > 0 ? 4 : -5), y - 5, 1, 1, '#ff6d33');
                r(x + (f > 0 ? 2 : -3), y - 5, 1, 1, '#17171b');
                r(x - 4, y, 8, 1, '#a9d0f2');
            },
        ]);
        items.push([
            sign.y,
            () => {
                r(sign.x - 1, sign.y - 7, 2, 7, '#6b4329');
                r(sign.x - 8, sign.y - 15, 16, 9, '#efeeea');
                r(sign.x - 6, sign.y - 13, 12, 1, '#e2452f');
                r(sign.x - 6, sign.y - 11, 8, 1, '#17171b');
                r(sign.x - 6, sign.y - 9, 10, 1, '#17171b');
            },
        ]);
        if (!dark)
            for (let i = 0; i < 6; i++)
                items.push([
                    WH,
                    () => {
                        const x = i * 71 + 30 + Math.sin(now / 900 + i) * 12,
                            y = 22 + ((i * 47) % 110) + Math.sin(now / 420 + i * 2) * 5,
                            w = ((now / 130 + i) | 0) % 2;
                        r(x, y, 1, 2, '#17171b');
                        r(x - 1 - w, y, 1 + w, 1, i % 2 ? '#ffffff' : '#ffd36b');
                        r(x + 1, y, 1 + w, 1, i % 2 ? '#ffffff' : '#ffd36b');
                    },
                ]);
        else if (night)
            for (let i = 0; i < 22; i++)
                if (Math.sin(now / 600 + i * 1.7) > 0)
                    this.glow.push([
                        ((i * 67.3) % WW) + Math.sin(now / 1300 + i) * 8,
                        20 + ((i * 43.7) % 132) + Math.cos(now / 1100 + i * 3) * 5,
                        1,
                        1,
                        '#ffe98a',
                    ]);
        items.push([p.y, () => this.me(r)]);
        items.sort((a, b) => a[0] - b[0]).forEach((q) => q[1]());

        this.light(g, rgb, dark, now);
        if (this.path.length) {
            const e = this.path[this.path.length - 1],
                o = 3 + (blink % 2);
            [
                [-1, -1],
                [1, -1],
                [-1, 1],
                [1, 1],
            ].forEach(([a, b]) => r(e.x + a * o - 1, e.y + b * o - 1, 2, 2, '#efeeea'));
        }
        const at = this.pin >= 0 ? TOWN[this.pin] : null;
        if (at) {
            const x = at.x + at.w / 2,
                y = at.y + 8 + (blink % 2) * 2;
            r(x - 1, y, 2, 1, '#ff6d33');
            r(x - 2, y + 1, 4, 1, '#ff6d33');
            r(x - 3, y + 2, 6, 1, '#ff6d33');
            r(x - 1, y + 3, 2, 4, '#ff6d33');
        }
        this.bits.forEach((b) => r(b.x, b.y, 2, 2, b.c));
    }
    // one light map over the scene: ambient colour, warm pools around lamps, then the lit pixels on top
    private light(g: CanvasRenderingContext2D, rgb: number[], dark: number, now: number) {
        if (rgb.every((v) => v > 254)) return;
        const l = this.shade.getContext('2d')!,
            css = (t: number) => 'rgb(' + rgb.map((v, i) => Math.round(v + ([255, 226, 172][i] - v) * t * dark)).join(',') + ')';
        l.setTransform(1, 0, 0, 1, 0, 0);
        l.globalCompositeOperation = 'source-over';
        l.fillStyle = css(0);
        l.fillRect(0, 0, this.W, this.H);
        if (dark > 0.2) {
            l.setTransform(1, 0, 0, 1, -this.cam.x, -this.cam.y);
            l.globalCompositeOperation = 'lighten';
            const fire = ((now / 160) | 0) % 3;
            const pools = [
                ...LAMPS.map(([x, y]) => [x, y - 8, 26]),
                ...TOWN.map((b, i) => (i === 4 ? [b.x + 35, b.y - 6, 32 + fire] : [b.x + b.w / 2, b.y - 6, 24])),
                [385, SHORE + 8, 15],
                [this.p.x + this.p.face * 4, this.p.y - 5, 23],
            ];
            pools.forEach(([x, y, size]) =>
                [
                    [1, 0.3],
                    [0.72, 0.62],
                    [0.42, 0.95],
                ].forEach(([k, t]) => {
                    const q = Math.round(size * k);
                    l.fillStyle = css(t);
                    for (let dy = -q; dy <= q; dy++) {
                        const half = Math.round(Math.sqrt(q * q - dy * dy));
                        l.fillRect(Math.round(x) - half, Math.round(y) + dy, half * 2, 1);
                    }
                }),
            );
        }
        g.save();
        g.setTransform(1, 0, 0, 1, 0, 0);
        g.globalCompositeOperation = 'multiply';
        g.drawImage(this.shade, 0, 0);
        g.restore();
        if (dark > 0.3)
            this.glow.forEach(([x, y, w, h, c]) => {
                g.fillStyle = c;
                g.fillRect(Math.round(x), Math.round(y), w, h);
            });
    }
    private me(r: Rect) {
        const p = this.p,
            moving = p.still < 3 && p.step > 0,
            s = Math.floor(p.step) % 2,
            back = p.climb || (p.up && moving) || (p.up && this.state.place),
            bob = moving && s && !p.climb ? 1 : 0;
        const ox = Math.round(p.x) - 4,
            oy = Math.round(p.y) - 14;
        const put = ([x, y, w, h, c]: Pixel, lift = 0) => r(p.face < 0 ? ox + 8 - x - w : ox + x, oy + y + lift, w, h, c);
        if (!p.climb) r(ox, oy + 13, 8, 2, '#4f8a52');
        const legs: [number, number, number, number][] =
            moving || p.climb
                ? s
                    ? [
                          [2, 12, 2, 1],
                          [4, 11, 2, 1],
                      ]
                    : [
                          [2, 11, 2, 1],
                          [4, 12, 2, 1],
                      ]
                : [[2, 12, 4, 1]];
        legs.forEach((l) => {
            put([...l, '#cbb58d']);
            put([l[0], l[1] + l[3], l[2], 1, '#3a2e22']);
        });
        [...BODY, ...(back ? BACK : HEAD)].forEach((q) => put(q, bob));
        if (p.climb)
            (
                [
                    [0, s ? 3 : 5, 1, 5, '#34343d'],
                    [0, s ? 2 : 4, 1, 1, '#f2c9a5'],
                    [7, s ? 5 : 3, 1, 5, '#34343d'],
                    [7, s ? 4 : 2, 1, 1, '#f2c9a5'],
                ] as Pixel[]
            ).forEach((q) => put(q));
        else ARMS.forEach((q) => put(q, bob));
        if (this.dark > 0.3) {
            put([7, 11, 3, 1, '#17171b'], bob);
            this.glow.push([p.face < 0 ? ox - 2 : ox + 7, oy + 12 + bob, 3, 3, '#ffd36b']);
        }
    }
    private drawHouse(r: Rect, b: Building, i: number, now: number) {
        const { x, y, w, h } = b,
            t = y - h,
            m = x + w / 2,
            blink = (now / 400) | 0,
            lit = '#ffd36b',
            glass = this.dark > 0.3 ? lit : '#a9d0f2';
        const box = (wall: string, side: string, roof: string, dark: string, high: number) => {
            r(x + 2, t + high, w - 4, h - high, wall);
            r(x + 2, y - 3, w - 4, 3, side);
            for (let k = 0; k < high + 2; k += 2) {
                const inset = Math.max(0, Math.round((high - k) * 0.6));
                r(x + inset, t + k, w - inset * 2, 2, k % 4 ? dark : roof);
            }
        };
        const pane = (a: number, c: number, ww = 7, hh = 7) => {
            r(a - 1, c - 1, ww + 2, hh + 2, '#17171b');
            r(a, c, ww, hh, glass);
            r(a + (ww >> 1), c, 1, hh, '#17171b');
            this.glow.push([a, c, ww >> 1, hh, lit], [a + (ww >> 1) + 1, c, ww - (ww >> 1) - 1, hh, lit]);
        };
        const gate = (c: string, ww = 10) => {
            r(m - ww / 2 - 1, y - 15, ww + 2, 15, '#17171b');
            r(m - ww / 2, y - 14, ww, 14, c);
            r(m + ww / 2 - 3, y - 7, 1, 2, lit);
        };
        if (i === 0) {
            // workshop
            r(x + 2, t + 10, w - 4, h - 10, '#8d8d99');
            r(x + 2, y - 3, w - 4, 3, '#6a6a76');
            for (let k = 0; k < 3; k++)
                for (let q = 0; q < 10; q++) r(x + 2 + k * 17, t + q, 2 + Math.round(q * 1.6), 1, q % 3 ? '#ff6d33' : '#c9481a');
            r(x, t + 10, w, 2, '#4c4c58');
            r(m - 11, y - 19, 22, 19, '#17171b');
            for (let q = 0; q < 6; q++) r(m - 10, y - 18 + q * 3, 20, 2, '#4c4c58');
            r(m - 10, y - 5, 20, 5, glass);
            pane(x + 6, y - 16, 6, 6);
            pane(x + w - 12, y - 16, 6, 6);
            const s = Math.round(Math.sin(now / 900) * 3);
            r(x + w - 4, t - 12, 2, 14, lit);
            r(x + w - 16, t - 12, 22, 2, lit);
            r(x + w - 14, t - 10, 1, 6, '#17171b');
            r(x + w - 17 + s, t - 4, 7, 4, '#c5bafd');
        } else if (i === 1) {
            // home
            r(m + 9, t - 4, 6, 12, '#8f4a38');
            for (let k = 0; k < 3; k++) {
                const q = (now / 90 + k * 9) % 27;
                r(m + 10 + Math.sin(q / 4) * 2, t - 6 - q / 2, 3, 3, '#a9b8ad');
            }
            box('#efe0c4', '#c9b593', '#ff6d33', '#d9531c', 18);
            gate('#8f4a38');
            pane(x + 6, y - 15);
            pane(x + w - 13, y - 15);
            pane(m - 3, t + 9, 6, 5);
            r(x + w + 3, y - 7, 1, 7, '#17171b');
            r(x + w + 1, y - 11, 6, 4, '#c5bafd');
            r(x + w + 6, y - 13, 1, 3, '#e2452f');
        } else if (i === 2) {
            // hall of favorites: a heart on the dome, keepsakes in the windows
            for (let k = 0; k < 16; k++) {
                const half = Math.round((w / 2 - 2) * Math.sqrt(1 - ((16 - k) / 17) ** 2));
                r(m - half, t + k, half * 2, 1, k % 4 ? '#c5bafd' : '#a99be8');
            }
            r(x + 2, t + 16, w - 4, h - 16, '#7d68b8');
            r(x, t + 16, w, 2, '#efeeea');
            r(x - 1, y - 3, w + 2, 3, '#5b4a90');
            [
                '..###..###..',
                '.##########.',
                '############',
                '############',
                '.##########.',
                '..########..',
                '...######...',
                '....####....',
                '.....##.....',
            ].forEach((row, q) =>
                [...row].forEach((c, k) => {
                    if (c === '#') r(m - 6 + k, t + 4 + q, 1, 1, q === 1 && k > 1 && k < 5 ? '#ff9a8c' : '#e2452f');
                }),
            );
            for (let k = 0; k < w - 4; k += 4) {
                const c = ['#ff6d33', '#efeeea', lit][(k / 4) % 3];
                r(x + 2 + k, t + 18, 3, 1, c);
                r(x + 3 + k, t + 19, 1, 1, c);
            }
            gate('#e2452f');
            const keep = (a: number, rows: string[], c: string) => {
                r(a - 1, y - 17, 11, 11, '#17171b');
                r(a, y - 16, 9, 9, '#fff1d6');
                rows.forEach((row, q) =>
                    [...row].forEach((v, k) => {
                        if (v === '#') r(a + 1 + k, y - 15 + q, 1, 1, c);
                    }),
                );
            };
            keep(x + 4, ['.###...', '#...#..', '#...#..', '#...#..', '.###...', '....##.', '.....##'], '#34343d');
            keep(x + 14, ['...#...', '...#...', '#######', '.#####.', '..###..', '.##.##.', '.#...#.'], '#ff6d33');
            keep(x + w - 23, ['.#####.', '#######', '.#####.', '...#...', '...#...', '..###..', '.#####.'], '#c9912a');
            keep(x + w - 13, ['.##.##.', '#######', '#######', '.#####.', '..###..', '...#...', '.......'], '#e2452f');
        } else if (i === 3) {
            // library
            box('#d9d4cc', '#b3ada3', '#efeeea', '#d9d4cc', 14);
            r(x, t + 14, w, 3, '#b3ada3');
            r(m - 4, t + 6, 8, 5, '#6b4fa0');
            r(m - 1, t + 6, 1, 5, '#efeeea');
            gate('#6b4329', 10);
            [4, 13, w - 17, w - 8].forEach((a) => {
                r(x + a, t + 17, 4, h - 20, '#ffffff');
                r(x + a + 3, t + 17, 1, h - 20, '#b3ada3');
            });
            r(x - 1, y - 3, w + 2, 3, '#b3ada3');
            r(x + 9, y - 16, 3, 6, glass);
            r(x + w - 12, y - 16, 3, 6, glass);
            this.glow.push([x + 9, y - 16, 3, 6, lit], [x + w - 12, y - 16, 3, 6, lit]);
        } else if (i === 4) {
            // campfire
            for (let k = 0; k < 20; k++) {
                r(x + 12 - k * 0.6, y - 24 + k, 2 + Math.round(k * 1.2), 1, k % 5 ? '#c5bafd' : '#9d8fe0');
            }
            r(x + 10, y - 13, 6, 9, '#17171b');
            r(x + 27, y - 2, 16, 3, '#6b4329');
            r(x + 29, y - 3, 12, 1, '#8a5a3a');
            const f = blink % 3;
            r(x + 30, y - 9, 10, 7, '#ff6d33');
            r(x + 32 + (f % 2), y - 13 - f, 5, 6, '#ff6d33');
            r(x + 33, y - 8, 4, 6, lit);
            r(x + 34 + f, y - 18 - f * 2, 1, 1, lit);
        } else if (i === 5) {
            // tool shed
            box('#9a6a44', '#7a5033', '#3a7a55', '#2a5a43', 14);
            for (let k = 6; k < w - 4; k += 6) r(x + k, t + 16, 1, h - 16, '#7a5033');
            gate('#6b4329', 12);
            r(x + 8, y - 13, 1, 9, '#efe0c4');
            r(x + 6, y - 15, 6, 3, '#c9ccd6');
            r(x + w - 10, y - 15, 2, 11, '#c9ccd6');
            r(x + w - 12, y - 15, 2, 3, '#c9ccd6');
            r(x + w - 8, y - 15, 2, 3, '#c9ccd6');
        } else {
            // post office
            box('#efeeea', '#c9c5bb', '#6b4fa0', '#4d3878', 14);
            gate('#ff6d33');
            pane(x + 6, y - 15);
            pane(x + w - 13, y - 15);
            r(m - 8, t + 3, 16, 10, '#efeeea');
            r(m - 8, t + 3, 16, 1, '#17171b');
            for (let k = 0; k < 7; k++) {
                r(m - 8 + k, t + 4 + ((k * 0.7) | 0), 1, 1, '#17171b');
                r(m + 7 - k, t + 4 + ((k * 0.7) | 0), 1, 1, '#17171b');
            }
            r(x - 6, y - 9, 6, 9, '#ff6d33');
            r(x - 5, y - 7, 4, 1, '#17171b');
        }
    }
}

import { toolItems } from '@/lib/tool-items';

/** Everything Gading Town is made of. The numbers come from the design file "E · Gading Town". */

export interface Building {
    x: number;
    y: number;
    w: number;
    h: number;
    go: string;
    href: string;
    line: string;
    night?: string;
}
export interface Friend {
    x: number;
    y: number;
    /** Where to stand to talk. */
    tx: number;
    ty: number;
    who: string;
    lines: string[];
    night?: string[];
    go?: string;
    href?: string;
}
/** x, y, width, height, colour */
export type Pixel = [number, number, number, number, string];

// world size in cells, and the size of one path-finding tile
export const WW = 428;
export const WH = 180;
export const T = 4;
export const SHORE = 158;
// x, y = left edge and ground line
export const TOWN: Building[] = [
    { x: 34, y: 68, w: 54, h: 42, go: 'Open Projects', href: '/projects', line: 'The workshop. Everything in here works. Some of it on purpose.' },
    {
        x: 132,
        y: 68,
        w: 46,
        h: 40,
        go: 'Open About',
        href: '/about',
        line: 'Home, sweet localhost. Come in, the long version of me is on the couch.',
        night: 'Home, sweet localhost. The light is on, so yes, I am still awake.',
    },
    {
        x: 214,
        y: 68,
        w: 60,
        h: 44,
        go: 'Open Favorites',
        href: '/favorites',
        line: 'The Hall of Favorites: Sherlock, Stranger Things, Loki. I am the curator and the only visitor.',
    },
    {
        x: 322,
        y: 68,
        w: 56,
        h: 42,
        go: 'Open Blog',
        href: '/blog',
        line: 'The library. Notes and tutorials, written so I stop googling my own problems.',
    },
    {
        x: 42,
        y: 128,
        w: 44,
        h: 24,
        go: 'Open Activities',
        href: '/activities',
        line: 'The campfire. Proof that I go outside. Please tell my mother.',
        night: 'The campfire. Best seat in town after dark. The marshmallows are not under version control.',
    },
    {
        x: 228,
        y: 134,
        w: 46,
        h: 36,
        go: 'Open Tools',
        href: '/tools',
        line: `${toolItems.length} tools, zero uploads. Your files never leave the browser. The hammer never leaves the shed.`,
    },
    {
        x: 336,
        y: 134,
        w: 50,
        h: 38,
        go: 'Open Contact',
        href: '/contact',
        line: 'Got an idea? Post it here. The pigeon is on leave, so we use email.',
    },
];
export const LADDER: Friend = {
    x: 404,
    y: 70,
    tx: 404,
    ty: 70,
    who: 'Ladder',
    go: 'Climb to top',
    href: '#top',
    lines: ['The way back up. My knees would like a word.'],
};
export const FOLK: Friend[] = [
    {
        x: 190,
        y: 67,
        tx: 197,
        ty: 74,
        who: 'Cat',
        lines: [
            'Meow. (Translation: ship it.)',
            'The cat walked over my keyboard. It passed code review.',
            'Meow. (Translation: your build is on fire.)',
        ],
        night: ['Zzz. (Translation: do not wake production.)'],
    },
    {
        x: 158,
        y: 116,
        tx: 158,
        ty: 134,
        who: 'Rubber duck',
        lines: [
            'Explain the bug to me. Slowly. From the start.',
            'Mm-hm. And did you try reading the error message?',
            'See? You solved it. That will be one bread.',
        ],
        night: ['Quack. It is late. Commit, push, sleep.'],
    },
    { x: 298, y: 94, tx: 298, ty: 98, who: 'Sign', lines: ['NO DEPLOYS ON FRIDAY. There are skid marks all around it.'] },
    LADDER,
];
export const HOLE = { x: 18, y: 143 };
export const TREES = [
    [10, 34],
    [22, 28],
    [104, 44],
    [116, 34],
    [200, 36],
    [290, 38],
    [306, 30],
    [388, 40],
    [420, 54],
    [10, 118],
    [24, 104],
    [108, 128],
    [120, 110],
    [208, 122],
    [300, 130],
    [318, 112],
    [402, 118],
    [416, 130],
    [420, 96],
];
export const LAMPS = [
    [108, 70],
    [204, 90],
    [290, 70],
    [114, 152],
    [310, 152],
];
export const BUGS = [
    [20, 66],
    [116, 60],
    [204, 146],
    [300, 56],
    [404, 146],
];
export const CAUGHT = [
    'Got one. It insists it is a feature.',
    'Two down. This one worked on its machine.',
    'Three. That was a missing semicolon in a trench coat.',
    'Four. The last one only shows up during demos.',
    'Zero known bugs. That is how you know one is hiding.',
];
// 8 x 14 cells, so he fits under a 14-cell door
export const HEAD: Pixel[] = [
    [4, 0, 2, 1, '#17171b'],
    [1, 1, 6, 1, '#17171b'],
    [0, 2, 7, 2, '#17171b'],
    [0, 4, 1, 1, '#17171b'],
    [2, 1, 2, 1, '#3d3d48'],
    [1, 4, 6, 3, '#f2c9a5'],
    [5, 3, 2, 1, '#f2c9a5'],
    [4, 4, 1, 2, '#17171b'],
    [6, 4, 1, 2, '#17171b'],
    [3, 6, 1, 1, '#f0a08a'],
    [5, 6, 2, 1, '#8f4a38'],
];
export const BACK: Pixel[] = [
    [4, 0, 2, 1, '#17171b'],
    [1, 1, 6, 1, '#17171b'],
    [0, 2, 7, 2, '#17171b'],
    [1, 4, 6, 2, '#17171b'],
    [2, 1, 2, 1, '#3d3d48'],
    [2, 6, 4, 1, '#d9a67f'],
];
export const BODY: Pixel[] = [
    [1, 7, 6, 4, '#34343d'],
    [2, 7, 1, 1, '#4c4c58'],
    [2, 11, 4, 1, '#cbb58d'],
];
export const ARMS: Pixel[] = [
    [0, 7, 1, 3, '#34343d'],
    [0, 10, 1, 1, '#f2c9a5'],
    [7, 7, 1, 3, '#34343d'],
    [7, 10, 1, 1, '#f2c9a5'],
];

// minute of the day, light colour, darkness from 0 to 1
const LIGHT: [minute: number, rgb: number[], dark: number][] = [
    [0, [76, 85, 150], 1],
    [285, [76, 85, 150], 1],
    [345, [226, 164, 176], 0.45],
    [420, [255, 241, 216], 0],
    [540, [255, 255, 255], 0],
    [930, [255, 255, 255], 0],
    [1020, [255, 217, 160], 0.1],
    [1070, [246, 170, 130], 0.5],
    [1125, [122, 98, 160], 0.85],
    [1190, [76, 85, 150], 1],
    [1440, [76, 85, 150], 1],
];
export const lightAt = (m: number) => {
    const k = LIGHT.findIndex((q) => q[0] > m),
        [a, ca, da] = LIGHT[k - 1],
        [b, cb, db] = LIGHT[k],
        t = (m - a) / (b - a);
    return { rgb: ca.map((v, i) => v + (cb[i] - v) * t), dark: da + (db - da) * t };
};
export const phaseAt = (m: number) => (m < 300 || m >= 1110 ? 'night' : m < 600 ? 'morning' : m < 960 ? 'day' : 'evening');
export const HELLO = {
    morning: 'Good morning. The town is up and I am mostly coffee. Five bugs got here first.',
    day: 'Welcome to my town. I just came down the ladder. Five bugs got here first.',
    evening: 'Golden hour in town. Good light for screenshots, and for spotting five bugs.',
    night: 'It is late here, so I brought a lantern. Five bugs are still up too.',
};
export const door = (b: Building) => ({ x: b.x + b.w / 2, y: b.y + 6 });
const SOLID = [
    ...TOWN.map((b) => [b.x - 3, b.y - b.h + 12, b.w + 6, b.h - 10]),
    ...TREES.map(([x, y]) => [x - 5, y - 3, 10, 5]),
    ...LAMPS.map(([x, y]) => [x - 3, y - 2, 6, 3]),
    [128, 102, 60, 28],
    [294, 92, 8, 3],
];
export const free = (x: number, y: number) =>
    x > 5 &&
    x < WW - 5 &&
    y > 24 &&
    (y < SHORE - 2 || (x > 398 && x < 412 && y < 176)) &&
    !SOLID.some(([a, b, w, h]) => x > a && x < a + w && y > b && y < b + h);

const __vite__mapDeps=(i,m=__vite__mapDeps,d=(m.f||(m.f=["./school-management-B3VEflbh.js","./index-BR3dcMmP.js","./index-OTBHcQop.css","./OwnerLoginPage-DPlpySIJ.js","./school-management-OZBUNVHb.css","./block-factory-DJhY2bry.js"])))=>i.map(i=>d[i]);
import { r as reactExports, j as jsxRuntimeExports, _ as __vitePreload } from "./index-BR3dcMmP.js";
/**
 * @license lucide-react v0.468.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const toKebabCase = (string) => string.replace(/([a-z0-9])([A-Z])/g, "$1-$2").toLowerCase();
const mergeClasses = (...classes) => classes.filter((className, index, array) => {
  return Boolean(className) && className.trim() !== "" && array.indexOf(className) === index;
}).join(" ").trim();
/**
 * @license lucide-react v0.468.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
var defaultAttributes = {
  xmlns: "http://www.w3.org/2000/svg",
  width: 24,
  height: 24,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2,
  strokeLinecap: "round",
  strokeLinejoin: "round"
};
/**
 * @license lucide-react v0.468.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const Icon = reactExports.forwardRef(
  ({
    color = "currentColor",
    size = 24,
    strokeWidth = 2,
    absoluteStrokeWidth,
    className = "",
    children,
    iconNode,
    ...rest
  }, ref) => {
    return reactExports.createElement(
      "svg",
      {
        ref,
        ...defaultAttributes,
        width: size,
        height: size,
        stroke: color,
        strokeWidth: absoluteStrokeWidth ? Number(strokeWidth) * 24 / Number(size) : strokeWidth,
        className: mergeClasses("lucide", className),
        ...rest
      },
      [
        ...iconNode.map(([tag, attrs]) => reactExports.createElement(tag, attrs)),
        ...Array.isArray(children) ? children : [children]
      ]
    );
  }
);
/**
 * @license lucide-react v0.468.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const createLucideIcon = (iconName, iconNode) => {
  const Component = reactExports.forwardRef(
    ({ className, ...props }, ref) => reactExports.createElement(Icon, {
      ref,
      iconNode,
      className: mergeClasses(`lucide-${toKebabCase(iconName)}`, className),
      ...props
    })
  );
  Component.displayName = `${iconName}`;
  return Component;
};
/**
 * @license lucide-react v0.468.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const ArrowLeft = createLucideIcon("ArrowLeft", [
  ["path", { d: "m12 19-7-7 7-7", key: "1l729n" }],
  ["path", { d: "M19 12H5", key: "x3x0zl" }]
]);
/**
 * @license lucide-react v0.468.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const Blocks = createLucideIcon("Blocks", [
  ["rect", { width: "7", height: "7", x: "14", y: "3", rx: "1", key: "6d4xhi" }],
  [
    "path",
    {
      d: "M10 21V8a1 1 0 0 0-1-1H4a1 1 0 0 0-1 1v12a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-5a1 1 0 0 0-1-1H3",
      key: "1fpvtg"
    }
  ]
]);
/**
 * @license lucide-react v0.468.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const BookOpen = createLucideIcon("BookOpen", [
  ["path", { d: "M12 7v14", key: "1akyts" }],
  [
    "path",
    {
      d: "M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z",
      key: "ruj8y"
    }
  ]
]);
/**
 * @license lucide-react v0.468.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const Check = createLucideIcon("Check", [["path", { d: "M20 6 9 17l-5-5", key: "1gmf2c" }]]);
/**
 * @license lucide-react v0.468.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const ChevronLeft = createLucideIcon("ChevronLeft", [
  ["path", { d: "m15 18-6-6 6-6", key: "1wnfg3" }]
]);
/**
 * @license lucide-react v0.468.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const ChevronRight = createLucideIcon("ChevronRight", [
  ["path", { d: "m9 18 6-6-6-6", key: "mthhwq" }]
]);
/**
 * @license lucide-react v0.468.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const CircleCheck = createLucideIcon("CircleCheck", [
  ["circle", { cx: "12", cy: "12", r: "10", key: "1mglay" }],
  ["path", { d: "m9 12 2 2 4-4", key: "dzmm74" }]
]);
/**
 * @license lucide-react v0.468.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const Circle = createLucideIcon("Circle", [
  ["circle", { cx: "12", cy: "12", r: "10", key: "1mglay" }]
]);
/**
 * @license lucide-react v0.468.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const Cloud = createLucideIcon("Cloud", [
  ["path", { d: "M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z", key: "p7xjir" }]
]);
/**
 * @license lucide-react v0.468.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const Cog = createLucideIcon("Cog", [
  ["path", { d: "M12 20a8 8 0 1 0 0-16 8 8 0 0 0 0 16Z", key: "sobvz5" }],
  ["path", { d: "M12 14a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z", key: "11i496" }],
  ["path", { d: "M12 2v2", key: "tus03m" }],
  ["path", { d: "M12 22v-2", key: "1osdcq" }],
  ["path", { d: "m17 20.66-1-1.73", key: "eq3orb" }],
  ["path", { d: "M11 10.27 7 3.34", key: "16pf9h" }],
  ["path", { d: "m20.66 17-1.73-1", key: "sg0v6f" }],
  ["path", { d: "m3.34 7 1.73 1", key: "1ulond" }],
  ["path", { d: "M14 12h8", key: "4f43i9" }],
  ["path", { d: "M2 12h2", key: "1t8f8n" }],
  ["path", { d: "m20.66 7-1.73 1", key: "1ow05n" }],
  ["path", { d: "m3.34 17 1.73-1", key: "nuk764" }],
  ["path", { d: "m17 3.34-1 1.73", key: "2wel8s" }],
  ["path", { d: "m11 13.73-4 6.93", key: "794ttg" }]
]);
/**
 * @license lucide-react v0.468.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const Database = createLucideIcon("Database", [
  ["ellipse", { cx: "12", cy: "5", rx: "9", ry: "3", key: "msslwz" }],
  ["path", { d: "M3 5V19A9 3 0 0 0 21 19V5", key: "1wlel7" }],
  ["path", { d: "M3 12A9 3 0 0 0 21 12", key: "mv7ke4" }]
]);
/**
 * @license lucide-react v0.468.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const Download = createLucideIcon("Download", [
  ["path", { d: "M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4", key: "ih7n3h" }],
  ["polyline", { points: "7 10 12 15 17 10", key: "2ggqvy" }],
  ["line", { x1: "12", x2: "12", y1: "15", y2: "3", key: "1vk2je" }]
]);
/**
 * @license lucide-react v0.468.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const EyeOff = createLucideIcon("EyeOff", [
  [
    "path",
    {
      d: "M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.747 10.747 0 0 1-1.444 2.49",
      key: "ct8e1f"
    }
  ],
  ["path", { d: "M14.084 14.158a3 3 0 0 1-4.242-4.242", key: "151rxh" }],
  [
    "path",
    {
      d: "M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143",
      key: "13bj9a"
    }
  ],
  ["path", { d: "m2 2 20 20", key: "1ooewy" }]
]);
/**
 * @license lucide-react v0.468.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const Eye = createLucideIcon("Eye", [
  [
    "path",
    {
      d: "M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0",
      key: "1nclc0"
    }
  ],
  ["circle", { cx: "12", cy: "12", r: "3", key: "1v7zrd" }]
]);
/**
 * @license lucide-react v0.468.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const Factory = createLucideIcon("Factory", [
  [
    "path",
    {
      d: "M2 20a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V8l-7 5V8l-7 5V4a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2Z",
      key: "159hny"
    }
  ],
  ["path", { d: "M17 18h1", key: "uldtlt" }],
  ["path", { d: "M12 18h1", key: "s9uhes" }],
  ["path", { d: "M7 18h1", key: "1neino" }]
]);
/**
 * @license lucide-react v0.468.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const FolderOpen = createLucideIcon("FolderOpen", [
  [
    "path",
    {
      d: "m6 14 1.5-2.9A2 2 0 0 1 9.24 10H20a2 2 0 0 1 1.94 2.5l-1.54 6a2 2 0 0 1-1.95 1.5H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H18a2 2 0 0 1 2 2v2",
      key: "usdka0"
    }
  ]
]);
/**
 * @license lucide-react v0.468.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const GraduationCap = createLucideIcon("GraduationCap", [
  [
    "path",
    {
      d: "M21.42 10.922a1 1 0 0 0-.019-1.838L12.83 5.18a2 2 0 0 0-1.66 0L2.6 9.08a1 1 0 0 0 0 1.832l8.57 3.908a2 2 0 0 0 1.66 0z",
      key: "j76jl0"
    }
  ],
  ["path", { d: "M22 10v6", key: "1lu8f3" }],
  ["path", { d: "M6 12.5V16a6 3 0 0 0 12 0v-3.5", key: "1r8lef" }]
]);
/**
 * @license lucide-react v0.468.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const Info = createLucideIcon("Info", [
  ["circle", { cx: "12", cy: "12", r: "10", key: "1mglay" }],
  ["path", { d: "M12 16v-4", key: "1dtifu" }],
  ["path", { d: "M12 8h.01", key: "e9boi3" }]
]);
/**
 * @license lucide-react v0.468.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const KeyRound = createLucideIcon("KeyRound", [
  [
    "path",
    {
      d: "M2.586 17.414A2 2 0 0 0 2 18.828V21a1 1 0 0 0 1 1h3a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h1a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h.172a2 2 0 0 0 1.414-.586l.814-.814a6.5 6.5 0 1 0-4-4z",
      key: "1s6t7t"
    }
  ],
  ["circle", { cx: "16.5", cy: "7.5", r: ".5", fill: "currentColor", key: "w0ekpg" }]
]);
/**
 * @license lucide-react v0.468.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const Layers = createLucideIcon("Layers", [
  [
    "path",
    {
      d: "M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83z",
      key: "zw3jo"
    }
  ],
  [
    "path",
    {
      d: "M2 12a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 12",
      key: "1wduqc"
    }
  ],
  [
    "path",
    {
      d: "M2 17a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 17",
      key: "kqbvx6"
    }
  ]
]);
/**
 * @license lucide-react v0.468.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const LoaderCircle = createLucideIcon("LoaderCircle", [
  ["path", { d: "M21 12a9 9 0 1 1-6.219-8.56", key: "13zald" }]
]);
/**
 * @license lucide-react v0.468.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const LogIn = createLucideIcon("LogIn", [
  ["path", { d: "M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4", key: "u53s6r" }],
  ["polyline", { points: "10 17 15 12 10 7", key: "1ail0h" }],
  ["line", { x1: "15", x2: "3", y1: "12", y2: "12", key: "v6grx8" }]
]);
/**
 * @license lucide-react v0.468.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const Pause = createLucideIcon("Pause", [
  ["rect", { x: "14", y: "4", width: "4", height: "16", rx: "1", key: "zuxfzm" }],
  ["rect", { x: "6", y: "4", width: "4", height: "16", rx: "1", key: "1okwgv" }]
]);
/**
 * @license lucide-react v0.468.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const Play = createLucideIcon("Play", [
  ["polygon", { points: "6 3 20 12 6 21 6 3", key: "1oa8hb" }]
]);
/**
 * @license lucide-react v0.468.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const RotateCcw = createLucideIcon("RotateCcw", [
  ["path", { d: "M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8", key: "1357e3" }],
  ["path", { d: "M3 3v5h5", key: "1xhq8a" }]
]);
/**
 * @license lucide-react v0.468.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const Save = createLucideIcon("Save", [
  [
    "path",
    {
      d: "M15.2 3a2 2 0 0 1 1.4.6l3.8 3.8a2 2 0 0 1 .6 1.4V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z",
      key: "1c8476"
    }
  ],
  ["path", { d: "M17 21v-7a1 1 0 0 0-1-1H8a1 1 0 0 0-1 1v7", key: "1ydtos" }],
  ["path", { d: "M7 3v4a1 1 0 0 0 1 1h7", key: "t51u73" }]
]);
/**
 * @license lucide-react v0.468.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const Settings2 = createLucideIcon("Settings2", [
  ["path", { d: "M20 7h-9", key: "3s1dr2" }],
  ["path", { d: "M14 17H5", key: "gfn3mx" }],
  ["circle", { cx: "17", cy: "17", r: "3", key: "18b49y" }],
  ["circle", { cx: "7", cy: "7", r: "3", key: "dfmy0x" }]
]);
/**
 * @license lucide-react v0.468.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const Settings = createLucideIcon("Settings", [
  [
    "path",
    {
      d: "M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z",
      key: "1qme2f"
    }
  ],
  ["circle", { cx: "12", cy: "12", r: "3", key: "1v7zrd" }]
]);
/**
 * @license lucide-react v0.468.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const ShieldCheck = createLucideIcon("ShieldCheck", [
  [
    "path",
    {
      d: "M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z",
      key: "oel41y"
    }
  ],
  ["path", { d: "m9 12 2 2 4-4", key: "dzmm74" }]
]);
/**
 * @license lucide-react v0.468.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const Sprout = createLucideIcon("Sprout", [
  ["path", { d: "M7 20h10", key: "e6iznv" }],
  ["path", { d: "M10 20c5.5-2.5.8-6.4 3-10", key: "161w41" }],
  [
    "path",
    {
      d: "M9.5 9.4c1.1.8 1.8 2.2 2.3 3.7-2 .4-3.5.4-4.8-.3-1.2-.6-2.3-1.9-3-4.2 2.8-.5 4.4 0 5.5.8z",
      key: "9gtqwd"
    }
  ],
  [
    "path",
    {
      d: "M14.1 6a7 7 0 0 0-1.1 4c1.9-.1 3.3-.6 4.3-1.4 1-1 1.6-2.3 1.7-4.6-2.7.1-4 1-4.9 2z",
      key: "bkxnd2"
    }
  ]
]);
/**
 * @license lucide-react v0.468.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const TestTubeDiagonal = createLucideIcon("TestTubeDiagonal", [
  [
    "path",
    { d: "M21 7 6.82 21.18a2.83 2.83 0 0 1-3.99-.01a2.83 2.83 0 0 1 0-4L17 3", key: "1ub6xw" }
  ],
  ["path", { d: "m16 2 6 6", key: "1gw87d" }],
  ["path", { d: "M12 16H4", key: "1cjfip" }]
]);
/**
 * @license lucide-react v0.468.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const Users = createLucideIcon("Users", [
  ["path", { d: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2", key: "1yyitq" }],
  ["circle", { cx: "9", cy: "7", r: "4", key: "nufk8" }],
  ["path", { d: "M22 21v-2a4 4 0 0 0-3-3.87", key: "kshegd" }],
  ["path", { d: "M16 3.13a4 4 0 0 1 0 7.75", key: "1da9ce" }]
]);
/**
 * @license lucide-react v0.468.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const WifiOff = createLucideIcon("WifiOff", [
  ["path", { d: "M12 20h.01", key: "zekei9" }],
  ["path", { d: "M8.5 16.429a5 5 0 0 1 7 0", key: "1bycff" }],
  ["path", { d: "M5 12.859a10 10 0 0 1 5.17-2.69", key: "1dl1wf" }],
  ["path", { d: "M19 12.859a10 10 0 0 0-2.007-1.523", key: "4k23kn" }],
  ["path", { d: "M2 8.82a15 15 0 0 1 4.177-2.643", key: "1grhjp" }],
  ["path", { d: "M22 8.82a15 15 0 0 0-11.288-3.764", key: "z3jwby" }],
  ["path", { d: "m2 2 20 20", key: "1ooewy" }]
]);
/**
 * @license lucide-react v0.468.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const Wifi = createLucideIcon("Wifi", [
  ["path", { d: "M12 20h.01", key: "zekei9" }],
  ["path", { d: "M2 8.82a15 15 0 0 1 20 0", key: "dnpr2z" }],
  ["path", { d: "M5 12.859a10 10 0 0 1 14 0", key: "1x1e6c" }],
  ["path", { d: "M8.5 16.429a5 5 0 0 1 7 0", key: "1bycff" }]
]);
/**
 * @license lucide-react v0.468.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const Wine = createLucideIcon("Wine", [
  ["path", { d: "M8 22h8", key: "rmew8v" }],
  ["path", { d: "M7 10h10", key: "1101jm" }],
  ["path", { d: "M12 15v7", key: "t2xh3l" }],
  [
    "path",
    { d: "M12 15a5 5 0 0 0 5-5c0-2-.5-4-2-8H9c-1.5 4-2 6-2 8a5 5 0 0 0 5 5Z", key: "10ffi3" }
  ]
]);
const initialForm = {
  projectUrl: "",
  projectRef: "",
  databaseHost: "",
  databasePort: "5432",
  databaseName: "",
  databaseUser: "",
  databasePassword: ""
};
function normalizeProjectUrl(value) {
  const parsed = new URL(value.trim());
  if (parsed.protocol !== "https:") throw new Error("Project URL must begin with https://. Do not paste a PostgreSQL connection string here.");
  return parsed.origin;
}
function CloudDatabaseSetupPage({ onSaved }) {
  const [form, setForm] = reactExports.useState(initialForm);
  const [passwordConfigured, setPasswordConfigured] = reactExports.useState(false);
  const [showPassword, setShowPassword] = reactExports.useState(false);
  const [tested, setTested] = reactExports.useState(false);
  const [testing, setTesting] = reactExports.useState(false);
  const [saving, setSaving] = reactExports.useState(false);
  const [status, setStatus] = reactExports.useState("Not tested yet");
  const [message, setMessage] = reactExports.useState("");
  const [error, setError] = reactExports.useState("");
  reactExports.useEffect(() => {
    const cloud = window.desktopBridge?.cloud;
    if (!cloud) {
      setError("Secure cloud configuration is available only inside the installed desktop application.");
      return;
    }
    cloud.getConfig().then((config) => {
      setForm({
        projectUrl: config.projectUrl,
        projectRef: config.projectRef,
        databaseHost: config.databaseHost,
        databasePort: String(config.databasePort),
        databaseName: config.databaseName,
        databaseUser: config.databaseUser,
        databasePassword: ""
      });
      setPasswordConfigured(config.passwordConfigured);
    }).catch(() => setError("Unable to load the saved cloud configuration."));
  }, []);
  const update = (key, value) => {
    setForm((current) => ({ ...current, [key]: value }));
    setTested(false);
    setStatus("Not tested yet");
    setMessage("");
    setError("");
  };
  const validate = () => {
    try {
      normalizeProjectUrl(form.projectUrl);
    } catch (error2) {
      return error2 instanceof Error ? error2.message : "Enter the Supabase project URL, for example https://your-project.supabase.co.";
    }
    if (!form.projectRef.trim()) return "Enter the project reference shown in Supabase Project Settings.";
    if (!form.databaseHost.trim()) return "Enter the PostgreSQL host from Supabase Connect.";
    const port = Number(form.databasePort);
    if (!Number.isInteger(port) || port < 1 || port > 65535) return "Enter a valid database port between 1 and 65535.";
    if (!form.databaseName.trim()) return "Enter the database name.";
    if (!form.databaseUser.trim()) return "Enter the database username.";
    if (!form.databasePassword.trim() && !passwordConfigured) return "Enter the database password.";
    return "";
  };
  const testConnection = async () => {
    const validationError = validate();
    if (validationError) {
      setError(validationError);
      return;
    }
    if (!window.desktopBridge?.cloud) {
      setError("Secure cloud configuration is available only inside the installed desktop application.");
      return;
    }
    setTesting(true);
    setError("");
    setMessage("Testing the Supabase connection securely…");
    try {
      await window.desktopBridge.cloud.testConfig({ ...form, projectUrl: normalizeProjectUrl(form.projectUrl), databasePort: Number(form.databasePort) });
      setTested(true);
      setStatus("Connection verified");
      setMessage("Supabase is reachable. You can now save this configuration.");
    } catch (reason) {
      setTested(false);
      setStatus("Connection failed");
      setError(reason instanceof Error ? reason.message : "Supabase connection failed.");
    } finally {
      setTesting(false);
    }
  };
  const save = async () => {
    if (!tested) {
      setError("Test the Supabase connection successfully before saving.");
      return;
    }
    if (!window.desktopBridge?.cloud) {
      setError("Secure cloud configuration is available only inside the installed desktop application.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      await window.desktopBridge.cloud.saveConfig({ ...form, projectUrl: normalizeProjectUrl(form.projectUrl), databasePort: Number(form.databasePort) });
      setPasswordConfigured(true);
      setForm((current) => ({ ...current, databasePassword: "" }));
      setMessage("Cloud configuration saved securely on this computer.");
      onSaved?.();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to save cloud configuration.");
    } finally {
      setSaving(false);
    }
  };
  return /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "cloud-setup-page", children: [
    /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "setup-breadcrumb", children: [
      "⌂  ›  Installation  ›  ",
      /* @__PURE__ */ jsxRuntimeExports.jsx("strong", { children: "Cloud Database (Supabase)" })
    ] }),
    /* @__PURE__ */ jsxRuntimeExports.jsxs("section", { className: "setup-title", children: [
      /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "setup-title-icon", children: /* @__PURE__ */ jsxRuntimeExports.jsx(Cloud, { size: 31 }) }),
      /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { children: [
        /* @__PURE__ */ jsxRuntimeExports.jsx("h2", { children: "Connect to Supabase" }),
        /* @__PURE__ */ jsxRuntimeExports.jsx("p", { children: "Connect this organization to its own PostgreSQL database. Your local SQLite workspace remains available offline." })
      ] })
    ] }),
    /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "cloud-setup-grid", children: [
      /* @__PURE__ */ jsxRuntimeExports.jsxs("section", { className: "reference-card cloud-instructions", children: [
        /* @__PURE__ */ jsxRuntimeExports.jsxs("h3", { children: [
          /* @__PURE__ */ jsxRuntimeExports.jsx(BookOpen, { size: 21 }),
          " Setup Instructions"
        ] }),
        /* @__PURE__ */ jsxRuntimeExports.jsxs("ol", { children: [
          /* @__PURE__ */ jsxRuntimeExports.jsxs("li", { children: [
            /* @__PURE__ */ jsxRuntimeExports.jsx("strong", { children: "Create a Supabase account" }),
            /* @__PURE__ */ jsxRuntimeExports.jsx("span", { children: "Go to supabase.com and create or sign in to the authorized deployment account." })
          ] }),
          /* @__PURE__ */ jsxRuntimeExports.jsxs("li", { children: [
            /* @__PURE__ */ jsxRuntimeExports.jsx("strong", { children: "Create a project and database" }),
            /* @__PURE__ */ jsxRuntimeExports.jsx("span", { children: "Choose your own Supabase project and database for this organization." })
          ] }),
          /* @__PURE__ */ jsxRuntimeExports.jsxs("li", { children: [
            /* @__PURE__ */ jsxRuntimeExports.jsx("strong", { children: "Copy connection details" }),
            /* @__PURE__ */ jsxRuntimeExports.jsx("span", { children: "Open Supabase → Connect → Database and select Session pooler. Copy its exact host, port, database name and user." })
          ] }),
          /* @__PURE__ */ jsxRuntimeExports.jsxs("li", { children: [
            /* @__PURE__ */ jsxRuntimeExports.jsx("strong", { children: "Test before continuing" }),
            /* @__PURE__ */ jsxRuntimeExports.jsx("span", { children: "Enter the project URL, project reference, host, port, database, user and password, then test the connection." })
          ] })
        ] }),
        /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "cloud-info-callout", children: [
          /* @__PURE__ */ jsxRuntimeExports.jsx(ShieldCheck, { size: 21 }),
          /* @__PURE__ */ jsxRuntimeExports.jsx("span", { children: "Credentials are kept in the trusted desktop process. Passwords are encrypted with the operating-system credential store and are never returned to the renderer." })
        ] })
      ] }),
      /* @__PURE__ */ jsxRuntimeExports.jsxs("section", { className: "reference-card cloud-connection-card", children: [
        /* @__PURE__ */ jsxRuntimeExports.jsxs("h3", { children: [
          /* @__PURE__ */ jsxRuntimeExports.jsx(KeyRound, { size: 21 }),
          " Supabase Connection Details"
        ] }),
        /* @__PURE__ */ jsxRuntimeExports.jsxs("label", { children: [
          "Supabase Project URL",
          /* @__PURE__ */ jsxRuntimeExports.jsx("input", { "data-testid": "cloud-project-url", value: form.projectUrl, onChange: (event) => update("projectUrl", event.target.value), placeholder: "https://xxxxxxxx.supabase.co" })
        ] }),
        /* @__PURE__ */ jsxRuntimeExports.jsxs("label", { children: [
          "Project Reference (Project ID)",
          /* @__PURE__ */ jsxRuntimeExports.jsx("input", { "data-testid": "cloud-project-ref", value: form.projectRef, onChange: (event) => update("projectRef", event.target.value), placeholder: "abcdefghijklmnop" })
        ] }),
        /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "cloud-field-grid", children: [
          /* @__PURE__ */ jsxRuntimeExports.jsxs("label", { children: [
            "Database Host",
            /* @__PURE__ */ jsxRuntimeExports.jsx("input", { "data-testid": "cloud-database-host", value: form.databaseHost, onChange: (event) => update("databaseHost", event.target.value), placeholder: "aws-0-region.pooler.supabase.com" })
          ] }),
          /* @__PURE__ */ jsxRuntimeExports.jsxs("label", { children: [
            "Port",
            /* @__PURE__ */ jsxRuntimeExports.jsx("input", { "data-testid": "cloud-database-port", type: "number", min: 1, max: 65535, value: form.databasePort, onChange: (event) => update("databasePort", event.target.value), placeholder: "5432" })
          ] }),
          /* @__PURE__ */ jsxRuntimeExports.jsxs("label", { children: [
            "Database Name",
            /* @__PURE__ */ jsxRuntimeExports.jsx("input", { "data-testid": "cloud-database-name", value: form.databaseName, onChange: (event) => update("databaseName", event.target.value), placeholder: "Enter the database name from Supabase Connect" })
          ] }),
          /* @__PURE__ */ jsxRuntimeExports.jsxs("label", { children: [
            "Database User",
            /* @__PURE__ */ jsxRuntimeExports.jsx("input", { "data-testid": "cloud-database-user", value: form.databaseUser, onChange: (event) => update("databaseUser", event.target.value), placeholder: "postgres.project-reference" })
          ] })
        ] }),
        /* @__PURE__ */ jsxRuntimeExports.jsxs("label", { children: [
          "Database Password",
          /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "cloud-password-field", children: [
            /* @__PURE__ */ jsxRuntimeExports.jsx("input", { "data-testid": "cloud-password", type: showPassword ? "text" : "password", value: form.databasePassword, onChange: (event) => update("databasePassword", event.target.value), placeholder: passwordConfigured ? "Saved securely — enter only to replace" : "Enter database password" }),
            /* @__PURE__ */ jsxRuntimeExports.jsx("button", { type: "button", "aria-label": showPassword ? "Hide database password" : "Show database password", onClick: () => setShowPassword((current) => !current), children: showPassword ? /* @__PURE__ */ jsxRuntimeExports.jsx(EyeOff, { size: 17 }) : /* @__PURE__ */ jsxRuntimeExports.jsx(Eye, { size: 17 }) })
          ] })
        ] }),
        /* @__PURE__ */ jsxRuntimeExports.jsx("p", { className: "cloud-connection-note", children: "Use the exact PostgreSQL Session Pooler host, port, database name and username shown in Supabase Connect. Test Connection performs a read-only PostgreSQL query over SSL. Your database password is encrypted by the operating-system credential store." }),
        /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "cloud-test-row", children: [
          /* @__PURE__ */ jsxRuntimeExports.jsxs("button", { className: "outline", type: "button", "data-testid": "cloud-test", disabled: testing, onClick: testConnection, children: [
            /* @__PURE__ */ jsxRuntimeExports.jsx(TestTubeDiagonal, { size: 16 }),
            testing ? "Testing…" : "Test Connection"
          ] }),
          /* @__PURE__ */ jsxRuntimeExports.jsxs("span", { className: tested ? "cloud-test-status success" : status === "Connection failed" ? "cloud-test-status failed" : "cloud-test-status", children: [
            tested ? /* @__PURE__ */ jsxRuntimeExports.jsx(CircleCheck, { size: 16 }) : /* @__PURE__ */ jsxRuntimeExports.jsx(Cloud, { size: 16 }),
            status
          ] })
        ] }),
        /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "cloud-setup-actions", children: /* @__PURE__ */ jsxRuntimeExports.jsxs("button", { className: "primary-button", type: "button", "data-testid": "cloud-save", disabled: !tested || saving, onClick: save, children: [
          /* @__PURE__ */ jsxRuntimeExports.jsx(Save, { size: 16 }),
          saving ? "Saving…" : "Save and Continue"
        ] }) }),
        message && /* @__PURE__ */ jsxRuntimeExports.jsx("small", { className: "save-status", role: "status", children: message }),
        error && /* @__PURE__ */ jsxRuntimeExports.jsx("small", { className: "save-error", role: "alert", children: error })
      ] })
    ] })
  ] });
}
const labels$1 = {
  SCHOOL_MANAGEMENT: { name: "School Management", organization: "school", login: "School Login", staff: "Staff Login" },
  BLOCK_FACTORY_MANUFACTURING: { name: "Block Factory Manufacturing", organization: "factory", login: "Owner Login", staff: "Branch / Staff Login" }
};
function IndustryDatabaseConfigurationPage({
  industry,
  cloudConfigured,
  organizationConfigured = false,
  installationStatus = null,
  onContinue,
  onCloudSaved = () => void 0,
  onBack = () => void 0
}) {
  const [configureCloud, setConfigureCloud] = reactExports.useState(false);
  const info = labels$1[industry];
  const online = navigator.onLine;
  const organizationExists = organizationConfigured || Boolean(installationStatus?.companyFound);
  const connected = Boolean(installationStatus?.cloudConnected);
  if (configureCloud) return /* @__PURE__ */ jsxRuntimeExports.jsxs("main", { className: "industry-database-stage", children: [
    /* @__PURE__ */ jsxRuntimeExports.jsxs("button", { className: "industry-stage-back", type: "button", onClick: () => setConfigureCloud(false), children: [
      /* @__PURE__ */ jsxRuntimeExports.jsx(ArrowLeft, { size: 18 }),
      " Back to ",
      info.name,
      " Welcome"
    ] }),
    /* @__PURE__ */ jsxRuntimeExports.jsx(CloudDatabaseSetupPage, { onSaved: () => {
      setConfigureCloud(false);
      onCloudSaved();
    } })
  ] });
  return /* @__PURE__ */ jsxRuntimeExports.jsxs("main", { className: "industry-database-stage", children: [
    /* @__PURE__ */ jsxRuntimeExports.jsxs("header", { className: "industry-stage-header", children: [
      /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "industry-cube-logo", children: /* @__PURE__ */ jsxRuntimeExports.jsx(GraduationCap, { size: 30 }) }),
      /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { children: [
        /* @__PURE__ */ jsxRuntimeExports.jsx("strong", { children: "YenkasaBusinessSuite" }),
        /* @__PURE__ */ jsxRuntimeExports.jsx("small", { children: info.name })
      ] })
    ] }),
    /* @__PURE__ */ jsxRuntimeExports.jsxs("section", { className: "industry-db-card industry-welcome-card", children: [
      /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "industry-db-heading", children: [
        /* @__PURE__ */ jsxRuntimeExports.jsx("span", { children: /* @__PURE__ */ jsxRuntimeExports.jsx(GraduationCap, { size: 28 }) }),
        /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { children: [
          /* @__PURE__ */ jsxRuntimeExports.jsxs("h1", { children: [
            "Welcome to ",
            info.name
          ] }),
          /* @__PURE__ */ jsxRuntimeExports.jsxs("p", { children: [
            "Your ",
            info.organization,
            " workspace is stored separately and remains available offline."
          ] })
        ] })
      ] }),
      /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "industry-db-local", children: [
        /* @__PURE__ */ jsxRuntimeExports.jsx(CircleCheck, { size: 23 }),
        /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { children: [
          /* @__PURE__ */ jsxRuntimeExports.jsx("strong", { children: "Local SQLite workspace" }),
          /* @__PURE__ */ jsxRuntimeExports.jsx("small", { children: "Workspace and local records are kept on this device." })
        ] }),
        /* @__PURE__ */ jsxRuntimeExports.jsx("span", { children: "Ready" })
      ] }),
      /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "industry-db-cloud", children: [
        /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { children: [
          /* @__PURE__ */ jsxRuntimeExports.jsx(Cloud, { size: 22 }),
          /* @__PURE__ */ jsxRuntimeExports.jsxs("section", { children: [
            /* @__PURE__ */ jsxRuntimeExports.jsx("strong", { children: "Cloud PostgreSQL" }),
            /* @__PURE__ */ jsxRuntimeExports.jsx("small", { children: connected ? "Connection verified and available." : cloudConfigured ? "Configuration saved; cloud is currently unreachable or has not been checked." : "Configure your own Supabase PostgreSQL database to continue initial setup." })
          ] })
        ] }),
        /* @__PURE__ */ jsxRuntimeExports.jsxs("span", { className: connected ? "cloud-state-online" : "cloud-state-offline", children: [
          online && connected ? /* @__PURE__ */ jsxRuntimeExports.jsx(Wifi, { size: 15 }) : /* @__PURE__ */ jsxRuntimeExports.jsx(WifiOff, { size: 15 }),
          online && connected ? "Connected" : cloudConfigured ? "Offline" : "Not configured"
        ] }),
        /* @__PURE__ */ jsxRuntimeExports.jsxs("button", { type: "button", onClick: () => setConfigureCloud(true), children: [
          /* @__PURE__ */ jsxRuntimeExports.jsx(Settings2, { size: 15 }),
          cloudConfigured ? "Change Database" : "Configure Database"
        ] })
      ] }),
      (cloudConfigured || organizationExists) && /* @__PURE__ */ jsxRuntimeExports.jsxs(jsxRuntimeExports.Fragment, { children: [
        /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "industry-welcome-readiness", role: "status", children: [
          /* @__PURE__ */ jsxRuntimeExports.jsx(ShieldCheck, { size: 19 }),
          /* @__PURE__ */ jsxRuntimeExports.jsxs("span", { children: [
            /* @__PURE__ */ jsxRuntimeExports.jsx("strong", { children: organizationExists ? "Organization found" : connected ? "Ready for organization setup" : "Database configuration required" }),
            /* @__PURE__ */ jsxRuntimeExports.jsx("small", { children: organizationExists ? `Open ${info.name} authentication to continue.` : connected ? `The database connection is verified for this ${info.organization}.` : "Test and save a customer-owned PostgreSQL connection before setting up a new organization." })
          ] })
        ] }),
        /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "industry-welcome-actions", children: organizationExists ? /* @__PURE__ */ jsxRuntimeExports.jsxs(jsxRuntimeExports.Fragment, { children: [
          /* @__PURE__ */ jsxRuntimeExports.jsxs("button", { type: "button", className: "industry-continue", onClick: onContinue, children: [
            /* @__PURE__ */ jsxRuntimeExports.jsx(LogIn, { size: 17 }),
            info.login,
            /* @__PURE__ */ jsxRuntimeExports.jsx(ChevronRight, { size: 18 })
          ] }),
          industry === "BLOCK_FACTORY_MANUFACTURING" && /* @__PURE__ */ jsxRuntimeExports.jsxs("button", { type: "button", className: "industry-secondary-action", onClick: onContinue, children: [
            /* @__PURE__ */ jsxRuntimeExports.jsx(Users, { size: 17 }),
            info.staff
          ] })
        ] }) : cloudConfigured && /* @__PURE__ */ jsxRuntimeExports.jsxs("button", { type: "button", className: "industry-continue", onClick: onContinue, children: [
          /* @__PURE__ */ jsxRuntimeExports.jsx(ShieldCheck, { size: 17 }),
          "Set Up ",
          industry === "SCHOOL_MANAGEMENT" ? "School" : "Factory",
          /* @__PURE__ */ jsxRuntimeExports.jsx(ChevronRight, { size: 18 })
        ] }) })
      ] }),
      /* @__PURE__ */ jsxRuntimeExports.jsxs("footer", { className: "industry-welcome-footer", children: [
        /* @__PURE__ */ jsxRuntimeExports.jsxs("button", { type: "button", onClick: () => setConfigureCloud(true), children: [
          /* @__PURE__ */ jsxRuntimeExports.jsx(Database, { size: 16 }),
          "Database Configuration"
        ] }),
        /* @__PURE__ */ jsxRuntimeExports.jsxs("button", { type: "button", onClick: onBack, children: [
          /* @__PURE__ */ jsxRuntimeExports.jsx(ArrowLeft, { size: 16 }),
          "Back to BusinessSuite Welcome"
        ] })
      ] })
    ] })
  ] });
}
const industryPackageCatalog = [
  {
    industryId: "SCHOOL_MANAGEMENT",
    packageName: "school-management",
    packageVersion: "0.1.0",
    minimumCoreVersion: "0.1.0",
    supportedOperatingSystems: ["windows", "macos"],
    downloadUrl: null,
    packageSizeBytes: null,
    sha256: null,
    signature: { algorithm: "Ed25519", value: null, publicKeyId: null },
    requiredDependencies: ["yenkasa-core-auth", "local-sqlite-api", "sync-outbox"],
    databaseMigrationVersion: "0008_school_management_setup",
    frontendEntryPoint: "apps/desktop/src/industries/school-management/index.ts",
    backendEntryPoint: "services/local-api/app/main.py",
    localDevelopmentSource: "apps/desktop/src/industries/school-management",
    releaseStatus: "LOCAL_SOURCE"
  },
  {
    industryId: "BLOCK_FACTORY_MANUFACTURING",
    packageName: "block-factory",
    packageVersion: "0.1.0",
    minimumCoreVersion: "0.1.0",
    supportedOperatingSystems: ["windows", "macos"],
    downloadUrl: null,
    packageSizeBytes: null,
    sha256: null,
    signature: { algorithm: "Ed25519", value: null, publicKeyId: null },
    requiredDependencies: ["yenkasa-core-auth", "local-sqlite-api", "sync-outbox"],
    databaseMigrationVersion: "0007_manufacturing_engine",
    frontendEntryPoint: "apps/desktop/src/renderer/Dashboard.tsx",
    backendEntryPoint: "services/local-api/app/main.py",
    localDevelopmentSource: "apps/desktop/src/renderer",
    releaseStatus: "LOCAL_SOURCE"
  },
  {
    industryId: "AGRICULTURE_FARMING_STOCK",
    packageName: "farm-management",
    packageVersion: "0.1.0",
    minimumCoreVersion: "0.1.0",
    supportedOperatingSystems: ["windows", "macos"],
    downloadUrl: null,
    packageSizeBytes: null,
    sha256: null,
    signature: { algorithm: "Ed25519", value: null, publicKeyId: null },
    requiredDependencies: [],
    databaseMigrationVersion: "",
    frontendEntryPoint: "",
    backendEntryPoint: "",
    localDevelopmentSource: null,
    releaseStatus: "COMING_SOON"
  },
  {
    industryId: "BEVERAGE_WATER_MANUFACTURING",
    packageName: "drinks-manufacturing",
    packageVersion: "0.1.0",
    minimumCoreVersion: "0.1.0",
    supportedOperatingSystems: ["windows", "macos"],
    downloadUrl: null,
    packageSizeBytes: null,
    sha256: null,
    signature: { algorithm: "Ed25519", value: null, publicKeyId: null },
    requiredDependencies: [],
    databaseMigrationVersion: "",
    frontendEntryPoint: "",
    backendEntryPoint: "",
    localDevelopmentSource: null,
    releaseStatus: "COMING_SOON"
  }
];
function resolveIndustryPackage(manifest, mode) {
  if (manifest.releaseStatus === "COMING_SOON") return { status: "COMING_SOON", sourcePath: null };
  if (manifest.downloadUrl && manifest.sha256 && manifest.signature.value && manifest.signature.publicKeyId) {
    return { status: "DOWNLOAD_REQUIRED", sourcePath: manifest.downloadUrl };
  }
  return { status: "NOT_PUBLISHED", sourcePath: null };
}
const labels = {
  SCHOOL_MANAGEMENT: "School Management",
  BLOCK_FACTORY_MANUFACTURING: "Block Factory Manufacturing"
};
function IndustryInstallProgressPage({
  industry,
  version,
  snapshot,
  onBack,
  onChooseLocation,
  onRetry,
  onContinue
}) {
  const failed = Boolean(snapshot.error) || snapshot.steps.some((step) => step.status === "failed");
  const canContinue = !failed && snapshot.percent >= 100 && snapshot.steps.every((step) => step.status === "complete");
  return /* @__PURE__ */ jsxRuntimeExports.jsxs("main", { className: "suite-installer", children: [
    /* @__PURE__ */ jsxRuntimeExports.jsx(InstallerRail, { activeStep: 2, industry: labels[industry] }),
    /* @__PURE__ */ jsxRuntimeExports.jsxs("section", { className: "suite-installer-main", children: [
      /* @__PURE__ */ jsxRuntimeExports.jsxs("header", { className: "suite-installer-title", children: [
        /* @__PURE__ */ jsxRuntimeExports.jsx("span", { children: /* @__PURE__ */ jsxRuntimeExports.jsx(Settings, { size: 31 }) }),
        /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { children: [
          /* @__PURE__ */ jsxRuntimeExports.jsxs("h1", { children: [
            "Install ",
            labels[industry]
          ] }),
          /* @__PURE__ */ jsxRuntimeExports.jsx("p", { children: "Set up this application on the computer." })
        ] })
      ] }),
      /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "suite-install-layout", children: [
        /* @__PURE__ */ jsxRuntimeExports.jsxs("section", { className: "suite-installer-card suite-install-progress-card", children: [
          /* @__PURE__ */ jsxRuntimeExports.jsxs("header", { children: [
            /* @__PURE__ */ jsxRuntimeExports.jsx("span", { children: /* @__PURE__ */ jsxRuntimeExports.jsx(Download, { size: 25 }) }),
            /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { children: [
              /* @__PURE__ */ jsxRuntimeExports.jsx("h2", { children: "Installation Progress" }),
              /* @__PURE__ */ jsxRuntimeExports.jsx("p", { children: failed ? "Installation could not finish." : canContinue ? "Installation completed." : "Installing package components. Keep this window open." })
            ] })
          ] }),
          /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "suite-install-progress-bar", role: "progressbar", "aria-valuenow": snapshot.percent, "aria-valuemin": 0, "aria-valuemax": 100, children: [
            /* @__PURE__ */ jsxRuntimeExports.jsx("span", { style: { width: `${Math.max(0, Math.min(snapshot.percent, 100))}%` } }),
            /* @__PURE__ */ jsxRuntimeExports.jsxs("b", { children: [
              Math.round(snapshot.percent),
              "%"
            ] })
          ] }),
          /* @__PURE__ */ jsxRuntimeExports.jsx("p", { className: "suite-install-task", children: snapshot.currentTask }),
          /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "suite-install-step-list", children: snapshot.steps.map((step) => /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: `suite-install-step ${step.status}`, children: [
            /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "suite-install-step-icon", children: step.status === "complete" ? /* @__PURE__ */ jsxRuntimeExports.jsx(Check, { size: 15 }) : step.status === "running" ? /* @__PURE__ */ jsxRuntimeExports.jsx(LoaderCircle, { size: 16, className: "spin" }) : step.status === "failed" ? /* @__PURE__ */ jsxRuntimeExports.jsx(Info, { size: 15 }) : /* @__PURE__ */ jsxRuntimeExports.jsx(Circle, { size: 14 }) }),
            /* @__PURE__ */ jsxRuntimeExports.jsx("strong", { children: step.label }),
            /* @__PURE__ */ jsxRuntimeExports.jsx("span", { children: step.status === "complete" ? "Completed" : step.status === "running" ? `${Math.round(step.progress ?? snapshot.percent)}%` : step.status === "failed" ? "Failed" : "Pending" })
          ] }, step.id)) }),
          snapshot.error && /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "suite-install-error", role: "alert", children: snapshot.error })
        ] }),
        /* @__PURE__ */ jsxRuntimeExports.jsxs("aside", { className: "suite-install-aside", children: [
          /* @__PURE__ */ jsxRuntimeExports.jsxs("section", { className: "suite-installer-card", children: [
            /* @__PURE__ */ jsxRuntimeExports.jsxs("header", { children: [
              /* @__PURE__ */ jsxRuntimeExports.jsx(Info, { size: 22 }),
              /* @__PURE__ */ jsxRuntimeExports.jsx("h2", { children: "Installation Details" })
            ] }),
            /* @__PURE__ */ jsxRuntimeExports.jsxs("dl", { children: [
              /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { children: [
                /* @__PURE__ */ jsxRuntimeExports.jsx("dt", { children: "Module" }),
                /* @__PURE__ */ jsxRuntimeExports.jsx("dd", { children: labels[industry] })
              ] }),
              /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { children: [
                /* @__PURE__ */ jsxRuntimeExports.jsx("dt", { children: "Version" }),
                /* @__PURE__ */ jsxRuntimeExports.jsx("dd", { children: version || "—" })
              ] }),
              /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { children: [
                /* @__PURE__ */ jsxRuntimeExports.jsx("dt", { children: "Install location" }),
                /* @__PURE__ */ jsxRuntimeExports.jsxs("dd", { className: "suite-install-location", children: [
                  snapshot.installLocation || "Not selected",
                  onChooseLocation && /* @__PURE__ */ jsxRuntimeExports.jsx("button", { type: "button", "aria-label": "Choose install location", onClick: onChooseLocation, children: /* @__PURE__ */ jsxRuntimeExports.jsx(FolderOpen, { size: 17 }) })
                ] })
              ] }),
              /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { children: [
                /* @__PURE__ */ jsxRuntimeExports.jsx("dt", { children: "Disk space" }),
                /* @__PURE__ */ jsxRuntimeExports.jsxs("dd", { children: [
                  formatBytes(snapshot.requiredBytes),
                  " required",
                  /* @__PURE__ */ jsxRuntimeExports.jsx("br", {}),
                  /* @__PURE__ */ jsxRuntimeExports.jsxs("span", { children: [
                    formatBytes(snapshot.availableBytes),
                    " available"
                  ] })
                ] })
              ] })
            ] })
          ] }),
          /* @__PURE__ */ jsxRuntimeExports.jsxs("section", { className: "suite-installer-card suite-install-includes", children: [
            /* @__PURE__ */ jsxRuntimeExports.jsxs("header", { children: [
              /* @__PURE__ */ jsxRuntimeExports.jsx(Check, { size: 21 }),
              /* @__PURE__ */ jsxRuntimeExports.jsx("h2", { children: "Included" })
            ] }),
            ["Industry application", "Local database services", "Offline operation", "Cloud synchronization support"].map((item) => /* @__PURE__ */ jsxRuntimeExports.jsxs("span", { children: [
              /* @__PURE__ */ jsxRuntimeExports.jsx(Check, { size: 15 }),
              item
            ] }, item))
          ] })
        ] })
      ] }),
      /* @__PURE__ */ jsxRuntimeExports.jsxs("footer", { className: "suite-installer-actions", children: [
        /* @__PURE__ */ jsxRuntimeExports.jsxs("button", { className: "suite-secondary-action", type: "button", onClick: onBack, children: [
          /* @__PURE__ */ jsxRuntimeExports.jsx(ChevronLeft, { size: 17 }),
          " Back"
        ] }),
        failed ? /* @__PURE__ */ jsxRuntimeExports.jsxs("button", { className: "suite-primary-action", type: "button", onClick: onRetry, children: [
          "Retry Installation",
          " ",
          /* @__PURE__ */ jsxRuntimeExports.jsx(ChevronRight, { size: 19 })
        ] }) : /* @__PURE__ */ jsxRuntimeExports.jsxs("button", { className: "suite-primary-action", type: "button", disabled: !canContinue, onClick: onContinue, children: [
          "Next: Configure System ",
          /* @__PURE__ */ jsxRuntimeExports.jsx(ChevronRight, { size: 19 })
        ] })
      ] })
    ] })
  ] });
}
function InstallerRail({ activeStep, industry }) {
  const steps = ["Download Package", "Install Application", "Configure System", "Complete"];
  return /* @__PURE__ */ jsxRuntimeExports.jsxs("aside", { className: "suite-installer-rail", children: [
    /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "suite-installer-brand", children: [
      /* @__PURE__ */ jsxRuntimeExports.jsx("div", { children: /* @__PURE__ */ jsxRuntimeExports.jsx(Cog, { size: 31 }) }),
      /* @__PURE__ */ jsxRuntimeExports.jsxs("strong", { children: [
        "Yenkasa",
        /* @__PURE__ */ jsxRuntimeExports.jsx("br", {}),
        "BusinessSuite"
      ] })
    ] }),
    /* @__PURE__ */ jsxRuntimeExports.jsx("nav", { "aria-label": "Installation steps", children: steps.map((label, index) => /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: activeStep === index + 1 ? "active" : index + 1 < activeStep ? "done" : "locked", children: [
      /* @__PURE__ */ jsxRuntimeExports.jsx("b", { children: index + 1 < activeStep ? /* @__PURE__ */ jsxRuntimeExports.jsx(Check, { size: 16 }) : index + 1 }),
      /* @__PURE__ */ jsxRuntimeExports.jsx("span", { children: label })
    ] }, label)) }),
    /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "suite-installer-rail-feature", children: [
      /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "suite-installer-illustration", children: /* @__PURE__ */ jsxRuntimeExports.jsx(Cog, { size: 39 }) }),
      /* @__PURE__ */ jsxRuntimeExports.jsxs("strong", { children: [
        "Installing ",
        industry,
        /* @__PURE__ */ jsxRuntimeExports.jsx("br", {}),
        "application package"
      ] }),
      /* @__PURE__ */ jsxRuntimeExports.jsxs("span", { children: [
        /* @__PURE__ */ jsxRuntimeExports.jsx(Check, { size: 15 }),
        " Local-first app"
      ] }),
      /* @__PURE__ */ jsxRuntimeExports.jsxs("span", { children: [
        /* @__PURE__ */ jsxRuntimeExports.jsx(Check, { size: 15 }),
        " Safe package setup"
      ] }),
      /* @__PURE__ */ jsxRuntimeExports.jsxs("span", { children: [
        /* @__PURE__ */ jsxRuntimeExports.jsx(Check, { size: 15 }),
        " Ready to configure"
      ] })
    ] }),
    /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "suite-installer-wave" })
  ] });
}
function formatBytes(value) {
  if (value === null || !Number.isFinite(value) || value < 0) return "—";
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(0)} KB`;
  return `${(value / (1024 * 1024)).toFixed(value >= 10 * 1024 * 1024 ? 0 : 1)} MB`;
}
const names = {
  SCHOOL_MANAGEMENT: "School Management",
  BLOCK_FACTORY_MANUFACTURING: "Block Factory Manufacturing"
};
function IndustryDownloadProgressPage({
  industry,
  version,
  platforms,
  snapshot,
  onBack,
  onPause,
  onResume,
  onRetry,
  onContinue
}) {
  const safePercent = Math.max(0, Math.min(100, snapshot.percent));
  const complete = snapshot.state === "complete" && safePercent === 100;
  const failed = snapshot.state === "failed";
  const status = reactExports.useMemo(() => {
    if (failed) return "Download failed. Check the connection and retry.";
    if (complete) return "Download complete. The package is ready for verification and installation.";
    if (snapshot.state === "paused") return "Download paused.";
    return `Downloading ${names[industry]} package…`;
  }, [complete, failed, industry, snapshot.state]);
  return /* @__PURE__ */ jsxRuntimeExports.jsxs("main", { className: "suite-installer", children: [
    /* @__PURE__ */ jsxRuntimeExports.jsx(InstallerRail, { activeStep: 1, industry: names[industry] }),
    /* @__PURE__ */ jsxRuntimeExports.jsxs("section", { className: "suite-installer-main", children: [
      /* @__PURE__ */ jsxRuntimeExports.jsxs("header", { className: "suite-installer-title", children: [
        /* @__PURE__ */ jsxRuntimeExports.jsx("span", { children: /* @__PURE__ */ jsxRuntimeExports.jsx(Download, { size: 31 }) }),
        /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { children: [
          /* @__PURE__ */ jsxRuntimeExports.jsx("h1", { children: "Download Business Suite Package" }),
          /* @__PURE__ */ jsxRuntimeExports.jsx("p", { children: "Downloading the selected application for this computer." })
        ] })
      ] }),
      /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "suite-installer-columns", children: [
        /* @__PURE__ */ jsxRuntimeExports.jsxs("section", { className: "suite-installer-primary", children: [
          /* @__PURE__ */ jsxRuntimeExports.jsxs("section", { className: "suite-installer-card suite-download-progress-card", "aria-live": "polite", children: [
            /* @__PURE__ */ jsxRuntimeExports.jsxs("header", { children: [
              /* @__PURE__ */ jsxRuntimeExports.jsx("span", { children: /* @__PURE__ */ jsxRuntimeExports.jsx(Download, { size: 25 }) }),
              /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { children: [
                /* @__PURE__ */ jsxRuntimeExports.jsx("h2", { children: "Download Progress" }),
                /* @__PURE__ */ jsxRuntimeExports.jsx("p", { children: status })
              ] })
            ] }),
            /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "suite-download-meter", role: "progressbar", "aria-label": "Package download progress", "aria-valuenow": safePercent, "aria-valuemin": 0, "aria-valuemax": 100, children: [
              /* @__PURE__ */ jsxRuntimeExports.jsx("span", { style: { width: `${safePercent}%` } }),
              /* @__PURE__ */ jsxRuntimeExports.jsxs("b", { children: [
                Math.round(safePercent),
                "%"
              ] })
            ] }),
            /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "suite-download-stats", children: [
              /* @__PURE__ */ jsxRuntimeExports.jsxs("span", { children: [
                formatBytes(snapshot.transferredBytes),
                " of ",
                formatBytes(snapshot.totalBytes)
              ] }),
              /* @__PURE__ */ jsxRuntimeExports.jsx("i", { children: "•" }),
              /* @__PURE__ */ jsxRuntimeExports.jsx("span", { children: snapshot.bytesPerSecond === null ? "Speed unavailable" : `${formatBytes(snapshot.bytesPerSecond)}/s` }),
              /* @__PURE__ */ jsxRuntimeExports.jsx("i", { children: "•" }),
              /* @__PURE__ */ jsxRuntimeExports.jsx("span", { children: snapshot.secondsRemaining === null ? "Time remaining unavailable" : `${snapshot.secondsRemaining} sec remaining` }),
              snapshot.state === "downloading" && /* @__PURE__ */ jsxRuntimeExports.jsx("button", { type: "button", "aria-label": "Pause download", onClick: onPause, children: /* @__PURE__ */ jsxRuntimeExports.jsx(Pause, { size: 18 }) }),
              snapshot.state === "paused" && /* @__PURE__ */ jsxRuntimeExports.jsx("button", { type: "button", "aria-label": "Resume download", onClick: onResume, children: /* @__PURE__ */ jsxRuntimeExports.jsx(Play, { size: 18 }) })
            ] }),
            failed && /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "suite-install-error", role: "alert", children: [
              /* @__PURE__ */ jsxRuntimeExports.jsx(Info, { size: 17 }),
              snapshot.error || "The package download did not complete."
            ] }),
            complete && /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "suite-download-complete", children: [
              /* @__PURE__ */ jsxRuntimeExports.jsx(Check, { size: 18 }),
              " Download finished. Integrity and signature checks are required before installation."
            ] })
          ] }),
          /* @__PURE__ */ jsxRuntimeExports.jsxs("section", { className: "suite-installer-card suite-download-security-note", children: [
            /* @__PURE__ */ jsxRuntimeExports.jsx(Info, { size: 19 }),
            /* @__PURE__ */ jsxRuntimeExports.jsx("p", { children: "The application verifies the package checksum, signature and platform compatibility before installing it." })
          ] })
        ] }),
        /* @__PURE__ */ jsxRuntimeExports.jsxs("aside", { className: "suite-installer-details", children: [
          /* @__PURE__ */ jsxRuntimeExports.jsxs("section", { className: "suite-installer-card", children: [
            /* @__PURE__ */ jsxRuntimeExports.jsxs("header", { children: [
              /* @__PURE__ */ jsxRuntimeExports.jsx(Info, { size: 22 }),
              /* @__PURE__ */ jsxRuntimeExports.jsx("h2", { children: "Package Details" })
            ] }),
            /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "suite-package-name", children: [
              /* @__PURE__ */ jsxRuntimeExports.jsx("span", { children: /* @__PURE__ */ jsxRuntimeExports.jsx(Download, { size: 29 }) }),
              /* @__PURE__ */ jsxRuntimeExports.jsx("strong", { children: names[industry] })
            ] }),
            /* @__PURE__ */ jsxRuntimeExports.jsxs("dl", { children: [
              /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { children: [
                /* @__PURE__ */ jsxRuntimeExports.jsx("dt", { children: "Version" }),
                /* @__PURE__ */ jsxRuntimeExports.jsx("dd", { children: version || "—" })
              ] }),
              /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { children: [
                /* @__PURE__ */ jsxRuntimeExports.jsx("dt", { children: "Download size" }),
                /* @__PURE__ */ jsxRuntimeExports.jsx("dd", { children: formatBytes(snapshot.totalBytes) })
              ] }),
              /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { children: [
                /* @__PURE__ */ jsxRuntimeExports.jsx("dt", { children: "Platform" }),
                /* @__PURE__ */ jsxRuntimeExports.jsx("dd", { children: platforms.length ? platforms.join(" & ") : "—" })
              ] }),
              /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { children: [
                /* @__PURE__ */ jsxRuntimeExports.jsx("dt", { children: "Downloaded" }),
                /* @__PURE__ */ jsxRuntimeExports.jsx("dd", { children: formatBytes(snapshot.transferredBytes) })
              ] })
            ] })
          ] }),
          /* @__PURE__ */ jsxRuntimeExports.jsxs("section", { className: "suite-installer-card suite-requirements", children: [
            /* @__PURE__ */ jsxRuntimeExports.jsxs("header", { children: [
              /* @__PURE__ */ jsxRuntimeExports.jsx(Check, { size: 21 }),
              /* @__PURE__ */ jsxRuntimeExports.jsx("h2", { children: "Included" })
            ] }),
            ["Industry application", "Local SQLite services", "Offline operation", "Cloud sync support"].map((item) => /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { children: [
              /* @__PURE__ */ jsxRuntimeExports.jsx(Check, { size: 16 }),
              /* @__PURE__ */ jsxRuntimeExports.jsx("span", { children: item })
            ] }, item))
          ] })
        ] })
      ] }),
      /* @__PURE__ */ jsxRuntimeExports.jsxs("footer", { className: "suite-installer-actions", children: [
        /* @__PURE__ */ jsxRuntimeExports.jsxs("button", { className: "suite-secondary-action", type: "button", onClick: onBack, children: [
          /* @__PURE__ */ jsxRuntimeExports.jsx(ChevronLeft, { size: 17 }),
          " Back"
        ] }),
        /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { children: [
          failed && /* @__PURE__ */ jsxRuntimeExports.jsxs("button", { className: "suite-secondary-action", type: "button", onClick: onRetry, children: [
            /* @__PURE__ */ jsxRuntimeExports.jsx(RotateCcw, { size: 16 }),
            " Retry download"
          ] }),
          /* @__PURE__ */ jsxRuntimeExports.jsxs("button", { className: "suite-primary-action", type: "button", disabled: !complete, onClick: onContinue, children: [
            "Next: Install Package ",
            /* @__PURE__ */ jsxRuntimeExports.jsx(ChevronRight, { size: 19 })
          ] })
        ] })
      ] })
    ] })
  ] });
}
const options = [
  { id: "SCHOOL_MANAGEMENT", name: "School Management", description: "Manage students, teachers, fees, attendance, examinations and more.", icon: GraduationCap },
  { id: "BLOCK_FACTORY_MANUFACTURING", name: "Block Factory Manufacturing", description: "Manage block production, raw materials, stock, sales and accounts.", icon: Factory }
];
const comingSoon = [
  { name: "Farm Management", description: "Manage farm operations, crop production and sales.", icon: Sprout },
  { name: "Drinks Manufacturing", description: "Manage beverage production, packaging and distribution.", icon: Wine }
];
function IndustryLauncherPage({
  selectedIndustry,
  online,
  onContinue,
  onHelp
}) {
  const [selected, setSelected] = reactExports.useState(selectedIndustry || "SCHOOL_MANAGEMENT");
  const [busy, setBusy] = reactExports.useState(false);
  const [page, setPage] = reactExports.useState("welcome");
  const [releases, setReleases] = reactExports.useState([]);
  const [installed, setInstalled] = reactExports.useState([]);
  const [releaseError, setReleaseError] = reactExports.useState("");
  const [registryRetry, setRegistryRetry] = reactExports.useState(0);
  const [registryBusy, setRegistryBusy] = reactExports.useState(false);
  reactExports.useEffect(() => {
    if (selectedIndustry) setSelected(selectedIndustry);
  }, [selectedIndustry]);
  const [downloadSnapshot, setDownloadSnapshot] = reactExports.useState(null);
  const [installSnapshot, setInstallSnapshot] = reactExports.useState(null);
  const localDevelopment = false;
  const manifest = reactExports.useMemo(() => industryPackageCatalog.find((item) => item.industryId === selected), [selected]);
  const resolution = manifest ? resolveIndustryPackage(manifest) : { status: "NOT_PUBLISHED" };
  resolution.status === "AVAILABLE_LOCALLY";
  const releaseManifest = releases.find((item) => item.industryId === selected);
  const installedPackage = installed.find((item) => item.industryId === selected);
  const platformName = window.desktopBridge?.platform === "win32" ? "windows" : "macos";
  const architecture = window.desktopBridge?.architecture === "arm64" ? "arm64" : "x64";
  const releaseAsset = releaseManifest?.assets.find((asset) => (asset.operatingSystem === platformName || asset.operatingSystem === "all") && (asset.architecture === architecture || asset.architecture === "all"));
  const canContinue = Boolean(installedPackage || releaseAsset);
  reactExports.useEffect(() => {
    if (!window.desktopBridge?.industry) return;
    let alive = true;
    setRegistryBusy(true);
    void window.desktopBridge.industry.installed().then((existing) => {
      if (alive) setInstalled(existing);
    }).catch((reason) => {
      if (alive) setReleaseError(String(reason));
    });
    void window.desktopBridge.industry.available().then((available) => {
      if (!alive) return;
      setReleases(available);
      setReleaseError("");
    }).catch((reason) => {
      if (alive) setReleaseError(reason instanceof Error ? reason.message : "Unable to load the signed package registry.");
    }).finally(() => {
      if (alive) setRegistryBusy(false);
    });
    const unsubscribe = window.desktopBridge.industry.onDownloadProgress((snapshot) => {
      if (!alive || snapshot.industryId !== selected) return;
      setDownloadSnapshot({ state: snapshot.state === "cancelled" ? "failed" : snapshot.state, percent: snapshot.percent, transferredBytes: snapshot.transferredBytes, totalBytes: snapshot.totalBytes, bytesPerSecond: snapshot.bytesPerSecond, secondsRemaining: snapshot.secondsRemaining, error: snapshot.error ?? (snapshot.state === "cancelled" ? "Download cancelled." : void 0) });
    });
    return () => {
      alive = false;
      unsubscribe();
    };
  }, [localDevelopment, selected, registryRetry]);
  const continueSetup = async () => {
    if (!canContinue) return;
    if (!installedPackage) {
      if (!window.desktopBridge?.industry) {
        setReleaseError("The secure desktop package service is unavailable.");
        return;
      }
      if (!releaseAsset || !releaseManifest) {
        setReleaseError(`No signed ${platformName} ${architecture} package is published for this industry.`);
        return;
      }
      setDownloadSnapshot({ state: "downloading", percent: 0, transferredBytes: 0, totalBytes: releaseAsset.packageSizeBytes, bytesPerSecond: null, secondsRemaining: null });
      setPage("download");
      try {
        await window.desktopBridge.industry.download(selected);
      } catch (reason) {
        const message = reason instanceof Error ? reason.message : "Package download failed.";
        setReleaseError(message);
        setDownloadSnapshot((current) => current ? { ...current, state: "failed", error: message } : current);
      }
      return;
    }
    setBusy(true);
    try {
      await onContinue(selected);
    } finally {
      setBusy(false);
    }
  };
  const startInstall = async () => {
    const bridge = window.desktopBridge?.industry;
    if (!bridge) return;
    let details;
    try {
      details = await bridge.installationDetails(selected);
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : "Unable to inspect installation disk space.";
      setInstallSnapshot({ percent: 0, currentTask: message, installLocation: "Unavailable", requiredBytes: null, availableBytes: null, error: message, steps: [] });
      setPage("install");
      return;
    }
    const stageNames = ["Checking downloaded package checksum", "Verifying release signature and compatibility", "Checking archive paths and file types", "Extracting verified package into staging", "Validating industry package entry point", "Registering installed industry package"];
    setInstallSnapshot({ percent: 0, currentTask: "Starting verified installation…", installLocation: details.installLocation, requiredBytes: details.requiredBytes, availableBytes: details.availableBytes, steps: stageNames.map((label, index) => ({ id: String(index), label, status: "pending" })) });
    setPage("install");
    const unsubscribe = bridge.onInstallProgress((message) => {
      if (message.industryId !== selected) return;
      setInstallSnapshot((current) => {
        if (!current) return current;
        const activeIndex = Math.max(0, stageNames.findIndex((name) => message.step.toLowerCase().includes(name.toLowerCase().slice(0, 12))));
        return { ...current, currentTask: message.step, percent: message.percent, steps: current.steps.map((step, index) => ({ ...step, status: index < activeIndex ? "complete" : index === activeIndex ? message.percent >= 100 ? "complete" : "running" : "pending", progress: index === activeIndex ? message.percent : void 0 })) };
      });
    });
    try {
      const result = await bridge.install(selected);
      setInstalled((current) => [...current.filter((item) => item.industryId !== selected), { industryId: selected, version: result.version, entryPoint: result.entryPoint }]);
      setInstallSnapshot((current) => current ? { ...current, percent: 100, steps: current.steps.map((step) => ({ ...step, status: "complete" })) } : current);
    } catch (reason) {
      setInstallSnapshot((current) => current ? { ...current, error: reason instanceof Error ? reason.message : "Package installation failed." } : current);
    } finally {
      unsubscribe();
    }
  };
  const packageStatus = (id) => {
    const item = industryPackageCatalog.find((entry) => entry.industryId === id);
    return item ? resolveIndustryPackage(item).status : "NOT_PUBLISHED";
  };
  if (page === "download" && downloadSnapshot && releaseManifest) return /* @__PURE__ */ jsxRuntimeExports.jsx(IndustryDownloadProgressPage, { industry: selected, version: releaseManifest.version, platforms: releaseManifest.assets.map((asset) => asset.operatingSystem === "all" ? "All operating systems" : `${asset.operatingSystem === "macos" ? "macOS" : "Windows"} ${asset.architecture === "all" ? "" : asset.architecture}`.trim()), snapshot: downloadSnapshot, onBack: () => {
    void window.desktopBridge?.industry.cancelDownload();
    setPage("welcome");
  }, onPause: () => {
    void window.desktopBridge?.industry.pauseDownload();
  }, onResume: () => {
    void window.desktopBridge?.industry.resumeDownload();
  }, onRetry: () => {
    void window.desktopBridge?.industry.retryDownload();
  }, onContinue: () => void startInstall() });
  if (page === "install" && installSnapshot && releaseManifest) return /* @__PURE__ */ jsxRuntimeExports.jsx(IndustryInstallProgressPage, { industry: selected, version: releaseManifest.version, snapshot: installSnapshot, onBack: () => setPage("download"), onRetry: () => void startInstall(), onContinue: () => {
    setPage("welcome");
    void onContinue(selected);
  } });
  return /* @__PURE__ */ jsxRuntimeExports.jsxs("main", { className: "suite-welcome", children: [
    /* @__PURE__ */ jsxRuntimeExports.jsxs("header", { className: "suite-welcome-banner", children: [
      /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "suite-welcome-logo", children: /* @__PURE__ */ jsxRuntimeExports.jsx(Blocks, { size: 45 }) }),
      /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { children: [
        /* @__PURE__ */ jsxRuntimeExports.jsx("h1", { children: "YenkasaBusinessSuite" }),
        /* @__PURE__ */ jsxRuntimeExports.jsx("p", { children: "One Platform. Multiple Business Applications." })
      ] })
    ] }),
    /* @__PURE__ */ jsxRuntimeExports.jsxs("section", { className: "suite-welcome-panel", children: [
      /* @__PURE__ */ jsxRuntimeExports.jsxs("aside", { className: "suite-welcome-intro", children: [
        /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "suite-welcome-laptop", children: /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { children: [
          /* @__PURE__ */ jsxRuntimeExports.jsx(Blocks, { size: 44 }),
          /* @__PURE__ */ jsxRuntimeExports.jsxs("span", { children: [
            /* @__PURE__ */ jsxRuntimeExports.jsx(Layers, {}),
            /* @__PURE__ */ jsxRuntimeExports.jsx(Cloud, {}),
            /* @__PURE__ */ jsxRuntimeExports.jsx(Factory, {})
          ] })
        ] }) }),
        /* @__PURE__ */ jsxRuntimeExports.jsxs("h2", { children: [
          "Welcome to",
          /* @__PURE__ */ jsxRuntimeExports.jsx("br", {}),
          "YenkasaBusinessSuite"
        ] }),
        /* @__PURE__ */ jsxRuntimeExports.jsx("p", { children: "Select your business, configure your database and set up your organization to get started." }),
        /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "suite-welcome-benefits", children: [
          /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { children: [
            /* @__PURE__ */ jsxRuntimeExports.jsx("i", { children: /* @__PURE__ */ jsxRuntimeExports.jsx(Layers, { size: 23 }) }),
            /* @__PURE__ */ jsxRuntimeExports.jsxs("span", { children: [
              /* @__PURE__ */ jsxRuntimeExports.jsx("strong", { children: "Multiple Business Solutions" }),
              /* @__PURE__ */ jsxRuntimeExports.jsx("small", { children: "Choose from specialized business applications." })
            ] })
          ] }),
          /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { children: [
            /* @__PURE__ */ jsxRuntimeExports.jsx("i", { children: /* @__PURE__ */ jsxRuntimeExports.jsx(Cloud, { size: 24 }) }),
            /* @__PURE__ */ jsxRuntimeExports.jsxs("span", { children: [
              /* @__PURE__ */ jsxRuntimeExports.jsx("strong", { children: "Works Online & Offline" }),
              /* @__PURE__ */ jsxRuntimeExports.jsx("small", { children: "Keep working even without internet." })
            ] })
          ] }),
          /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { children: [
            /* @__PURE__ */ jsxRuntimeExports.jsx("i", { children: /* @__PURE__ */ jsxRuntimeExports.jsx(Check, { size: 24 }) }),
            /* @__PURE__ */ jsxRuntimeExports.jsxs("span", { children: [
              /* @__PURE__ */ jsxRuntimeExports.jsx("strong", { children: "Secure & Reliable" }),
              /* @__PURE__ */ jsxRuntimeExports.jsx("small", { children: "Your data is safe with local and cloud backup." })
            ] })
          ] })
        ] })
      ] }),
      /* @__PURE__ */ jsxRuntimeExports.jsxs("section", { className: "suite-welcome-select", children: [
        /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "suite-welcome-steps", children: [
          /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "active", children: [
            /* @__PURE__ */ jsxRuntimeExports.jsx("b", { children: "1" }),
            /* @__PURE__ */ jsxRuntimeExports.jsx("strong", { children: "Select Business" })
          ] }),
          /* @__PURE__ */ jsxRuntimeExports.jsx(ChevronRight, {}),
          /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { children: [
            /* @__PURE__ */ jsxRuntimeExports.jsx("b", { children: "2" }),
            /* @__PURE__ */ jsxRuntimeExports.jsx("strong", { children: "Database Configuration" })
          ] }),
          /* @__PURE__ */ jsxRuntimeExports.jsx(ChevronRight, {}),
          /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { children: [
            /* @__PURE__ */ jsxRuntimeExports.jsx("b", { children: "3" }),
            /* @__PURE__ */ jsxRuntimeExports.jsx("strong", { children: "Business Setup" })
          ] })
        ] }),
        /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "suite-welcome-heading", children: [
          /* @__PURE__ */ jsxRuntimeExports.jsx("h2", { children: "Choose Your Business Application" }),
          /* @__PURE__ */ jsxRuntimeExports.jsx("p", { children: "Select the business that best fits your organization." })
        ] }),
        /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "suite-welcome-options", role: "radiogroup", "aria-label": "Available business applications", children: [
          options.map(({ id, name, description, icon: Icon2 }) => {
            packageStatus(id);
            const releaseExists = releases.some((item) => item.industryId === id);
            const installedExists = installed.some((item) => item.industryId === id);
            const available = releaseExists;
            return /* @__PURE__ */ jsxRuntimeExports.jsxs("button", { type: "button", role: "radio", "aria-checked": selected === id, className: `suite-welcome-option ${selected === id ? "selected" : ""}`, onClick: () => setSelected(id), children: [
              /* @__PURE__ */ jsxRuntimeExports.jsx(Icon2, { size: 47 }),
              /* @__PURE__ */ jsxRuntimeExports.jsxs("span", { children: [
                /* @__PURE__ */ jsxRuntimeExports.jsx("strong", { children: name }),
                /* @__PURE__ */ jsxRuntimeExports.jsx("small", { children: description })
              ] }),
              /* @__PURE__ */ jsxRuntimeExports.jsxs("i", { className: available || installedExists ? "available" : "", children: [
                (available || installedExists) && /* @__PURE__ */ jsxRuntimeExports.jsx(Check, { size: 13 }),
                installedExists ? "Installed Locally" : available ? "Download Available" : "Not Published"
              ] }),
              /* @__PURE__ */ jsxRuntimeExports.jsx("b", { children: selected === id && /* @__PURE__ */ jsxRuntimeExports.jsx(Check, { size: 14 }) })
            ] }, id);
          }),
          comingSoon.map(({ name, description, icon: Icon2 }) => /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "suite-welcome-option coming-soon", "aria-disabled": "true", children: [
            /* @__PURE__ */ jsxRuntimeExports.jsx(Icon2, { size: 43 }),
            /* @__PURE__ */ jsxRuntimeExports.jsxs("span", { children: [
              /* @__PURE__ */ jsxRuntimeExports.jsx("strong", { children: name }),
              /* @__PURE__ */ jsxRuntimeExports.jsx("small", { children: description })
            ] }),
            /* @__PURE__ */ jsxRuntimeExports.jsx("i", { children: "Coming Soon" }),
            /* @__PURE__ */ jsxRuntimeExports.jsx("b", {})
          ] }, name))
        ] }),
        !canContinue && /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "suite-welcome-release-note", role: "status", children: [
          /* @__PURE__ */ jsxRuntimeExports.jsxs("span", { children: [
            releaseError || (releaseManifest && !releaseAsset ? `No compatible ${platformName} ${architecture} release asset is published.` : manifestBlockReason(manifest)),
            online ? "" : " Connect to the internet when a package release is available."
          ] }),
          releaseError && /* @__PURE__ */ jsxRuntimeExports.jsx("button", { type: "button", disabled: registryBusy, onClick: () => {
            setReleaseError("");
            setRegistryRetry((current) => current + 1);
          }, children: registryBusy ? "Retrying…" : "Retry connection" })
        ] }),
        /* @__PURE__ */ jsxRuntimeExports.jsxs("button", { type: "button", className: "suite-welcome-continue", disabled: busy || !canContinue, onClick: () => void continueSetup(), children: [
          busy ? "Opening…" : !installedPackage ? "Download & Install" : "Continue",
          " ",
          /* @__PURE__ */ jsxRuntimeExports.jsx(ChevronRight, { size: 22 })
        ] }),
        /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "suite-welcome-footer-note", children: online ? "An internet connection is needed for the initial industry package download." : "Offline mode: installed industry applications remain available locally." })
      ] })
    ] }),
    /* @__PURE__ */ jsxRuntimeExports.jsx("button", { type: "button", className: "suite-welcome-help", onClick: onHelp, children: "Help & Support" })
  ] });
}
function manifestBlockReason(manifest) {
  if (!manifest) return "No package record exists for this industry.";
  const missing = [!manifest.downloadUrl && "download URL", !manifest.sha256 && "SHA-256 checksum", !manifest.signature.value && "digital signature", !manifest.signature.publicKeyId && "trusted key ID"].filter(Boolean);
  return missing.length ? `This industry release is not ready: missing ${missing.join(", ")}.` : "The package manager is not available in this installation.";
}
const LOCAL_API_URL = window.desktopBridge?.apiBaseUrl ?? void 0 ?? "http://127.0.0.1:8765";
const defaultDocumentTemplates = {
  selectedDocument: "Invoice Template",
  layoutStyle: "Classic",
  pageSize: "A4",
  showCompanyLogo: true,
  showCompanyDetails: true,
  showBranchInformation: true,
  showFooterMessage: false,
  footerMessage: "",
  templateId: "invoice-classic-default",
  templateName: "Classic Invoice",
  version: 1,
  content: {
    companyName: "",
    branchName: "",
    companyPhone: "",
    companyEmail: "",
    invoiceNumber: "",
    date: "",
    dueDate: "",
    billToName: "",
    billToAddress: "",
    billToPhone: "",
    paymentTerms: "",
    notes: "",
    items: [],
    discountPercent: "0",
    vatPercent: "0",
    amountPaid: "0"
  },
  styles: {
    headingFontFamily: "Arial",
    headingFontSize: "20",
    headingColor: "#123B70",
    headingBold: true,
    logoWidth: "150",
    logoHeight: "80",
    logoOffsetX: "0",
    logoOffsetY: "0"
  }
};
function ownerHeaders() {
  const token = sessionStorage.getItem("yenkasa-owner-session");
  return token ? { "X-Owner-Session": token } : { "X-Role": "HQ_ADMIN" };
}
async function request(path, init) {
  const response = await fetch(`${LOCAL_API_URL}${path}`, {
    ...init,
    headers: { "Content-Type": "application/json", ...init?.headers }
  });
  if (!response.ok) {
    const body = await response.json().catch(() => void 0);
    const detail = Array.isArray(body?.detail) ? body.detail.map((item) => item.msg).filter(Boolean).join("; ") : body?.detail;
    const fieldErrors = Array.isArray(body?.error?.fields) ? body.error.fields.map((item) => {
      const field = Array.isArray(item.loc) ? item.loc.filter((part) => part !== "body").join(".") : "";
      return [field, item.msg].filter(Boolean).join(": ");
    }).filter(Boolean).join("; ") : "";
    throw new Error(fieldErrors || body?.error?.message || (typeof detail === "string" ? detail : void 0) || `Local API request failed (${response.status})`);
  }
  return response.json();
}
const companyApi = {
  get: () => request("/api/company"),
  save: (company) => request("/api/company", {
    method: "PUT",
    headers: ownerHeaders(),
    body: JSON.stringify(company)
  })
};
const industryApi = {
  selection: () => request("/api/industry/selection"),
  select: (industryProfile) => request("/api/industry/selection", {
    method: "PUT",
    headers: ownerHeaders(),
    body: JSON.stringify({ industryProfile })
  })
};
const installationApi = {
  status: () => request("/api/installation/status")
};
const ownerApi = {
  get: () => request("/api/owner", { headers: ownerHeaders() }),
  save: (owner) => request("/api/owner", {
    method: "PUT",
    headers: ownerHeaders(),
    body: JSON.stringify(owner)
  }),
  status: () => request("/api/owner/status"),
  login: (username, password) => request("/api/owner/login", {
    method: "POST",
    body: JSON.stringify({ username, password })
  }),
  logout: () => request("/api/owner/logout", { method: "POST", headers: ownerHeaders() }),
  getSecurity: () => request("/api/owner/security", {
    headers: ownerHeaders()
  }),
  saveSecurity: (security) => request("/api/owner/security", {
    method: "PUT",
    headers: ownerHeaders(),
    body: JSON.stringify(security)
  }),
  activity: () => request("/api/owner/activity", {
    headers: ownerHeaders()
  })
};
const branchApi = {
  list: () => request("/api/branches", { headers: ownerHeaders() }),
  activatedList: () => request("/api/activated-branches"),
  create: (branch) => request("/api/branches", {
    method: "POST",
    headers: ownerHeaders(),
    body: JSON.stringify(branch)
  }),
  update: (id, branch) => request(`/api/branches/${id}`, {
    method: "PATCH",
    headers: ownerHeaders(),
    body: JSON.stringify(branch)
  }),
  remove: (id) => request(`/api/branches/${id}`, {
    method: "DELETE",
    headers: ownerHeaders()
  })
};
const deviceApi = {
  information: () => request("/api/device-information", { headers: ownerHeaders() }),
  list: () => request("/api/devices", {
    headers: ownerHeaders()
  }),
  create: (payload) => request("/api/devices", {
    method: "POST",
    headers: ownerHeaders(),
    body: JSON.stringify(payload)
  }),
  update: (id, active) => request(`/api/devices/${id}`, {
    method: "PATCH",
    headers: ownerHeaders(),
    body: JSON.stringify({ active })
  })
};
const feedbackApi = {
  list: (session) => request("/api/feedback", { headers: { "X-User-Id": session.userId, "X-Branch-Id": session.branchId } }),
  reply: (payload, session) => request("/api/feedback/reply", {
    method: "POST",
    headers: { "X-User-Id": session.userId, "X-Branch-Id": session.branchId },
    body: JSON.stringify(payload)
  }),
  submit: (payload, session) => request("/api/feedback", {
    method: "POST",
    headers: { "X-User-Id": session.userId, "X-Branch-Id": session.branchId },
    body: JSON.stringify(payload)
  })
};
const schoolFeedbackApi = {
  status: () => request("/api/school/feedback/status", { headers: ownerHeaders() }),
  list: () => request("/api/school/feedback", { headers: ownerHeaders() }),
  submit: (payload) => request("/api/school/feedback", {
    method: "POST",
    headers: ownerHeaders(),
    body: JSON.stringify(payload)
  }),
  reply: (reportId, message) => request("/api/school/feedback/reply", {
    method: "POST",
    headers: ownerHeaders(),
    body: JSON.stringify({ reportId, message })
  }),
  reportDiagnostic: (payload) => request("/api/school/diagnostics/report", {
    method: "POST",
    headers: ownerHeaders(),
    body: JSON.stringify(payload)
  })
};
function schoolSetupHeaders(session) {
  return session ? { "X-User-Id": session.userId, "X-Branch-Id": session.branchId } : ownerHeaders();
}
const schoolSetupApi = {
  get: (session) => request("/api/school/setup", { headers: schoolSetupHeaders(session) }),
  saveProfile: (payload, session) => request("/api/school/profile", {
    method: "PUT",
    headers: schoolSetupHeaders(session),
    body: JSON.stringify(payload)
  }),
  complete: (session) => request("/api/school/setup/complete", {
    method: "POST",
    headers: schoolSetupHeaders(session),
    body: JSON.stringify({})
  })
};
const schoolRecordsApi = {
  list: async (resource, session) => (await request(`/api/school/records/${encodeURIComponent(resource)}`, { headers: schoolSetupHeaders(session) })).records,
  create: (resource, payload, session) => request(`/api/school/records/${encodeURIComponent(resource)}`, { method: "POST", headers: schoolSetupHeaders(session), body: JSON.stringify(payload) }),
  update: (resource, id, payload, session) => request(`/api/school/records/${encodeURIComponent(resource)}/${encodeURIComponent(id)}`, { method: "PUT", headers: schoolSetupHeaders(session), body: JSON.stringify(payload) }),
  deactivate: (resource, id, session) => request(`/api/school/records/${encodeURIComponent(resource)}/${encodeURIComponent(id)}`, { method: "DELETE", headers: schoolSetupHeaders(session) })
};
const schoolSyncApi = {
  status: () => request("/api/school/sync/status", { headers: ownerHeaders() }),
  run: () => request("/api/school/sync/run", { method: "POST", headers: ownerHeaders(), body: JSON.stringify({}) })
};
const academicYearsApi = {
  list: (session) => request("/api/school/academic-years", { headers: schoolSetupHeaders(session) }),
  create: (payload, session) => request("/api/school/academic-years", {
    method: "POST",
    headers: schoolSetupHeaders(session),
    body: JSON.stringify(payload)
  }),
  update: (id, payload, session) => request("/api/school/academic-years/" + encodeURIComponent(id), {
    method: "PUT",
    headers: schoolSetupHeaders(session),
    body: JSON.stringify(payload)
  })
};
const authApi = {
  login: (payload) => request("/api/auth/login", {
    method: "POST",
    body: JSON.stringify(payload)
  }),
  logout: (userId) => request("/api/auth/logout", {
    method: "POST",
    body: JSON.stringify({ userId })
  })
};
const syncApi = {
  status: (branchId, userId) => request(
    `/api/sync/status?branchId=${encodeURIComponent(branchId)}`,
    { headers: { "X-User-Id": userId, "X-Branch-Id": branchId } }
  ),
  saveSettings: (branchId, userId, payload) => request("/api/sync/settings", {
    method: "PUT",
    headers: { "X-User-Id": userId, "X-Branch-Id": branchId },
    body: JSON.stringify({ branchId, ...payload })
  }),
  run: (branchId, userId) => request(
    "/api/sync/run",
    {
      method: "POST",
      headers: { "X-User-Id": userId, "X-Branch-Id": branchId },
      body: JSON.stringify({ branchId })
    }
  )
};
const staffApi = {
  companyUsers: () => request("/api/company-users", {
    headers: ownerHeaders()
  }),
  companyCreate: (payload) => request("/api/company-users", {
    method: "POST",
    headers: ownerHeaders(),
    body: JSON.stringify(payload)
  }),
  companyUpdate: (id, payload) => request(`/api/company-users/${encodeURIComponent(id)}`, {
    method: "PATCH",
    headers: ownerHeaders(),
    body: JSON.stringify(payload)
  }),
  companyResetPassword: (id, password) => request(`/api/company-users/${encodeURIComponent(id)}/reset-password`, {
    method: "POST",
    headers: ownerHeaders(),
    body: JSON.stringify({ password })
  }),
  roles: () => request("/api/roles", { headers: ownerHeaders() }),
  createRole: (payload) => request("/api/roles", { method: "POST", headers: ownerHeaders(), body: JSON.stringify(payload) }),
  updateRole: (id, payload) => request(`/api/roles/${encodeURIComponent(id)}`, { method: "PATCH", headers: ownerHeaders(), body: JSON.stringify(payload) }),
  list: (branchId, userId) => request(
    `/api/staff?branchId=${encodeURIComponent(branchId)}`,
    { headers: { "X-User-Id": userId, "X-Branch-Id": branchId } }
  ),
  create: (branchId, userId, payload) => request("/api/staff", {
    method: "POST",
    headers: { "X-User-Id": userId, "X-Branch-Id": branchId },
    body: JSON.stringify({ ...payload, branchId })
  }),
  update: (id, branchId, userId, payload) => request(`/api/staff/${id}`, {
    method: "PATCH",
    headers: { "X-User-Id": userId, "X-Branch-Id": branchId },
    body: JSON.stringify(payload)
  }),
  resetPassword: (id, branchId, userId, password) => request(`/api/staff/${id}/reset-password`, {
    method: "POST",
    headers: { "X-User-Id": userId, "X-Branch-Id": branchId },
    body: JSON.stringify({ password })
  }),
  audit: (branchId, userId) => request(
    branchId ? `/api/audit-log?branchId=${encodeURIComponent(branchId)}` : "/api/company-audit-log",
    {
      headers: branchId ? { "X-User-Id": userId ?? "", "X-Branch-Id": branchId } : ownerHeaders()
    }
  )
};
const customersApi = {
  list: (branchId, userId, search = "") => request(`/api/customers?branchId=${encodeURIComponent(branchId)}&search=${encodeURIComponent(search)}`, {
    headers: { "X-User-Id": userId, "X-Branch-Id": branchId }
  }),
  create: (branchId, userId, payload) => request("/api/customers", {
    method: "POST",
    headers: { "X-User-Id": userId, "X-Branch-Id": branchId },
    body: JSON.stringify({ branchId, ...payload })
  }),
  update: (id, branchId, userId, payload) => request(`/api/customers/${encodeURIComponent(id)}`, {
    method: "PATCH",
    headers: { "X-User-Id": userId, "X-Branch-Id": branchId },
    body: JSON.stringify({ branchId, ...payload })
  }),
  remove: (id, branchId, userId) => request(`/api/customers/${encodeURIComponent(id)}?branchId=${encodeURIComponent(branchId)}`, {
    method: "DELETE",
    headers: { "X-User-Id": userId, "X-Branch-Id": branchId }
  })
};
const reportsApi = {
  cashierSummary: (branchId, userId, filters) => {
    const params = new URLSearchParams({ branchId, startDate: filters.startDate, endDate: filters.endDate });
    if (filters.cashierUserId) params.set("cashierUserId", filters.cashierUserId);
    if (filters.paymentMethod) params.set("paymentMethod", filters.paymentMethod);
    return request(`/api/reports/cashier-summary?${params.toString()}`, {
      headers: { "X-User-Id": userId, "X-Branch-Id": branchId }
    });
  },
  cashierTransactions: (branchId, userId, filters) => {
    const params = new URLSearchParams({ branchId, date: filters.date });
    if (filters.cashierUserId) params.set("cashierUserId", filters.cashierUserId);
    if (filters.startTime) params.set("startTime", filters.startTime);
    if (filters.endTime) params.set("endTime", filters.endTime);
    if (filters.paymentMethod) params.set("paymentMethod", filters.paymentMethod);
    return request(
      `/api/reports/cashier-transactions?${params.toString()}`,
      { headers: { "X-User-Id": userId, "X-Branch-Id": branchId } }
    );
  },
  transactionDetails: (paymentId, branchId, userId) => request(
    `/api/reports/transactions/${encodeURIComponent(paymentId)}?branchId=${encodeURIComponent(branchId)}`,
    { headers: { "X-User-Id": userId, "X-Branch-Id": branchId } }
  )
};
const salesApi = {
  products: (branchId, userId) => request(
    `/api/products?branchId=${encodeURIComponent(branchId)}`,
    { headers: { "X-User-Id": userId, "X-Branch-Id": branchId } }
  ),
  list: (branchId, userId) => request(
    `/api/sales?branchId=${encodeURIComponent(branchId)}`,
    { headers: { "X-User-Id": userId, "X-Branch-Id": branchId } }
  ),
  create: (payload, userId) => request("/api/sales", {
    method: "POST",
    headers: { "X-User-Id": userId, "X-Branch-Id": payload.branchId },
    body: JSON.stringify(payload)
  })
};
const inventoryApi = {
  list: (branchId, userId, inventoryClass = "ALL") => request(`/api/products?branchId=${encodeURIComponent(branchId)}&inventoryClass=${encodeURIComponent(inventoryClass)}`, {
    headers: { "X-User-Id": userId, "X-Branch-Id": branchId }
  }),
  overview: (branchId, userId) => request(`/api/inventory/overview?branchId=${encodeURIComponent(branchId)}`, {
    headers: { "X-User-Id": userId, "X-Branch-Id": branchId }
  }),
  movements: (branchId, userId, filters = {}) => {
    const params = new URLSearchParams({ branchId });
    if (filters.sku) params.set("sku", filters.sku);
    if (filters.movementType) params.set("movementType", filters.movementType);
    return request(`/api/inventory/movements?${params.toString()}`, {
      headers: { "X-User-Id": userId, "X-Branch-Id": branchId }
    });
  },
  configurations: (branchId, userId) => request(`/api/inventory/configurations?branchId=${encodeURIComponent(branchId)}`, {
    headers: { "X-User-Id": userId, "X-Branch-Id": branchId }
  }),
  addConfiguration: (branchId, userId, payload) => request("/api/inventory/configurations", {
    method: "POST",
    headers: { "X-User-Id": userId, "X-Branch-Id": branchId },
    body: JSON.stringify({ branchId, ...payload })
  }),
  create: (branchId, userId, payload) => request("/api/products", {
    method: "POST",
    headers: { "X-User-Id": userId, "X-Branch-Id": branchId },
    body: JSON.stringify({ branchId, ...payload })
  }),
  update: (sku, branchId, userId, payload) => request(`/api/products/${encodeURIComponent(sku)}`, {
    method: "PATCH",
    headers: { "X-User-Id": userId, "X-Branch-Id": branchId },
    body: JSON.stringify({ branchId, ...payload })
  }),
  deactivate: (sku, branchId, userId) => request(`/api/products/${encodeURIComponent(sku)}?branchId=${encodeURIComponent(branchId)}`, {
    method: "DELETE",
    headers: { "X-User-Id": userId, "X-Branch-Id": branchId }
  }),
  adjustStock: (branchId, userId, sku, quantity, reason) => request(`/api/products/${encodeURIComponent(sku)}/stock`, {
    method: "PATCH",
    headers: { "X-User-Id": userId, "X-Branch-Id": branchId },
    body: JSON.stringify({ branchId, quantity, reason })
  })
};
const productionApi = {
  formulas: (branchId, userId, search = "", activeOnly = false) => request(`/api/production/formulas?branchId=${encodeURIComponent(branchId)}&search=${encodeURIComponent(search)}&activeOnly=${activeOnly}`, { headers: { "X-User-Id": userId, "X-Branch-Id": branchId } }),
  createFormula: (branchId, userId, payload) => request("/api/production/formulas", { method: "POST", headers: { "X-User-Id": userId, "X-Branch-Id": branchId }, body: JSON.stringify({ branchId, ...payload }) }),
  updateFormula: (formulaId, branchId, userId, payload) => request(`/api/production/formulas/${encodeURIComponent(formulaId)}`, { method: "PATCH", headers: { "X-User-Id": userId, "X-Branch-Id": branchId }, body: JSON.stringify({ branchId, ...payload }) }),
  duplicateFormula: (formulaId, branchId, userId, payload) => request(`/api/production/formulas/${encodeURIComponent(formulaId)}/duplicate`, { method: "POST", headers: { "X-User-Id": userId, "X-Branch-Id": branchId }, body: JSON.stringify({ branchId, ...payload }) }),
  createVersion: (formulaId, branchId, userId, payload) => request(`/api/production/formulas/${encodeURIComponent(formulaId)}/version`, { method: "POST", headers: { "X-User-Id": userId, "X-Branch-Id": branchId }, body: JSON.stringify({ branchId, ...payload }) }),
  summary: (branchId, userId) => request(`/api/production/summary?branchId=${encodeURIComponent(branchId)}`, { headers: { "X-User-Id": userId, "X-Branch-Id": branchId } }),
  batches: (branchId, userId, filters = {}) => {
    const params = new URLSearchParams({ branchId, ...filters });
    return request(`/api/production/batches?${params.toString()}`, { headers: { "X-User-Id": userId, "X-Branch-Id": branchId } });
  },
  createBatch: (branchId, userId, payload) => request("/api/production/batches", { method: "POST", headers: { "X-User-Id": userId, "X-Branch-Id": branchId }, body: JSON.stringify({ branchId, ...payload }) }),
  updateBatch: (batchId, branchId, userId, payload) => request(`/api/production/batches/${encodeURIComponent(batchId)}?branchId=${encodeURIComponent(branchId)}`, { method: "PATCH", headers: { "X-User-Id": userId, "X-Branch-Id": branchId }, body: JSON.stringify(payload) }),
  startBatch: (batchId, branchId, userId) => request(`/api/production/batches/${encodeURIComponent(batchId)}/start?branchId=${encodeURIComponent(branchId)}`, { method: "POST", headers: { "X-User-Id": userId, "X-Branch-Id": branchId } }),
  confirmBatch: (batchId, branchId, userId) => request(`/api/production/batches/${encodeURIComponent(batchId)}/confirm?branchId=${encodeURIComponent(branchId)}`, { method: "POST", headers: { "X-User-Id": userId, "X-Branch-Id": branchId } }),
  reverseBatch: (batchId, branchId, userId, reason) => request(`/api/production/batches/${encodeURIComponent(batchId)}/reverse?branchId=${encodeURIComponent(branchId)}`, { method: "POST", headers: { "X-User-Id": userId, "X-Branch-Id": branchId }, body: JSON.stringify({ reason }) })
};
const purchasingApi = {
  list: (branchId, userId) => request(`/api/purchases?branchId=${encodeURIComponent(branchId)}`, {
    headers: { "X-User-Id": userId, "X-Branch-Id": branchId }
  }),
  create: (branchId, userId, payload) => request("/api/purchases", {
    method: "POST",
    headers: { "X-User-Id": userId, "X-Branch-Id": branchId },
    body: JSON.stringify({ branchId, ...payload })
  })
};
const paymentsApi = {
  invoices: (branchId, userId, search = "") => request(
    `/api/cashier/invoices?branchId=${encodeURIComponent(branchId)}&search=${encodeURIComponent(search)}`,
    { headers: { "X-User-Id": userId, "X-Branch-Id": branchId } }
  ),
  history: (branchId, userId) => request(
    `/api/payments/history?branchId=${encodeURIComponent(branchId)}`,
    { headers: { "X-User-Id": userId, "X-Branch-Id": branchId } }
  ),
  record: (payload, userId) => request("/api/payments", {
    method: "POST",
    headers: { "X-User-Id": userId, "X-Branch-Id": payload.branchId },
    body: JSON.stringify(payload)
  }),
  verify: (paymentId, branchId, userId, evidenceNote) => request(`/api/payments/${paymentId}/verify`, {
    method: "POST",
    headers: { "X-User-Id": userId, "X-Branch-Id": branchId },
    body: JSON.stringify({ evidenceNote })
  })
};
const materialReleaseApi = {
  invoices: (branchId, userId, search = "") => request(
    `/api/material-release/invoices?branchId=${encodeURIComponent(branchId)}&search=${encodeURIComponent(search)}`,
    { headers: { "X-User-Id": userId, "X-Branch-Id": branchId } }
  ),
  create: (branchId, userId, saleId, items) => request("/api/material-releases", {
    method: "POST",
    headers: { "X-User-Id": userId, "X-Branch-Id": branchId },
    body: JSON.stringify({ branchId, saleId, items })
  }),
  history: (branchId, userId, startDate = "", endDate = "") => {
    const params = new URLSearchParams({ branchId });
    if (startDate) params.set("startDate", startDate);
    if (endDate) params.set("endDate", endDate);
    return request(`/api/material-releases?${params.toString()}`, {
      headers: { "X-User-Id": userId, "X-Branch-Id": branchId }
    });
  }
};
const SchoolManagementApp = reactExports.lazy(() => __vitePreload(() => import("./school-management-B3VEflbh.js"), true ? __vite__mapDeps([0,1,2,3,4]) : void 0, import.meta.url).then((module) => ({ default: module.SchoolManagementApp })));
const BlockFactoryApplication = reactExports.lazy(() => __vitePreload(() => import("./block-factory-DJhY2bry.js"), true ? __vite__mapDeps([5,1,2,3]) : void 0, import.meta.url).then((module) => ({ default: module.BlockFactoryApplication })));
function CoreLauncherApp() {
  const [selectedIndustry, setSelectedIndustry] = reactExports.useState("");
  const [databaseStage, setDatabaseStage] = reactExports.useState(false);
  const [cloudConfigured, setCloudConfigured] = reactExports.useState(false);
  const [organizationConfigured, setOrganizationConfigured] = reactExports.useState(false);
  const [installationStatus, setInstallationStatus] = reactExports.useState(null);
  const [online, setOnline] = reactExports.useState(navigator.onLine);
  const [error, setError] = reactExports.useState("");
  const [industryLaunched, setIndustryLaunched] = reactExports.useState(false);
  const [ownerSession, setOwnerSession] = reactExports.useState(() => {
    try {
      return JSON.parse(sessionStorage.getItem("yenkasa-owner-session-data") ?? "null");
    } catch {
      return null;
    }
  });
  reactExports.useEffect(() => {
    const syncNetwork = () => setOnline(navigator.onLine);
    window.addEventListener("online", syncNetwork);
    window.addEventListener("offline", syncNetwork);
    void Promise.all([window.desktopBridge?.cloud.getConfig(), industryApi.selection(), installationApi.status()]).then(([config, selection, status]) => {
      setCloudConfigured(Boolean(config?.passwordConfigured));
      setInstallationStatus(status);
      setOrganizationConfigured(selection.organizationConfigured);
      if (!selection.industryProfile) return;
      setSelectedIndustry(selection.industryProfile);
      if (new URLSearchParams(window.location.search).has("chooseWorkspace")) return;
      setDatabaseStage(true);
    }).catch(() => void 0);
    return () => {
      window.removeEventListener("online", syncNetwork);
      window.removeEventListener("offline", syncNetwork);
    };
  }, []);
  const selectIndustry = async (industry) => {
    setError("");
    try {
      const bridge = window.desktopBridge;
      if (!bridge?.workspace) {
        throw new Error("Workspace service is unavailable.");
      }
      const switching = await bridge.workspace.open(industry);
      if (switching) return;
      const workspace = await bridge.workspace.current();
      if (!workspace || workspace.industryId !== industry) {
        throw new Error(
          "The selected industry workspace is not active."
        );
      }
      const selected = await industryApi.select(industry);
      setSelectedIndustry(selected.industryProfile);
      setOrganizationConfigured(selected.organizationConfigured);
      setInstallationStatus(await installationApi.status());
      setDatabaseStage(true);
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "Unable to select this industry."
      );
    }
  };
  const finishDatabaseSetup = async () => {
    if (!selectedIndustry) return;
    try {
      const installed = await window.desktopBridge?.industry.installed();
      if (!installed?.some((item) => item.industryId === selectedIndustry)) throw new Error("Install the selected industry package before continuing.");
      await window.desktopBridge?.industry.launchInstalled(selectedIndustry);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to launch the installed industry.");
    }
  };
  const returnToBusinessSuiteWelcome = () => {
    setIndustryLaunched(false);
    setDatabaseStage(false);
    setSelectedIndustry("");
    setError("");
  };
  if (industryLaunched && selectedIndustry === "SCHOOL_MANAGEMENT") return /* @__PURE__ */ jsxRuntimeExports.jsx(reactExports.Suspense, { fallback: /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "industry-loading", children: "Opening School Management…" }), children: /* @__PURE__ */ jsxRuntimeExports.jsx(SchoolManagementApp, { ownerSession, onAuthenticated: (session) => {
    setOwnerSession(session);
    sessionStorage.setItem("yenkasa-owner-session-data", JSON.stringify(session));
  }, onLogout: () => {
    sessionStorage.removeItem("yenkasa-owner-session");
    sessionStorage.removeItem("yenkasa-owner-session-data");
    setOwnerSession(null);
  } }) });
  if (industryLaunched && selectedIndustry === "BLOCK_FACTORY_MANUFACTURING") return /* @__PURE__ */ jsxRuntimeExports.jsx(reactExports.Suspense, { fallback: /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "industry-loading", children: "Opening Block Factory Manufacturing…" }), children: /* @__PURE__ */ jsxRuntimeExports.jsx(BlockFactoryApplication, {}) });
  return /* @__PURE__ */ jsxRuntimeExports.jsxs(jsxRuntimeExports.Fragment, { children: [
    databaseStage && selectedIndustry ? /* @__PURE__ */ jsxRuntimeExports.jsx(
      IndustryDatabaseConfigurationPage,
      {
        industry: selectedIndustry,
        cloudConfigured,
        organizationConfigured,
        installationStatus,
        onContinue: () => void finishDatabaseSetup(),
        onCloudSaved: () => {
          setCloudConfigured(true);
          void installationApi.status().then(setInstallationStatus).catch(() => setInstallationStatus(null));
        },
        onBack: returnToBusinessSuiteWelcome
      }
    ) : /* @__PURE__ */ jsxRuntimeExports.jsx(IndustryLauncherPage, { selectedIndustry, online, onContinue: (industry) => void selectIndustry(industry), onHelp: () => window.alert("Select an industry package, install it, then configure this computer.") }),
    error && /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "suite-launcher-error", role: "alert", children: [
      /* @__PURE__ */ jsxRuntimeExports.jsx("span", { children: error }),
      /* @__PURE__ */ jsxRuntimeExports.jsx("button", { type: "button", onClick: () => setError(""), children: "Dismiss" })
    ] })
  ] });
}
const CoreLauncherApp$1 = /* @__PURE__ */ Object.freeze(/* @__PURE__ */ Object.defineProperty({
  __proto__: null,
  CoreLauncherApp
}, Symbol.toStringTag, { value: "Module" }));
export {
  ArrowLeft as A,
  syncApi as B,
  Check as C,
  Download as D,
  EyeOff as E,
  Factory as F,
  GraduationCap as G,
  reportsApi as H,
  Info as I,
  feedbackApi as J,
  KeyRound as K,
  LogIn as L,
  customersApi as M,
  productionApi as N,
  industryApi as O,
  IndustryDatabaseConfigurationPage as P,
  IndustryLauncherPage as Q,
  RotateCcw as R,
  Save as S,
  installationApi as T,
  Users as U,
  CoreLauncherApp$1 as V,
  Wifi as W,
  schoolSetupApi as a,
  academicYearsApi as b,
  createLucideIcon as c,
  Settings as d,
  CircleCheck as e,
  ShieldCheck as f,
  schoolFeedbackApi as g,
  schoolSyncApi as h,
  WifiOff as i,
  CloudDatabaseSetupPage as j,
  companyApi as k,
  defaultDocumentTemplates as l,
  Eye as m,
  branchApi as n,
  ownerApi as o,
  authApi as p,
  staffApi as q,
  deviceApi as r,
  schoolRecordsApi as s,
  salesApi as t,
  paymentsApi as u,
  materialReleaseApi as v,
  inventoryApi as w,
  Settings2 as x,
  purchasingApi as y,
  Cloud as z
};

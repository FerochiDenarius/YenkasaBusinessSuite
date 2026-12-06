import { r as reactExports, j as jsxRuntimeExports } from "./index-BcGtcSQ-.js";
import { c as createLucideIcon, P as ProductLogo, C as Check, S as ShieldCheck } from "./ProductLogo-De1nV0HK.js";
import { R as RefreshCw } from "./refresh-cw-DUiVDD-s.js";
/**
 * @license lucide-react v0.468.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const ArrowDownToLine = createLucideIcon("ArrowDownToLine", [
  ["path", { d: "M12 17V3", key: "1cwfxf" }],
  ["path", { d: "m6 11 6 6 6-6", key: "12ii2o" }],
  ["path", { d: "M19 21H5", key: "150jfl" }]
]);
const titles = {
  checking: "Checking for Updates…",
  current: "You’re up to date",
  available: "Update Available",
  downloading: "Downloading Update…",
  verifying: "Verifying Update…",
  installing: "Installing Update…",
  error: "Update Check Incomplete",
  unavailable: "Updates Unavailable"
};
function UpdateScreen() {
  const bridge = window.desktopBridge?.updates;
  const [state, setState] = reactExports.useState(null);
  reactExports.useEffect(() => {
    if (!bridge) return;
    const unsubscribe = bridge.subscribe(setState);
    void bridge.state().then(setState);
    return unsubscribe;
  }, [bridge]);
  const phase = state?.phase ?? "checking";
  const release = state?.release;
  const busy = ["checking", "downloading", "verifying", "installing"].includes(phase);
  const description = state?.message ?? {
    checking: "Connecting to Yenkasa Update Server and scanning for a newer version.",
    current: "This installation has the latest available staging release.",
    available: "A newer version of Yenkasa Business Suite is available.",
    downloading: "Downloading the signed Windows installer.",
    verifying: "Checking the release signature and installer checksum.",
    installing: "The app will close automatically. Approve the Windows prompt when it appears, and Business Suite will reopen after installation.",
    error: "",
    unavailable: "This updater is available in the installed Windows x64 staging build."
  }[phase];
  return /* @__PURE__ */ jsxRuntimeExports.jsxs("main", { className: "core-update", children: [
    /* @__PURE__ */ jsxRuntimeExports.jsxs("header", { children: [
      /* @__PURE__ */ jsxRuntimeExports.jsx(ProductLogo, { className: "core-update-product-logo" }),
      /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { children: [
        /* @__PURE__ */ jsxRuntimeExports.jsx("strong", { children: "Yenkasa" }),
        /* @__PURE__ */ jsxRuntimeExports.jsx("span", { children: "Business Suite" })
      ] })
    ] }),
    /* @__PURE__ */ jsxRuntimeExports.jsxs("section", { "aria-live": "polite", className: "core-update-status", children: [
      phase === "current" ? /* @__PURE__ */ jsxRuntimeExports.jsx(Check, {}) : /* @__PURE__ */ jsxRuntimeExports.jsx(RefreshCw, {}),
      /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { children: [
        /* @__PURE__ */ jsxRuntimeExports.jsx("h1", { children: titles[phase] }),
        /* @__PURE__ */ jsxRuntimeExports.jsx("p", { children: description })
      ] })
    ] }),
    phase === "downloading" && /* @__PURE__ */ jsxRuntimeExports.jsx("progress", { "aria-label": "Download progress", max: 100, value: state?.percent ?? 0 }),
    /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "core-update-details", children: [
      /* @__PURE__ */ jsxRuntimeExports.jsxs("section", { children: [
        /* @__PURE__ */ jsxRuntimeExports.jsx("h2", { children: "Version details" }),
        /* @__PURE__ */ jsxRuntimeExports.jsxs("dl", { children: [
          /* @__PURE__ */ jsxRuntimeExports.jsx("dt", { children: "Current version" }),
          /* @__PURE__ */ jsxRuntimeExports.jsx("dd", { children: state ? "v" + state.current : "—" }),
          release && /* @__PURE__ */ jsxRuntimeExports.jsxs(jsxRuntimeExports.Fragment, { children: [
            /* @__PURE__ */ jsxRuntimeExports.jsx("dt", { children: "New version" }),
            /* @__PURE__ */ jsxRuntimeExports.jsxs("dd", { children: [
              "v",
              release.version
            ] }),
            /* @__PURE__ */ jsxRuntimeExports.jsx("dt", { children: "Download size" }),
            /* @__PURE__ */ jsxRuntimeExports.jsxs("dd", { children: [
              (release.size / 1024 ** 2).toFixed(1),
              " MB"
            ] })
          ] })
        ] })
      ] }),
      release && /* @__PURE__ */ jsxRuntimeExports.jsxs("section", { children: [
        /* @__PURE__ */ jsxRuntimeExports.jsxs("h2", { children: [
          "What’s New in v",
          release.version
        ] }),
        /* @__PURE__ */ jsxRuntimeExports.jsx("p", { children: release.notes || "Release notes are unavailable." })
      ] })
    ] }),
    /* @__PURE__ */ jsxRuntimeExports.jsxs("footer", { children: [
      /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "core-update-actions", children: [
        /* @__PURE__ */ jsxRuntimeExports.jsx("button", { disabled: busy && phase !== "checking", onClick: () => window.close(), children: phase === "available" ? "Remind Me Later" : "Close" }),
        phase === "available" && /* @__PURE__ */ jsxRuntimeExports.jsxs("button", { className: "core-update-primary", onClick: () => void bridge?.install(), children: [
          /* @__PURE__ */ jsxRuntimeExports.jsx(ArrowDownToLine, { size: 18 }),
          " Download and Install Update"
        ] }),
        !busy && ["error", "current"].includes(phase) && /* @__PURE__ */ jsxRuntimeExports.jsx("button", { className: "core-update-primary", onClick: () => void bridge?.retry(), children: "Check Again" })
      ] }),
      /* @__PURE__ */ jsxRuntimeExports.jsxs("p", { children: [
        /* @__PURE__ */ jsxRuntimeExports.jsx(ShieldCheck, { size: 18 }),
        " Business records and settings stay in your existing profile."
      ] })
    ] })
  ] });
}
export {
  UpdateScreen
};

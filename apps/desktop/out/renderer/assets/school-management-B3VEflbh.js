import { r as reactExports, j as jsxRuntimeExports } from "./index-BR3dcMmP.js";
import { c as createLucideIcon, C as Check, S as Save, s as schoolRecordsApi, a as schoolSetupApi, b as academicYearsApi, o as ownerApi, d as Settings, G as GraduationCap, I as Info, e as CircleCheck, f as ShieldCheck, g as schoolFeedbackApi, h as schoolSyncApi, U as Users, W as Wifi, i as WifiOff, j as CloudDatabaseSetupPage } from "./CoreLauncherApp-D0IpDPi5.js";
import { P as Pencil, T as Trash2, a as Plus, X, C as CalendarDays, R as RefreshCw, M as MessageSquare, b as Paperclip, S as Send, L as LayoutDashboard, c as CreditCard, d as ClipboardCheck, e as Menu, f as LogOut, O as OwnerLoginPage } from "./OwnerLoginPage-DPlpySIJ.js";
/**
 * @license lucide-react v0.468.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const BookOpenCheck = createLucideIcon("BookOpenCheck", [
  ["path", { d: "M12 21V7", key: "gj6g52" }],
  ["path", { d: "m16 12 2 2 4-4", key: "mdajum" }],
  [
    "path",
    {
      d: "M22 6V4a1 1 0 0 0-1-1h-5a4 4 0 0 0-4 4 4 4 0 0 0-4-4H3a1 1 0 0 0-1 1v13a1 1 0 0 0 1 1h6a3 3 0 0 1 3 3 3 3 0 0 1 3-3h6a1 1 0 0 0 1-1v-1.3",
      key: "8arnkb"
    }
  ]
]);
/**
 * @license lucide-react v0.468.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const ChartNoAxesColumn = createLucideIcon("ChartNoAxesColumn", [
  ["line", { x1: "18", x2: "18", y1: "20", y2: "10", key: "1xfpm4" }],
  ["line", { x1: "12", x2: "12", y1: "20", y2: "4", key: "be30l9" }],
  ["line", { x1: "6", x2: "6", y1: "20", y2: "14", key: "1r4le6" }]
]);
/**
 * @license lucide-react v0.468.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const Clock3 = createLucideIcon("Clock3", [
  ["circle", { cx: "12", cy: "12", r: "10", key: "1mglay" }],
  ["polyline", { points: "12 6 12 12 16.5 12", key: "1aq6pp" }]
]);
/**
 * @license lucide-react v0.468.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const ImagePlus = createLucideIcon("ImagePlus", [
  ["path", { d: "M16 5h6", key: "1vod17" }],
  ["path", { d: "M19 2v6", key: "4bpg5p" }],
  ["path", { d: "M21 11.5V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h7.5", key: "1ue2ih" }],
  ["path", { d: "m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21", key: "1xmnt7" }],
  ["circle", { cx: "9", cy: "9", r: "2", key: "af1f0g" }]
]);
/**
 * @license lucide-react v0.468.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const Shield = createLucideIcon("Shield", [
  [
    "path",
    {
      d: "M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z",
      key: "oel41y"
    }
  ]
]);
/**
 * @license lucide-react v0.468.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const TriangleAlert = createLucideIcon("TriangleAlert", [
  [
    "path",
    {
      d: "m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3",
      key: "wmoenq"
    }
  ],
  ["path", { d: "M12 9v4", key: "juzpu7" }],
  ["path", { d: "M12 17h.01", key: "p32p05" }]
]);
/**
 * @license lucide-react v0.468.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */
const UserRound = createLucideIcon("UserRound", [
  ["circle", { cx: "12", cy: "8", r: "5", key: "1hypcn" }],
  ["path", { d: "M20 21a8 8 0 0 0-16 0", key: "rfgkzh" }]
]);
const schoolCountries = ["Ghana", "Nigeria", "Togo", "Côte d’Ivoire"];
const schoolLocations = {
  Ghana: {
    "Greater Accra": ["Accra Metropolitan", "Ga East", "Ga North", "Ga South", "Ga West", "La Nkwantanang Madina"],
    Ashanti: ["Kumasi Metropolitan", "Asokwa", "Ejisu", "Kwadaso"],
    "Eastern Region": ["New Juaben South", "Akuapem North", "Kwahu East"],
    "Western Region": ["Sekondi-Takoradi Metropolitan", "Ahanta West", "Tarkwa-Nsuaem"]
  },
  Nigeria: {
    "Federal Capital Territory": ["Abuja Municipal", "Bwari", "Gwagwalada"],
    Lagos: ["Ikeja", "Lagos Island", "Alimosho"],
    Rivers: ["Port Harcourt", "Obio-Akpor", "Ikwerre"]
  },
  Togo: {
    Maritime: ["Golfe", "Agoè-Nyivé", "Lacs"],
    Plateaux: ["Kloto", "Ogou", "Atakpamé"]
  },
  "Côte d’Ivoire": {
    Abidjan: ["Cocody", "Yopougon", "Marcory"],
    Lagunes: ["Dabou", "Grand-Bassam", "Sikensi"]
  }
};
const schoolTypes = [
  ["CRECHE_AND_NURSERY", "Creche and Nursery"],
  ["PRIMARY_SCHOOL", "Primary School"],
  ["JUNIOR_HIGH_SCHOOL", "Junior High School"],
  ["SENIOR_HIGH_SCHOOL", "Senior High School"],
  ["BASIC_SCHOOL", "Basic School"],
  ["MIXED_SCHOOL", "Mixed School"]
];
const schoolLevels = [
  ["CRECHE", "Creche"],
  ["NURSERY", "Nursery"],
  ["KINDERGARTEN", "Kindergarten"],
  ["PRIMARY", "Primary"],
  ["JUNIOR_HIGH", "Junior High School"],
  ["SENIOR_HIGH", "Senior High School"]
];
const schoolSetupSteps = [
  ["SCHOOL_PROFILE", "School Profile", "Basic school information and branding."],
  ["ACADEMIC_YEAR_TERMS", "Academic Year & Terms", "Create academic years and period dates."],
  ["CLASSES_STREAMS", "Classes & Streams", "Set up class levels and streams."],
  ["SUBJECTS", "Subjects", "Add and manage school subjects."],
  ["GRADING_ASSESSMENTS", "Grading & Assessments", "Configure assessment types, weights and grading scale."],
  ["FINISH", "Finish", "Review and save your school setup."]
];
const resourceByStep = { 3: "classes", 4: "subjects", 5: "grading" };
const blank = (step) => step === 3 ? { name: "", educationalLevel: "PRIMARY", capacity: 40, streams: "" } : step === 4 ? { name: "", code: "", educationalLevels: ["PRIMARY"], classes: "" } : { assessments: [{ name: "Continuous Assessment", weight: 30 }, { name: "Examination", weight: 70 }], passMark: 50, gradeBoundaries: [{ grade: "A", description: "Excellent", minimum: 80, maximum: 100 }, { grade: "B", description: "Good", minimum: 60, maximum: 79 }, { grade: "C", description: "Pass", minimum: 50, maximum: 59 }, { grade: "F", description: "Fail", minimum: 0, maximum: 49 }] };
function SchoolConfigurationStep({ step, session, ownerRequired = true, onOwnerCreated, onSaved, onEdit, onComplete }) {
  const resource = step < 6 ? resourceByStep[step] : void 0;
  const [records, setRecords] = reactExports.useState([]);
  const [draft, setDraft] = reactExports.useState(() => blank(step));
  const [editing, setEditing] = reactExports.useState(null);
  const [summary, setSummary] = reactExports.useState({});
  const [busy, setBusy] = reactExports.useState(false);
  const [loading, setLoading] = reactExports.useState(true);
  const [message, setMessage] = reactExports.useState("");
  const [error, setError] = reactExports.useState("");
  const [levels, setLevels] = reactExports.useState(["PRIMARY"]);
  const [ownerForm, setOwnerForm] = reactExports.useState({ fullName: "", phone: "", email: "", username: "", password: "", confirmPassword: "" });
  const [ownerReady, setOwnerReady] = reactExports.useState(ownerRequired || Boolean(sessionStorage.getItem("yenkasa-owner-session")));
  const load = async () => {
    setLoading(true);
    setError("");
    try {
      if (resource) setRecords(await schoolRecordsApi.list(resource, session ?? void 0));
      else {
        const [setup, years, classes, subjects, grading] = await Promise.all([
          schoolSetupApi.get(session ?? void 0),
          academicYearsApi.list(session ?? void 0),
          schoolRecordsApi.list("classes", session ?? void 0),
          schoolRecordsApi.list("subjects", session ?? void 0),
          schoolRecordsApi.list("grading", session ?? void 0)
        ]);
        setSummary({ profile: setup.profile, academicYears: years.academicYears, classes, subjects, grading });
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not load saved school configuration.");
    } finally {
      setLoading(false);
    }
  };
  reactExports.useEffect(() => {
    void load();
  }, [step, session]);
  const update = (key, value) => setDraft((current) => ({ ...current, [key]: value }));
  const save = async () => {
    if (!resource) return;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      let data = { ...draft };
      if (step === 3) data.streams = String(data.streams ?? "").split(",").map((v) => v.trim()).filter(Boolean);
      if (step === 4) data = { ...data, educationalLevels: levels, classes: String(data.classes ?? "").split(",").map((v) => v.trim()).filter(Boolean) };
      const recordKey2 = resource === "grading" ? "default" : void 0;
      const result = editing ? await schoolRecordsApi.update(resource, editing.id, { recordKey: editing.recordKey, data }, session ?? void 0) : await schoolRecordsApi.create(resource, { recordKey: recordKey2, data }, session ?? void 0);
      setMessage("Saved locally to SQLite. It is queued for cloud synchronization.");
      setRecords((current) => editing ? current.map((item) => item.id === result.record.id ? result.record : item) : [result.record, ...current]);
      setEditing(null);
      setDraft(blank(step));
      setLevels(["PRIMARY"]);
      onSaved();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to save this configuration.");
    } finally {
      setBusy(false);
    }
  };
  const edit = (record) => {
    setEditing(record);
    setDraft({ ...record.data });
    if (step === 4) setLevels(Array.isArray(record.data.educationalLevels) ? record.data.educationalLevels : []);
    setMessage("");
    setError("");
  };
  const deactivate = async (record) => {
    if (!resource) return;
    setError("");
    setMessage("");
    try {
      await schoolRecordsApi.deactivate(resource, record.id, session ?? void 0);
      setRecords((current) => current.filter((item) => item.id !== record.id));
      setMessage("Deactivated. The record remains available for historical references.");
      onSaved();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to deactivate this record.");
    }
  };
  const finish = async () => {
    setBusy(true);
    setError("");
    try {
      await schoolSetupApi.complete(session ?? void 0);
      onComplete();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Setup is not ready to complete.");
    } finally {
      setBusy(false);
    }
  };
  const createOwner = async () => {
    setError("");
    setMessage("");
    if (!ownerForm.fullName.trim() || !ownerForm.phone.trim() || !/^\S+@\S+\.\S+$/.test(ownerForm.email) || !ownerForm.username.trim() || ownerForm.password.length < 8) {
      setError("Enter the administrator name, phone, valid email, username and a password of at least 8 characters.");
      return;
    }
    if (ownerForm.password !== ownerForm.confirmPassword) {
      setError("The password confirmation does not match.");
      return;
    }
    setBusy(true);
    try {
      await ownerApi.save({ fullName: ownerForm.fullName.trim(), role: "School Owner", phone: ownerForm.phone.trim(), email: ownerForm.email.trim(), identificationType: "", idNumber: "", dateOfBirth: "", gender: "", photoRef: "" });
      const security = await ownerApi.saveSecurity({ username: ownerForm.username.trim(), email: ownerForm.email.trim(), password: ownerForm.password, twoFactorEnabled: false, emailNotifications: true, smsNotifications: false, recoveryPhone: ownerForm.phone.trim(), recoveryEmail: ownerForm.email.trim() });
      if (!security.ownerSession) throw new Error("The administrator account was saved, but the secure session was not returned. Sign in to continue.");
      sessionStorage.setItem("yenkasa-owner-session", security.ownerSession.token);
      sessionStorage.setItem("yenkasa-owner-session-data", JSON.stringify(security.ownerSession));
      window.dispatchEvent(new Event("yenkasa-owner-session-changed"));
      setOwnerReady(true);
      setMessage("School Owner account created and authenticated.");
      onOwnerCreated?.(security.ownerSession);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not create the School Owner account.");
    } finally {
      setBusy(false);
    }
  };
  if (loading) return /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "school-setup-loading", children: "Loading saved configuration…" });
  if (step === 6) {
    const profile = summary.profile;
    const years = summary.academicYears ?? [];
    const counts = (key) => summary[key]?.length ?? 0;
    return /* @__PURE__ */ jsxRuntimeExports.jsxs("section", { className: "school-setup-card school-config-card", children: [
      /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "school-card-heading", children: [
        /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "school-card-icon", children: /* @__PURE__ */ jsxRuntimeExports.jsx(Check, { size: 23 }) }),
        /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { children: [
          /* @__PURE__ */ jsxRuntimeExports.jsx("h2", { children: "Review School Setup" }),
          /* @__PURE__ */ jsxRuntimeExports.jsx("p", { children: "Confirm the saved configuration before opening the School Dashboard." })
        ] })
      ] }),
      /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "school-review-list", children: [
        /* @__PURE__ */ jsxRuntimeExports.jsx(Review, { title: "School Profile", value: profile ? `${profile.schoolName} · ${profile.schoolType} · ${(profile.schoolLevels ?? []).join(", ")}` : "Missing", onEdit: () => onEdit(1) }),
        /* @__PURE__ */ jsxRuntimeExports.jsx(Review, { title: "Academic Year & Terms", value: years.map((year) => `${year.name}${year.isActive ? " (active)" : ""}: ${year.periods.map((period) => `${period.name}${period.isCurrent ? " (current)" : ""}`).join(", ")}`).join(" · ") || "Missing", onEdit: () => onEdit(2) }),
        /* @__PURE__ */ jsxRuntimeExports.jsx(Review, { title: "Classes & Streams", value: `${counts("classes")} configured`, onEdit: () => onEdit(3) }),
        /* @__PURE__ */ jsxRuntimeExports.jsx(Review, { title: "Subjects", value: `${counts("subjects")} configured`, onEdit: () => onEdit(4) }),
        /* @__PURE__ */ jsxRuntimeExports.jsx(Review, { title: "Grading & Assessments", value: counts("grading") ? "Assessment weights and grade boundaries saved" : "Missing", onEdit: () => onEdit(5) })
      ] }),
      !ownerReady && /* @__PURE__ */ jsxRuntimeExports.jsxs("section", { className: "school-owner-bootstrap", children: [
        /* @__PURE__ */ jsxRuntimeExports.jsx("h3", { children: "Create School Owner Login" }),
        /* @__PURE__ */ jsxRuntimeExports.jsx("p", { children: "Set up the first administrator account before opening operational records." }),
        /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "school-config-form", children: [
          /* @__PURE__ */ jsxRuntimeExports.jsx(Field, { label: "Full Name", value: ownerForm.fullName, onChange: (v) => setOwnerForm((x) => ({ ...x, fullName: v })) }),
          /* @__PURE__ */ jsxRuntimeExports.jsx(Field, { label: "Telephone", value: ownerForm.phone, onChange: (v) => setOwnerForm((x) => ({ ...x, phone: v })) }),
          /* @__PURE__ */ jsxRuntimeExports.jsx(Field, { label: "Email", type: "email", value: ownerForm.email, onChange: (v) => setOwnerForm((x) => ({ ...x, email: v })) }),
          /* @__PURE__ */ jsxRuntimeExports.jsx(Field, { label: "Username", value: ownerForm.username, onChange: (v) => setOwnerForm((x) => ({ ...x, username: v })) }),
          /* @__PURE__ */ jsxRuntimeExports.jsx(Field, { label: "Password (8+ characters)", type: "password", value: ownerForm.password, onChange: (v) => setOwnerForm((x) => ({ ...x, password: v })) }),
          /* @__PURE__ */ jsxRuntimeExports.jsx(Field, { label: "Confirm Password", type: "password", value: ownerForm.confirmPassword, onChange: (v) => setOwnerForm((x) => ({ ...x, confirmPassword: v })) })
        ] }),
        /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "school-config-actions", children: /* @__PURE__ */ jsxRuntimeExports.jsx("button", { type: "button", className: "school-primary-button", disabled: busy, onClick: () => void createOwner(), children: busy ? "Creating account…" : "Create School Owner Account" }) })
      ] }),
      /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "school-config-actions", children: /* @__PURE__ */ jsxRuntimeExports.jsxs("button", { className: "school-primary-button", type: "button", disabled: busy || !ownerReady, onClick: () => void finish(), children: [
        /* @__PURE__ */ jsxRuntimeExports.jsx(Check, { size: 16 }),
        busy ? "Validating…" : "Complete Setup"
      ] }) }),
      message && /* @__PURE__ */ jsxRuntimeExports.jsx("p", { role: "status", className: "school-config-success", children: message }),
      error && /* @__PURE__ */ jsxRuntimeExports.jsx("p", { role: "alert", className: "school-config-error", children: error })
    ] });
  }
  return /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "school-setup-grid school-config-grid", children: [
    /* @__PURE__ */ jsxRuntimeExports.jsxs("section", { className: "school-setup-card school-config-card", children: [
      /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "school-card-heading", children: [
        /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "school-card-icon", children: /* @__PURE__ */ jsxRuntimeExports.jsx(Save, { size: 22 }) }),
        /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { children: [
          /* @__PURE__ */ jsxRuntimeExports.jsx("h2", { children: step === 3 ? "Classes & Streams" : step === 4 ? "Subjects" : "Grading & Assessments" }),
          /* @__PURE__ */ jsxRuntimeExports.jsx("p", { children: step === 3 ? "Create classes for the levels selected in the school profile." : step === 4 ? "Create subjects and assign them to levels and classes." : "Set assessment weights, pass mark and grade boundaries." })
        ] })
      ] }),
      step === 3 && /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "school-config-form", children: [
        /* @__PURE__ */ jsxRuntimeExports.jsx(Field, { label: "Class Name", value: String(draft.name ?? ""), onChange: (v) => update("name", v) }),
        /* @__PURE__ */ jsxRuntimeExports.jsxs("label", { className: "school-config-field", children: [
          /* @__PURE__ */ jsxRuntimeExports.jsx("span", { children: "Educational Level" }),
          /* @__PURE__ */ jsxRuntimeExports.jsx("select", { value: String(draft.educationalLevel), onChange: (e) => update("educationalLevel", e.target.value), children: schoolLevels.map(([id, name]) => /* @__PURE__ */ jsxRuntimeExports.jsx("option", { value: id, children: name }, id)) })
        ] }),
        /* @__PURE__ */ jsxRuntimeExports.jsx(Field, { label: "Streams (optional, comma separated)", value: String(draft.streams ?? ""), onChange: (v) => update("streams", v) }),
        /* @__PURE__ */ jsxRuntimeExports.jsx(Field, { label: "Class Capacity", type: "number", value: String(draft.capacity ?? 40), onChange: (v) => update("capacity", Number(v)) })
      ] }),
      step === 4 && /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "school-config-form", children: [
        /* @__PURE__ */ jsxRuntimeExports.jsx(Field, { label: "Subject Name", value: String(draft.name ?? ""), onChange: (v) => update("name", v) }),
        /* @__PURE__ */ jsxRuntimeExports.jsx(Field, { label: "Subject Code", value: String(draft.code ?? ""), onChange: (v) => update("code", v) }),
        /* @__PURE__ */ jsxRuntimeExports.jsxs("fieldset", { className: "school-config-levels", children: [
          /* @__PURE__ */ jsxRuntimeExports.jsx("legend", { children: "Educational Levels" }),
          schoolLevels.map(([id, name]) => /* @__PURE__ */ jsxRuntimeExports.jsxs("label", { children: [
            /* @__PURE__ */ jsxRuntimeExports.jsx("input", { type: "checkbox", checked: levels.includes(id), onChange: () => setLevels((current) => current.includes(id) ? current.filter((v) => v !== id) : [...current, id]) }),
            " ",
            name
          ] }, id))
        ] }),
        /* @__PURE__ */ jsxRuntimeExports.jsx(Field, { label: "Assigned Classes (comma separated, optional)", value: String(draft.classes ?? ""), onChange: (v) => update("classes", v) })
      ] }),
      step === 5 && /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "school-config-form", children: [
        /* @__PURE__ */ jsxRuntimeExports.jsx("h3", { children: "Assessment Weights (must total 100%)" }),
        draft.assessments.map((item, index) => /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "school-weight-row", children: [
          /* @__PURE__ */ jsxRuntimeExports.jsx(Field, { label: "Assessment", value: item.name, onChange: (v) => update("assessments", draft.assessments.map((a, i) => i === index ? { ...a, name: v } : a)) }),
          /* @__PURE__ */ jsxRuntimeExports.jsx(Field, { label: "Weight %", type: "number", value: String(item.weight), onChange: (v) => update("assessments", draft.assessments.map((a, i) => i === index ? { ...a, weight: Number(v) } : a)) })
        ] }, index)),
        /* @__PURE__ */ jsxRuntimeExports.jsx(Field, { label: "Pass Mark (%)", type: "number", value: String(draft.passMark), onChange: (v) => update("passMark", Number(v)) }),
        /* @__PURE__ */ jsxRuntimeExports.jsx("h3", { children: "Grade Boundaries" }),
        draft.gradeBoundaries.map((item, index) => /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "school-weight-row", children: [
          /* @__PURE__ */ jsxRuntimeExports.jsx(Field, { label: "Grade", value: String(item.grade), onChange: (v) => update("gradeBoundaries", draft.gradeBoundaries.map((a, i) => i === index ? { ...a, grade: v } : a)) }),
          /* @__PURE__ */ jsxRuntimeExports.jsx(Field, { label: "Minimum", type: "number", value: String(item.minimum), onChange: (v) => update("gradeBoundaries", draft.gradeBoundaries.map((a, i) => i === index ? { ...a, minimum: Number(v) } : a)) }),
          /* @__PURE__ */ jsxRuntimeExports.jsx(Field, { label: "Maximum", type: "number", value: String(item.maximum), onChange: (v) => update("gradeBoundaries", draft.gradeBoundaries.map((a, i) => i === index ? { ...a, maximum: Number(v) } : a)) })
        ] }, index))
      ] }),
      /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "school-config-actions", children: [
        /* @__PURE__ */ jsxRuntimeExports.jsxs("button", { className: "school-primary-button", type: "button", disabled: busy, onClick: () => void save(), children: [
          /* @__PURE__ */ jsxRuntimeExports.jsx(Save, { size: 16 }),
          busy ? "Saving…" : editing ? "Save Changes" : `Add ${step === 3 ? "Class" : step === 4 ? "Subject" : "Grading Configuration"}`
        ] }),
        editing && /* @__PURE__ */ jsxRuntimeExports.jsx("button", { type: "button", className: "school-outline-button", onClick: () => {
          setEditing(null);
          setDraft(blank(step));
        }, children: "Cancel Edit" })
      ] }),
      message && /* @__PURE__ */ jsxRuntimeExports.jsx("p", { role: "status", className: "school-config-success", children: message }),
      error && /* @__PURE__ */ jsxRuntimeExports.jsx("p", { role: "alert", className: "school-config-error", children: error })
    ] }),
    /* @__PURE__ */ jsxRuntimeExports.jsxs("section", { className: "school-setup-card school-config-card", children: [
      /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "school-card-heading", children: /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { children: [
        /* @__PURE__ */ jsxRuntimeExports.jsx("h2", { children: "Saved Configuration" }),
        /* @__PURE__ */ jsxRuntimeExports.jsxs("p", { children: [
          records.length,
          " active record",
          records.length === 1 ? "" : "s"
        ] })
      ] }) }),
      records.length ? /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "school-config-records", children: records.map((record) => /* @__PURE__ */ jsxRuntimeExports.jsxs("article", { children: [
        /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { children: [
          /* @__PURE__ */ jsxRuntimeExports.jsx("strong", { children: recordTitle(record) }),
          /* @__PURE__ */ jsxRuntimeExports.jsx("small", { children: recordSubtitle(record) })
        ] }),
        /* @__PURE__ */ jsxRuntimeExports.jsx("button", { type: "button", title: "Edit", "aria-label": `Edit ${recordTitle(record)}`, onClick: () => edit(record), children: /* @__PURE__ */ jsxRuntimeExports.jsx(Pencil, { size: 16 }) }),
        /* @__PURE__ */ jsxRuntimeExports.jsx("button", { type: "button", title: "Deactivate", "aria-label": `Deactivate ${recordTitle(record)}`, onClick: () => void deactivate(record), children: /* @__PURE__ */ jsxRuntimeExports.jsx(Trash2, { size: 16 }) })
      ] }, record.id)) }) : /* @__PURE__ */ jsxRuntimeExports.jsx("p", { className: "school-empty-row", children: "Nothing saved yet." })
    ] })
  ] });
}
function Field({ label: label2, value, onChange, type = "text" }) {
  return /* @__PURE__ */ jsxRuntimeExports.jsxs("label", { className: "school-config-field", children: [
    /* @__PURE__ */ jsxRuntimeExports.jsx("span", { children: label2 }),
    /* @__PURE__ */ jsxRuntimeExports.jsx("input", { type, value, onChange: (event) => onChange(event.target.value) })
  ] });
}
function Review({ title, value, onEdit }) {
  return /* @__PURE__ */ jsxRuntimeExports.jsxs("article", { children: [
    /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { children: [
      /* @__PURE__ */ jsxRuntimeExports.jsx("strong", { children: title }),
      /* @__PURE__ */ jsxRuntimeExports.jsx("small", { children: value })
    ] }),
    /* @__PURE__ */ jsxRuntimeExports.jsxs("button", { type: "button", className: "school-outline-button", onClick: onEdit, children: [
      /* @__PURE__ */ jsxRuntimeExports.jsx(Pencil, { size: 14 }),
      " Edit"
    ] })
  ] });
}
function recordTitle(record) {
  const value = record.data.name ?? record.data.title ?? record.data.code;
  return typeof value === "string" && value ? value : "Grading configuration";
}
function recordSubtitle(record) {
  return record.resource === "classes" ? `${record.data.educationalLevel} · capacity ${record.data.capacity}${Array.isArray(record.data.streams) && record.data.streams.length ? ` · streams ${record.data.streams.join(", ")}` : ""}` : record.resource === "subjects" ? `${record.data.code} · ${record.data.educationalLevels?.join(", ")}` : `${record.data.assessments?.map((a) => `${a.name} ${a.weight}%`).join(" · ")}`;
}
const emptyDraft = {
  schoolName: "",
  schoolType: "",
  schoolLevels: [],
  registrationNumber: "",
  motto: "",
  country: "Ghana",
  region: "",
  district: "",
  address: "",
  telephone: "",
  email: "",
  logoRef: ""
};
const emptyYear = { name: "", startDate: "", endDate: "", periodType: "TERMS", isActive: false, periods: [] };
function SchoolSetupPage({ session, ownerRequired, onOwnerCreated, onCancel, onComplete }) {
  const [draft, setDraft] = reactExports.useState(emptyDraft);
  const [savedDraft, setSavedDraft] = reactExports.useState(emptyDraft);
  const [progress, setProgress] = reactExports.useState([]);
  const [activeStep, setActiveStep] = reactExports.useState(1);
  const [years, setYears] = reactExports.useState([]);
  const [yearDraft, setYearDraft] = reactExports.useState(emptyYear);
  const [editingYearId, setEditingYearId] = reactExports.useState("");
  const [canCompleteYears, setCanCompleteYears] = reactExports.useState(false);
  const [loading, setLoading] = reactExports.useState(true);
  const [loadingYears, setLoadingYears] = reactExports.useState(false);
  const [saving, setSaving] = reactExports.useState(false);
  const [logoBusy, setLogoBusy] = reactExports.useState(false);
  const [errors, setErrors] = reactExports.useState({});
  const [message, setMessage] = reactExports.useState("");
  const [error, setError] = reactExports.useState("");
  const regions = reactExports.useMemo(() => Object.keys(schoolLocations[draft.country] ?? {}), [draft.country]);
  const districts = reactExports.useMemo(() => schoolLocations[draft.country]?.[draft.region] ?? [], [draft.country, draft.region]);
  reactExports.useEffect(() => {
    schoolSetupApi.get(session ?? void 0).then((state) => {
      setProgress(state.progress);
      if (state.profile) {
        const next = profileToDraft(state.profile);
        setDraft(next);
        setSavedDraft(next);
      }
      const firstIncomplete = state.progress.findIndex((item) => item.status !== "COMPLETED");
      setActiveStep(firstIncomplete < 0 ? 6 : firstIncomplete + 1);
    }).catch((reason) => setError(reason instanceof Error ? reason.message : "Unable to load school setup.")).finally(() => setLoading(false));
  }, [session]);
  reactExports.useEffect(() => {
    if (activeStep !== 2) return;
    setLoadingYears(true);
    academicYearsApi.list(session ?? void 0).then((state) => {
      setYears(state.academicYears);
      setCanCompleteYears(state.canComplete);
      const activeYear = state.academicYears.find((year) => year.isActive);
      if (activeYear) {
        setYearDraft(yearToDraft(activeYear));
        setEditingYearId(activeYear.id);
      }
      if (state.progress) setProgress(state.progress);
    }).catch((reason) => setError(reason instanceof Error ? reason.message : "Unable to load academic years.")).finally(() => setLoadingYears(false));
  }, [activeStep, session]);
  const update = (key, value) => {
    setDraft((current) => ({ ...current, [key]: value }));
    setErrors((current) => ({ ...current, [key]: void 0 }));
    setMessage("");
    setError("");
  };
  const chooseCountry = (country) => {
    setDraft((current) => ({ ...current, country, region: "", district: "" }));
    setErrors((current) => ({ ...current, country: void 0, region: void 0, district: void 0 }));
  };
  const chooseRegion = (region) => {
    setDraft((current) => ({ ...current, region, district: "" }));
    setErrors((current) => ({ ...current, region: void 0, district: void 0 }));
  };
  const toggleLevel = (level) => update("schoolLevels", draft.schoolLevels.includes(level) ? draft.schoolLevels.filter((item) => item !== level) : [...draft.schoolLevels, level]);
  const validateProfile = () => {
    const next = {};
    if (!draft.schoolName.trim()) next.schoolName = "Enter the school name.";
    if (!draft.schoolType) next.schoolType = "Choose the school type.";
    if (!draft.schoolLevels.length) next.schoolLevels = "Select at least one educational level.";
    if (!draft.country) next.country = "Choose the country.";
    if (!draft.region) next.region = "Choose the region.";
    if (!draft.address.trim()) next.address = "Enter the school address.";
    if (draft.email.trim() && !/^\S+@\S+\.\S+$/.test(draft.email.trim())) next.email = "Enter a valid email address.";
    if (draft.telephone.trim() && !/^[+0-9][0-9 ()-]{7,}$/.test(draft.telephone.trim())) next.telephone = "Enter a valid telephone number.";
    return next;
  };
  const saveProfile = async () => {
    const nextErrors = validateProfile();
    setErrors(nextErrors);
    setMessage("");
    setError("");
    if (Object.keys(nextErrors).length) {
      setError("Review the highlighted school profile fields before saving.");
      return false;
    }
    setSaving(true);
    try {
      const state = await schoolSetupApi.saveProfile(draft, session ?? void 0);
      setProgress(state.progress);
      if (state.profile) {
        const next = profileToDraft(state.profile);
        setDraft(next);
        setSavedDraft(next);
      }
      window.dispatchEvent(new Event("yenkasa-branding-changed"));
      setMessage("School profile saved locally to SQLite.");
      return true;
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to save the school profile.");
      return false;
    } finally {
      setSaving(false);
    }
  };
  const saveAcademicYear = async () => {
    setMessage("");
    setError("");
    if (!yearDraft.name.trim() || !yearDraft.startDate || !yearDraft.endDate) {
      setError("Enter the academic year name, start date and end date.");
      return false;
    }
    if (!yearDraft.periods.length) {
      setError("Add at least one academic period.");
      return false;
    }
    if (yearDraft.periods.some((period) => !period.name.trim() || !period.startDate || !period.endDate)) {
      setError("Complete the name and dates for every academic period.");
      return false;
    }
    setSaving(true);
    try {
      const state = editingYearId ? await academicYearsApi.update(editingYearId, yearDraft, session ?? void 0) : await academicYearsApi.create(yearDraft, session ?? void 0);
      setYears(state.academicYears);
      setCanCompleteYears(state.canComplete);
      if (state.progress) setProgress(state.progress);
      setYearDraft(yearToDraft(state.academicYear));
      setEditingYearId(state.academicYear.id);
      setMessage(state.canComplete ? "Academic year and periods saved to SQLite. Active year and period are set." : "Academic year and periods saved to SQLite. Set one active year and current period to complete this step.");
      return state.canComplete;
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to save this academic year.");
      return false;
    } finally {
      setSaving(false);
    }
  };
  const editYear = (year, deactivate = false) => {
    setEditingYearId(year.id);
    setYearDraft({ name: year.name, startDate: year.startDate, endDate: year.endDate, periodType: year.periodType, isActive: deactivate ? false : year.isActive, periods: year.periods.map((period) => ({ id: period.id, name: period.name, startDate: period.startDate, endDate: period.endDate, isCurrent: !deactivate && period.isCurrent })) });
    setMessage(deactivate ? "Review the saved dates, then save to deactivate this academic year." : "Editing saved academic year. Save to apply changes.");
    setError("");
  };
  const updatePeriod = (index, key, value) => {
    setYearDraft((current) => ({ ...current, periods: current.periods.map((period, periodIndex) => periodIndex === index ? { ...period, [key]: value } : period) }));
    setError("");
    setMessage("");
  };
  const setAcademicYearActive = (active) => {
    setYearDraft((current) => {
      const currentIndex = current.periods.findIndex((period) => period.isCurrent);
      return {
        ...current,
        isActive: active,
        periods: current.periods.map((period, index) => ({
          ...period,
          isCurrent: active && index === (currentIndex < 0 ? 0 : currentIndex)
        }))
      };
    });
    setError("");
    setMessage("");
  };
  const addPeriod = () => {
    const nextNumber = yearDraft.periods.length + 1;
    const prefix = yearDraft.periodType === "SEMESTERS" ? "Semester" : "Term";
    setYearDraft((current) => ({ ...current, periods: [...current.periods, { id: "", name: `${prefix} ${nextNumber}`, startDate: "", endDate: "", isCurrent: current.isActive && !current.periods.some((period) => period.isCurrent) }] }));
  };
  const removePeriod = (index) => setYearDraft((current) => ({ ...current, periods: current.periods.filter((_, periodIndex) => periodIndex !== index) }));
  const nextStep = async () => {
    if (activeStep === 1) {
      if (await saveProfile()) setActiveStep(2);
      return;
    }
    if (activeStep === 2) {
      const hasDraft = Boolean(editingYearId || yearDraft.name.trim() || yearDraft.startDate || yearDraft.endDate || yearDraft.periods.length);
      if (hasDraft) {
        if (await saveAcademicYear()) setActiveStep(3);
        return;
      }
      if (canCompleteYears) {
        setActiveStep(3);
        return;
      }
      setError(years.length ? "Choose an active academic year and mark exactly one period as current, then save or continue." : "Add an academic year and at least one period, mark the year active, then continue.");
      return;
    }
    const stepKeys = { 3: "CLASSES_STREAMS", 4: "SUBJECTS", 5: "GRADING_ASSESSMENTS" };
    if (activeStep >= 3 && activeStep <= 5) {
      const state = await schoolSetupApi.get(session ?? void 0);
      setProgress(state.progress);
      if (state.progress.find((item) => item.key === stepKeys[activeStep])?.status !== "COMPLETED") {
        setError("Save and validate this setup step before continuing.");
        return;
      }
      setActiveStep(activeStep + 1);
    }
  };
  const refreshProgress = async () => {
    try {
      const state = await schoolSetupApi.get(session ?? void 0);
      setProgress(state.progress);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to refresh setup progress.");
    }
  };
  const pickLogo = async () => {
    if (!window.desktopBridge?.school) {
      setError("The native school logo picker is unavailable in this environment.");
      return;
    }
    setLogoBusy(true);
    setError("");
    try {
      const selected = await window.desktopBridge.school.pickLogo();
      if (selected) update("logoRef", selected.dataUrl);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to choose the school logo.");
    } finally {
      setLogoBusy(false);
    }
  };
  const reset = () => {
    setDraft(savedDraft);
    setYearDraft(emptyYear);
    setEditingYearId("");
    setErrors({});
    setError("");
    setMessage("Unsaved changes were cancelled.");
  };
  const completedCount = progress.filter((item) => item.status === "COMPLETED").length;
  return /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "school-setup-page", children: [
    /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "school-setup-breadcrumb", children: [
      "⌂  ›  School Management  ›  ",
      /* @__PURE__ */ jsxRuntimeExports.jsx("strong", { children: "School Setup" })
    ] }),
    /* @__PURE__ */ jsxRuntimeExports.jsxs("section", { className: "school-setup-heading", children: [
      /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "school-setup-heading-icon", children: /* @__PURE__ */ jsxRuntimeExports.jsx(Settings, { size: 31 }) }),
      /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { children: [
        /* @__PURE__ */ jsxRuntimeExports.jsx("h1", { children: "School Setup" }),
        /* @__PURE__ */ jsxRuntimeExports.jsx("p", { children: "Configure your school, academic periods, classes, subjects and essential settings." })
      ] })
    ] }),
    /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "school-step-tabs", role: "tablist", "aria-label": "School setup steps", children: schoolSetupSteps.map(([key, label2], index) => {
      const completed = progress[index]?.status === "COMPLETED";
      const enabled = index === 0 || progress.slice(0, index).every((item) => item.status === "COMPLETED");
      return /* @__PURE__ */ jsxRuntimeExports.jsxs("button", { type: "button", role: "tab", "aria-selected": activeStep === index + 1, className: activeStep === index + 1 ? "active" : completed ? "completed" : "", disabled: !enabled, onClick: () => {
        setActiveStep(index + 1);
        setError("");
        setMessage("");
      }, children: [
        /* @__PURE__ */ jsxRuntimeExports.jsx("span", { children: completed ? /* @__PURE__ */ jsxRuntimeExports.jsx(Check, { size: 15 }) : index + 1 }),
        label2
      ] }, key);
    }) }),
    loading ? /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "school-setup-loading", children: "Loading saved school setup…" }) : /* @__PURE__ */ jsxRuntimeExports.jsxs(jsxRuntimeExports.Fragment, { children: [
      activeStep === 2 ? /* @__PURE__ */ jsxRuntimeExports.jsx(jsxRuntimeExports.Fragment, { children: loadingYears ? /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "school-setup-loading", children: "Loading saved academic years…" }) : /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "school-academic-grid", children: [
        /* @__PURE__ */ jsxRuntimeExports.jsxs("section", { className: "school-setup-card school-academic-card", children: [
          /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "school-card-heading", children: [
            /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "school-card-icon", children: /* @__PURE__ */ jsxRuntimeExports.jsx(GraduationCap, { size: 24 }) }),
            /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { children: [
              /* @__PURE__ */ jsxRuntimeExports.jsx("h2", { children: "Academic Year" }),
              /* @__PURE__ */ jsxRuntimeExports.jsx("p", { children: "Create and manage academic years for your school." })
            ] })
          ] }),
          /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "school-academic-form", children: [
            /* @__PURE__ */ jsxRuntimeExports.jsx(SchoolField, { label: "Academic Year Name", required: true, value: yearDraft.name, onChange: (value) => setYearDraft((current) => ({ ...current, name: value })) }),
            /* @__PURE__ */ jsxRuntimeExports.jsx(SchoolField, { label: "Start Date", required: true, type: "date", value: yearDraft.startDate, onChange: (value) => setYearDraft((current) => ({ ...current, startDate: value })) }),
            /* @__PURE__ */ jsxRuntimeExports.jsx(SchoolField, { label: "End Date", required: true, type: "date", value: yearDraft.endDate, onChange: (value) => setYearDraft((current) => ({ ...current, endDate: value })) }),
            /* @__PURE__ */ jsxRuntimeExports.jsxs("label", { className: "school-active-toggle", children: [
              /* @__PURE__ */ jsxRuntimeExports.jsx("input", { type: "checkbox", checked: yearDraft.isActive, onChange: (event) => setAcademicYearActive(event.target.checked) }),
              /* @__PURE__ */ jsxRuntimeExports.jsx("span", { children: "Set as Active Academic Year" })
            ] }),
            /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "school-academic-form-actions", children: /* @__PURE__ */ jsxRuntimeExports.jsxs("button", { className: "school-primary-button", type: "button", disabled: saving, onClick: () => void saveAcademicYear(), children: [
              /* @__PURE__ */ jsxRuntimeExports.jsx(Save, { size: 15 }),
              " ",
              saving ? "Saving…" : editingYearId ? "Save Changes" : "Add Academic Year"
            ] }) })
          ] }),
          /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "school-year-list-heading", children: [
            /* @__PURE__ */ jsxRuntimeExports.jsx("h3", { children: "Academic Years" }),
            /* @__PURE__ */ jsxRuntimeExports.jsxs("span", { children: [
              years.length,
              " saved"
            ] }),
            /* @__PURE__ */ jsxRuntimeExports.jsxs("button", { className: "school-outline-button", type: "button", onClick: () => {
              setYearDraft(emptyYear);
              setEditingYearId("");
              setMessage("");
              setError("");
            }, children: [
              /* @__PURE__ */ jsxRuntimeExports.jsx(Plus, { size: 14 }),
              " New Academic Year"
            ] })
          ] }),
          /* @__PURE__ */ jsxRuntimeExports.jsx(HorizontalScrollArea, { className: "school-year-table-wrap", label: "Scroll academic years horizontally", children: /* @__PURE__ */ jsxRuntimeExports.jsxs("table", { className: "school-year-table", children: [
            /* @__PURE__ */ jsxRuntimeExports.jsx("thead", { children: /* @__PURE__ */ jsxRuntimeExports.jsxs("tr", { children: [
              /* @__PURE__ */ jsxRuntimeExports.jsx("th", { children: "Academic Year" }),
              /* @__PURE__ */ jsxRuntimeExports.jsx("th", { children: "Periods" }),
              /* @__PURE__ */ jsxRuntimeExports.jsx("th", { children: "Start Date" }),
              /* @__PURE__ */ jsxRuntimeExports.jsx("th", { children: "End Date" }),
              /* @__PURE__ */ jsxRuntimeExports.jsx("th", { children: "Status" }),
              /* @__PURE__ */ jsxRuntimeExports.jsx("th", { children: "Actions" })
            ] }) }),
            /* @__PURE__ */ jsxRuntimeExports.jsxs("tbody", { children: [
              years.map((year) => /* @__PURE__ */ jsxRuntimeExports.jsxs("tr", { children: [
                /* @__PURE__ */ jsxRuntimeExports.jsx("td", { children: year.name }),
                /* @__PURE__ */ jsxRuntimeExports.jsxs("td", { children: [
                  year.periods.filter((period) => period.active !== false).length,
                  " ",
                  year.periodType === "SEMESTERS" ? "Semesters" : "Terms"
                ] }),
                /* @__PURE__ */ jsxRuntimeExports.jsx("td", { children: formatDate(year.startDate) }),
                /* @__PURE__ */ jsxRuntimeExports.jsx("td", { children: formatDate(year.endDate) }),
                /* @__PURE__ */ jsxRuntimeExports.jsx("td", { children: /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: year.isActive ? "school-year-status active" : "school-year-status", children: year.isActive ? "Active" : "Saved" }) }),
                /* @__PURE__ */ jsxRuntimeExports.jsxs("td", { children: [
                  /* @__PURE__ */ jsxRuntimeExports.jsx("button", { className: "school-icon-button", "aria-label": `Edit ${year.name}`, title: "Edit", onClick: () => editYear(year), children: /* @__PURE__ */ jsxRuntimeExports.jsx(Pencil, { size: 15 }) }),
                  year.isActive && /* @__PURE__ */ jsxRuntimeExports.jsx("button", { className: "school-icon-button", "aria-label": `Deactivate ${year.name}`, title: "Deactivate", onClick: () => editYear(year, true), children: /* @__PURE__ */ jsxRuntimeExports.jsx(X, { size: 16 }) })
                ] })
              ] }, year.id)),
              !years.length && /* @__PURE__ */ jsxRuntimeExports.jsx("tr", { children: /* @__PURE__ */ jsxRuntimeExports.jsx("td", { colSpan: 6, className: "school-empty-row", children: "No academic years saved yet. Enter a year above to begin." }) })
            ] })
          ] }) })
        ] }),
        /* @__PURE__ */ jsxRuntimeExports.jsxs("section", { className: "school-setup-card school-academic-card", children: [
          /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "school-card-heading", children: [
            /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "school-card-icon", children: /* @__PURE__ */ jsxRuntimeExports.jsx(CalendarDays, { size: 23 }) }),
            /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { children: [
              /* @__PURE__ */ jsxRuntimeExports.jsx("h2", { children: "Academic Terms" }),
              /* @__PURE__ */ jsxRuntimeExports.jsx("p", { children: "Define configurable academic periods for this academic year." })
            ] })
          ] }),
          /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "school-period-controls", children: [
            /* @__PURE__ */ jsxRuntimeExports.jsxs("fieldset", { children: [
              /* @__PURE__ */ jsxRuntimeExports.jsx("legend", { children: "Period Structure" }),
              /* @__PURE__ */ jsxRuntimeExports.jsxs("label", { children: [
                /* @__PURE__ */ jsxRuntimeExports.jsx("input", { type: "radio", name: "periodType", checked: yearDraft.periodType === "TERMS", onChange: () => setYearDraft((current) => ({ ...current, periodType: "TERMS" })) }),
                " Terms"
              ] }),
              /* @__PURE__ */ jsxRuntimeExports.jsxs("label", { children: [
                /* @__PURE__ */ jsxRuntimeExports.jsx("input", { type: "radio", name: "periodType", checked: yearDraft.periodType === "SEMESTERS", onChange: () => setYearDraft((current) => ({ ...current, periodType: "SEMESTERS" })) }),
                " Semesters"
              ] })
            ] }),
            /* @__PURE__ */ jsxRuntimeExports.jsxs("span", { children: [
              yearDraft.periods.length,
              " period",
              yearDraft.periods.length === 1 ? "" : "s"
            ] })
          ] }),
          /* @__PURE__ */ jsxRuntimeExports.jsxs(HorizontalScrollArea, { className: "school-period-list", label: "Scroll academic periods horizontally", children: [
            yearDraft.periods.map((period, index) => /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "school-period-row", children: [
              /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "school-period-name", children: [
                /* @__PURE__ */ jsxRuntimeExports.jsx("strong", { children: period.name || `Period ${index + 1}` }),
                /* @__PURE__ */ jsxRuntimeExports.jsx("small", { children: period.isCurrent ? "Current period" : `${yearDraft.periodType === "SEMESTERS" ? "Semester" : "Term"} ${index + 1}` })
              ] }),
              /* @__PURE__ */ jsxRuntimeExports.jsx(SchoolField, { label: "Period Name", required: true, value: period.name, onChange: (value) => updatePeriod(index, "name", value) }),
              /* @__PURE__ */ jsxRuntimeExports.jsx(SchoolField, { label: "Start Date", required: true, type: "date", value: period.startDate, onChange: (value) => updatePeriod(index, "startDate", value) }),
              /* @__PURE__ */ jsxRuntimeExports.jsx(SchoolField, { label: "End Date", required: true, type: "date", value: period.endDate, onChange: (value) => updatePeriod(index, "endDate", value) }),
              /* @__PURE__ */ jsxRuntimeExports.jsxs("label", { className: "school-current-period", children: [
                /* @__PURE__ */ jsxRuntimeExports.jsx("input", { type: "radio", name: "currentAcademicPeriod", checked: period.isCurrent, disabled: !yearDraft.isActive, onChange: () => setYearDraft((current) => ({ ...current, periods: current.periods.map((item, periodIndex) => ({ ...item, isCurrent: periodIndex === index })) })) }),
                " Current"
              ] }),
              /* @__PURE__ */ jsxRuntimeExports.jsx("button", { className: "school-icon-button", type: "button", "aria-label": `Remove ${period.name || "period"}`, onClick: () => removePeriod(index), children: /* @__PURE__ */ jsxRuntimeExports.jsx(X, { size: 16 }) })
            ] }, `${period.id || "new"}-${index}`)),
            !yearDraft.periods.length && /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "school-period-empty", children: [
              /* @__PURE__ */ jsxRuntimeExports.jsx(CalendarDays, { size: 24 }),
              /* @__PURE__ */ jsxRuntimeExports.jsx("span", { children: "Add the periods your school uses. Term or semester count is configurable." })
            ] })
          ] }),
          /* @__PURE__ */ jsxRuntimeExports.jsxs("button", { className: "school-outline-button school-add-period", type: "button", onClick: addPeriod, children: [
            /* @__PURE__ */ jsxRuntimeExports.jsx(Plus, { size: 15 }),
            " Add Period"
          ] }),
          /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "school-period-hint", children: [
            /* @__PURE__ */ jsxRuntimeExports.jsx(Info, { size: 17 }),
            /* @__PURE__ */ jsxRuntimeExports.jsx("span", { children: "Periods must fit inside the academic year and cannot overlap. Activate the year and mark one current period before continuing." })
          ] })
        ] })
      ] }) }) : /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: `school-setup-grid ${activeStep > 2 ? "school-setup-later" : ""}`, children: [
        /* @__PURE__ */ jsxRuntimeExports.jsx("section", { className: "school-setup-card school-profile-card", children: activeStep === 1 ? /* @__PURE__ */ jsxRuntimeExports.jsxs(jsxRuntimeExports.Fragment, { children: [
          /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "school-card-heading", children: [
            /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "school-card-icon", children: /* @__PURE__ */ jsxRuntimeExports.jsx(Settings, { size: 23 }) }),
            /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { children: [
              /* @__PURE__ */ jsxRuntimeExports.jsx("h2", { children: "School Profile" }),
              /* @__PURE__ */ jsxRuntimeExports.jsx("p", { children: "Enter the basic information about your school." })
            ] })
          ] }),
          /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "school-profile-form", children: [
            /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "school-profile-fields", children: [
              /* @__PURE__ */ jsxRuntimeExports.jsx(SchoolField, { label: "School Name", required: true, value: draft.schoolName, error: errors.schoolName, onChange: (value) => update("schoolName", value) }),
              /* @__PURE__ */ jsxRuntimeExports.jsx(SchoolSelect, { label: "School Type", required: true, value: draft.schoolType, error: errors.schoolType, options: schoolTypes.map(([value, label2]) => [value, label2]), onChange: (value) => update("schoolType", value) }),
              /* @__PURE__ */ jsxRuntimeExports.jsxs("fieldset", { className: errors.schoolLevels ? "school-levels invalid" : "school-levels", children: [
                /* @__PURE__ */ jsxRuntimeExports.jsxs("legend", { children: [
                  "School Level(s) ",
                  /* @__PURE__ */ jsxRuntimeExports.jsx("em", { children: "*" })
                ] }),
                /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "school-level-options", children: schoolLevels.map(([value, label2]) => /* @__PURE__ */ jsxRuntimeExports.jsxs("label", { children: [
                  /* @__PURE__ */ jsxRuntimeExports.jsx("input", { type: "checkbox", checked: draft.schoolLevels.includes(value), onChange: () => toggleLevel(value) }),
                  " ",
                  /* @__PURE__ */ jsxRuntimeExports.jsx("span", { children: label2 })
                ] }, value)) }),
                errors.schoolLevels && /* @__PURE__ */ jsxRuntimeExports.jsx("small", { className: "school-field-error", children: errors.schoolLevels })
              ] }),
              /* @__PURE__ */ jsxRuntimeExports.jsx(SchoolField, { label: "Registration Number", value: draft.registrationNumber, onChange: (value) => update("registrationNumber", value) }),
              /* @__PURE__ */ jsxRuntimeExports.jsx(SchoolField, { label: "Motto", value: draft.motto, onChange: (value) => update("motto", value) })
            ] }),
            /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "school-logo-field", children: [
              /* @__PURE__ */ jsxRuntimeExports.jsx("label", { children: "School Logo" }),
              /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "school-logo-preview", children: draft.logoRef ? /* @__PURE__ */ jsxRuntimeExports.jsx("img", { src: draft.logoRef, alt: "Selected school logo" }) : /* @__PURE__ */ jsxRuntimeExports.jsx(ImagePlus, { size: 48 }) }),
              /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "school-logo-actions", children: [
                /* @__PURE__ */ jsxRuntimeExports.jsx("button", { className: "school-outline-button", type: "button", onClick: () => void pickLogo(), disabled: logoBusy, children: logoBusy ? "Selecting…" : "Change Logo" }),
                draft.logoRef && /* @__PURE__ */ jsxRuntimeExports.jsxs("button", { className: "school-danger-button", type: "button", onClick: () => update("logoRef", ""), children: [
                  /* @__PURE__ */ jsxRuntimeExports.jsx(X, { size: 14 }),
                  " Remove"
                ] })
              ] }),
              /* @__PURE__ */ jsxRuntimeExports.jsx("small", { children: "PNG, JPEG or WebP (max 2 MB)" })
            ] }),
            /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "school-location-fields", children: [
              /* @__PURE__ */ jsxRuntimeExports.jsx(SchoolSelect, { label: "Country", required: true, value: draft.country, error: errors.country, options: schoolCountries.map((country) => [country, country]), onChange: chooseCountry }),
              /* @__PURE__ */ jsxRuntimeExports.jsx(SchoolSelect, { label: "Region", required: true, value: draft.region, error: errors.region, options: regions.map((region) => [region, region]), onChange: chooseRegion, disabled: !regions.length }),
              /* @__PURE__ */ jsxRuntimeExports.jsx(SchoolSelect, { label: "District", value: draft.district, error: errors.district, options: districts.map((district) => [district, district]), onChange: (value) => update("district", value), disabled: !districts.length }),
              /* @__PURE__ */ jsxRuntimeExports.jsx(SchoolField, { label: "School Address", required: true, value: draft.address, error: errors.address, onChange: (value) => update("address", value), textarea: true }),
              /* @__PURE__ */ jsxRuntimeExports.jsx(SchoolField, { label: "Telephone", value: draft.telephone, error: errors.telephone, onChange: (value) => update("telephone", value) }),
              /* @__PURE__ */ jsxRuntimeExports.jsx(SchoolField, { label: "Email", value: draft.email, error: errors.email, onChange: (value) => update("email", value), type: "email" })
            ] })
          ] })
        ] }) : /* @__PURE__ */ jsxRuntimeExports.jsx(SchoolConfigurationStep, { step: activeStep, session, ownerRequired, onOwnerCreated, onSaved: () => void refreshProgress(), onEdit: setActiveStep, onComplete: () => onComplete?.() }, activeStep) }),
        /* @__PURE__ */ jsxRuntimeExports.jsxs("aside", { className: "school-setup-card school-progress-card", children: [
          /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "school-card-heading", children: [
            /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "school-card-icon", children: /* @__PURE__ */ jsxRuntimeExports.jsx(Settings, { size: 21 }) }),
            /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { children: [
              /* @__PURE__ */ jsxRuntimeExports.jsx("h2", { children: "Setup Progress" }),
              /* @__PURE__ */ jsxRuntimeExports.jsxs("p", { children: [
                completedCount,
                " of 6 completed"
              ] })
            ] })
          ] }),
          /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "school-progress-bar", children: /* @__PURE__ */ jsxRuntimeExports.jsx("span", { style: { width: `${Math.round(completedCount / 6 * 100)}%` } }) }),
          /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "school-progress-list", children: schoolSetupSteps.map(([key, label2, description], index) => {
            const item = progress.find((entry) => entry.key === key);
            const completed = item?.status === "COMPLETED";
            const enabled = index === 0 || progress.slice(0, index).every((entry) => entry.status === "COMPLETED");
            return /* @__PURE__ */ jsxRuntimeExports.jsxs("button", { type: "button", className: completed ? "completed" : activeStep === index + 1 ? "current" : "", onClick: () => enabled && setActiveStep(index + 1), disabled: !enabled, children: [
              /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: "school-progress-dot", children: completed ? /* @__PURE__ */ jsxRuntimeExports.jsx(Check, { size: 13 }) : "" }),
              /* @__PURE__ */ jsxRuntimeExports.jsxs("span", { children: [
                /* @__PURE__ */ jsxRuntimeExports.jsx("strong", { children: label2 }),
                /* @__PURE__ */ jsxRuntimeExports.jsx("small", { children: description })
              ] })
            ] }, key);
          }) }),
          /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "school-info-note", children: [
            /* @__PURE__ */ jsxRuntimeExports.jsx(Info, { size: 19 }),
            /* @__PURE__ */ jsxRuntimeExports.jsx("span", { children: "You can update these settings later from School Settings." })
          ] })
        ] })
      ] }),
      /* @__PURE__ */ jsxRuntimeExports.jsxs("footer", { className: "school-setup-actions", children: [
        /* @__PURE__ */ jsxRuntimeExports.jsxs("button", { className: "school-outline-button", type: "button", onClick: onCancel ?? reset, children: [
          /* @__PURE__ */ jsxRuntimeExports.jsx(X, { size: 16 }),
          " Cancel"
        ] }),
        /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { children: [
          activeStep > 1 && /* @__PURE__ */ jsxRuntimeExports.jsx("button", { className: "school-outline-button", type: "button", onClick: () => {
            setActiveStep(activeStep - 1);
            setError("");
          }, children: "← Previous" }),
          activeStep < 6 && /* @__PURE__ */ jsxRuntimeExports.jsx("button", { className: "school-primary-button", type: "button", disabled: saving || activeStep === 2 && loadingYears, onClick: () => void nextStep(), children: saving ? "Saving…" : activeStep === 1 ? /* @__PURE__ */ jsxRuntimeExports.jsxs(jsxRuntimeExports.Fragment, { children: [
            "Save & Continue ",
            /* @__PURE__ */ jsxRuntimeExports.jsx(Save, { size: 16 })
          ] }) : activeStep === 2 ? /* @__PURE__ */ jsxRuntimeExports.jsxs(jsxRuntimeExports.Fragment, { children: [
            "Next: Classes & Streams ",
            /* @__PURE__ */ jsxRuntimeExports.jsx("span", { children: "→" })
          ] }) : /* @__PURE__ */ jsxRuntimeExports.jsxs(jsxRuntimeExports.Fragment, { children: [
            "Next ",
            /* @__PURE__ */ jsxRuntimeExports.jsx("span", { children: "→" })
          ] }) })
        ] }),
        message && /* @__PURE__ */ jsxRuntimeExports.jsx("small", { className: "school-save-status", role: "status", children: message }),
        error && /* @__PURE__ */ jsxRuntimeExports.jsx("small", { className: "school-save-error", role: "alert", children: error })
      ] })
    ] })
  ] });
}
function formatDate(value) {
  if (!value) return "—";
  return new Intl.DateTimeFormat(void 0, { dateStyle: "medium", timeZone: "UTC" }).format(/* @__PURE__ */ new Date(`${value}T00:00:00Z`));
}
function yearToDraft(year) {
  return { name: year.name, startDate: year.startDate, endDate: year.endDate, periodType: year.periodType, isActive: year.isActive, periods: year.periods.filter((period) => period.active !== false).map((period) => ({ id: period.id, name: period.name, startDate: period.startDate, endDate: period.endDate, isCurrent: period.isCurrent })) };
}
function profileToDraft(profile) {
  return { schoolName: profile.schoolName, schoolType: profile.schoolType, schoolLevels: profile.schoolLevels, registrationNumber: profile.registrationNumber, motto: profile.motto, country: profile.country, region: profile.region, district: profile.district, address: profile.address, telephone: profile.telephone, email: profile.email, logoRef: profile.logoRef };
}
function HorizontalScrollArea({ className, label: label2, children }) {
  const viewport = reactExports.useRef(null);
  const [scroll, setScroll] = reactExports.useState({ max: 0, position: 0 });
  reactExports.useEffect(() => {
    const element = viewport.current;
    if (!element) return;
    const update = () => {
      const max = Math.max(0, element.scrollWidth - element.clientWidth);
      const position = Math.min(max, element.scrollLeft);
      setScroll((current) => current.max === max && current.position === position ? current : { max, position });
    };
    update();
    element.addEventListener("scroll", update, { passive: true });
    const observer = new ResizeObserver(update);
    observer.observe(element);
    Array.from(element.children).forEach((child) => observer.observe(child));
    const mutation = new MutationObserver(update);
    mutation.observe(element, { childList: true, subtree: true });
    return () => {
      element.removeEventListener("scroll", update);
      observer.disconnect();
      mutation.disconnect();
    };
  }, []);
  return /* @__PURE__ */ jsxRuntimeExports.jsxs(jsxRuntimeExports.Fragment, { children: [
    /* @__PURE__ */ jsxRuntimeExports.jsx("div", { ref: viewport, className, children }),
    scroll.max > 0 && /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "school-horizontal-scroll-control", children: [
      /* @__PURE__ */ jsxRuntimeExports.jsx("span", { children: "Scroll to view all columns" }),
      /* @__PURE__ */ jsxRuntimeExports.jsx("input", { "aria-label": label2, type: "range", min: 0, max: scroll.max, step: 1, value: scroll.position, onChange: (event) => {
        if (viewport.current) viewport.current.scrollLeft = Number(event.target.value);
      } }),
      /* @__PURE__ */ jsxRuntimeExports.jsxs("small", { children: [
        Math.round(scroll.position / scroll.max * 100),
        "%"
      ] })
    ] })
  ] });
}
function SchoolField({ label: label2, value, onChange, required, error, textarea = false, type = "text" }) {
  return /* @__PURE__ */ jsxRuntimeExports.jsxs("label", { className: error ? "school-field invalid" : "school-field", children: [
    label2,
    required && /* @__PURE__ */ jsxRuntimeExports.jsx("em", { children: " *" }),
    textarea ? /* @__PURE__ */ jsxRuntimeExports.jsx("textarea", { value, onChange: (event) => onChange(event.target.value), "aria-invalid": Boolean(error) }) : /* @__PURE__ */ jsxRuntimeExports.jsx("input", { type, value, onChange: (event) => onChange(event.target.value), "aria-invalid": Boolean(error) }),
    error && /* @__PURE__ */ jsxRuntimeExports.jsx("small", { className: "school-field-error", children: error })
  ] });
}
function SchoolSelect({ label: label2, value, options, onChange, required, error, disabled = false }) {
  return /* @__PURE__ */ jsxRuntimeExports.jsxs("label", { className: error ? "school-field invalid" : "school-field", children: [
    label2,
    required && /* @__PURE__ */ jsxRuntimeExports.jsx("em", { children: " *" }),
    /* @__PURE__ */ jsxRuntimeExports.jsxs("select", { value, onChange: (event) => onChange(event.target.value), disabled, "aria-invalid": Boolean(error), children: [
      /* @__PURE__ */ jsxRuntimeExports.jsxs("option", { value: "", children: [
        "Select ",
        label2.toLowerCase()
      ] }),
      options.map(([option, text]) => /* @__PURE__ */ jsxRuntimeExports.jsx("option", { value: option, children: text }, option))
    ] }),
    error && /* @__PURE__ */ jsxRuntimeExports.jsx("small", { className: "school-field-error", children: error })
  ] });
}
const configs = {
  Students: { resource: "students", fields: [{ key: "studentNumber", label: "Student Number" }, { key: "firstName", label: "First Name" }, { key: "lastName", label: "Last Name" }, { key: "className", label: "Class" }, { key: "gender", label: "Gender", options: ["Female", "Male", "Other"] }, { key: "dateOfBirth", label: "Date of Birth", type: "date" }, { key: "guardianName", label: "Guardian Name" }, { key: "guardianPhone", label: "Guardian Phone" }, { key: "admissionDate", label: "Admission Date", type: "date" }] },
  Admissions: { resource: "admissions", fields: [{ key: "applicantName", label: "Applicant Name" }, { key: "level", label: "Educational Level", options: ["CRECHE", "NURSERY", "KINDERGARTEN", "PRIMARY", "JUNIOR_HIGH", "SENIOR_HIGH"] }, { key: "requestedClass", label: "Requested Class" }, { key: "guardianName", label: "Guardian Name" }, { key: "guardianPhone", label: "Guardian Phone" }, { key: "applicationDate", label: "Application Date", type: "date" }, { key: "status", label: "Status", options: ["PENDING", "ACCEPTED", "REJECTED"] }] },
  "Teachers & Staff": { resource: "teachers", fields: [{ key: "staffNumber", label: "Staff Number" }, { key: "fullName", label: "Full Name" }, { key: "role", label: "Role" }, { key: "subject", label: "Subject" }, { key: "phone", label: "Telephone" }, { key: "email", label: "Email", type: "email" }] },
  "School Fees": { resource: "fees", fields: [{ key: "studentNumber", label: "Student Number" }, { key: "feeName", label: "Fee Name" }, { key: "amount", label: "Amount", type: "number" }, { key: "paidAmount", label: "Amount Paid", type: "number" }, { key: "dueDate", label: "Due Date", type: "date" }, { key: "paymentDate", label: "Payment Date", type: "date" }, { key: "paymentMethod", label: "Payment Method" }, { key: "receiptNumber", label: "Receipt Number" }] },
  Attendance: { resource: "attendance", fields: [{ key: "date", label: "Date", type: "date" }, { key: "studentNumber", label: "Student Number" }, { key: "className", label: "Class" }, { key: "status", label: "Status", options: ["PRESENT", "ABSENT", "LATE", "EXCUSED"] }, { key: "notes", label: "Notes" }] },
  Examinations: { resource: "examinations", fields: [{ key: "title", label: "Examination Name" }, { key: "className", label: "Class" }, { key: "subject", label: "Subject" }, { key: "date", label: "Date", type: "date" }, { key: "academicYear", label: "Academic Year" }, { key: "period", label: "Term / Semester" }] },
  Results: { resource: "exam-results", fields: [{ key: "examName", label: "Examination" }, { key: "studentNumber", label: "Student Number" }, { key: "subject", label: "Subject" }, { key: "score", label: "Score (0–100)", type: "number" }, { key: "grade", label: "Grade" }, { key: "remark", label: "Remark" }] },
  Timetable: { resource: "timetable", fields: [{ key: "className", label: "Class" }, { key: "subject", label: "Subject" }, { key: "weekday", label: "Weekday", options: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"] }, { key: "startTime", label: "Start Time", type: "time" }, { key: "endTime", label: "End Time", type: "time" }, { key: "teacher", label: "Teacher" }, { key: "room", label: "Room" }] }
};
const dashboardResources = ["students", "admissions", "teachers", "fees", "attendance", "examinations", "exam-results", "timetable"];
function SchoolResourcePage({ module }) {
  const [records, setRecords] = reactExports.useState([]);
  const [counts, setCounts] = reactExports.useState({});
  const [references, setReferences] = reactExports.useState({});
  const [loadingReferences, setLoadingReferences] = reactExports.useState(true);
  const [tab, setTab] = reactExports.useState("exams");
  const [draft, setDraft] = reactExports.useState({});
  const [editing, setEditing] = reactExports.useState(null);
  const [busy, setBusy] = reactExports.useState(false);
  const [message, setMessage] = reactExports.useState("");
  const [error, setError] = reactExports.useState("");
  const selectedModule = module === "Examinations" && tab === "results" ? "Results" : module;
  const config = configs[selectedModule];
  const title = selectedModule === "Results" ? "Examination Results" : module;
  const load = async () => {
    setError("");
    if (module === "Dashboard" || module === "Reports") {
      try {
        const pairs = await Promise.all(dashboardResources.map(async (key) => [key, (await schoolRecordsApi.list(key)).length]));
        setCounts(Object.fromEntries(pairs));
        if (module === "Reports") setRecords(await schoolRecordsApi.list("exam-results"));
      } catch (e) {
        setError(e instanceof Error ? e.message : "Unable to load school information.");
      }
      return;
    }
    setLoadingReferences(true);
    try {
      const loaded = await schoolRecordsApi.list(config.resource);
      setRecords(loaded);
      const refs = {};
      const [students, classes, subjects, teachers, exams] = await Promise.all([
        ["School Fees", "Attendance", "Results"].includes(selectedModule) ? schoolRecordsApi.list("students") : Promise.resolve([]),
        ["Students", "Admissions", "Attendance", "Examinations", "Timetable"].includes(selectedModule) ? schoolRecordsApi.list("classes") : Promise.resolve([]),
        ["Examinations", "Timetable"].includes(selectedModule) ? schoolRecordsApi.list("subjects") : Promise.resolve([]),
        selectedModule === "Timetable" ? schoolRecordsApi.list("teachers") : Promise.resolve([]),
        selectedModule === "Results" ? schoolRecordsApi.list("examinations") : Promise.resolve([])
      ]);
      if (["School Fees", "Attendance", "Results"].includes(selectedModule)) refs.studentNumber = students.map((item) => item.recordKey);
      if (["Students", "Admissions", "Attendance", "Examinations", "Timetable"].includes(selectedModule)) refs.className = classes.map((item) => item.recordKey);
      if (["Examinations", "Timetable"].includes(selectedModule)) refs.subject = subjects.map((item) => String(item.data.name ?? item.recordKey));
      if (selectedModule === "Timetable") refs.teacher = teachers.map((item) => String(item.data.fullName ?? item.recordKey));
      if (selectedModule === "Results") refs.examName = exams.map((item) => item.recordKey);
      setReferences(refs);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to load saved records.");
    } finally {
      setLoadingReferences(false);
    }
  };
  reactExports.useEffect(() => {
    void load();
  }, [module, selectedModule]);
  const reset = () => {
    setDraft({});
    setEditing(null);
  };
  const submit = async () => {
    setBusy(true);
    setMessage("");
    setError("");
    try {
      const payload = { data: { ...draft }, recordKey: recordKey(config.resource, draft) };
      const result = editing ? await schoolRecordsApi.update(config.resource, editing.id, payload) : await schoolRecordsApi.create(config.resource, payload);
      setRecords((current) => editing ? current.map((item) => item.id === result.record.id ? result.record : item) : [result.record, ...current]);
      setMessage("Saved to local SQLite and queued for synchronization.");
      reset();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to save this record.");
    } finally {
      setBusy(false);
    }
  };
  const deactivate = async (record) => {
    try {
      await schoolRecordsApi.deactivate(config.resource, record.id);
      setRecords((current) => current.filter((item) => item.id !== record.id));
      setMessage("Record deactivated; historical data is retained.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to deactivate record.");
    }
  };
  if (module === "Dashboard") return /* @__PURE__ */ jsxRuntimeExports.jsxs("section", { className: "school-module-page", children: [
    /* @__PURE__ */ jsxRuntimeExports.jsxs("header", { children: [
      /* @__PURE__ */ jsxRuntimeExports.jsx("h1", { children: "School Dashboard" }),
      /* @__PURE__ */ jsxRuntimeExports.jsx("p", { children: "Current operational overview from locally saved school records." })
    ] }),
    /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "school-metric-grid", children: dashboardResources.map((key) => /* @__PURE__ */ jsxRuntimeExports.jsxs("article", { children: [
      /* @__PURE__ */ jsxRuntimeExports.jsx("strong", { children: counts[key] ?? "—" }),
      /* @__PURE__ */ jsxRuntimeExports.jsx("span", { children: human(key) })
    ] }, key)) }),
    /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "school-module-panel", children: [
      /* @__PURE__ */ jsxRuntimeExports.jsx("h2", { children: "Offline-ready workspace" }),
      /* @__PURE__ */ jsxRuntimeExports.jsx("p", { children: "Changes are saved on this device and remain queued until cloud synchronization is available." }),
      error && /* @__PURE__ */ jsxRuntimeExports.jsx("p", { role: "alert", className: "school-config-error", children: error })
    ] })
  ] });
  if (module === "Reports") return /* @__PURE__ */ jsxRuntimeExports.jsxs("section", { className: "school-module-page", children: [
    /* @__PURE__ */ jsxRuntimeExports.jsxs("header", { children: [
      /* @__PURE__ */ jsxRuntimeExports.jsx("h1", { children: "Reports" }),
      /* @__PURE__ */ jsxRuntimeExports.jsx("p", { children: "Summary counts and recorded examination results." })
    ] }),
    /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "school-metric-grid", children: dashboardResources.map((key) => /* @__PURE__ */ jsxRuntimeExports.jsxs("article", { children: [
      /* @__PURE__ */ jsxRuntimeExports.jsx("strong", { children: counts[key] ?? 0 }),
      /* @__PURE__ */ jsxRuntimeExports.jsx("span", { children: human(key) })
    ] }, key)) }),
    /* @__PURE__ */ jsxRuntimeExports.jsx(RecordsTable, { records, fields: configs.Results.fields }),
    /* @__PURE__ */ jsxRuntimeExports.jsx(Notice, { error, message })
  ] });
  if (loadingReferences) return /* @__PURE__ */ jsxRuntimeExports.jsx("section", { className: "school-module-page", children: /* @__PURE__ */ jsxRuntimeExports.jsx("p", { children: "Loading saved school records…" }) });
  return /* @__PURE__ */ jsxRuntimeExports.jsxs("section", { className: "school-module-page", children: [
    /* @__PURE__ */ jsxRuntimeExports.jsxs("header", { children: [
      /* @__PURE__ */ jsxRuntimeExports.jsx("h1", { children: module }),
      /* @__PURE__ */ jsxRuntimeExports.jsx("p", { children: module === "Examinations" ? "Manage examination schedules and enter student results." : "Create, update and review records stored for this school." })
    ] }),
    module === "Examinations" && /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "school-resource-tabs", children: [
      /* @__PURE__ */ jsxRuntimeExports.jsx("button", { className: tab === "exams" ? "active" : "", onClick: () => {
        setTab("exams");
        reset();
      }, children: "Examinations" }),
      /* @__PURE__ */ jsxRuntimeExports.jsx("button", { className: tab === "results" ? "active" : "", onClick: () => {
        setTab("results");
        reset();
      }, children: "Results" })
    ] }),
    /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "school-module-panel", children: [
      /* @__PURE__ */ jsxRuntimeExports.jsx("h2", { children: editing ? `Edit ${title} record` : `Add ${title} record` }),
      /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "school-resource-form", children: config.fields.map((field) => {
        const options = field.options ?? references[field.key];
        return /* @__PURE__ */ jsxRuntimeExports.jsxs("label", { className: "school-config-field", children: [
          /* @__PURE__ */ jsxRuntimeExports.jsx("span", { children: field.label }),
          options ? /* @__PURE__ */ jsxRuntimeExports.jsxs("select", { value: draft[field.key] ?? "", onChange: (e) => setDraft((v) => ({ ...v, [field.key]: e.target.value })), children: [
            /* @__PURE__ */ jsxRuntimeExports.jsx("option", { value: "", children: "Select…" }),
            options.map((option) => /* @__PURE__ */ jsxRuntimeExports.jsx("option", { children: option }, option))
          ] }) : /* @__PURE__ */ jsxRuntimeExports.jsx("input", { type: field.type ?? "text", value: draft[field.key] ?? "", onChange: (e) => setDraft((v) => ({ ...v, [field.key]: e.target.value })) })
        ] }, field.key);
      }) }),
      /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "school-config-actions", children: [
        /* @__PURE__ */ jsxRuntimeExports.jsxs("button", { className: "school-primary-button", type: "button", disabled: busy, onClick: () => void submit(), children: [
          /* @__PURE__ */ jsxRuntimeExports.jsx(Save, { size: 16 }),
          busy ? "Saving…" : editing ? "Save Changes" : `Add ${title}`
        ] }),
        editing && /* @__PURE__ */ jsxRuntimeExports.jsx("button", { className: "school-outline-button", onClick: reset, children: "Cancel" })
      ] }),
      /* @__PURE__ */ jsxRuntimeExports.jsx(Notice, { error, message })
    ] }),
    /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "school-module-panel", children: [
      /* @__PURE__ */ jsxRuntimeExports.jsxs("h2", { children: [
        "Saved records (",
        records.length,
        ")"
      ] }),
      /* @__PURE__ */ jsxRuntimeExports.jsx(RecordsTable, { records, fields: config.fields, onEdit: (record) => {
        setEditing(record);
        setDraft(Object.fromEntries(config.fields.map((field) => [field.key, String(record.data[field.key] ?? "")])));
      }, onDeactivate: (record) => void deactivate(record) })
    ] })
  ] });
}
function RecordsTable({ records, fields, onEdit, onDeactivate }) {
  return /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "school-resource-table-wrap", children: /* @__PURE__ */ jsxRuntimeExports.jsxs("table", { className: "school-resource-table", children: [
    /* @__PURE__ */ jsxRuntimeExports.jsx("thead", { children: /* @__PURE__ */ jsxRuntimeExports.jsxs("tr", { children: [
      fields.slice(0, 5).map((field) => /* @__PURE__ */ jsxRuntimeExports.jsx("th", { children: field.label }, field.key)),
      onEdit && /* @__PURE__ */ jsxRuntimeExports.jsx("th", { children: "Actions" })
    ] }) }),
    /* @__PURE__ */ jsxRuntimeExports.jsxs("tbody", { children: [
      records.map((record) => /* @__PURE__ */ jsxRuntimeExports.jsxs("tr", { children: [
        fields.slice(0, 5).map((field) => /* @__PURE__ */ jsxRuntimeExports.jsx("td", { children: String(record.data[field.key] ?? "—") }, field.key)),
        onEdit && /* @__PURE__ */ jsxRuntimeExports.jsxs("td", { children: [
          /* @__PURE__ */ jsxRuntimeExports.jsx("button", { "aria-label": "Edit record", onClick: () => onEdit(record), children: /* @__PURE__ */ jsxRuntimeExports.jsx(Pencil, { size: 15 }) }),
          /* @__PURE__ */ jsxRuntimeExports.jsx("button", { "aria-label": "Deactivate record", onClick: () => onDeactivate?.(record), children: /* @__PURE__ */ jsxRuntimeExports.jsx(Trash2, { size: 15 }) })
        ] })
      ] }, record.id)),
      !records.length && /* @__PURE__ */ jsxRuntimeExports.jsx("tr", { children: /* @__PURE__ */ jsxRuntimeExports.jsx("td", { colSpan: fields.length + 1, className: "school-empty-row", children: "No saved records." }) })
    ] })
  ] }) });
}
function Notice({ error, message }) {
  return /* @__PURE__ */ jsxRuntimeExports.jsxs(jsxRuntimeExports.Fragment, { children: [
    error && /* @__PURE__ */ jsxRuntimeExports.jsx("p", { role: "alert", className: "school-config-error", children: error }),
    message && /* @__PURE__ */ jsxRuntimeExports.jsx("p", { role: "status", className: "school-config-success", children: message })
  ] });
}
function human(value) {
  return value.replaceAll("-", " ").replaceAll("_", " ").replace(/\b\w/g, (v) => v.toUpperCase());
}
function recordKey(resource, draft) {
  if (resource === "attendance") return `${draft.date}:${draft.studentNumber}`;
  if (resource === "exam-results") return `${draft.examName}:${draft.subject}:${draft.studentNumber}`;
  if (resource === "fees") return `${draft.studentNumber}:${draft.feeName}:${draft.paymentDate || draft.dueDate}`;
  return { students: draft.studentNumber, teachers: draft.staffNumber, examinations: draft.title, subjects: draft.code, classes: draft.name }[resource] || "";
}
async function readAttachment(file) {
  if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) throw new Error("Choose a PNG, JPEG or WebP screenshot.");
  if (file.size > 5 * 1024 * 1024) throw new Error("The screenshot must be 5 MB or smaller.");
  const data = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
    reader.onerror = () => reject(new Error("The screenshot could not be read."));
    reader.readAsDataURL(file);
  });
  return { name: file.name, type: file.type, size: file.size, data, preview: URL.createObjectURL(file) };
}
const label = (value) => value.replaceAll("_", " ").toLowerCase().replace(/(^|\s)\S/g, (letter) => letter.toUpperCase());
function SchoolFeedbackPage() {
  const [form, setForm] = reactExports.useState({ category: "GENERAL_FEEDBACK", severity: "LOW", module: "School Management", subject: "", description: "" });
  const [reports, setReports] = reactExports.useState([]);
  const [status, setStatus] = reactExports.useState(null);
  const [selected, setSelected] = reactExports.useState(null);
  const [attachment, setAttachment] = reactExports.useState(null);
  const [reply, setReply] = reactExports.useState("");
  const [notice, setNotice] = reactExports.useState("");
  const [error, setError] = reactExports.useState("");
  const [loading, setLoading] = reactExports.useState(true);
  const [saving, setSaving] = reactExports.useState(false);
  const fileInput = reactExports.useRef(null);
  const connectionLabel = reactExports.useMemo(() => {
    if (!status) return "Checking Developer Console…";
    if (!status.configured) return "Developer Console configuration required";
    if (!status.enrolled) return "Waiting for secure device enrollment";
    if (status.pendingCount) return `${status.pendingCount} report event${status.pendingCount === 1 ? "" : "s"} queued`;
    return "Developer Console connected";
  }, [status]);
  const load = async () => {
    setLoading(true);
    setError("");
    const [statusResult, reportsResult] = await Promise.allSettled([schoolFeedbackApi.status(), schoolFeedbackApi.list()]);
    if (statusResult.status === "fulfilled") setStatus(statusResult.value);
    else setError(statusResult.reason instanceof Error ? statusResult.reason.message : "Developer Console status is unavailable.");
    if (reportsResult.status === "fulfilled") {
      setReports(reportsResult.value.reports ?? []);
      if (reportsResult.value.message) setNotice(reportsResult.value.message);
    } else setError(reportsResult.reason instanceof Error ? reportsResult.reason.message : "Feedback history is unavailable.");
    setLoading(false);
  };
  reactExports.useEffect(() => {
    void load();
  }, []);
  reactExports.useEffect(() => () => {
    if (attachment?.preview) URL.revokeObjectURL(attachment.preview);
  }, [attachment?.preview]);
  const chooseAttachment = async (file) => {
    if (!file) return;
    try {
      setAttachment(await readAttachment(file));
      setError("");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The screenshot could not be attached.");
    }
  };
  const submit = async () => {
    setError("");
    setNotice("");
    if (!form.subject.trim() || !form.description.trim()) {
      setError("Enter a subject and description before sending.");
      return;
    }
    setSaving(true);
    try {
      const result = await schoolFeedbackApi.submit({
        ...form,
        attachmentName: attachment?.name,
        attachmentType: attachment?.type,
        attachmentData: attachment?.data
      });
      setNotice(result.message);
      setStatus((current) => current ? { ...current, pendingCount: result.pendingCount, enrolled: result.sent || current.enrolled, state: result.sent ? "CONNECTED" : current.state } : current);
      setForm((current) => ({ ...current, subject: "", description: "" }));
      setAttachment(null);
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The report could not be saved.");
    } finally {
      setSaving(false);
    }
  };
  const sendReply = async () => {
    if (!selected || !reply.trim()) return;
    setSaving(true);
    setError("");
    try {
      const result = await schoolFeedbackApi.reply(selected.id, reply.trim());
      setNotice(result.message);
      setReply("");
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The reply could not be saved.");
    } finally {
      setSaving(false);
    }
  };
  return /* @__PURE__ */ jsxRuntimeExports.jsxs("section", { className: "school-support-page", children: [
    /* @__PURE__ */ jsxRuntimeExports.jsxs("header", { className: "school-support-heading", children: [
      /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { children: [
        /* @__PURE__ */ jsxRuntimeExports.jsx("span", { children: "HELP & DIAGNOSTICS" }),
        /* @__PURE__ */ jsxRuntimeExports.jsx("h1", { children: "Feedback & Support" }),
        /* @__PURE__ */ jsxRuntimeExports.jsx("p", { children: "Send feedback, bug reports and support requests directly to the Yenkasa development team." })
      ] }),
      /* @__PURE__ */ jsxRuntimeExports.jsxs("button", { type: "button", onClick: () => void load(), disabled: loading, children: [
        /* @__PURE__ */ jsxRuntimeExports.jsx(RefreshCw, { size: 16, className: loading ? "school-sync-spin" : "" }),
        " Refresh"
      ] })
    ] }),
    /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: `school-support-connection ${status?.enrolled ? "connected" : "pending"}`, children: [
      status?.enrolled ? /* @__PURE__ */ jsxRuntimeExports.jsx(CircleCheck, { size: 21 }) : /* @__PURE__ */ jsxRuntimeExports.jsx(Clock3, { size: 21 }),
      /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { children: [
        /* @__PURE__ */ jsxRuntimeExports.jsx("strong", { children: connectionLabel }),
        /* @__PURE__ */ jsxRuntimeExports.jsx("small", { children: "Reports are saved to a durable local queue first. A “delivered” message is shown only after the Developer Console accepts the event." })
      ] })
    ] }),
    /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "school-support-grid", children: [
      /* @__PURE__ */ jsxRuntimeExports.jsxs("section", { className: "school-support-card", children: [
        /* @__PURE__ */ jsxRuntimeExports.jsxs("h2", { children: [
          /* @__PURE__ */ jsxRuntimeExports.jsx(MessageSquare, { size: 20 }),
          " Submit a report"
        ] }),
        /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "school-support-fields", children: [
          /* @__PURE__ */ jsxRuntimeExports.jsxs("label", { children: [
            "Report type",
            /* @__PURE__ */ jsxRuntimeExports.jsxs("select", { value: form.category, onChange: (event) => setForm((current) => ({ ...current, category: event.target.value })), children: [
              /* @__PURE__ */ jsxRuntimeExports.jsx("option", { value: "GENERAL_FEEDBACK", children: "General feedback" }),
              /* @__PURE__ */ jsxRuntimeExports.jsx("option", { value: "BUG", children: "Bug report" }),
              /* @__PURE__ */ jsxRuntimeExports.jsx("option", { value: "FEATURE_REQUEST", children: "Feature request" }),
              /* @__PURE__ */ jsxRuntimeExports.jsx("option", { value: "PERFORMANCE", children: "Performance issue" }),
              /* @__PURE__ */ jsxRuntimeExports.jsx("option", { value: "SYSTEM_ERROR", children: "System error" })
            ] })
          ] }),
          /* @__PURE__ */ jsxRuntimeExports.jsxs("label", { children: [
            "Priority",
            /* @__PURE__ */ jsxRuntimeExports.jsxs("select", { value: form.severity, onChange: (event) => setForm((current) => ({ ...current, severity: event.target.value })), children: [
              /* @__PURE__ */ jsxRuntimeExports.jsx("option", { value: "LOW", children: "Low" }),
              /* @__PURE__ */ jsxRuntimeExports.jsx("option", { value: "MEDIUM", children: "Medium" }),
              /* @__PURE__ */ jsxRuntimeExports.jsx("option", { value: "HIGH", children: "High" }),
              /* @__PURE__ */ jsxRuntimeExports.jsx("option", { value: "CRITICAL", children: "Critical" })
            ] })
          ] }),
          /* @__PURE__ */ jsxRuntimeExports.jsxs("label", { children: [
            "Area",
            /* @__PURE__ */ jsxRuntimeExports.jsx("input", { maxLength: 120, value: form.module, onChange: (event) => setForm((current) => ({ ...current, module: event.target.value })), placeholder: "e.g. Academic Year & Terms" })
          ] }),
          /* @__PURE__ */ jsxRuntimeExports.jsxs("label", { children: [
            "Subject",
            /* @__PURE__ */ jsxRuntimeExports.jsx("input", { maxLength: 160, value: form.subject, onChange: (event) => setForm((current) => ({ ...current, subject: event.target.value })), placeholder: "Briefly describe the issue" })
          ] }),
          /* @__PURE__ */ jsxRuntimeExports.jsxs("label", { className: "wide", children: [
            "Description",
            /* @__PURE__ */ jsxRuntimeExports.jsx("textarea", { maxLength: 2e3, value: form.description, onChange: (event) => setForm((current) => ({ ...current, description: event.target.value })), placeholder: "What happened, what did you expect, and how can we reproduce it?" }),
            /* @__PURE__ */ jsxRuntimeExports.jsxs("small", { children: [
              form.description.length,
              "/2,000"
            ] })
          ] })
        ] }),
        /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "school-support-attachment", children: [
          /* @__PURE__ */ jsxRuntimeExports.jsx(Paperclip, { size: 17 }),
          /* @__PURE__ */ jsxRuntimeExports.jsx("span", { children: attachment ? `${attachment.name} · ${Math.ceil(attachment.size / 1024)} KB` : "Optional screenshot: PNG, JPEG or WebP, maximum 5 MB" }),
          /* @__PURE__ */ jsxRuntimeExports.jsx("button", { type: "button", onClick: () => fileInput.current?.click(), children: attachment ? "Replace" : "Browse" }),
          attachment && /* @__PURE__ */ jsxRuntimeExports.jsxs(jsxRuntimeExports.Fragment, { children: [
            /* @__PURE__ */ jsxRuntimeExports.jsx("button", { className: "remove", type: "button", "aria-label": "Remove screenshot", onClick: () => setAttachment(null), children: /* @__PURE__ */ jsxRuntimeExports.jsx(X, { size: 15 }) }),
            /* @__PURE__ */ jsxRuntimeExports.jsx("img", { src: attachment.preview, alt: "Screenshot preview" })
          ] }),
          /* @__PURE__ */ jsxRuntimeExports.jsx("input", { hidden: true, ref: fileInput, type: "file", accept: "image/png,image/jpeg,image/webp", onChange: (event) => void chooseAttachment(event.target.files?.[0]) })
        ] }),
        /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "school-support-privacy", children: [
          /* @__PURE__ */ jsxRuntimeExports.jsx(ShieldCheck, { size: 19 }),
          /* @__PURE__ */ jsxRuntimeExports.jsxs("span", { children: [
            /* @__PURE__ */ jsxRuntimeExports.jsx("strong", { children: "Privacy protected" }),
            "No student records, fees, attendance, examination results, passwords or database credentials are sent. Only this report and sanitized application/device diagnostics are included."
          ] })
        ] }),
        error && /* @__PURE__ */ jsxRuntimeExports.jsxs("p", { className: "school-support-error", children: [
          /* @__PURE__ */ jsxRuntimeExports.jsx(TriangleAlert, { size: 15 }),
          " ",
          error
        ] }),
        notice && /* @__PURE__ */ jsxRuntimeExports.jsx("p", { className: "school-support-notice", children: notice }),
        /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "school-support-actions", children: [
          /* @__PURE__ */ jsxRuntimeExports.jsx("button", { type: "button", className: "secondary", disabled: saving, onClick: () => {
            setForm((current) => ({ ...current, subject: "", description: "" }));
            setAttachment(null);
            setError("");
          }, children: "Clear" }),
          /* @__PURE__ */ jsxRuntimeExports.jsxs("button", { type: "button", className: "primary", disabled: saving, onClick: () => void submit(), children: [
            /* @__PURE__ */ jsxRuntimeExports.jsx(Send, { size: 16 }),
            " ",
            saving ? "Saving report…" : "Send to Developer Console"
          ] })
        ] })
      ] }),
      /* @__PURE__ */ jsxRuntimeExports.jsxs("section", { className: "school-support-card school-support-history", children: [
        /* @__PURE__ */ jsxRuntimeExports.jsx("h2", { children: "My reports" }),
        /* @__PURE__ */ jsxRuntimeExports.jsx("p", { children: "Reports for this signed-in school owner and this installation." }),
        loading ? /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "school-support-empty", children: "Loading reports…" }) : reports.length === 0 ? /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "school-support-empty", children: "No reports have been delivered from this workspace yet." }) : /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "school-support-report-list", children: reports.map((report) => /* @__PURE__ */ jsxRuntimeExports.jsxs("button", { type: "button", onClick: () => setSelected(report), children: [
          /* @__PURE__ */ jsxRuntimeExports.jsxs("span", { children: [
            /* @__PURE__ */ jsxRuntimeExports.jsx("b", { children: report.title }),
            /* @__PURE__ */ jsxRuntimeExports.jsxs("small", { children: [
              report.reference,
              " · ",
              new Date(report.submittedAt).toLocaleString()
            ] })
          ] }),
          /* @__PURE__ */ jsxRuntimeExports.jsx("em", { children: label(report.status) })
        ] }, report.id)) })
      ] })
    ] }),
    selected && /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "school-support-dialog", children: /* @__PURE__ */ jsxRuntimeExports.jsxs("section", { children: [
      /* @__PURE__ */ jsxRuntimeExports.jsxs("header", { children: [
        /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { children: [
          /* @__PURE__ */ jsxRuntimeExports.jsx("small", { children: selected.reference }),
          /* @__PURE__ */ jsxRuntimeExports.jsx("h2", { children: selected.title }),
          /* @__PURE__ */ jsxRuntimeExports.jsxs("span", { children: [
            label(selected.category),
            " · ",
            label(selected.status)
          ] })
        ] }),
        /* @__PURE__ */ jsxRuntimeExports.jsx("button", { type: "button", "aria-label": "Close report", onClick: () => setSelected(null), children: /* @__PURE__ */ jsxRuntimeExports.jsx(X, {}) })
      ] }),
      /* @__PURE__ */ jsxRuntimeExports.jsx("p", { children: selected.description }),
      /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "school-support-messages", children: selected.messages.length ? selected.messages.map((message) => /* @__PURE__ */ jsxRuntimeExports.jsxs("article", { className: message.author_type === "DEVELOPER" ? "developer" : "", children: [
        /* @__PURE__ */ jsxRuntimeExports.jsx("strong", { children: message.author_name || (message.author_type === "DEVELOPER" ? "Yenkasa development team" : "You") }),
        /* @__PURE__ */ jsxRuntimeExports.jsx("p", { children: message.message }),
        /* @__PURE__ */ jsxRuntimeExports.jsx("small", { children: new Date(message.created_at).toLocaleString() })
      ] }, message.id)) : /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "school-support-empty", children: "The development team has not replied yet." }) }),
      selected.status !== "CLOSED" && /* @__PURE__ */ jsxRuntimeExports.jsxs("footer", { children: [
        /* @__PURE__ */ jsxRuntimeExports.jsx("textarea", { maxLength: 2e3, value: reply, onChange: (event) => setReply(event.target.value), placeholder: "Add information or reply…" }),
        /* @__PURE__ */ jsxRuntimeExports.jsxs("button", { type: "button", disabled: saving || !reply.trim(), onClick: () => void sendReply(), children: [
          /* @__PURE__ */ jsxRuntimeExports.jsx(Send, { size: 15 }),
          " Send reply"
        ] })
      ] })
    ] }) })
  ] });
}
const schoolNavigation = [
  { label: "Dashboard", icon: LayoutDashboard },
  { label: "Students", icon: Users },
  { label: "Admissions", icon: UserRound },
  { label: "Teachers & Staff", icon: GraduationCap },
  { label: "School Fees", icon: CreditCard },
  { label: "Attendance", icon: ClipboardCheck },
  { label: "Examinations", icon: BookOpenCheck },
  { label: "Timetable", icon: CalendarDays },
  { label: "Reports", icon: ChartNoAxesColumn }
];
const adminNavigation = [
  { label: "School Setup", icon: Settings },
  { label: "User Management", icon: Shield },
  { label: "Settings", icon: Settings },
  { label: "Feedback & Support", icon: MessageSquare }
];
function SchoolManagementApp({
  ownerSession,
  onAuthenticated,
  onLogout
}) {
  const [active, setActive] = reactExports.useState("School Setup");
  const [owner, setOwner] = reactExports.useState(ownerSession);
  const [ownerRequired, setOwnerRequired] = reactExports.useState(false);
  const [networkOnline, setNetworkOnline] = reactExports.useState(navigator.onLine);
  const [syncStatus, setSyncStatus] = reactExports.useState(null);
  const [syncBusy, setSyncBusy] = reactExports.useState(false);
  const [syncMessage, setSyncMessage] = reactExports.useState("");
  const [setupComplete, setSetupComplete] = reactExports.useState(false);
  const [setupNotice, setSetupNotice] = reactExports.useState("");
  const [sidebarOpen, setSidebarOpen] = reactExports.useState(false);
  reactExports.useEffect(() => {
    setOwner(ownerSession);
  }, [ownerSession]);
  reactExports.useEffect(() => {
    const update = () => setNetworkOnline(navigator.onLine);
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    const loadAccess = async () => {
      try {
        const account = await ownerApi.status();
        setOwnerRequired(account.passwordSet);
        let setup;
        try {
          setup = await schoolSetupApi.get();
        } catch (error) {
          if (account.passwordSet) {
            sessionStorage.removeItem("yenkasa-owner-session");
            sessionStorage.removeItem("yenkasa-owner-session-data");
            setOwner(null);
            setActive("School Login");
            return;
          }
          throw error;
        }
        const completed = setup.profile?.setupStatus === "COMPLETED";
        setSetupComplete(completed);
        if (account.passwordSet && !ownerSession) {
          setActive("School Login");
          return;
        }
        setActive(completed ? "Dashboard" : "School Setup");
      } catch {
      }
    };
    void loadAccess();
    void schoolSyncApi.status().then(setSyncStatus).catch(() => setSyncStatus(null));
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, [ownerSession]);
  reactExports.useEffect(() => {
    if (!owner) return void 0;
    let reporting = false;
    const report = (message, component) => {
      const clean = message.trim().slice(0, 1e3);
      if (!clean || reporting || clean.includes("ResizeObserver loop")) return;
      reporting = true;
      void schoolFeedbackApi.reportDiagnostic({ title: "School Management application error", message: clean, severity: "HIGH", component }).catch(() => void 0).finally(() => {
        reporting = false;
      });
    };
    const onError = (event) => report(event.message || "Unexpected School Management renderer error", "School Management renderer");
    const onUnhandledRejection = (event) => {
      const reason = event.reason;
      report(reason instanceof Error ? `${reason.name}: ${reason.message}` : "Unhandled School Management operation failure", "School Management async operation");
    };
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onUnhandledRejection);
    return () => {
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onUnhandledRejection);
    };
  }, [owner]);
  const signOut = () => {
    onLogout();
    setOwner(null);
    setActive("School Login");
  };
  const syncNow = async () => {
    setSyncBusy(true);
    setSyncMessage("");
    try {
      const result = await schoolSyncApi.run();
      setSyncStatus(result);
      setSyncMessage(result.message ?? result.syncState);
    } catch (reason) {
      setSyncMessage(reason instanceof Error ? reason.message : "Sync could not run.");
    } finally {
      setSyncBusy(false);
    }
  };
  const navigate = (label2) => {
    if (!setupComplete && ["Dashboard", "Students", "Admissions", "Teachers & Staff", "School Fees", "Attendance", "Examinations", "Timetable", "Reports"].includes(label2)) {
      setActive("School Setup");
      setSetupNotice("Complete School Setup before opening operational pages.");
      setSidebarOpen(false);
      return;
    }
    setSetupNotice("");
    if (label2 !== "School Setup" && label2 !== "Settings" && !owner) setActive("School Login");
    else setActive(label2);
    setSidebarOpen(false);
  };
  return /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "school-app-shell", children: [
    /* @__PURE__ */ jsxRuntimeExports.jsxs("aside", { className: `school-app-sidebar ${sidebarOpen ? "open" : ""}`, children: [
      /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "school-app-brand", children: [
        /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "school-app-brand-icon", children: /* @__PURE__ */ jsxRuntimeExports.jsx(GraduationCap, { size: 36 }) }),
        /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { children: [
          /* @__PURE__ */ jsxRuntimeExports.jsxs("strong", { children: [
            "Yenkasa",
            /* @__PURE__ */ jsxRuntimeExports.jsx("br", {}),
            "BusinessSuite"
          ] }),
          /* @__PURE__ */ jsxRuntimeExports.jsx("small", { children: "School Management" })
        ] })
      ] }),
      /* @__PURE__ */ jsxRuntimeExports.jsxs("nav", { "aria-label": "School Management navigation", children: [
        schoolNavigation.map(({ label: label2, icon: Icon }) => /* @__PURE__ */ jsxRuntimeExports.jsxs("button", { type: "button", className: active === label2 ? "active" : "", onClick: () => navigate(label2), children: [
          /* @__PURE__ */ jsxRuntimeExports.jsx(Icon, { size: 20 }),
          /* @__PURE__ */ jsxRuntimeExports.jsx("span", { children: label2 })
        ] }, label2)),
        /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "school-app-nav-divider" }),
        /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "school-app-nav-caption", children: "ADMINISTRATION" }),
        adminNavigation.map(({ label: label2, icon: Icon }) => /* @__PURE__ */ jsxRuntimeExports.jsxs("button", { type: "button", className: active === label2 ? "active" : "", onClick: () => navigate(label2), children: [
          /* @__PURE__ */ jsxRuntimeExports.jsx(Icon, { size: 20 }),
          /* @__PURE__ */ jsxRuntimeExports.jsx("span", { children: label2 })
        ] }, label2))
      ] }),
      /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "school-app-sidebar-status", children: [
        /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: networkOnline ? "status-dot online" : "status-dot offline" }),
        networkOnline ? "System Online" : "Offline mode",
        /* @__PURE__ */ jsxRuntimeExports.jsx("small", { children: syncStatus?.cloudConfigured ? `${syncStatus.pendingCount} pending · ${syncStatus.syncState}` : `${syncStatus?.pendingCount ?? "…"} queued · cloud sync not configured` })
      ] })
    ] }),
    /* @__PURE__ */ jsxRuntimeExports.jsxs("main", { className: "school-app-main", children: [
      /* @__PURE__ */ jsxRuntimeExports.jsxs("header", { className: "school-app-topbar", children: [
        /* @__PURE__ */ jsxRuntimeExports.jsx("button", { type: "button", className: "school-app-menu", "aria-label": sidebarOpen ? "Close navigation" : "Open navigation", onClick: () => setSidebarOpen((value) => !value), children: sidebarOpen ? /* @__PURE__ */ jsxRuntimeExports.jsx(X, {}) : /* @__PURE__ */ jsxRuntimeExports.jsx(Menu, {}) }),
        /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { children: [
          /* @__PURE__ */ jsxRuntimeExports.jsx("strong", { children: active === "School Login" ? "School Management" : active }),
          /* @__PURE__ */ jsxRuntimeExports.jsx("small", { children: "YenkasaBusinessSuite · School workspace" })
        ] }),
        /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "school-app-top-actions", children: [
          /* @__PURE__ */ jsxRuntimeExports.jsxs("span", { children: [
            networkOnline ? /* @__PURE__ */ jsxRuntimeExports.jsx(Wifi, { size: 16 }) : /* @__PURE__ */ jsxRuntimeExports.jsx(WifiOff, { size: 16 }),
            networkOnline ? "Online" : "Offline"
          ] }),
          owner && /* @__PURE__ */ jsxRuntimeExports.jsxs("button", { type: "button", disabled: syncBusy || !networkOnline, onClick: () => void syncNow(), title: syncMessage || "Synchronize school records", children: [
            /* @__PURE__ */ jsxRuntimeExports.jsx(RefreshCw, { size: 15, className: syncBusy ? "school-sync-spin" : "" }),
            syncBusy ? "Syncing…" : `Sync${syncStatus?.pendingCount ? ` (${syncStatus.pendingCount})` : ""}`
          ] }),
          owner && /* @__PURE__ */ jsxRuntimeExports.jsxs("button", { type: "button", onClick: signOut, children: [
            /* @__PURE__ */ jsxRuntimeExports.jsx(LogOut, { size: 16 }),
            " Sign out"
          ] })
        ] })
      ] }),
      /* @__PURE__ */ jsxRuntimeExports.jsx("section", { className: "school-app-content", children: active === "School Setup" && (!ownerRequired || owner) ? /* @__PURE__ */ jsxRuntimeExports.jsxs(jsxRuntimeExports.Fragment, { children: [
        /* @__PURE__ */ jsxRuntimeExports.jsx(SchoolSetupPage, { ownerRequired, onOwnerCreated: (session) => {
          setOwner(session);
          setOwnerRequired(true);
          onAuthenticated(session);
        }, onCancel: () => setActive(setupComplete ? "Dashboard" : "School Setup"), onComplete: () => {
          setSetupComplete(true);
          setSetupNotice("");
          setActive("Dashboard");
        } }),
        setupNotice && /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "school-setup-gate-notice", role: "status", children: setupNotice })
      ] }) : active === "School Login" || !owner && active !== "School Setup" ? /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "school-login-wrap", children: /* @__PURE__ */ jsxRuntimeExports.jsx(OwnerLoginPage, { variant: "school", onAuthenticated: (session) => {
        setOwner(session);
        onAuthenticated(session);
        setActive(setupComplete ? "Dashboard" : "School Setup");
      } }) }) : active === "Settings" ? /* @__PURE__ */ jsxRuntimeExports.jsx(CloudDatabaseSetupPage, { onSaved: () => {
        void schoolSyncApi.status().then(setSyncStatus);
        setActive("Settings");
      } }) : active === "Feedback & Support" ? /* @__PURE__ */ jsxRuntimeExports.jsx(SchoolFeedbackPage, {}) : ["Dashboard", "Students", "Admissions", "Teachers & Staff", "School Fees", "Attendance", "Examinations", "Timetable", "Reports"].includes(active) ? /* @__PURE__ */ jsxRuntimeExports.jsx(SchoolResourcePage, { module: active }) : /* @__PURE__ */ jsxRuntimeExports.jsxs("section", { className: "school-module-coming", children: [
        /* @__PURE__ */ jsxRuntimeExports.jsx("div", { children: /* @__PURE__ */ jsxRuntimeExports.jsx(GraduationCap, { size: 30 }) }),
        /* @__PURE__ */ jsxRuntimeExports.jsx("h1", { children: active }),
        /* @__PURE__ */ jsxRuntimeExports.jsx("p", { children: "This administrative area is not included in the School Setup and student examination workflow validation." }),
        /* @__PURE__ */ jsxRuntimeExports.jsx("span", { children: "Not yet implemented" }),
        active !== "School Setup" && /* @__PURE__ */ jsxRuntimeExports.jsx("button", { type: "button", onClick: () => setActive("School Setup"), children: "Open School Setup" })
      ] }) })
    ] }),
    /* @__PURE__ */ jsxRuntimeExports.jsx("button", { type: "button", className: `school-sidebar-backdrop ${sidebarOpen ? "visible" : ""}`, "aria-label": "Close navigation", onClick: () => setSidebarOpen(false) })
  ] });
}
export {
  SchoolManagementApp,
  SchoolSetupPage
};

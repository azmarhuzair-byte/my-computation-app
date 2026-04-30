import React, { useState, useCallback } from "react";

// ─── TAX CONFIG ────────────────────────────────────────────────────────────────
const TAX_CONFIG = {
  "2024/2025": {
    personalRelief: 1200000,
    slabs: [
      { limit: 500000,  rate: 0.06, label: "First Rs. 500,000" },
      { limit: 500000,  rate: 0.12, label: "Next Rs. 500,000" },
      { limit: 500000,  rate: 0.18, label: "Next Rs. 500,000" },
      { limit: 500000,  rate: 0.24, label: "Next Rs. 500,000" },
      { limit: 500000,  rate: 0.30, label: "Next Rs. 500,000" },
      { limit: Infinity, rate: 0.36, label: "Balance" },
    ],
    hasFX: false, dueDate: "30/11/2025",
    months: ["Apr 24","May 24","Jun 24","Jul 24","Aug 24","Sep 24","Oct 24","Nov 24","Dec 24","Jan 25","Feb 25","Mar 25"],
  },
  "2025/2026": {
    personalRelief: 1800000,
    slabs: [
      { limit: 1000000, rate: 0.06, label: "First Rs. 1,000,000" },
      { limit: 500000,  rate: 0.18, label: "Next Rs. 500,000" },
      { limit: 500000,  rate: 0.24, label: "Next Rs. 500,000" },
      { limit: 500000,  rate: 0.30, label: "Next Rs. 500,000" },
      { limit: Infinity, rate: 0.36, label: "Balance" },
    ],
    hasFX: true, dueDate: "30/11/2026",
    months: ["Apr 25","May 25","Jun 25","Jul 25","Aug 25","Sep 25","Oct 25","Nov 25","Dec 25","Jan 26","Feb 26","Mar 26"],
  },
};

// ─── TAX CALCULATORS ───────────────────────────────────────────────────────────
const n = x => Number(x) || 0;
const fmtInt = v => v ? Number(v).toLocaleString("en-LK") : "0";
const fmt2 = v => Number(v || 0).toLocaleString("en-LK", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function calcTaxOnSlabs(income, slabs) {
  if (income <= 0) return 0;
  let rem = income, tax = 0;
  for (const s of slabs) {
    const chunk = Math.min(rem, s.limit === Infinity ? rem : s.limit);
    tax += chunk * s.rate; rem -= chunk;
    if (rem <= 0) break;
  }
  return Math.round(tax);
}

function calcSplitTax(localTaxable, foreignTaxable, slabs) {
  const result = { localTax: 0, foreignTax: 0, rows: [] };
  if (localTaxable <= 0 && foreignTaxable <= 0) return result;
  let localRem = localTaxable, foreignRem = foreignTaxable, foreignDone = false;
  for (const slab of slabs) {
    if (localRem <= 0 && (foreignRem <= 0 || foreignDone)) break;
    const slabSpace = slab.limit === Infinity ? (localRem + foreignRem) : slab.limit;
    let space = slabSpace;
    const lChunk = Math.min(localRem, space);
    result.localTax += lChunk * slab.rate;
    localRem -= lChunk; space -= lChunk;
    let fChunk = 0, fRate = null;
    if (!foreignDone && foreignRem > 0 && space > 0) {
      fChunk = Math.min(foreignRem, space);
      fRate = Math.min(slab.rate, 0.15);
      result.foreignTax += fChunk * fRate;
      foreignRem -= fChunk; foreignDone = true;
    }
    if (lChunk > 0 || fChunk > 0) {
      result.rows.push({ label: slab.label, rate: slab.rate, lChunk, lTax: lChunk * slab.rate, fChunk, fRate, fTax: fChunk * (fRate||0), flat: false });
    }
    if (foreignDone && foreignRem > 0) {
      const flatTax = Math.round(foreignRem * 0.15);
      result.foreignTax += flatTax;
      result.rows.push({ label: "Balance — Foreign Income (Final @ 15%)", rate: null, lChunk: 0, lTax: 0, fChunk: foreignRem, fRate: 0.15, fTax: flatTax, flat: true });
      foreignRem = 0;
    }
  }
  result.localTax = Math.round(result.localTax);
  result.foreignTax = Math.round(result.foreignTax);
  return result;
}

function computeTax(data) {
  const cfg = TAX_CONFIG[data.taxYear];
  const empLKR = n(data.empLKR), empFX = n(data.empFX);
  const bizLKR = n(data.bizLKR), bizFX = n(data.bizFX);
  const invLKR = n(data.invLKR), invFX = n(data.invFX);
  const other  = n(data.otherIncome);
  const cage10 = empLKR + empFX;
  const cage20 = bizLKR + bizFX;
  const cage30 = invLKR + invFX;
  const cage40 = other;
  const cage50 = cage10 + cage20 + cage30 + cage40;
  const cage60 = n(data.rentRelief);
  const cage70 = n(data.solarRelief);
  const cage80 = cfg.personalRelief;
  const cage90 = cage60 + cage70 + cage80;
  const cage100 = n(data.donationCharity) + n(data.housingLoanInt) + n(data.educationExp) + n(data.healthExp) + n(data.lifeInsurance) + n(data.otherQP);
  const cage110 = cage90 + cage100;
  const cage120 = Math.max(0, cage50 - cage110);
  const totalFX = empFX + bizFX + invFX;
  const fxViaBank = cfg.hasFX && data.fxViaBank && totalFX > 0;
  let cage150 = 0, cage155 = 0, splitRows = [];
  if (fxViaBank) {
    const localGross  = empLKR + bizLKR + invLKR + other;
    const reliefLocal = Math.min(cage110, localGross);
    const reliefRem   = Math.max(0, cage110 - reliefLocal);
    const localTax    = Math.max(0, localGross - reliefLocal);
    const foreignTax  = Math.max(0, totalFX - reliefRem);
    const split = calcSplitTax(localTax, foreignTax, cfg.slabs);
    cage150 = split.localTax; cage155 = split.foreignTax; splitRows = split.rows;
  } else {
    cage150 = calcTaxOnSlabs(cage120, cfg.slabs);
    let rem = cage120;
    for (const s of cfg.slabs) {
      if (rem <= 0) break;
      const sp = s.limit === Infinity ? rem : s.limit;
      const chunk = Math.min(rem, sp);
      splitRows.push({ label: s.label, rate: s.rate, lChunk: chunk, lTax: chunk * s.rate, fChunk: 0, fRate: null, fTax: 0, flat: false });
      rem -= chunk;
    }
  }
  const cage130 = n(data.terminalTax);
  const cage140 = n(data.capitalGainTax);
  const cage160 = n(data.whtNotDeducted);
  const cage170 = cage130 + cage140 + cage150 + cage155 + cage160;
  const cage180 = n(data.apit) + n(data.ait) + n(data.wht) + n(data.setPay) + n(data.foreignTaxCredit);
  const cage190 = Math.max(0, cage170 - cage180);
  const cage200 = Math.max(0, cage180 - cage170);
  return { cage10, cage20, cage30, cage40, cage50, cage60, cage70, cage80, cage90, cage100, cage110, cage120, cage130, cage140, cage150, cage155, cage160, cage170, cage180, cage190, cage200, splitRows, fxViaBank, totalFX, cfg };
}

// ─── DESIGN TOKENS ─────────────────────────────────────────────────────────────
const C = {
  green: "#2c4a2e", greenDark: "#1a3a1c", greenLight: "#e8f0e8",
  gold: "#c8a84b", goldLight: "#fff8e8",
  blue: "#1a4a8a", blueLight: "#eef5ff",
  text: "#1a1a1a", muted: "#666", border: "#ddd",
  white: "#fff", offWhite: "#f8f6f0",
};

// ─── SHARED UI PRIMITIVES ──────────────────────────────────────────────────────
const Card = ({ children, style }) => (
  <div style={{ background: C.white, borderRadius: 12, boxShadow: "0 4px 24px rgba(0,0,0,0.10)", padding: 24, ...style }}>{children}</div>
);

const Label = ({ children, sub }) => (
  <div style={{ marginBottom: 6 }}>
    <div style={{ fontSize: 13, fontWeight: 600, color: C.text, fontFamily: "sans-serif" }}>{children}</div>
    {sub && <div style={{ fontSize: 11, color: C.muted, fontFamily: "sans-serif", marginTop: 2 }}>{sub}</div>}
  </div>
);

const Input = ({ value, onChange, placeholder, type = "text", style }) => (
  <input value={value} onChange={e => onChange(e.target.value)} placeholder={placeholder} type={type}
    style={{ width: "100%", padding: "10px 12px", border: `1px solid ${C.border}`, borderRadius: 8, fontSize: 14, fontFamily: type === "number" ? "monospace" : "sans-serif", boxSizing: "border-box", outline: "none", background: C.white, ...style }} />
);

const NumInput = ({ value, onChange, placeholder = "0" }) => (
  <input type="number" min="0" value={value} onChange={e => onChange(e.target.value)} placeholder={placeholder}
    style={{ width: "100%", padding: "10px 12px", border: `1px solid ${C.border}`, borderRadius: 8, fontSize: 14, fontFamily: "monospace", boxSizing: "border-box", textAlign: "right", background: C.goldLight }} />
);

const Btn = ({ children, onClick, variant = "primary", size = "md", style }) => {
  const base = { cursor: "pointer", borderRadius: 8, fontWeight: 700, fontFamily: "sans-serif", border: "none", transition: "opacity .15s" };
  const variants = {
    primary:   { background: C.green,  color: C.gold,  padding: size==="lg" ? "14px 36px" : "10px 24px", fontSize: size==="lg" ? 16 : 14 },
    secondary: { background: C.offWhite, color: C.text, padding: size==="lg" ? "14px 36px" : "10px 24px", fontSize: size==="lg" ? 16 : 14, border: `1px solid ${C.border}` },
    blue:      { background: C.blue,   color: C.white, padding: size==="lg" ? "14px 36px" : "10px 24px", fontSize: size==="lg" ? 16 : 14 },
    ghost:     { background: "transparent", color: C.muted, padding: "8px 16px", fontSize: 13, border: `1px solid ${C.border}` },
  };
  return <button onClick={onClick} style={{ ...base, ...variants[variant], ...style }}>{children}</button>;
};

const RadioGroup = ({ options, value, onChange }) => (
  <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
    {options.map(opt => (
      <label key={opt.value} onClick={() => onChange(opt.value)} style={{
        display: "flex", alignItems: "center", gap: 8, padding: "10px 16px", borderRadius: 8, cursor: "pointer", fontFamily: "sans-serif", fontSize: 13,
        border: `2px solid ${value === opt.value ? C.green : C.border}`,
        background: value === opt.value ? C.greenLight : C.white,
        fontWeight: value === opt.value ? 700 : 400, color: value === opt.value ? C.green : C.text,
      }}>
        <div style={{ width: 16, height: 16, borderRadius: "50%", border: `2px solid ${value === opt.value ? C.green : C.border}`, background: value === opt.value ? C.green : C.white, display: "flex", alignItems: "center", justifyContent: "center" }}>
          {value === opt.value && <div style={{ width: 6, height: 6, borderRadius: "50%", background: C.white }} />}
        </div>
        {opt.label}
      </label>
    ))}
  </div>
);

const CheckBox = ({ checked, onChange, label }) => (
  <label onClick={() => onChange(!checked)} style={{ display: "flex", alignItems: "center", gap: 10, cursor: "pointer", fontFamily: "sans-serif", fontSize: 13, padding: "10px 16px", borderRadius: 8, border: `2px solid ${checked ? C.green : C.border}`, background: checked ? C.greenLight : C.white, color: checked ? C.green : C.text, fontWeight: checked ? 700 : 400 }}>
    <div style={{ width: 18, height: 18, borderRadius: 4, border: `2px solid ${checked ? C.green : C.border}`, background: checked ? C.green : C.white, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
      {checked && <span style={{ color: C.white, fontSize: 12, lineHeight: 1 }}>✓</span>}
    </div>
    {label}
  </label>
);

const AmountRow = ({ label, sub, value, onChange, isFX }) => (
  <div style={{ display: "grid", gridTemplateColumns: "1fr 180px", gap: 12, alignItems: "start", padding: "10px 0", borderBottom: `1px solid ${C.border}` }}>
    <Label sub={sub}><span style={{ color: isFX ? C.blue : C.text }}>{isFX && "🌐 "}{label}</span></Label>
    <NumInput value={value} onChange={onChange} />
  </div>
);

const SectionDivider = ({ title }) => (
  <div style={{ display: "flex", alignItems: "center", gap: 12, margin: "20px 0 12px" }}>
    <div style={{ flex: 1, height: 1, background: C.border }} />
    <span style={{ fontSize: 11, fontWeight: 700, color: C.muted, fontFamily: "sans-serif", letterSpacing: 1, textTransform: "uppercase" }}>{title}</span>
    <div style={{ flex: 1, height: 1, background: C.border }} />
  </div>
);

// ─── PROGRESS BAR ──────────────────────────────────────────────────────────────
const STEPS = [
  { id: 0,  icon: "🏠", label: "Welcome" },
  { id: 1,  icon: "👤", label: "Personal" },
  { id: 2,  icon: "🏳️", label: "Status" },
  { id: 3,  icon: "💼", label: "Employment" },
  { id: 4,  icon: "🏢", label: "Business" },
  { id: 5,  icon: "📈", label: "Investment" },
  { id: 6,  icon: "➕", label: "Other" },
  { id: 7,  icon: "🛡️", label: "Reliefs" },
  { id: 8,  icon: "💳", label: "Tax Credits" },
  { id: 9,  icon: "🏠", label: "Assets" },
  { id: 10, icon: "📊", label: "Review" },
  { id: 11, icon: "📄", label: "Return" },
];

const ProgressBar = ({ current }) => (
  <div style={{ background: C.white, borderBottom: `1px solid ${C.border}`, padding: "12px 16px", overflowX: "auto" }}>
    <div style={{ display: "flex", alignItems: "center", minWidth: 700, maxWidth: 900, margin: "0 auto" }}>
      {STEPS.map((s, i) => (
        <React.Fragment key={s.id}>
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 3, flex: i < STEPS.length - 1 ? "none" : 1 }}>
            <div style={{
              width: 32, height: 32, borderRadius: "50%", display: "flex", alignItems: "center", justifyContent: "center",
              background: s.id < current ? C.green : s.id === current ? C.gold : "#eee",
              fontSize: s.id < current ? 14 : 13,
              color: s.id < current ? C.white : s.id === current ? C.greenDark : C.muted,
              fontWeight: 700, flexShrink: 0,
            }}>
              {s.id < current ? "✓" : s.icon}
            </div>
            <span style={{ fontSize: 9, fontFamily: "sans-serif", color: s.id === current ? C.green : C.muted, fontWeight: s.id === current ? 700 : 400, whiteSpace: "nowrap" }}>{s.label}</span>
          </div>
          {i < STEPS.length - 1 && (
            <div style={{ flex: 1, height: 2, background: s.id < current ? C.green : "#eee", margin: "0 4px", marginBottom: 16 }} />
          )}
        </React.Fragment>
      ))}
    </div>
  </div>
);

// ─── MONTHLY EXPAND ────────────────────────────────────────────────────────────
const MonthlyExpand = ({ months, lkrData, fxData, onLKR, onFX, hasFX, labelLKR, labelFX }) => {
  const [open, setOpen] = useState(false);
  const lkrTotal = lkrData.reduce((s, v) => s + n(v), 0);
  const fxTotal  = fxData.reduce((s, v) => s + n(v), 0);
  return (
    <div style={{ marginTop: 8, border: `1px solid ${C.border}`, borderRadius: 8, overflow: "hidden" }}>
      <div onClick={() => setOpen(!open)} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "10px 14px", background: C.offWhite, cursor: "pointer" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <span style={{ fontSize: 13, fontFamily: "sans-serif", fontWeight: 600, color: C.text }}>📅 Enter month-by-month</span>
          {(lkrTotal > 0 || fxTotal > 0) && (
            <span style={{ fontSize: 11, background: C.green, color: C.white, borderRadius: 10, padding: "2px 8px", fontFamily: "sans-serif" }}>
              ✓ Rs. {fmtInt(lkrTotal + fxTotal)} entered
            </span>
          )}
        </div>
        <span style={{ fontSize: 18, color: C.muted }}>{open ? "▲" : "▼"}</span>
      </div>
      {open && (
        <div style={{ padding: 14, overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", minWidth: hasFX ? 480 : 320, fontSize: 12 }}>
            <thead>
              <tr>
                <th style={{ padding: "6px 8px", textAlign: "left", fontFamily: "sans-serif", fontSize: 11, color: C.muted, borderBottom: `2px solid ${C.border}` }}>Month</th>
                <th style={{ padding: "6px 8px", textAlign: "right", fontFamily: "sans-serif", fontSize: 11, color: C.green, borderBottom: `2px solid ${C.border}` }}>{labelLKR}</th>
                {hasFX && <th style={{ padding: "6px 8px", textAlign: "right", fontFamily: "sans-serif", fontSize: 11, color: C.blue, borderBottom: `2px solid ${C.border}` }}>{labelFX} 🌐</th>}
                <th style={{ padding: "6px 8px", textAlign: "right", fontFamily: "sans-serif", fontSize: 11, color: C.muted, borderBottom: `2px solid ${C.border}` }}>Monthly Total</th>
              </tr>
            </thead>
            <tbody>
              {months.map((m, i) => {
                const mTotal = n(lkrData[i]) + (hasFX ? n(fxData[i]) : 0);
                return (
                  <tr key={i} style={{ background: i % 2 === 0 ? C.offWhite : C.white }}>
                    <td style={{ padding: "5px 8px", fontFamily: "sans-serif", fontSize: 12, fontWeight: 600, color: C.muted }}>{m}</td>
                    <td style={{ padding: "4px 6px" }}>
                      <input type="number" min="0" value={lkrData[i]} onChange={e => onLKR(i, e.target.value)}
                        style={{ width: "100%", padding: "4px 6px", border: `1px solid ${C.border}`, borderRadius: 4, fontFamily: "monospace", fontSize: 12, textAlign: "right", background: C.goldLight }} placeholder="0" />
                    </td>
                    {hasFX && (
                      <td style={{ padding: "4px 6px" }}>
                        <input type="number" min="0" value={fxData[i]} onChange={e => onFX(i, e.target.value)}
                          style={{ width: "100%", padding: "4px 6px", border: `1px solid #c0d4f0`, borderRadius: 4, fontFamily: "monospace", fontSize: 12, textAlign: "right", background: C.blueLight }} placeholder="0" />
                      </td>
                    )}
                    <td style={{ padding: "5px 8px", textAlign: "right", fontFamily: "monospace", fontSize: 12, fontWeight: 600, color: mTotal > 0 ? C.green : C.muted }}>{mTotal > 0 ? fmtInt(mTotal) : "—"}</td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr style={{ background: C.greenDark }}>
                <td style={{ padding: "7px 8px", fontFamily: "sans-serif", fontSize: 12, fontWeight: 700, color: C.gold }}>Annual Total</td>
                <td style={{ padding: "7px 8px", textAlign: "right", fontFamily: "monospace", fontSize: 12, fontWeight: 700, color: C.gold }}>{fmtInt(lkrTotal)}</td>
                {hasFX && <td style={{ padding: "7px 8px", textAlign: "right", fontFamily: "monospace", fontSize: 12, fontWeight: 700, color: "#a8c8ff" }}>{fmtInt(fxTotal)}</td>}
                <td style={{ padding: "7px 8px", textAlign: "right", fontFamily: "monospace", fontSize: 12, fontWeight: 700, color: C.white }}>{fmtInt(lkrTotal + fxTotal)}</td>
              </tr>
            </tfoot>
          </table>
          <div style={{ marginTop: 8, fontSize: 11, color: C.muted, fontFamily: "sans-serif" }}>
            💡 Monthly totals will override the annual total above.
          </div>
        </div>
      )}
    </div>
  );
};

// ─── STEP SHELL ────────────────────────────────────────────────────────────────
const StepShell = ({ title, subtitle, icon, children, onBack, onNext, nextLabel = "Continue →", nextDisabled, step }) => (
  <div style={{ minHeight: "100vh", background: C.offWhite, display: "flex", flexDirection: "column" }}>
    <ProgressBar current={step} />
    <div style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", padding: "32px 16px 80px" }}>
      <div style={{ width: "100%", maxWidth: 640 }}>
        <div style={{ textAlign: "center", marginBottom: 24 }}>
          <div style={{ fontSize: 40, marginBottom: 8 }}>{icon}</div>
          <h2 style={{ margin: 0, fontSize: 24, fontWeight: 800, color: C.greenDark, fontFamily: "sans-serif" }}>{title}</h2>
          {subtitle && <p style={{ margin: "8px 0 0", fontSize: 14, color: C.muted, fontFamily: "sans-serif" }}>{subtitle}</p>}
        </div>
        <Card>{children}</Card>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 20 }}>
          {onBack
            ? <Btn variant="secondary" onClick={onBack}>← Back</Btn>
            : <div />}
          {onNext && (
            <Btn variant="primary" size="lg" onClick={onNext} style={{ opacity: nextDisabled ? 0.5 : 1 }}>
              {nextLabel}
            </Btn>
          )}
        </div>
      </div>
    </div>
  </div>
);

// ─── INCOME SUMMARY PILL ───────────────────────────────────────────────────────
const TaxPill = ({ label, value, color }) => (
  <div style={{ background: color || C.greenLight, borderRadius: 8, padding: "10px 14px", flex: 1, minWidth: 130 }}>
    <div style={{ fontSize: 10, color: C.muted, fontFamily: "sans-serif", marginBottom: 3 }}>{label}</div>
    <div style={{ fontSize: 14, fontWeight: 700, fontFamily: "monospace", color: C.greenDark }}>Rs. {fmtInt(value)}</div>
  </div>
);

// ─── MAIN APP ──────────────────────────────────────────────────────────────────
export default function App() {
  const [step, setStep] = useState(0);

  // ── State ──
  const [taxYear, setTaxYear] = useState("2025/2026");
  const cfg = TAX_CONFIG[taxYear];

  // Step 1 — Personal
  const [tin, setTin]         = useState("");
  const [name, setName]       = useState("");
  const [nic, setNic]         = useState("");
  const [address, setAddress] = useState("");
  const [email, setEmail]     = useState("");
  const [phone, setPhone]     = useState("");
  const [mobile, setMobile]   = useState("");

  // Step 2 — Status
  const [resident, setResident]         = useState("resident");
  const [seniorCitizen, setSeniorCitizen] = useState(false);
  const [fxViaBank, setFxViaBank]       = useState(true);

  // Step 3 — Employment
  const [empLKR, setEmpLKR] = useState("");
  const [empFX,  setEmpFX]  = useState("");
  const [empLKRMonths, setEmpLKRMonths] = useState(Array(12).fill(""));
  const [empFXMonths,  setEmpFXMonths]  = useState(Array(12).fill(""));

  // Step 4 — Business
  const [bizLKR, setBizLKR] = useState("");
  const [bizFX,  setBizFX]  = useState("");
  const [bizLKRMonths, setBizLKRMonths] = useState(Array(12).fill(""));
  const [bizFXMonths,  setBizFXMonths]  = useState(Array(12).fill(""));

  // Step 5 — Investment
  const [invLKR, setInvLKR] = useState("");
  const [invFX,  setInvFX]  = useState("");
  const [invLKRMonths, setInvLKRMonths] = useState(Array(12).fill(""));
  const [invFXMonths,  setInvFXMonths]  = useState(Array(12).fill(""));

  // Step 6 — Other
  const [otherIncome, setOtherIncome] = useState("");
  const [otherMonths, setOtherMonths] = useState(Array(12).fill(""));

  // Step 7 — Reliefs
  const [rentRelief, setRentRelief]       = useState("");
  const [solarRelief, setSolarRelief]     = useState("");
  const [donationCharity, setDonation]    = useState("");
  const [housingLoanInt, setHousing]      = useState("");
  const [educationExp, setEducation]      = useState("");
  const [healthExp, setHealth]            = useState("");
  const [lifeInsurance, setLife]          = useState("");
  const [otherQP, setOtherQP]             = useState("");

  // Step 8 — Tax Credits
  const [apit, setApit]               = useState("");
  const [ait, setAit]                 = useState("");
  const [wht, setWht]                 = useState("");
  const [setPay, setSetPay]           = useState("");
  const [foreignTaxCredit, setFTC]    = useState("");
  const [terminalTax, setTerminal]    = useState("");
  const [capitalGainTax, setCGT]      = useState("");
  const [whtNotDeducted, setWHTND]    = useState("");

  // Step 9 — Assets
  const [immovable, setImmovable] = useState("");
  const [movable, setMovable]     = useState("");
  const [liabilities, setLiab]   = useState("");
  const [exemptIncome, setExempt] = useState("");
  const [fxRemittance, setFXRem]  = useState("");

  // Declaration
  const [declarantName, setDeclName] = useState("");
  const [declDate, setDeclDate]      = useState("");

  // ── Monthly helper fns ──
  const updArr = (setter, i, v) => setter(prev => { const a = [...prev]; a[i] = v; return a; });

  // ── Effective annual income (monthly totals override if entered) ──
  const monthSum = arr => arr.reduce((s, v) => s + n(v), 0);
  const empLKRSum = monthSum(empLKRMonths), empFXSum = monthSum(empFXMonths);
  const bizLKRSum = monthSum(bizLKRMonths), bizFXSum = monthSum(bizFXMonths);
  const invLKRSum = monthSum(invLKRMonths), invFXSum = monthSum(invFXMonths);
  const otherSum  = monthSum(otherMonths);

  const effEmpLKR = empLKRSum > 0 ? empLKRSum : n(empLKR);
  const effEmpFX  = empFXSum  > 0 ? empFXSum  : n(empFX);
  const effBizLKR = bizLKRSum > 0 ? bizLKRSum : n(bizLKR);
  const effBizFX  = bizFXSum  > 0 ? bizFXSum  : n(bizFX);
  const effInvLKR = invLKRSum > 0 ? invLKRSum : n(invLKR);
  const effInvFX  = invFXSum  > 0 ? invFXSum  : n(invFX);
  const effOther  = otherSum  > 0 ? otherSum  : n(otherIncome);

  // ── Tax computation ──
  const taxData = {
    taxYear, empLKR: effEmpLKR, empFX: effEmpFX, bizLKR: effBizLKR, bizFX: effBizFX,
    invLKR: effInvLKR, invFX: effInvFX, otherIncome: effOther, fxViaBank,
    rentRelief, solarRelief, donationCharity, housingLoanInt, educationExp, healthExp, lifeInsurance, otherQP,
    apit, ait, wht, setPay, foreignTaxCredit, terminalTax, capitalGainTax, whtNotDeducted,
  };
  const tax = computeTax(taxData);

  const go = s => setStep(s);

  // ═══════════════════════════════════════════════════════════════════════════
  // STEP 0 — WELCOME
  // ═══════════════════════════════════════════════════════════════════════════
  if (step === 0) {
    return (
      <div style={{ minHeight: "100vh", background: `linear-gradient(160deg, ${C.greenDark} 0%, ${C.green} 60%, #3a6a3c 100%)`, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: 24 }}>
        <div style={{ textAlign: "center", marginBottom: 36 }}>
          <div style={{ fontSize: 56, marginBottom: 12 }}>🦁</div>
          <h1 style={{ color: C.gold, fontSize: 28, fontWeight: 900, fontFamily: "Georgia, serif", margin: 0 }}>Sri Lanka Tax Return</h1>
          <p style={{ color: "#a8d8aa", fontSize: 14, fontFamily: "sans-serif", marginTop: 8, marginBottom: 0 }}>Inland Revenue Department · Personal Income Tax</p>
        </div>

        <div style={{ background: "rgba(255,255,255,0.07)", borderRadius: 16, padding: "28px 32px", maxWidth: 480, width: "100%", backdropFilter: "blur(8px)" }}>
          <p style={{ color: "#c8e8ca", fontSize: 14, fontFamily: "sans-serif", textAlign: "center", marginTop: 0, lineHeight: 1.7 }}>
            This guided journey will walk you through your personal tax return step by step — from income to reliefs, credits, and your final IRD-formatted return.
          </p>

          <div style={{ marginBottom: 20 }}>
            <div style={{ fontSize: 12, color: C.gold, fontFamily: "sans-serif", fontWeight: 700, marginBottom: 10, letterSpacing: 1 }}>SELECT YEAR OF ASSESSMENT</div>
            <div style={{ display: "flex", gap: 10 }}>
              {Object.keys(TAX_CONFIG).map(yr => (
                <button key={yr} onClick={() => setTaxYear(yr)} style={{
                  flex: 1, padding: "12px 8px", borderRadius: 10, cursor: "pointer", fontFamily: "sans-serif", fontSize: 14, fontWeight: 700,
                  border: `2px solid ${taxYear === yr ? C.gold : "rgba(255,255,255,0.2)"}`,
                  background: taxYear === yr ? C.gold : "rgba(255,255,255,0.08)",
                  color: taxYear === yr ? C.greenDark : "#c8e8ca",
                }}>Y/A {yr}</button>
              ))}
            </div>
            <div style={{ marginTop: 10, fontSize: 12, color: "#a8c8aa", fontFamily: "sans-serif", textAlign: "center" }}>
              {taxYear === "2025/2026"
                ? "Personal Relief Rs. 1,800,000 · Foreign income max 15% · Due 30/11/2026"
                : "Personal Relief Rs. 1,200,000 · Tax slabs 6%–36% · Due 30/11/2025"}
            </div>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 24 }}>
            {["Step-by-step guidance","IRD-formatted return","Monthly breakdown","Auto tax calculation"].map(f => (
              <div key={f} style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, color: "#a8d8aa", fontFamily: "sans-serif" }}>
                <span style={{ color: C.gold }}>✓</span> {f}
              </div>
            ))}
          </div>

          <button onClick={() => go(1)} style={{
            width: "100%", padding: "16px", background: C.gold, color: C.greenDark, border: "none",
            borderRadius: 10, fontSize: 17, fontWeight: 900, cursor: "pointer", fontFamily: "sans-serif", letterSpacing: 0.5,
          }}>Begin Tax Return →</button>
        </div>
      </div>
    );
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // STEP 1 — PERSONAL DETAILS
  // ═══════════════════════════════════════════════════════════════════════════
  if (step === 1) return (
    <StepShell step={1} icon="👤" title="Personal Details" subtitle="Your basic information for the tax return" onBack={() => go(0)} onNext={() => go(2)} nextDisabled={!name.trim()}>
      <div style={{ display: "grid", gap: 16 }}>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
          <div>
            <Label sub="Format: XXXXXXXXX">Taxpayer Identification Number (TIN)</Label>
            <Input value={tin} onChange={setTin} placeholder="e.g. 123456789" />
          </div>
          <div>
            <Label sub="National ID or Passport">NIC / Passport Number</Label>
            <Input value={nic} onChange={setNic} placeholder="e.g. 199012345678" />
          </div>
        </div>
        <div>
          <Label>Full Name <span style={{ color: "red" }}>*</span></Label>
          <Input value={name} onChange={setName} placeholder="As per NIC" />
        </div>
        <div>
          <Label>Address</Label>
          <textarea value={address} onChange={e => setAddress(e.target.value)} placeholder="No., Street, City"
            style={{ width: "100%", padding: "10px 12px", border: `1px solid ${C.border}`, borderRadius: 8, fontSize: 14, fontFamily: "sans-serif", boxSizing: "border-box", resize: "vertical", minHeight: 70 }} />
        </div>
        <SectionDivider title="Contact Information" />
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 12 }}>
          <div><Label>Email Address</Label><Input value={email} onChange={setEmail} placeholder="you@example.com" /></div>
          <div><Label>Phone</Label><Input value={phone} onChange={setPhone} placeholder="+94 11..." /></div>
          <div><Label>Mobile</Label><Input value={mobile} onChange={setMobile} placeholder="+94 77..." /></div>
        </div>
      </div>
    </StepShell>
  );

  // ═══════════════════════════════════════════════════════════════════════════
  // STEP 2 — RESIDENCY & STATUS
  // ═══════════════════════════════════════════════════════════════════════════
  if (step === 2) return (
    <StepShell step={2} icon="🏳️" title="Residency & Status" subtitle="This determines how your income is taxed" onBack={() => go(1)} onNext={() => go(3)}>
      <div style={{ display: "grid", gap: 24 }}>
        <div>
          <Label sub="A resident is someone who is in Sri Lanka for 183+ days in the year of assessment">Residence Status</Label>
          <RadioGroup value={resident} onChange={setResident} options={[{ value: "resident", label: "Resident" }, { value: "non-resident", label: "Non-Resident" }]} />
        </div>
        <div>
          <Label sub="Senior citizens (60+ years) may qualify for additional benefits">Are you a Senior Citizen?</Label>
          <CheckBox checked={seniorCitizen} onChange={setSeniorCitizen} label="Yes, I am a senior citizen (60 years or above)" />
        </div>
        {cfg.hasFX && (
          <div style={{ padding: 16, background: C.blueLight, borderRadius: 10, border: `1px solid #b0d0f8` }}>
            <Label sub="Amendment Act No. 02 of 2025 — effective 01.04.2025">🌐 Foreign Currency Income Remittance</Label>
            <p style={{ fontSize: 13, color: C.muted, fontFamily: "sans-serif", marginTop: 0, lineHeight: 1.6 }}>
              If you receive income in foreign currency, was it remitted to Sri Lanka through a licensed bank?
              <br /><strong>Yes → taxed at max 15%</strong> (taxpayer-beneficial slab allocation).
              <br /><strong>No → taxed at normal progressive rates</strong> up to 36%.
            </p>
            <RadioGroup value={fxViaBank ? "yes" : "no"} onChange={v => setFxViaBank(v === "yes")}
              options={[{ value: "yes", label: "✅ Yes — remitted via licensed bank (max 15%)" }, { value: "no", label: "⚠️ No — not via bank (up to 36%)" }]} />
          </div>
        )}
        <div style={{ padding: 14, background: C.greenLight, borderRadius: 10, border: `1px solid #c8d8c8` }}>
          <div style={{ fontSize: 13, fontFamily: "sans-serif", color: C.greenDark, fontWeight: 700, marginBottom: 6 }}>Y/A {taxYear} — Tax at a Glance</div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, fontSize: 12, fontFamily: "sans-serif", color: C.text }}>
            <div>Personal Relief: <strong>Rs. {fmtInt(cfg.personalRelief)}</strong></div>
            <div>Due Date: <strong>{cfg.dueDate}</strong></div>
            {cfg.slabs.map((s, i) => (
              <div key={i}>{s.label}: <strong>{(s.rate * 100).toFixed(0)}%</strong></div>
            ))}
          </div>
        </div>
      </div>
    </StepShell>
  );

  // ═══════════════════════════════════════════════════════════════════════════
  // STEP 3 — EMPLOYMENT INCOME
  // ═══════════════════════════════════════════════════════════════════════════
  if (step === 3) return (
    <StepShell step={3} icon="💼" title="Employment Income" subtitle="Schedule 1 — Salary, wages, allowances and non-cash benefits" onBack={() => go(2)} onNext={() => go(4)}>
      <div>
        <div style={{ display: "flex", gap: 12, marginBottom: 20 }}>
          <TaxPill label="Employment LKR" value={effEmpLKR} />
          {cfg.hasFX && <TaxPill label="Employment FX" value={effEmpFX} color={C.blueLight} />}
          <TaxPill label="Cage 10 Total" value={effEmpLKR + effEmpFX} color={C.goldLight} />
        </div>
        <AmountRow label="Income in LKR" sub="Salary, wages, bonuses, non-cash benefits received in Sri Lankan Rupees" value={empLKR} onChange={setEmpLKR} />
        <MonthlyExpand months={cfg.months} lkrData={empLKRMonths} fxData={empFXMonths} onLKR={(i,v) => updArr(setEmpLKRMonths, i, v)} onFX={(i,v) => updArr(setEmpFXMonths, i, v)} hasFX={false} labelLKR="Employment LKR" labelFX="" />
        {cfg.hasFX && <>
          <div style={{ marginTop: 20 }} />
          <AmountRow label="Income in Foreign Currency" sub="Employment income received in foreign currency (e.g. salary from a foreign employer)" value={empFX} onChange={setEmpFX} isFX />
          <MonthlyExpand months={cfg.months} lkrData={empFXMonths} fxData={[]} onLKR={(i,v) => updArr(setEmpFXMonths, i, v)} onFX={() => {}} hasFX={false} labelLKR="Employment FX" labelFX="" />
        </>}
        <div style={{ marginTop: 16, padding: 12, background: C.offWhite, borderRadius: 8, fontSize: 12, fontFamily: "sans-serif", color: C.muted }}>
          💡 Include all PAYE income. Your employer should provide a T10 certificate with the APIT deducted — you'll enter that in the Tax Credits step.
        </div>
      </div>
    </StepShell>
  );

  // ═══════════════════════════════════════════════════════════════════════════
  // STEP 4 — BUSINESS INCOME
  // ═══════════════════════════════════════════════════════════════════════════
  if (step === 4) return (
    <StepShell step={4} icon="🏢" title="Business Income" subtitle="Schedule 2 — Profits from trade, business, profession or vocation" onBack={() => go(3)} onNext={() => go(5)}>
      <div>
        <div style={{ display: "flex", gap: 12, marginBottom: 20 }}>
          <TaxPill label="Business LKR" value={effBizLKR} />
          {cfg.hasFX && <TaxPill label="Business FX" value={effBizFX} color={C.blueLight} />}
          <TaxPill label="Cage 20 Total" value={effBizLKR + effBizFX} color={C.goldLight} />
        </div>
        <AmountRow label="Income in LKR" sub="Business profits after allowable expenses and capital allowances — received in Sri Lankan Rupees" value={bizLKR} onChange={setBizLKR} />
        <MonthlyExpand months={cfg.months} lkrData={bizLKRMonths} fxData={bizFXMonths} onLKR={(i,v) => updArr(setBizLKRMonths, i, v)} onFX={(i,v) => updArr(setBizFXMonths, i, v)} hasFX={false} labelLKR="Business LKR" labelFX="" />
        {cfg.hasFX && <>
          <div style={{ marginTop: 20 }} />
          <AmountRow label="Income in Foreign Currency" sub="Freelance, consulting, export services, or any business income received in foreign currency" value={bizFX} onChange={setBizFX} isFX />
          <MonthlyExpand months={cfg.months} lkrData={bizFXMonths} fxData={[]} onLKR={(i,v) => updArr(setBizFXMonths, i, v)} onFX={() => {}} hasFX={false} labelLKR="Business FX" labelFX="" />
        </>}
        <div style={{ marginTop: 16, padding: 12, background: C.offWhite, borderRadius: 8, fontSize: 12, fontFamily: "sans-serif", color: C.muted }}>
          💡 Enter net profit after deducting allowable business expenses. If you have multiple businesses, enter the combined total.
        </div>
      </div>
    </StepShell>
  );

  // ═══════════════════════════════════════════════════════════════════════════
  // STEP 5 — INVESTMENT INCOME
  // ═══════════════════════════════════════════════════════════════════════════
  if (step === 5) return (
    <StepShell step={5} icon="📈" title="Investment Income" subtitle="Schedule 3 — Interest, dividends, rent and other investment returns" onBack={() => go(4)} onNext={() => go(6)}>
      <div>
        <div style={{ display: "flex", gap: 12, marginBottom: 20 }}>
          <TaxPill label="Investment LKR" value={effInvLKR} />
          {cfg.hasFX && <TaxPill label="Investment FX" value={effInvFX} color={C.blueLight} />}
          <TaxPill label="Cage 30 Total" value={effInvLKR + effInvFX} color={C.goldLight} />
        </div>
        <AmountRow label="Income in LKR" sub="Interest from bank deposits, dividends, rental income, royalties — received in Sri Lankan Rupees" value={invLKR} onChange={setInvLKR} />
        <MonthlyExpand months={cfg.months} lkrData={invLKRMonths} fxData={invFXMonths} onLKR={(i,v) => updArr(setInvLKRMonths, i, v)} onFX={(i,v) => updArr(setInvFXMonths, i, v)} hasFX={false} labelLKR="Investment LKR" labelFX="" />
        {cfg.hasFX && <>
          <div style={{ marginTop: 20 }} />
          <AmountRow label="Income in Foreign Currency" sub="Dividends from foreign companies, interest from overseas accounts, rental income from foreign property" value={invFX} onChange={setInvFX} isFX />
          <MonthlyExpand months={cfg.months} lkrData={invFXMonths} fxData={[]} onLKR={(i,v) => updArr(setInvFXMonths, i, v)} onFX={() => {}} hasFX={false} labelLKR="Investment FX" labelFX="" />
        </>}
        <div style={{ marginTop: 16, padding: 12, background: C.offWhite, borderRadius: 8, fontSize: 12, fontFamily: "sans-serif", color: C.muted }}>
          💡 AIT (Advance Income Tax) may have already been deducted on interest income. You can claim this as a tax credit in the Tax Credits step.
        </div>
      </div>
    </StepShell>
  );

  // ═══════════════════════════════════════════════════════════════════════════
  // STEP 6 — OTHER INCOME
  // ═══════════════════════════════════════════════════════════════════════════
  if (step === 6) return (
    <StepShell step={6} icon="➕" title="Other Income" subtitle="Schedule 4 — Any other income not captured above" onBack={() => go(5)} onNext={() => go(7)}>
      <div>
        <div style={{ display: "flex", gap: 12, marginBottom: 20 }}>
          <TaxPill label="Cage 40 — Other" value={effOther} />
          <TaxPill label="Cage 50 — Assessable Total" value={tax.cage50} color={C.goldLight} />
        </div>
        <AmountRow label="Other Income" sub="Winnings, occasional income, income from any other source not included in Schedules 1–3" value={otherIncome} onChange={setOtherIncome} />
        <MonthlyExpand months={cfg.months} lkrData={otherMonths} fxData={[]} onLKR={(i,v) => updArr(setOtherMonths, i, v)} onFX={() => {}} hasFX={false} labelLKR="Other Income" labelFX="" />
        <SectionDivider title="Income Summary" />
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
          {[
            ["💼 Employment (Cage 10)", effEmpLKR + effEmpFX],
            ["🏢 Business (Cage 20)",   effBizLKR + effBizFX],
            ["📈 Investment (Cage 30)", effInvLKR + effInvFX],
            ["➕ Other (Cage 40)",       effOther],
          ].map(([l, v]) => (
            <div key={l} style={{ padding: "10px 14px", background: C.offWhite, borderRadius: 8, border: `1px solid ${C.border}` }}>
              <div style={{ fontSize: 11, color: C.muted, fontFamily: "sans-serif" }}>{l}</div>
              <div style={{ fontSize: 15, fontWeight: 700, fontFamily: "monospace", color: C.greenDark }}>Rs. {fmtInt(v)}</div>
            </div>
          ))}
        </div>
        <div style={{ marginTop: 12, padding: "12px 16px", background: C.green, borderRadius: 8, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <span style={{ fontSize: 14, fontFamily: "sans-serif", fontWeight: 700, color: C.white }}>Total Assessable Income (Cage 50)</span>
          <span style={{ fontSize: 18, fontFamily: "monospace", fontWeight: 900, color: C.gold }}>Rs. {fmtInt(tax.cage50)}</span>
        </div>
      </div>
    </StepShell>
  );

  // ═══════════════════════════════════════════════════════════════════════════
  // STEP 7 — RELIEFS & DEDUCTIONS
  // ═══════════════════════════════════════════════════════════════════════════
  if (step === 7) return (
    <StepShell step={7} icon="🛡️" title="Reliefs & Deductions" subtitle="Reduce your assessable income to arrive at taxable income" onBack={() => go(6)} onNext={() => go(8)}>
      <div>
        <SectionDivider title="Reliefs (Cages 60–80)" />
        <AmountRow label="Relief for Rent Income (Cage 60)" sub="25% of rental income received, or actual expenses incurred — Schedule 3" value={rentRelief} onChange={setRentRelief} />
        <AmountRow label="Relief on Resident's Solar Panel (Cage 70)" sub="Qualifying solar energy installation expenses — Schedule 5" value={solarRelief} onChange={setSolarRelief} />
        <div style={{ padding: "12px 14px", background: C.greenLight, borderRadius: 8, marginTop: 8, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div>
            <div style={{ fontSize: 13, fontWeight: 700, color: C.greenDark, fontFamily: "sans-serif" }}>Personal Relief (Cage 80) — Auto applied</div>
            <div style={{ fontSize: 11, color: C.muted, fontFamily: "sans-serif", marginTop: 2 }}>Y/A {taxYear} statutory personal relief</div>
          </div>
          <div style={{ fontSize: 16, fontWeight: 900, fontFamily: "monospace", color: C.green }}>Rs. {fmtInt(cfg.personalRelief)}</div>
        </div>

        <SectionDivider title="Qualifying Payments — Schedule 5 (Cage 100)" />
        <AmountRow label="Donations to approved charities / Government" sub="Donations to approved organisations and government bodies" value={donationCharity} onChange={setDonation} />
        <AmountRow label="Housing loan interest" sub="Interest paid on housing loans for your primary residence" value={housingLoanInt} onChange={setHousing} />
        <AmountRow label="Education expenses" sub="Tuition fees and approved educational expenses" value={educationExp} onChange={setEducation} />
        <AmountRow label="Health / medical expenses" sub="Medical expenses not reimbursed by insurance" value={healthExp} onChange={setHealth} />
        <AmountRow label="Life insurance premiums" sub="Premiums paid on life insurance policies" value={lifeInsurance} onChange={setLife} />
        <AmountRow label="Other qualifying payments" sub="Any other IRD-approved qualifying payments" value={otherQP} onChange={setOtherQP} />

        <SectionDivider title="Deductions Summary" />
        <div style={{ display: "grid", gap: 6 }}>
          {[
            ["Total Reliefs (Cage 90)",        tax.cage90],
            ["Qualifying Payments (Cage 100)", tax.cage100],
            ["Total Deductions (Cage 110)",    tax.cage110],
          ].map(([l, v]) => (
            <div key={l} style={{ display: "flex", justifyContent: "space-between", padding: "8px 12px", background: C.offWhite, borderRadius: 6, fontFamily: "sans-serif", fontSize: 13 }}>
              <span style={{ color: C.text }}>{l}</span>
              <span style={{ fontFamily: "monospace", fontWeight: 700, color: C.greenDark }}>Rs. {fmtInt(v)}</span>
            </div>
          ))}
          <div style={{ display: "flex", justifyContent: "space-between", padding: "12px 14px", background: C.green, borderRadius: 8, marginTop: 4 }}>
            <span style={{ fontSize: 14, fontWeight: 700, color: C.white, fontFamily: "sans-serif" }}>Taxable Income (Cage 120)</span>
            <span style={{ fontSize: 18, fontWeight: 900, fontFamily: "monospace", color: C.gold }}>Rs. {fmtInt(tax.cage120)}</span>
          </div>
        </div>
      </div>
    </StepShell>
  );

  // ═══════════════════════════════════════════════════════════════════════════
  // STEP 8 — TAX CREDITS
  // ═══════════════════════════════════════════════════════════════════════════
  if (step === 8) return (
    <StepShell step={8} icon="💳" title="Tax Credits & Special Tax" subtitle="Credits reduce your final tax payable — gather your T10 and AIT certificates" onBack={() => go(7)} onNext={() => go(9)}>
      <div>
        <SectionDivider title="Special Tax Items — Schedule 8" />
        <AmountRow label="Tax on Terminal Benefits (Cage 130)" sub="Tax on retirement gratuity, ETF, EPF lump sums — Schedule 8" value={terminalTax} onChange={setTerminal} />
        <AmountRow label="Tax on Capital Gains (Cage 140)" sub="Tax on gain from sale of investment assets — CGT at 10% — Schedule 8" value={capitalGainTax} onChange={setCGT} />
        <AmountRow label="WHT not deducted (Cage 160)" sub="Tax on final withholding payments where WHT was not deducted at source" value={whtNotDeducted} onChange={setWHTND} />

        <SectionDivider title="Tax Credits — Schedule 9 (Cage 180)" />
        <AmountRow label="APIT deducted by employer" sub="Advance Personal Income Tax shown on your T10 certificate from employer" value={apit} onChange={setApit} />
        <AmountRow label="AIT deducted on interest income" sub="Advance Income Tax deducted by banks/financial institutions on interest" value={ait} onChange={setAit} />
        <AmountRow label="WHT deducted at source" sub="Withholding Tax deducted on other payments" value={wht} onChange={setWht} />
        <AmountRow label="SET (Social Equity Tax) payments" sub="SET payments made during the year of assessment" value={setPay} onChange={setSetPay} />
        <AmountRow label="Foreign Tax Credit" sub="Taxes paid abroad on foreign income — eligible for credit against Sri Lanka tax" value={foreignTaxCredit} onChange={setFTC} />

        <SectionDivider title="Tax Payable Summary" />
        <div style={{ display: "grid", gap: 6 }}>
          {[
            ["Tax on Local Income — Progressive Slabs (Cage 150)", tax.cage150],
            ...(tax.fxViaBank ? [["Tax on Foreign Income — max 15% (Cage 155)", tax.cage155]] : []),
            ["Total Tax Before Credits (Cage 170)", tax.cage170],
            ["Total Tax Credits (Cage 180)", tax.cage180],
          ].map(([l, v]) => (
            <div key={l} style={{ display: "flex", justifyContent: "space-between", padding: "8px 12px", background: C.offWhite, borderRadius: 6, fontFamily: "sans-serif", fontSize: 13 }}>
              <span style={{ color: C.text }}>{l}</span>
              <span style={{ fontFamily: "monospace", fontWeight: 700, color: C.greenDark }}>Rs. {fmtInt(v)}</span>
            </div>
          ))}
          <div style={{ display: "flex", justifyContent: "space-between", padding: "12px 14px", background: tax.cage190 > 0 ? "#c0392b" : C.green, borderRadius: 8, marginTop: 4 }}>
            <span style={{ fontSize: 14, fontWeight: 700, color: C.white, fontFamily: "sans-serif" }}>
              {tax.cage190 > 0 ? "Balance Tax Payable (Cage 190)" : "Refund Claimed (Cage 200)"}
            </span>
            <span style={{ fontSize: 18, fontWeight: 900, fontFamily: "monospace", color: C.gold }}>
              Rs. {fmtInt(tax.cage190 > 0 ? tax.cage190 : tax.cage200)}
            </span>
          </div>
        </div>
      </div>
    </StepShell>
  );

  // ═══════════════════════════════════════════════════════════════════════════
  // STEP 9 — ASSETS & LIABILITIES
  // ═══════════════════════════════════════════════════════════════════════════
  if (step === 9) return (
    <StepShell step={9} icon="🏠" title="Assets & Liabilities" subtitle="Statement as at 31 March — required for the IRD return" onBack={() => go(8)} onNext={() => go(10)}>
      <div>
        <SectionDivider title="Assets" />
        <AmountRow label="Immovable Properties (A)" sub="Land, buildings and property inside or outside Sri Lanka — at cost or market value" value={immovable} onChange={setImmovable} />
        <AmountRow label="Movable Properties (B)" sub="Vehicles, bank deposits, shares, gold, cash, and other movable assets" value={movable} onChange={setMovable} />
        <SectionDivider title="Liabilities" />
        <AmountRow label="Total Liabilities (D)" sub="Loans, mortgages and amounts payable to third parties" value={liabilities} onChange={setLiab} />
        <SectionDivider title="Exempt / Excluded Income" />
        <AmountRow label="Total Exempt / Excluded Income (Cage 210)" sub="Income exempt from tax — pension, EPF, interest under exemption thresholds etc." value={exemptIncome} onChange={setExempt} />
        <AmountRow label="Foreign Currency Remitted (Cage 210A)" sub="Total foreign currency amounts remitted to Sri Lanka during the year via bank" value={fxRemittance} onChange={setFXRem} />
        <SectionDivider title="Declaration" />
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
          <div>
            <Label>Name of Declarant</Label>
            <Input value={declarantName || name} onChange={setDeclName} placeholder={name || "Full name"} />
          </div>
          <div>
            <Label>Date of Declaration</Label>
            <Input type="date" value={declDate} onChange={setDeclDate} />
          </div>
        </div>
      </div>
    </StepShell>
  );

  // ═══════════════════════════════════════════════════════════════════════════
  // STEP 10 — REVIEW & SUMMARY
  // ═══════════════════════════════════════════════════════════════════════════
  if (step === 10) {
    const effRate = tax.cage50 > 0 ? ((tax.cage170 / tax.cage50) * 100).toFixed(1) : "0.0";
    return (
      <StepShell step={10} icon="📊" title="Review & Summary" subtitle="Check everything before generating your return" onBack={() => go(9)} onNext={() => go(11)} nextLabel="Generate Tax Return →">
        <div style={{ display: "grid", gap: 16 }}>
          {/* Taxpayer */}
          <div style={{ padding: "12px 16px", background: C.greenLight, borderRadius: 10, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div>
              <div style={{ fontSize: 16, fontWeight: 800, color: C.greenDark, fontFamily: "sans-serif" }}>{name || "—"}</div>
              <div style={{ fontSize: 12, color: C.muted, fontFamily: "sans-serif" }}>TIN: {tin || "—"} &nbsp;|&nbsp; NIC: {nic || "—"} &nbsp;|&nbsp; Y/A {taxYear}</div>
            </div>
            <div style={{ fontSize: 11, fontFamily: "sans-serif", color: C.green, fontWeight: 700, background: C.white, padding: "4px 10px", borderRadius: 20, border: `1px solid ${C.green}` }}>
              {resident === "resident" ? "Resident" : "Non-Resident"}{seniorCitizen ? " · Senior" : ""}
            </div>
          </div>

          {/* Income breakdown */}
          <div>
            <div style={{ fontSize: 13, fontWeight: 700, color: C.text, fontFamily: "sans-serif", marginBottom: 8 }}>Income Breakdown</div>
            <div style={{ display: "grid", gap: 4 }}>
              {[
                ["💼 Cage 10 — Employment", tax.cage10, effEmpFX > 0 ? `(FX: Rs.${fmtInt(effEmpFX)})` : ""],
                ["🏢 Cage 20 — Business",   tax.cage20, effBizFX > 0 ? `(FX: Rs.${fmtInt(effBizFX)})` : ""],
                ["📈 Cage 30 — Investment", tax.cage30, effInvFX > 0 ? `(FX: Rs.${fmtInt(effInvFX)})` : ""],
                ["➕ Cage 40 — Other",       tax.cage40, ""],
              ].map(([l, v, note]) => (
                <div key={l} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "7px 12px", background: C.offWhite, borderRadius: 6 }}>
                  <span style={{ fontSize: 13, fontFamily: "sans-serif", color: C.text }}>{l} {note && <span style={{ fontSize: 11, color: C.blue }}>{note}</span>}</span>
                  <span style={{ fontFamily: "monospace", fontWeight: 700, color: C.greenDark }}>Rs. {fmtInt(v)}</span>
                </div>
              ))}
              <div style={{ display: "flex", justifyContent: "space-between", padding: "10px 12px", background: C.green, borderRadius: 8, marginTop: 4 }}>
                <span style={{ fontFamily: "sans-serif", fontWeight: 700, color: C.white }}>Cage 50 — Assessable Income</span>
                <span style={{ fontFamily: "monospace", fontWeight: 900, color: C.gold }}>Rs. {fmtInt(tax.cage50)}</span>
              </div>
            </div>
          </div>

          {/* Deductions */}
          <div>
            <div style={{ fontSize: 13, fontWeight: 700, color: C.text, fontFamily: "sans-serif", marginBottom: 8 }}>Deductions</div>
            <div style={{ display: "grid", gap: 4 }}>
              {[["Cage 90 — Total Reliefs", tax.cage90], ["Cage 100 — Qualifying Payments", tax.cage100], ["Cage 110 — Total Deductions", tax.cage110]].map(([l, v]) => (
                <div key={l} style={{ display: "flex", justifyContent: "space-between", padding: "7px 12px", background: C.offWhite, borderRadius: 6 }}>
                  <span style={{ fontSize: 13, fontFamily: "sans-serif", color: C.text }}>{l}</span>
                  <span style={{ fontFamily: "monospace", fontWeight: 700, color: "#c0392b" }}>– Rs. {fmtInt(v)}</span>
                </div>
              ))}
              <div style={{ display: "flex", justifyContent: "space-between", padding: "10px 12px", background: C.green, borderRadius: 8, marginTop: 4 }}>
                <span style={{ fontFamily: "sans-serif", fontWeight: 700, color: C.white }}>Cage 120 — Taxable Income</span>
                <span style={{ fontFamily: "monospace", fontWeight: 900, color: C.gold }}>Rs. {fmtInt(tax.cage120)}</span>
              </div>
            </div>
          </div>

          {/* Slab breakdown */}
          <div>
            <div style={{ fontSize: 13, fontWeight: 700, color: C.text, fontFamily: "sans-serif", marginBottom: 8 }}>Tax Computation</div>
            <div style={{ border: `1px solid ${C.border}`, borderRadius: 8, overflow: "hidden" }}>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
                <thead>
                  <tr style={{ background: C.green }}>
                    <th style={{ padding: "8px 10px", textAlign: "left", fontFamily: "sans-serif", color: C.white }}>Band</th>
                    <th style={{ padding: "8px 10px", textAlign: "center", fontFamily: "sans-serif", color: C.white }}>Rate</th>
                    {tax.fxViaBank && <th style={{ padding: "8px 10px", textAlign: "right", fontFamily: "sans-serif", color: C.gold }}>FX Rate</th>}
                    <th style={{ padding: "8px 10px", textAlign: "right", fontFamily: "sans-serif", color: C.white }}>Tax (Rs.)</th>
                  </tr>
                </thead>
                <tbody>
                  {tax.splitRows.map((r, i) => (
                    <tr key={i} style={{ background: r.flat ? C.blueLight : i % 2 === 0 ? C.offWhite : C.white }}>
                      <td style={{ padding: "7px 10px", fontFamily: "sans-serif", fontSize: 12, fontStyle: r.flat ? "italic" : "normal" }}>{r.label}</td>
                      <td style={{ padding: "7px 10px", textAlign: "center", fontFamily: "monospace" }}>{r.rate != null ? `${(r.rate * 100).toFixed(0)}%` : "—"}</td>
                      {tax.fxViaBank && <td style={{ padding: "7px 10px", textAlign: "right", fontFamily: "monospace", color: C.blue, fontSize: 11 }}>{r.fChunk > 0 ? `${(r.fRate * 100).toFixed(0)}%` : "—"}</td>}
                      <td style={{ padding: "7px 10px", textAlign: "right", fontFamily: "monospace", fontWeight: 600 }}>
                        {fmtInt(Math.round(r.lTax + r.fTax))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Final summary */}
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            {[
              ["Cage 150 — Local Tax", tax.cage150, C.greenLight],
              ...(tax.fxViaBank ? [["Cage 155 — Foreign Tax", tax.cage155, C.blueLight]] : []),
              ["Cage 170 — Total Tax Payable", tax.cage170, C.goldLight],
              ["Cage 180 — Total Tax Credits", tax.cage180, C.offWhite],
            ].map(([l, v, bg]) => (
              <div key={l} style={{ padding: "10px 14px", background: bg, borderRadius: 8, border: `1px solid ${C.border}` }}>
                <div style={{ fontSize: 11, color: C.muted, fontFamily: "sans-serif" }}>{l}</div>
                <div style={{ fontSize: 15, fontWeight: 700, fontFamily: "monospace", color: C.greenDark }}>Rs. {fmtInt(v)}</div>
              </div>
            ))}
          </div>

          <div style={{ padding: "16px 20px", background: tax.cage190 > 0 ? "#fdf2f2" : C.greenLight, border: `2px solid ${tax.cage190 > 0 ? "#c0392b" : C.green}`, borderRadius: 12, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div>
              <div style={{ fontSize: 14, fontWeight: 800, fontFamily: "sans-serif", color: tax.cage190 > 0 ? "#c0392b" : C.greenDark }}>
                {tax.cage190 > 0 ? "⚠️ Balance Tax Payable" : "✅ Refund Claimed"}
              </div>
              <div style={{ fontSize: 11, color: C.muted, fontFamily: "sans-serif", marginTop: 3 }}>
                Effective rate: {effRate}% of assessable income &nbsp;|&nbsp; Due: {cfg.dueDate}
              </div>
            </div>
            <div style={{ fontSize: 24, fontWeight: 900, fontFamily: "monospace", color: tax.cage190 > 0 ? "#c0392b" : C.green }}>
              Rs. {fmtInt(tax.cage190 > 0 ? tax.cage190 : tax.cage200)}
            </div>
          </div>
        </div>
      </StepShell>
    );
  }

  // ═══════════════════════════════════════════════════════════════════════════
  // STEP 11 — GENERATE TAX RETURN (IRD FORMAT)
  // ═══════════════════════════════════════════════════════════════════════════
  const printDate = declDate ? (() => {
    const d = new Date(declDate);
    return `${String(d.getDate()).padStart(2,"0")} / ${String(d.getMonth()+1).padStart(2,"0")} / ${d.getFullYear()}`;
  })() : new Date().toLocaleDateString("en-GB").replace(/\//g, " / ");

  const TC = ({ children, w, bold, right, center, bg, colSpan, style: s }) => (
    <td colSpan={colSpan} style={{ border: "1px solid #ccc", padding: "3px 6px", width: w, fontSize: 12, fontWeight: bold ? 700 : 400, textAlign: right ? "right" : center ? "center" : "left", background: bg || "transparent", fontFamily: right ? "monospace" : "inherit", ...s }}>{children}</td>
  );

  return (
    <div style={{ background: "#e8e4d8", minHeight: "100vh", padding: "16px", fontFamily: "Arial, sans-serif" }}>
      {/* Toolbar */}
      <div style={{ maxWidth: 800, margin: "0 auto 14px", display: "flex", gap: 10, alignItems: "center", background: C.green, padding: "10px 16px", borderRadius: 8 }}>
        <button onClick={() => go(10)} style={{ background: "transparent", color: C.gold, border: `1px solid ${C.gold}`, padding: "6px 16px", cursor: "pointer", borderRadius: 4, fontSize: 13, fontFamily: "sans-serif" }}>← Review</button>
        <button onClick={() => go(0)}  style={{ background: "transparent", color: "#a8d8aa", border: "1px solid #a8d8aa", padding: "6px 16px", cursor: "pointer", borderRadius: 4, fontSize: 13, fontFamily: "sans-serif" }}>⟵ Start Over</button>
        <div style={{ flex: 1, color: C.white, fontSize: 14, fontFamily: "sans-serif", fontWeight: 600 }}>{name} | Y/A {taxYear}</div>
        <button onClick={() => window.print()} style={{ background: C.gold, color: C.greenDark, border: "none", padding: "8px 20px", cursor: "pointer", borderRadius: 4, fontSize: 13, fontFamily: "sans-serif", fontWeight: 700 }}>🖨 Print / PDF</button>
      </div>

      {/* IRD FORM */}
      <div style={{ maxWidth: 800, margin: "0 auto", background: "#fff", border: "2px solid #333", padding: "18px 22px", fontFamily: "Arial, sans-serif", fontSize: 12, lineHeight: 1.4 }}>
        {/* Form Header */}
        <div style={{ border: "2px solid #333", marginBottom: 8, padding: "10px 12px" }}>
          <div style={{ display: "flex", alignItems: "flex-start", gap: 14 }}>
            <div style={{ textAlign: "center", minWidth: 60 }}>
              <div style={{ fontSize: 28 }}>🦁</div>
              <div style={{ fontSize: 8, fontWeight: 700, lineHeight: 1.4 }}>INLAND REVENUE<br />DEPARTMENT</div>
            </div>
            <div style={{ flex: 1 }}>
              <div style={{ fontWeight: 700, fontSize: 15, textAlign: "center" }}>RETURN OF INCOME - INDIVIDUAL</div>
              <div style={{ fontWeight: 700, fontSize: 12, textAlign: "center" }}>YEAR OF ASSESSMENT: {taxYear}</div>
              <div style={{ fontSize: 10, textAlign: "center", marginTop: 3 }}>Form No. — Asmt_IIT_001_E</div>
            </div>
            <div style={{ minWidth: 150, border: "1px solid #333", padding: "6px 8px", fontSize: 10 }}>
              <div style={{ fontWeight: 700, marginBottom: 3 }}>TIN</div>
              <div style={{ border: "1px solid #555", padding: "3px 6px", fontFamily: "monospace", fontSize: 12, letterSpacing: 2, minHeight: 18 }}>{tin}</div>
              <div style={{ marginTop: 4, display: "flex", gap: 10 }}>
                <label style={{ display: "flex", gap: 3, fontSize: 9 }}><input type="checkbox" checked={resident === "resident"} readOnly /> Resident</label>
                <label style={{ display: "flex", gap: 3, fontSize: 9 }}><input type="checkbox" checked={resident !== "resident"} readOnly /> Non-Resident</label>
              </div>
              <div style={{ marginTop: 3, display: "flex", gap: 6, fontSize: 9 }}>
                Senior Citizen:
                <label style={{ display: "flex", gap: 2 }}><input type="checkbox" checked={seniorCitizen} readOnly /> Yes</label>
                <label style={{ display: "flex", gap: 2 }}><input type="checkbox" checked={!seniorCitizen} readOnly /> No</label>
              </div>
            </div>
          </div>
          <div style={{ marginTop: 8, display: "grid", gridTemplateColumns: "60px 1fr 70px 1fr", gap: 3, fontSize: 10 }}>
            <span style={{ fontWeight: 700 }}>Name:</span><span style={{ borderBottom: "1px solid #333" }}>{name}</span>
            <span style={{ fontWeight: 700 }}>NIC/PP:</span><span style={{ borderBottom: "1px solid #333" }}>{nic}</span>
            <span style={{ fontWeight: 700 }}>Address:</span><span style={{ borderBottom: "1px solid #333" }}>{address}</span>
            <span style={{ fontWeight: 700 }}>Due Date:</span><span style={{ borderBottom: "1px solid #333" }}>{cfg.dueDate}</span>
          </div>
        </div>

        {/* Section 01 */}
        <div style={{ border: "2px solid #333", marginBottom: 8 }}>
          <div style={{ background: "#000", color: "#fff", fontWeight: 700, padding: "4px 8px", fontSize: 12 }}>SECTION – 01: STATEMENT OF TAX CALCULATION</div>

          {/* Part A */}
          <div style={{ borderBottom: "1px solid #aaa" }}>
            <div style={{ background: "#ddd", fontWeight: 700, padding: "3px 8px", fontSize: 11 }}>PART A – INCOME LIABLE TO TAX</div>
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead><tr style={{ background: "#eee" }}>
                <th style={{ border: "1px solid #ccc", padding: "3px 6px", width: 44, textAlign: "center", fontSize: 11 }}>Cage</th>
                <th style={{ border: "1px solid #ccc", padding: "3px 6px", textAlign: "left", fontSize: 11 }}>Description</th>
                <th style={{ border: "1px solid #ccc", padding: "3px 6px", width: 140, textAlign: "center", fontSize: 11 }}>Rs.</th>
                <th style={{ border: "1px solid #ccc", padding: "3px 6px", width: 70, textAlign: "center", fontSize: 11 }}>Cts</th>
              </tr></thead>
              <tbody>
                {[["10","Employment Income (Schedule 1)",tax.cage10],["20","Business Income (Schedule 2)",tax.cage20],["30","Investment Income (Schedule 3)",tax.cage30],["40","Other Income (Schedule 4)",tax.cage40]].map(([cage, label, val]) => (
                  <React.Fragment key={cage}>
                    <tr><TC center bold w={44}>{cage}</TC><TC>{label}</TC><TC right w={140}>{val > 0 ? fmtInt(val) : ""}</TC><TC right w={70}>{val > 0 ? "00" : ""}</TC></tr>
                    {cage === "10" && tax.fxViaBank && effEmpFX > 0 && <>
                      <tr style={{ background: "#fafaf5" }}><TC w={44}/><TC><span style={{ paddingLeft: 16, fontSize: 10, color: "#555" }}>Income in LKR</span></TC><TC right style={{ fontSize: 10 }}>{fmtInt(effEmpLKR)}</TC><TC right style={{ fontSize: 10 }}>00</TC></tr>
                      <tr style={{ background: "#eef5ff" }}><TC w={44}/><TC><span style={{ paddingLeft: 16, fontSize: 10, color: C.blue }}>Income in Foreign Currency</span></TC><TC right style={{ fontSize: 10, color: C.blue }}>{fmtInt(effEmpFX)}</TC><TC right style={{ fontSize: 10, color: C.blue }}>00</TC></tr>
                    </>}
                    {cage === "20" && tax.fxViaBank && effBizFX > 0 && <>
                      <tr style={{ background: "#fafaf5" }}><TC w={44}/><TC><span style={{ paddingLeft: 16, fontSize: 10, color: "#555" }}>Income in LKR</span></TC><TC right style={{ fontSize: 10 }}>{fmtInt(effBizLKR)}</TC><TC right style={{ fontSize: 10 }}>00</TC></tr>
                      <tr style={{ background: "#eef5ff" }}><TC w={44}/><TC><span style={{ paddingLeft: 16, fontSize: 10, color: C.blue }}>Income in Foreign Currency</span></TC><TC right style={{ fontSize: 10, color: C.blue }}>{fmtInt(effBizFX)}</TC><TC right style={{ fontSize: 10, color: C.blue }}>00</TC></tr>
                    </>}
                    {cage === "30" && tax.fxViaBank && effInvFX > 0 && <>
                      <tr style={{ background: "#fafaf5" }}><TC w={44}/><TC><span style={{ paddingLeft: 16, fontSize: 10, color: "#555" }}>Income in LKR</span></TC><TC right style={{ fontSize: 10 }}>{fmtInt(effInvLKR)}</TC><TC right style={{ fontSize: 10 }}>00</TC></tr>
                      <tr style={{ background: "#eef5ff" }}><TC w={44}/><TC><span style={{ paddingLeft: 16, fontSize: 10, color: C.blue }}>Income in Foreign Currency</span></TC><TC right style={{ fontSize: 10, color: C.blue }}>{fmtInt(effInvFX)}</TC><TC right style={{ fontSize: 10, color: C.blue }}>00</TC></tr>
                    </>}
                  </React.Fragment>
                ))}
                <tr style={{ background: "#e8e8e8" }}><TC center bold bg="#e8e8e8">50</TC><TC bold bg="#e8e8e8">ASSESSABLE INCOME (10+20+30+40)</TC><TC right bold bg="#e8e8e8">{fmtInt(tax.cage50)}</TC><TC right bold bg="#e8e8e8">00</TC></tr>
              </tbody>
            </table>
          </div>

          {/* Part B */}
          <div style={{ borderBottom: "1px solid #aaa" }}>
            <div style={{ background: "#ddd", fontWeight: 700, padding: "3px 8px", fontSize: 11 }}>PART B – DEDUCTIONS FROM ASSESSABLE INCOME</div>
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <tbody>
                {[["60","Relief for Rent Income (Schedule 3)",tax.cage60],["70","Relief on Resident's Solar Panel (Schedule 5)",tax.cage70],["80",`Personal Relief (Y/A ${taxYear})`,tax.cage80]].map(([cage,label,val]) => (
                  <tr key={cage}><TC center bold w={44}>{cage}</TC><TC>{label}</TC><TC right w={140}>{val > 0 ? fmtInt(val) : ""}</TC><TC right w={70}>{val > 0 ? "00" : ""}</TC></tr>
                ))}
                <tr style={{ background: "#e8e8e8" }}><TC center bold bg="#e8e8e8">90</TC><TC bold bg="#e8e8e8">Total Reliefs (60+70+80)</TC><TC right bold bg="#e8e8e8">{fmtInt(tax.cage90)}</TC><TC right bold bg="#e8e8e8">00</TC></tr>
                <tr><TC center bold>100</TC><TC>Qualifying Payments (Schedule 5)</TC><TC right>{tax.cage100 > 0 ? fmtInt(tax.cage100) : ""}</TC><TC right>{tax.cage100 > 0 ? "00" : ""}</TC></tr>
                <tr style={{ background: "#e8e8e8" }}><TC center bold bg="#e8e8e8">110</TC><TC bold bg="#e8e8e8">Total Deductions (90+100)</TC><TC right bold bg="#e8e8e8">{fmtInt(tax.cage110)}</TC><TC right bold bg="#e8e8e8">00</TC></tr>
                <tr style={{ background: "#d0d8c8" }}><TC center bold bg="#d0d8c8">120</TC><TC bold bg="#d0d8c8">TAXABLE INCOME (50−110)</TC><TC right bold bg="#d0d8c8">{fmtInt(tax.cage120)}</TC><TC right bold bg="#d0d8c8">00</TC></tr>
              </tbody>
            </table>
          </div>

          {/* Part C */}
          <div style={{ borderBottom: "1px solid #aaa" }}>
            <div style={{ background: "#ddd", fontWeight: 700, padding: "3px 8px", fontSize: 11 }}>PART C – CALCULATION OF TAX PAYABLE</div>
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <tbody>
                {[["130","Tax on Terminal Benefits (Schedule 8)",tax.cage130],["140","Tax on Capital Gains (Schedule 8)",tax.cage140],["150","Tax on Balance Taxable Income — Progressive Slabs",tax.cage150]].map(([cage,label,val]) => (
                  <tr key={cage}><TC center bold w={44}>{cage}</TC><TC>{label}</TC><TC right w={140}>{val > 0 ? fmtInt(val) : ""}</TC><TC right w={70}>{val > 0 ? "00" : ""}</TC></tr>
                ))}
                {tax.fxViaBank && (
                  <tr style={{ background: "#ddeeff" }}><TC center bold w={44} bg="#ddeeff">155</TC><TC bg="#ddeeff">Tax on Foreign Currency Income — max 15% (Amdt. Act No. 02 of 2025)</TC><TC right w={140} bg="#ddeeff">{tax.cage155 > 0 ? fmtInt(tax.cage155) : ""}</TC><TC right w={70} bg="#ddeeff">{tax.cage155 > 0 ? "00" : ""}</TC></tr>
                )}
                <tr><TC center bold>160</TC><TC>Tax on Final Withholding Payments (Schedule 8)</TC><TC right>{tax.cage160 > 0 ? fmtInt(tax.cage160) : ""}</TC><TC right>{tax.cage160 > 0 ? "00" : ""}</TC></tr>
                <tr style={{ background: "#e8e8e8" }}><TC center bold bg="#e8e8e8">170</TC><TC bold bg="#e8e8e8">Total Tax Payable (130+140+150{tax.fxViaBank ? "+155" : ""}+160)</TC><TC right bold bg="#e8e8e8">{fmtInt(tax.cage170)}</TC><TC right bold bg="#e8e8e8">00</TC></tr>
                <tr><TC center bold>180</TC><TC>Less: Tax Credits (Schedule 9)</TC><TC right>{tax.cage180 > 0 ? fmtInt(tax.cage180) : ""}</TC><TC right>{tax.cage180 > 0 ? "00" : ""}</TC></tr>
                <tr style={{ background: tax.cage190 > 0 ? "#ffe0e0" : "#f5f5f5" }}><TC center bold bg={tax.cage190 > 0 ? "#ffe0e0" : "#f5f5f5"}>190</TC><TC bold bg={tax.cage190 > 0 ? "#ffe0e0" : "#f5f5f5"}>Balance Tax Payable (170 &gt; 180)</TC><TC right bold bg={tax.cage190 > 0 ? "#ffe0e0" : "#f5f5f5"}>{tax.cage190 > 0 ? fmtInt(tax.cage190) : ""}</TC><TC right bold bg={tax.cage190 > 0 ? "#ffe0e0" : "#f5f5f5"}>{tax.cage190 > 0 ? "00" : ""}</TC></tr>
                <tr style={{ background: tax.cage200 > 0 ? "#e0f5e0" : "#f5f5f5" }}><TC center bold bg={tax.cage200 > 0 ? "#e0f5e0" : "#f5f5f5"}>200</TC><TC bold bg={tax.cage200 > 0 ? "#e0f5e0" : "#f5f5f5"}>Refund Claimed (180 &gt; 170)</TC><TC right bold bg={tax.cage200 > 0 ? "#e0f5e0" : "#f5f5f5"}>{tax.cage200 > 0 ? fmtInt(tax.cage200) : ""}</TC><TC right bold bg={tax.cage200 > 0 ? "#e0f5e0" : "#f5f5f5"}>{tax.cage200 > 0 ? "00" : ""}</TC></tr>
              </tbody>
            </table>
          </div>

          {/* Part D */}
          <div>
            <div style={{ background: "#ddd", fontWeight: 700, padding: "3px 8px", fontSize: 11 }}>PART D – EXEMPT INCOME / EXCLUDED INCOME</div>
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <tbody>
                <tr><TC center bold w={44}>210</TC><TC>Total Exempt / Excluded Income (115+216+317)</TC><TC right w={140}>{n(exemptIncome) > 0 ? fmtInt(n(exemptIncome)) : ""}</TC><TC right w={70}>{n(exemptIncome) > 0 ? "00" : ""}</TC></tr>
                <tr><TC center bold>210A</TC><TC>Foreign Currency Remitted Amounts into Sri Lanka (406.a–406.e)</TC><TC right>{n(fxRemittance) > 0 ? fmtInt(n(fxRemittance)) : ""}</TC><TC right>{n(fxRemittance) > 0 ? "00" : ""}</TC></tr>
              </tbody>
            </table>
          </div>
        </div>

        {/* Schedule 8 */}
        <div style={{ border: "1px solid #333", marginBottom: 8, padding: "6px 10px", background: "#f9f9f5", fontSize: 11 }}>
          <div style={{ fontWeight: 700, marginBottom: 5 }}>SCHEDULE 8 — TAX COMPUTATION (Local fills slabs first · Foreign fills remainder at min(rate, 15%) · Balance at 15%)</div>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 11 }}>
            <thead>
              <tr style={{ background: "#eee" }}>
                <th style={{ border: "1px solid #ccc", padding: "3px 6px", textAlign: "left" }}>Band</th>
                <th style={{ border: "1px solid #ccc", padding: "3px 6px", width: 50, textAlign: "center" }}>Rate</th>
                {tax.fxViaBank ? <>
                  <th style={{ border: "1px solid #ccc", padding: "3px 6px", width: 95, textAlign: "right" }}>Local (Rs.)</th>
                  <th style={{ border: "1px solid #ccc", padding: "3px 6px", width: 95, textAlign: "right" }}>Local Tax (Rs.)</th>
                  <th style={{ border: "1px solid #ccc", padding: "3px 6px", width: 45, textAlign: "center" }}>FX %</th>
                  <th style={{ border: "1px solid #ccc", padding: "3px 6px", width: 95, textAlign: "right" }}>Foreign (Rs.)</th>
                  <th style={{ border: "1px solid #ccc", padding: "3px 6px", width: 95, textAlign: "right" }}>Foreign Tax (Rs.)</th>
                </> : <>
                  <th style={{ border: "1px solid #ccc", padding: "3px 6px", width: 120, textAlign: "right" }}>Income (Rs.)</th>
                  <th style={{ border: "1px solid #ccc", padding: "3px 6px", width: 120, textAlign: "right" }}>Tax (Rs.)</th>
                </>}
              </tr>
            </thead>
            <tbody>
              {tax.splitRows.map((r, i) => (
                <tr key={i} style={{ background: r.flat ? "#e8f0ff" : i%2===0 ? "#fafaf5" : "#fff", fontStyle: r.flat ? "italic" : "normal" }}>
                  <td style={{ border: "1px solid #ccc", padding: "3px 6px" }}>{r.label}</td>
                  <td style={{ border: "1px solid #ccc", padding: "3px 6px", textAlign: "center" }}>{r.rate != null ? `${(r.rate*100).toFixed(0)}%` : "—"}</td>
                  {tax.fxViaBank ? <>
                    <td style={{ border: "1px solid #ccc", padding: "3px 6px", textAlign: "right", fontFamily: "monospace" }}>{r.lChunk > 0 ? fmtInt(r.lChunk) : "—"}</td>
                    <td style={{ border: "1px solid #ccc", padding: "3px 6px", textAlign: "right", fontFamily: "monospace" }}>{r.lChunk > 0 ? fmtInt(Math.round(r.lTax)) : "—"}</td>
                    <td style={{ border: "1px solid #ccc", padding: "3px 6px", textAlign: "center", fontSize: 10 }}>{r.fChunk > 0 ? <span style={{ color: r.fRate < (r.rate||1) ? "#1a5a1a" : C.blue, fontWeight: 700 }}>{(r.fRate*100).toFixed(0)}%</span> : "—"}</td>
                    <td style={{ border: "1px solid #ccc", padding: "3px 6px", textAlign: "right", fontFamily: "monospace" }}>{r.fChunk > 0 ? fmtInt(r.fChunk) : "—"}</td>
                    <td style={{ border: "1px solid #ccc", padding: "3px 6px", textAlign: "right", fontFamily: "monospace" }}>{r.fChunk > 0 ? fmtInt(Math.round(r.fTax)) : "—"}</td>
                  </> : <>
                    <td style={{ border: "1px solid #ccc", padding: "3px 6px", textAlign: "right", fontFamily: "monospace" }}>{fmtInt(r.lChunk)}</td>
                    <td style={{ border: "1px solid #ccc", padding: "3px 6px", textAlign: "right", fontFamily: "monospace" }}>{fmtInt(Math.round(r.lTax))}</td>
                  </>}
                </tr>
              ))}
              {tax.fxViaBank ? <>
                <tr style={{ fontWeight: 700, background: "#e4e4e4" }}>
                  <td colSpan={2} style={{ border: "1px solid #ccc", padding: "3px 6px" }}>Local Income Tax — Progressive Slabs (Cage 150)</td>
                  <td colSpan={2} style={{ border: "1px solid #ccc", padding: "3px 6px", textAlign: "right", fontFamily: "monospace" }}>{fmtInt(tax.cage150)}</td>
                  <td colSpan={3} style={{ border: "1px solid #ccc" }}></td>
                </tr>
                <tr style={{ fontWeight: 700, background: "#c8deff" }}>
                  <td colSpan={2} style={{ border: "1px solid #ccc", padding: "3px 6px" }}>Foreign Currency Tax — max 15% (Cage 155)</td>
                  <td colSpan={2} style={{ border: "1px solid #ccc" }}></td>
                  <td colSpan={3} style={{ border: "1px solid #ccc", padding: "3px 6px", textAlign: "right", fontFamily: "monospace" }}>{fmtInt(tax.cage155)}</td>
                </tr>
              </> : (
                <tr style={{ fontWeight: 700, background: "#e4e4e4" }}>
                  <td colSpan={2} style={{ border: "1px solid #ccc", padding: "3px 6px" }}>Total Tax on Balance Taxable Income (Cage 150)</td>
                  <td colSpan={2} style={{ border: "1px solid #ccc", padding: "3px 6px", textAlign: "right", fontFamily: "monospace" }}>{fmtInt(tax.cage150)}</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Assets & Liabilities */}
        <div style={{ border: "1px solid #333", marginBottom: 8, padding: "6px 10px", fontSize: 11 }}>
          <div style={{ fontWeight: 700, marginBottom: 4 }}>STATEMENT OF ASSETS AND LIABILITIES — as at 31.03.{taxYear.split("/")[1]}</div>
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <tbody>
              {[["A. Immovable Properties", immovable], ["B. Movable Properties", movable], ["D. Total Liabilities", liabilities]].map(([label, val]) => (
                <tr key={label}>
                  <td style={{ border: "1px solid #ccc", padding: "3px 8px", width: "60%" }}>{label}</td>
                  <td style={{ border: "1px solid #ccc", padding: "3px 8px", textAlign: "right", fontFamily: "monospace" }}>{n(val) > 0 ? `Rs. ${fmtInt(n(val))}.00` : ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Declaration */}
        <div style={{ border: "2px solid #333", padding: "8px 10px", fontSize: 11 }}>
          <div style={{ fontWeight: 700, fontSize: 12, marginBottom: 4 }}>SECTION – 02: DECLARATION</div>
          <div style={{ background: "#f8f5e8", border: "1px solid #ddd", padding: "6px 8px", fontSize: 10, marginBottom: 8, lineHeight: 1.6 }}>
            I declare to the best of my knowledge and belief that all particulars furnished in the Return of Income are true, correct and complete.
          </div>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 11 }}>
            <tbody>
              <tr>
                <td style={{ padding: "4px 6px", width: "28%" }}>Full Name of Declarant</td>
                <td style={{ borderBottom: "1px solid #333", padding: "4px 6px" }}>{declarantName || name}</td>
                <td style={{ padding: "4px 6px", width: "18%" }}>NIC / Passport</td>
                <td style={{ borderBottom: "1px solid #333", padding: "4px 6px" }}>{nic}</td>
              </tr>
              <tr>
                <td style={{ padding: "4px 6px" }}>Telephone</td>
                <td style={{ borderBottom: "1px solid #333", padding: "4px 6px" }}>{phone}</td>
                <td style={{ padding: "4px 6px" }}>Mobile</td>
                <td style={{ borderBottom: "1px solid #333", padding: "4px 6px" }}>{mobile}</td>
              </tr>
              <tr>
                <td style={{ padding: "4px 6px" }}>E-Mail</td>
                <td colSpan={3} style={{ borderBottom: "1px solid #333", padding: "4px 6px" }}>{email}</td>
              </tr>
              <tr>
                <td style={{ padding: "4px 6px" }}>Signature</td>
                <td style={{ borderBottom: "1px solid #333", padding: "22px 6px 4px" }}></td>
                <td style={{ padding: "4px 6px" }}>Date</td>
                <td style={{ borderBottom: "1px solid #333", padding: "4px 6px" }}>{printDate}</td>
              </tr>
            </tbody>
          </table>
          <div style={{ marginTop: 10, display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14, fontSize: 10 }}>
            <ul style={{ margin: 0, paddingLeft: 14, lineHeight: 1.9 }}>
              <li>Inland Revenue Act No. 24 of 2017 (as amended by Act No. 02 of 2025).</li>
              <li>Declare income for year of assessment ended 31st March {taxYear.split("/")[1]}.</li>
              <li>Submit on or before {cfg.dueDate}.</li>
            </ul>
            <div style={{ border: "2px dashed #999", padding: 8, textAlign: "center" }}>
              <div style={{ fontWeight: 700, marginBottom: 4 }}>OFFICIAL STAMP</div>
              <div style={{ height: 40 }}></div>
              <div style={{ borderTop: "1px solid #ccc", paddingTop: 4 }}>For IRD Official Use Only</div>
            </div>
          </div>
        </div>
        <div style={{ marginTop: 6, fontSize: 9, color: "#666", textAlign: "center" }}>
          Generated via SL Tax Return App · Form Asmt_IIT_001_E · Y/A {taxYear} · Verify all figures at www.ird.gov.lk
        </div>
      </div>
    </div>
  );
}

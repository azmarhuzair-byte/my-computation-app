import React, { useState, useRef } from "react";

// ─── TAX YEAR CONFIG ───────────────────────────────────────────────────────────
const TAX_CONFIG = {
  "2024/2025": {
    personalRelief: 1200000,
    slabs: [
      { limit: 500000, rate: 0.06, label: "First Rs. 500,000" },
      { limit: 500000, rate: 0.12, label: "Next Rs. 500,000" },
      { limit: 500000, rate: 0.18, label: "Next Rs. 500,000" },
      { limit: 500000, rate: 0.24, label: "Next Rs. 500,000" },
      { limit: 500000, rate: 0.30, label: "Next Rs. 500,000" },
      { limit: Infinity, rate: 0.36, label: "Balance" },
    ],
    foreignIncomeRate: null,
    dueDate: "30/11/2025",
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
    foreignIncomeRate: 0.15,
    dueDate: "30/11/2026",
  },
};

function calcTaxOnSlabs(taxableIncome, slabs) {
  if (taxableIncome <= 0) return 0;
  let remaining = taxableIncome;
  let tax = 0;
  for (const slab of slabs) {
    const chunk = Math.min(remaining, slab.limit);
    tax += chunk * slab.rate;
    remaining -= chunk;
    if (remaining <= 0) break;
  }
  return Math.round(tax);
}

/**
 * DEFINITIVE TAX SPLIT — confirmed against IRD spreadsheet scenarios 1–4.
 *
 * RULE:
 *   1. LOCAL income fills progressive slabs sequentially at normal rates.
 *   2. FOREIGN income fills the REMAINING SPACE in the slab where local left off,
 *      at min(slab_rate, 15%).
 *   3. ALL remaining foreign income beyond that slab is taxed at flat 15% (final tax).
 *      It does NOT continue through further progressive slabs.
 *
 * Scenario verification:
 *   Sc1: Local 0, Foreign 750k
 *        Slab1(6%): local=0, space=1,000k. Foreign 750k @ 6% = 45,000. No balance. ✓
 *
 *   Sc2: Local 0, Foreign 1,750k
 *        Slab1(6%): local=0, space=1,000k. Foreign 1,000k @ 6% = 60,000.
 *        Balance foreign 750k @ 15% = 112,500. Total = 172,500 ✓
 *
 *   Sc3: Local 1,250k, Foreign 1,500k
 *        Slab1(6%):  local 1,000k @ 6% = 60,000. Space left = 0.
 *        Slab2(18%): local 250k  @ 18% = 45,000. Space left = 250k.
 *        Foreign fills slab2 remainder: 250k @ min(18%,15%)=15% = 37,500.
 *        Balance foreign 1,250k @ 15% = 187,500.
 *        Local=105,000 | Foreign=225,000 | Total=330,000 ✓
 *
 *   Sc4: Local 200k, Foreign 2,500k
 *        Slab1(6%): local 200k @ 6% = 12,000. Space left = 800k.
 *        Foreign fills slab1 remainder: 800k @ 6% = 48,000.
 *        Balance foreign 1,700k @ 15% = 255,000.
 *        Local=12,000 | Foreign=303,000 | Total=315,000 ✓
 */
function calcSplitTax(localTaxable, foreignTaxable, slabs) {
  const result = { localTax: 0, foreignTax: 0, slabBreakdown: [] };
  if (localTaxable <= 0 && foreignTaxable <= 0) return result;

  let localRem = localTaxable;
  let foreignRem = foreignTaxable;
  let foreignDone = false; // once foreign finishes its slab allocation, it's all flat 15%

  for (const slab of slabs) {
    if (localRem <= 0 && (foreignRem <= 0 || foreignDone)) break;

    const slabSpace = slab.limit === Infinity ? (localRem + foreignRem) : slab.limit;
    let spaceLeft = slabSpace;

    // Step 1: LOCAL fills this slab at progressive rate
    const localChunk = Math.min(localRem, spaceLeft);
    const localTaxHere = localChunk * slab.rate;
    result.localTax += localTaxHere;
    localRem -= localChunk;
    spaceLeft -= localChunk;

    // Step 2: FOREIGN fills remaining space in THIS slab at min(slab_rate, 15%)
    // but only if foreign hasn't been dispatched to flat 15% yet
    let foreignChunkInSlab = 0;
    let foreignTaxHere = 0;
    let effectiveForeignRate = null;
    let isFlatRow = false;

    if (!foreignDone && foreignRem > 0 && spaceLeft > 0) {
      foreignChunkInSlab = Math.min(foreignRem, spaceLeft);
      effectiveForeignRate = Math.min(slab.rate, 0.15);
      foreignTaxHere = foreignChunkInSlab * effectiveForeignRate;
      result.foreignTax += foreignTaxHere;
      foreignRem -= foreignChunkInSlab;
      // After this slab, all remaining foreign goes to flat 15%
      foreignDone = true;
    }

    if (localChunk > 0 || foreignChunkInSlab > 0) {
      result.slabBreakdown.push({
        label: slab.label,
        rate: slab.rate,
        localChunk,
        foreignChunk: foreignChunkInSlab,
        effectiveForeignRate,
        localTaxHere,
        foreignTaxHere,
        isFlatRow: false,
      });
    }

    // Step 3: After filling the current slab, dispatch ALL remaining foreign at flat 15%
    if (foreignDone && foreignRem > 0) {
      const flatTax = Math.round(foreignRem * 0.15);
      result.foreignTax += flatTax;
      result.slabBreakdown.push({
        label: "Balance — Foreign Income (Final Tax @ 15%)",
        rate: null,
        localChunk: 0,
        foreignChunk: foreignRem,
        effectiveForeignRate: 0.15,
        localTaxHere: 0,
        foreignTaxHere: flatTax,
        isFlatRow: true,
      });
      foreignRem = 0;
    }
  }

  result.localTax = Math.round(result.localTax);
  result.foreignTax = Math.round(result.foreignTax);
  return result;
}

const n = x => Number(x) || 0;
const fmt = v => (v || v === 0 ? Number(v).toLocaleString("en-LK", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : "");
const fmtInt = v => (v ? Number(v).toLocaleString("en-LK") : "");

const InputRow = ({ label, value, onChange, sub, cage, highlight }) => (
  <div style={{ display: "flex", alignItems: "center", borderBottom: "1px solid #d0d0c0", padding: "5px 0", gap: 8, background: highlight ? "#fff8e8" : "transparent" }}>
    {cage && <span style={{ fontFamily: "monospace", fontSize: 11, color: "#888", minWidth: 32 }}>{cage}</span>}
    <label style={{ flex: 1, fontSize: 13, color: "#222" }}>
      {label}
      {sub && <span style={{ fontSize: 11, color: "#666", display: "block", lineHeight: 1.3 }}>{sub}</span>}
    </label>
    <input type="number" min="0" value={value} onChange={e => onChange(e.target.value)}
      style={{ width: 155, textAlign: "right", padding: "3px 6px", border: "1px solid #bbb", borderRadius: 3, fontFamily: "'Courier New', monospace", fontSize: 13, background: "#fffef5" }}
      placeholder="0" />
  </div>
);

const DisplayRow = ({ label, value, bold, cage, shade, indent, highlight }) => (
  <div style={{ display: "flex", alignItems: "center", borderBottom: "1px solid #d0d0c0", padding: "5px 0", gap: 8, background: highlight ? "#fff3cd" : shade ? "#f0ede0" : "transparent" }}>
    {cage && <span style={{ fontFamily: "monospace", fontSize: 11, color: "#888", minWidth: 32 }}>{cage}</span>}
    <span style={{ flex: 1, fontSize: 13, color: "#111", fontWeight: bold ? 700 : 400, paddingLeft: indent ? 20 : 0 }}>{label}</span>
    <span style={{ width: 155, textAlign: "right", fontFamily: "'Courier New', monospace", fontSize: 13, fontWeight: bold ? 700 : 400, paddingRight: 6 }}>
      {value !== undefined && value !== null && value !== "" ? fmt(value) : ""}
    </span>
  </div>
);

const SectionHeader = ({ children }) => (
  <div style={{ background: "#2c4a2e", color: "#fff", padding: "6px 10px", fontWeight: 700, fontSize: 13, letterSpacing: 0.5, marginTop: 14, marginBottom: 2 }}>{children}</div>
);

const SubHeader = ({ children }) => (
  <div style={{ fontSize: 11, color: "#666", fontFamily: "sans-serif", padding: "6px 0 2px", fontStyle: "italic" }}>{children}</div>
);

export default function App() {
  const [step, setStep] = useState(0); // 0=entry, 1=print, 2=monthly
  const [taxYear, setTaxYear] = useState("2025/2026");
  const cfg = TAX_CONFIG[taxYear];

  const [tin, setTin] = useState("");
  const [name, setName] = useState("");
  const [nic, setNic] = useState("");
  const [address, setAddress] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [mobile, setMobile] = useState("");
  const [resident, setResident] = useState("resident");
  const [seniorCitizen, setSeniorCitizen] = useState(false);

  // Monthly income breakdown — 12 months keyed by index 0=Apr, 11=Mar
  const MONTHS = taxYear === "2025/2026"
    ? ["Apr 25","May 25","Jun 25","Jul 25","Aug 25","Sep 25","Oct 25","Nov 25","Dec 25","Jan 26","Feb 26","Mar 26"]
    : ["Apr 24","May 24","Jun 24","Jul 24","Aug 24","Sep 24","Oct 24","Nov 24","Dec 24","Jan 25","Feb 25","Mar 25"];

  const INCOME_CATS = [
    { key: "empLKR",    label: "Emp LKR",    color: "#2c4a2e" },
    { key: "empFX",     label: "Emp FX",     color: "#1a4a8a" },
    { key: "bizLKR",    label: "Biz LKR",    color: "#5a2e00" },
    { key: "bizFX",     label: "Biz FX",     color: "#4a008a" },
    { key: "invLKR",    label: "Inv LKR",    color: "#006a4a" },
    { key: "invFX",     label: "Inv FX",     color: "#8a4a00" },
    { key: "other",     label: "Other",      color: "#555" },
  ];

  const emptyMonth = () => ({ empLKR:"", empFX:"", bizLKR:"", bizFX:"", invLKR:"", invFX:"", other:"" });
  const [monthlyData, setMonthlyData] = useState(() => Array(12).fill(null).map(emptyMonth));
  const [useMonthly, setUseMonthly] = useState(false); // whether monthly breakdown drives the annual totals

  const updateMonth = (mIdx, key, val) => {
    setMonthlyData(prev => {
      const next = prev.map((m, i) => i === mIdx ? { ...m, [key]: val } : m);
      return next;
    });
  };

  // Annual totals from monthly data
  const monthlyTotals = INCOME_CATS.reduce((acc, cat) => {
    acc[cat.key] = monthlyData.reduce((s, m) => s + n(m[cat.key]), 0);
    return acc;
  }, {});
  const hasMonthlyData = Object.values(monthlyTotals).some(v => v > 0);

  // Manual annual income fields (used when not using monthly breakdown)
  const [empIncomeLKR, setEmpIncomeLKR] = useState("");
  const [empIncomeFX, setEmpIncomeFX] = useState("");
  const [bizIncomeLKR, setBizIncomeLKR] = useState("");
  const [bizIncomeFX, setBizIncomeFX] = useState("");
  const [investIncomeLKR, setInvestIncomeLKR] = useState("");
  const [investIncomeFX, setInvestIncomeFX] = useState("");
  const [otherIncome, setOtherIncome] = useState("");

  // Effective annual income — monthly totals take priority if monthly data entered
  const effEmpLKR   = hasMonthlyData ? monthlyTotals.empLKR  : n(empIncomeLKR);
  const effEmpFX    = hasMonthlyData ? monthlyTotals.empFX   : n(empIncomeFX);
  const effBizLKR   = hasMonthlyData ? monthlyTotals.bizLKR  : n(bizIncomeLKR);
  const effBizFX    = hasMonthlyData ? monthlyTotals.bizFX   : n(bizIncomeFX);
  const effInvLKR   = hasMonthlyData ? monthlyTotals.invLKR  : n(investIncomeLKR);
  const effInvFX    = hasMonthlyData ? monthlyTotals.invFX   : n(investIncomeFX);
  const effOther    = hasMonthlyData ? monthlyTotals.other   : n(otherIncome);

  const [foreignRemittedViaBank, setForeignRemittedViaBank] = useState("yes");

  const [rentRelief, setRentRelief] = useState("");
  const [solarRelief, setSolarRelief] = useState("");
  const [donationCharity, setDonationCharity] = useState("");
  const [housingLoanInt, setHousingLoanInt] = useState("");
  const [educationExp, setEducationExp] = useState("");
  const [healthExp, setHealthExp] = useState("");
  const [lifeInsurance, setLifeInsurance] = useState("");
  const [otherQP, setOtherQP] = useState("");

  const [apit, setApit] = useState("");
  const [aitDeducted, setAitDeducted] = useState("");
  const [whtDeducted, setWhtDeducted] = useState("");
  const [setPaymentsVal, setSetPaymentsVal] = useState("");
  const [foreignTaxCredit, setForeignTaxCredit] = useState("");

  const [terminalBenefitTax, setTerminalBenefitTax] = useState("");
  const [capitalGainTax, setCapitalGainTax] = useState("");
  const [finalWHTNotDeducted, setFinalWHTNotDeducted] = useState("");

  const [exemptIncome, setExemptIncome] = useState("");
  const [foreignRemittanceAmt, setForeignRemittanceAmt] = useState("");
  const [immovableProp, setImmovableProp] = useState("");
  const [movableProp, setMovableProp] = useState("");
  const [liabilities, setLiabilities] = useState("");

  const [declarantName, setDeclarantName] = useState("");
  const [declDate, setDeclDate] = useState("");

  // ── CALCULATIONS ──
  const hasFX = taxYear === "2025/2026";
  const totalForeignIncome = effEmpFX + effBizFX + effInvFX;
  const fxViaBank = hasFX && foreignRemittedViaBank === "yes" && totalForeignIncome > 0;

  const cage10 = effEmpLKR + effEmpFX;
  const cage20 = effBizLKR + effBizFX;
  const cage30 = effInvLKR + effInvFX;
  const cage40 = effOther;
  const cage50 = cage10 + cage20 + cage30 + cage40;

  const cage60 = n(rentRelief);
  const cage70 = n(solarRelief);
  const cage80 = cfg.personalRelief;
  const cage90 = cage60 + cage70 + cage80;
  const cage100 = n(donationCharity) + n(housingLoanInt) + n(educationExp) + n(healthExp) + n(lifeInsurance) + n(otherQP);
  const cage110 = cage90 + cage100;

  // cage120 = total taxable income (assessable − deductions), always includes FX
  const cage120 = Math.max(0, cage50 - cage110);

  // ── CORE TAX SPLIT LOGIC (taxpayer-beneficial) ──
  let cage150 = 0;
  let cage155 = 0;
  let splitBreakdown = [];

  if (fxViaBank) {
    // Local gross = LKR-only portions of all income categories
    const localGross  = effEmpLKR + effBizLKR + effInvLKR + effOther;
    const foreignGross = totalForeignIncome;
    const deductions = cage110;

    // Relief absorbed by local first, remainder against foreign
    const reliefUsedByLocal = Math.min(deductions, localGross);
    const reliefRemainder   = Math.max(0, deductions - reliefUsedByLocal);
    const localTaxable      = Math.max(0, localGross  - reliefUsedByLocal);
    const foreignTaxable    = Math.max(0, foreignGross - reliefRemainder);

    const split = calcSplitTax(localTaxable, foreignTaxable, cfg.slabs);
    cage150 = split.localTax;
    cage155 = split.foreignTax;
    splitBreakdown = split.slabBreakdown;
  } else {
    // No FX via bank — all taxable income at normal progressive rates
    cage150 = calcTaxOnSlabs(cage120, cfg.slabs);
    let rem = cage120;
    for (const slab of cfg.slabs) {
      if (rem <= 0) break;
      const slabSpace = slab.limit === Infinity ? rem : slab.limit;
      const chunk = Math.min(rem, slabSpace);
      splitBreakdown.push({ label: slab.label, rate: slab.rate, localChunk: chunk, foreignChunk: 0, effectiveForeignRate: null, localTaxHere: chunk * slab.rate, foreignTaxHere: 0, isFlatRow: false });
      rem -= chunk;
    }
  }

  const cage130 = n(terminalBenefitTax);
  const cage140 = n(capitalGainTax);
  const cage160 = n(finalWHTNotDeducted);
  const cage170 = cage130 + cage140 + cage150 + cage155 + cage160;

  const cage180 = n(apit) + n(aitDeducted) + n(whtDeducted) + n(setPaymentsVal) + n(foreignTaxCredit);
  const cage190 = cage170 > cage180 ? cage170 - cage180 : 0;
  const cage200 = cage180 > cage170 ? cage180 - cage170 : 0;

  // ── DATA ENTRY ──
  if (step === 0) {
    return (
      <div style={{ minHeight: "100vh", background: "linear-gradient(135deg, #1a3a1c 0%, #2d5a30 50%, #1a3a1c 100%)", fontFamily: "'Georgia', serif", padding: "24px 16px" }}>
        <div style={{ maxWidth: 800, margin: "0 auto" }}>
          <div style={{ textAlign: "center", marginBottom: 20 }}>
            <div style={{ display: "flex", justifyContent: "center", alignItems: "center", gap: 14, marginBottom: 10 }}>
              <div style={{ width: 52, height: 52, background: "#c8a84b", borderRadius: "50%", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 26 }}>🦁</div>
              <div>
                <div style={{ color: "#c8a84b", fontSize: 10, letterSpacing: 3, textTransform: "uppercase", fontFamily: "sans-serif" }}>Democratic Socialist Republic of Sri Lanka</div>
                <div style={{ color: "#fff", fontSize: 20, fontWeight: 700 }}>Inland Revenue Department</div>
                <div style={{ color: "#c8a84b", fontSize: 12, fontFamily: "sans-serif" }}>Return of Income — Individual | Form Asmt_IIT_001_E</div>
              </div>
            </div>
            <div style={{ display: "inline-flex", background: "#1a3a1c", border: "1px solid #c8a84b", borderRadius: 6, overflow: "hidden", marginTop: 6 }}>
              {Object.keys(TAX_CONFIG).map(yr => (
                <button key={yr} onClick={() => setTaxYear(yr)} style={{
                  padding: "7px 22px", fontSize: 13, fontFamily: "sans-serif", cursor: "pointer", border: "none",
                  background: taxYear === yr ? "#c8a84b" : "transparent",
                  color: taxYear === yr ? "#1a3a1c" : "#c8a84b", fontWeight: taxYear === yr ? 700 : 400,
                }}>Y/A {yr}</button>
              ))}
            </div>
          </div>

          <div style={{ background: "#fff", borderRadius: 8, overflow: "hidden", boxShadow: "0 8px 40px rgba(0,0,0,0.4)" }}>
            <div style={{ background: "#2c4a2e", padding: "8px 16px", color: "#c8a84b", fontWeight: 700, fontSize: 13 }}>TAXPAYER INFORMATION</div>
            <div style={{ padding: "12px 16px", display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
              {[["Taxpayer Identification Number (TIN)", tin, setTin, "full"], ["Full Name", name, setName, "full"],
                ["NIC / Passport Number", nic, setNic], ["Email Address", email, setEmail],
                ["Phone Number", phone, setPhone], ["Mobile Number", mobile, setMobile]
              ].map(([label, val, setter, span]) => (
                <div key={label} style={{ gridColumn: span === "full" ? "1/-1" : "auto" }}>
                  <label style={{ fontSize: 11, color: "#555", fontFamily: "sans-serif", display: "block", marginBottom: 3 }}>{label}</label>
                  <input value={val} onChange={e => setter(e.target.value)}
                    style={{ width: "100%", padding: "6px 8px", border: "1px solid #ccc", borderRadius: 4, fontSize: 13, fontFamily: "sans-serif", boxSizing: "border-box" }} />
                </div>
              ))}
              <div style={{ gridColumn: "1/-1" }}>
                <label style={{ fontSize: 11, color: "#555", fontFamily: "sans-serif", display: "block", marginBottom: 3 }}>Address</label>
                <textarea value={address} onChange={e => setAddress(e.target.value)} rows={2}
                  style={{ width: "100%", padding: "6px 8px", border: "1px solid #ccc", borderRadius: 4, fontSize: 13, fontFamily: "sans-serif", boxSizing: "border-box", resize: "vertical" }} />
              </div>
              <div style={{ display: "flex", gap: 20, alignItems: "center" }}>
                <label style={{ fontSize: 12, fontFamily: "sans-serif", color: "#444" }}>Status:</label>
                {["resident", "non-resident"].map(v => (
                  <label key={v} style={{ fontSize: 12, fontFamily: "sans-serif", display: "flex", gap: 4, cursor: "pointer" }}>
                    <input type="radio" value={v} checked={resident === v} onChange={() => setResident(v)} />
                    {v === "resident" ? "Resident" : "Non-Resident"}
                  </label>
                ))}
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <input type="checkbox" id="sc" checked={seniorCitizen} onChange={e => setSeniorCitizen(e.target.checked)} />
                <label htmlFor="sc" style={{ fontSize: 12, fontFamily: "sans-serif", color: "#444", cursor: "pointer" }}>Senior Citizen</label>
              </div>
            </div>

            <SectionHeader>SECTION 01 — PART A: INCOME LIABLE TO TAX</SectionHeader>
            <div style={{ padding: "4px 16px 8px" }}>

              {/* Cage 10 — Employment Income */}
              <div style={{ borderBottom: "1px solid #d0d0c0", padding: "6px 0 4px" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 2 }}>
                  <span style={{ fontFamily: "monospace", fontSize: 11, color: "#888", minWidth: 32 }}>10</span>
                  <span style={{ flex: 1, fontSize: 13, fontWeight: 600, color: "#222" }}>Employment Income (Schedule 1)</span>
                  <span style={{ width: 155, textAlign: "right", fontFamily: "'Courier New', monospace", fontSize: 13, paddingRight: 6, fontWeight: 600, color: "#2c4a2e" }}>
                    {n(empIncomeLKR) + n(empIncomeFX) > 0 ? fmt(n(empIncomeLKR) + n(empIncomeFX)) : ""}
                  </span>
                </div>
                <div style={{ paddingLeft: 40, borderLeft: "3px solid #e0e0c8", marginLeft: 14 }}>
                  <InputRow label="Income in LKR" sub="Salary, wages, non-cash benefits received in Sri Lankan Rupees" value={empIncomeLKR} onChange={setEmpIncomeLKR} />
                  {hasFX && <InputRow label="Income in Foreign Currency" sub="Employment income received in foreign currency" value={empIncomeFX} onChange={setEmpIncomeFX} highlight />}
                </div>
              </div>

              {/* Cage 20 — Business Income */}
              <div style={{ borderBottom: "1px solid #d0d0c0", padding: "6px 0 4px" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 2 }}>
                  <span style={{ fontFamily: "monospace", fontSize: 11, color: "#888", minWidth: 32 }}>20</span>
                  <span style={{ flex: 1, fontSize: 13, fontWeight: 600, color: "#222" }}>Business Income (Schedule 2)</span>
                  <span style={{ width: 155, textAlign: "right", fontFamily: "'Courier New', monospace", fontSize: 13, paddingRight: 6, fontWeight: 600, color: "#2c4a2e" }}>
                    {n(bizIncomeLKR) + n(bizIncomeFX) > 0 ? fmt(n(bizIncomeLKR) + n(bizIncomeFX)) : ""}
                  </span>
                </div>
                <div style={{ paddingLeft: 40, borderLeft: "3px solid #e0e0c8", marginLeft: 14 }}>
                  <InputRow label="Income in LKR" sub="Business profits received in Sri Lankan Rupees" value={bizIncomeLKR} onChange={setBizIncomeLKR} />
                  {hasFX && <InputRow label="Income in Foreign Currency" sub="Freelance, consulting, export services income in foreign currency" value={bizIncomeFX} onChange={setBizIncomeFX} highlight />}
                </div>
              </div>

              {/* Cage 30 — Investment Income */}
              <div style={{ borderBottom: "1px solid #d0d0c0", padding: "6px 0 4px" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 2 }}>
                  <span style={{ fontFamily: "monospace", fontSize: 11, color: "#888", minWidth: 32 }}>30</span>
                  <span style={{ flex: 1, fontSize: 13, fontWeight: 600, color: "#222" }}>Investment Income (Schedule 3)</span>
                  <span style={{ width: 155, textAlign: "right", fontFamily: "'Courier New', monospace", fontSize: 13, paddingRight: 6, fontWeight: 600, color: "#2c4a2e" }}>
                    {n(investIncomeLKR) + n(investIncomeFX) > 0 ? fmt(n(investIncomeLKR) + n(investIncomeFX)) : ""}
                  </span>
                </div>
                <div style={{ paddingLeft: 40, borderLeft: "3px solid #e0e0c8", marginLeft: 14 }}>
                  <InputRow label="Income in LKR" sub="Interest, dividends, rent received in Sri Lankan Rupees" value={investIncomeLKR} onChange={setInvestIncomeLKR} />
                  {hasFX && <InputRow label="Income in Foreign Currency" sub="Dividends, interest or rent received in foreign currency" value={investIncomeFX} onChange={setInvestIncomeFX} highlight />}
                </div>
              </div>
              <InputRow cage="40" label="Other Income" sub="Schedule 4" value={otherIncome} onChange={setOtherIncome} />

              {/* Foreign remittance question — shown when FX amounts entered */}
              {hasFX && totalForeignIncome > 0 && (
                <div style={{ margin: "10px 0 6px", padding: "12px 14px", background: "#eef5ff", border: "2px solid #4a90d9", borderRadius: 6 }}>
                  <div style={{ fontSize: 13, fontWeight: 700, color: "#1a4a8a", marginBottom: 6 }}>
                    🌐 Foreign Currency Income — Rs. {fmtInt(totalForeignIncome)} — Amendment Act No. 02 of 2025
                  </div>
                  <div style={{ fontSize: 11, fontFamily: "sans-serif", color: "#444", lineHeight: 1.6, marginBottom: 10 }}>
                    If remitted via a Sri Lankan bank → taxed at <strong>max 15%</strong> (local fills slabs first, foreign fills remainder at min(slab%, 15%), balance at 15% flat).<br />
                    If NOT remitted via bank → added to normal income, taxed at progressive rates up to 36%.
                  </div>
                  <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 16 }}>
                    <span style={{ fontSize: 12, fontFamily: "sans-serif", color: "#333", flex: 1 }}>Was this income remitted to Sri Lanka through a licensed bank?</span>
                    {["yes", "no"].map(v => (
                      <label key={v} style={{ fontSize: 12, fontFamily: "sans-serif", display: "flex", gap: 5, cursor: "pointer", fontWeight: v === foreignRemittedViaBank ? 700 : 400, color: v === foreignRemittedViaBank ? "#1a4a8a" : "#444" }}>
                        <input type="radio" name="fxbank" value={v} checked={foreignRemittedViaBank === v} onChange={() => setForeignRemittedViaBank(v)} />
                        {v === "yes" ? "✅ Yes — max 15% applies" : "⚠️ No — progressive rates up to 36%"}
                      </label>
                    ))}
                  </div>
                  <div style={{ marginTop: 8, padding: "7px 10px", borderRadius: 4, fontSize: 12, fontFamily: "sans-serif", lineHeight: 1.6, background: fxViaBank ? "#e8f5e9" : "#fff3e0", border: `1px solid ${fxViaBank ? "#81c784" : "#ffb74d"}` }}>
                    {fxViaBank
                      ? <><strong>✅ Taxpayer-beneficial allocation:</strong> Local tax (Cage 150) = <strong>Rs. {fmtInt(cage150)}</strong> &nbsp;|&nbsp; Foreign tax (Cage 155) = <strong>Rs. {fmtInt(cage155)}</strong> &nbsp;|&nbsp; Total = <strong>Rs. {fmtInt(cage150 + cage155)}</strong></>
                      : `⚠️ Rs. ${fmtInt(totalForeignIncome)} taxed at progressive rates — included in Cages 10 & 20 above.`}
                  </div>
                </div>
              )}

              <DisplayRow cage="50" label="ASSESSABLE INCOME (10+20+30+40)" value={cage50} bold shade />
            </div>

            <SectionHeader>SECTION 01 — PART B: DEDUCTIONS FROM ASSESSABLE INCOME</SectionHeader>
            <div style={{ padding: "4px 16px 8px" }}>
              <SubHeader>Reliefs</SubHeader>
              <InputRow cage="60" label="Relief for Rent Income" sub="25% of rental income or actual expenses — Schedule 3" value={rentRelief} onChange={setRentRelief} />
              <InputRow cage="70" label="Relief on Resident's Solar Panel" sub="Schedule 5" value={solarRelief} onChange={setSolarRelief} />
              <DisplayRow cage="80" label={`Personal Relief — Y/A ${taxYear} (Rs. ${fmtInt(cfg.personalRelief)})`} value={cage80} indent />
              <DisplayRow cage="90" label="Total Reliefs (60+70+80)" value={cage90} bold shade />
              <SubHeader>Qualifying Payments (Schedule 5)</SubHeader>
              <InputRow label="Donations to approved charities / Government" value={donationCharity} onChange={setDonationCharity} />
              <InputRow label="Housing loan interest" value={housingLoanInt} onChange={setHousingLoanInt} />
              <InputRow label="Education expenses" value={educationExp} onChange={setEducationExp} />
              <InputRow label="Health expenses" value={healthExp} onChange={setHealthExp} />
              <InputRow label="Life insurance premiums" value={lifeInsurance} onChange={setLifeInsurance} />
              <InputRow label="Other qualifying payments" value={otherQP} onChange={setOtherQP} />
              <DisplayRow cage="100" label="Total Qualifying Payments" value={cage100} indent />
              <DisplayRow cage="110" label="Total Deductions from Assessable Income (90+100)" value={cage110} bold shade />
              <DisplayRow cage="120" label="TAXABLE INCOME (50−110)" value={cage120} bold shade />
            </div>

            <SectionHeader>SECTION 01 — PART C: CALCULATION OF TAX PAYABLE</SectionHeader>
            <div style={{ padding: "4px 16px 8px" }}>
              <InputRow cage="130" label="Tax on Terminal Benefits" sub="Schedule 8" value={terminalBenefitTax} onChange={setTerminalBenefitTax} />
              <InputRow cage="140" label="Tax on Gain on Realization of Investment Assets" sub="Schedule 8 — CGT at 10%" value={capitalGainTax} onChange={setCapitalGainTax} />
              <DisplayRow cage="150" label="Tax on Balance Taxable Income (progressive slabs)" value={cage150} indent />
              {hasFX && (
                <DisplayRow cage="155" label="Tax on Foreign Currency Income — capped at 15% (Amdt. Act 2025)" value={fxViaBank && cage155 > 0 ? cage155 : null} indent highlight />
              )}
              <InputRow cage="160" label="Tax on Final Withholding Payments (WHT not deducted)" sub="Schedule 8" value={finalWHTNotDeducted} onChange={setFinalWHTNotDeducted} />
              <DisplayRow cage="170" label={`Total Tax Payable (130+140+150${hasFX ? "+155" : ""}+160)`} value={cage170} bold shade />
              <SubHeader>Less: Tax Credits (Schedule 9)</SubHeader>
              <InputRow label="APIT deducted by employer (T10 certificate)" value={apit} onChange={setApit} />
              <InputRow label="AIT deducted on interest income" value={aitDeducted} onChange={setAitDeducted} />
              <InputRow label="WHT deducted at source" value={whtDeducted} onChange={setWhtDeducted} />
              <InputRow label="SET payments made" value={setPaymentsVal} onChange={setSetPaymentsVal} />
              <InputRow label="Foreign Tax Credit (taxes paid abroad on foreign income)" value={foreignTaxCredit} onChange={setForeignTaxCredit} />
              <DisplayRow cage="180" label="Total Tax Credits" value={cage180} indent />
              <DisplayRow cage="190" label="BALANCE TAX PAYABLE (170 > 180)" value={cage190 > 0 ? cage190 : null} bold shade />
              <DisplayRow cage="200" label="REFUND CLAIMED (180 > 170)" value={cage200 > 0 ? cage200 : null} bold shade />
            </div>

            <SectionHeader>SECTION 01 — PART D: EXEMPT / EXCLUDED INCOME</SectionHeader>
            <div style={{ padding: "4px 16px 8px" }}>
              <InputRow cage="210" label="Total Exempt / Excluded Income" sub="(115+216+317)" value={exemptIncome} onChange={setExemptIncome} />
              <InputRow cage="210A" label="Foreign Currency Remitted to Sri Lanka" sub="(406.a+406.b+406.c+406.d=406.e)" value={foreignRemittanceAmt} onChange={setForeignRemittanceAmt} />
            </div>

            <SectionHeader>STATEMENT OF ASSETS &amp; LIABILITIES — as at 31.03.{taxYear.split("/")[1]}</SectionHeader>
            <div style={{ padding: "4px 16px 8px" }}>
              <InputRow label="Total Immovable Properties (A)" sub="Land, buildings inside or outside Sri Lanka" value={immovableProp} onChange={setImmovableProp} />
              <InputRow label="Total Movable Properties (B)" sub="Vehicles, deposits, shares, cash, gold, etc." value={movableProp} onChange={setMovableProp} />
              <InputRow label="Total Liabilities (D)" sub="Loans and amounts payable" value={liabilities} onChange={setLiabilities} />
            </div>

            <SectionHeader>SECTION 02 — DECLARATION</SectionHeader>
            <div style={{ padding: "12px 16px" }}>
              <div style={{ fontSize: 12, fontFamily: "sans-serif", color: "#444", background: "#f8f5e8", border: "1px solid #ddd", borderRadius: 4, padding: "8px", marginBottom: 10, lineHeight: 1.6 }}>
                I declare to the best of my knowledge and belief that all particulars furnished in the Return of Income are true, correct and complete.
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <div>
                  <label style={{ fontSize: 11, color: "#555", fontFamily: "sans-serif", display: "block", marginBottom: 3 }}>Full Name of Declarant</label>
                  <input value={declarantName} onChange={e => setDeclarantName(e.target.value)}
                    style={{ width: "100%", padding: "6px 8px", border: "1px solid #ccc", borderRadius: 4, fontSize: 13, fontFamily: "sans-serif", boxSizing: "border-box" }} />
                </div>
                <div>
                  <label style={{ fontSize: 11, color: "#555", fontFamily: "sans-serif", display: "block", marginBottom: 3 }}>Date</label>
                  <input type="date" value={declDate} onChange={e => setDeclDate(e.target.value)}
                    style={{ width: "100%", padding: "6px 8px", border: "1px solid #ccc", borderRadius: 4, fontSize: 13, fontFamily: "sans-serif", boxSizing: "border-box" }} />
                </div>
              </div>
            </div>

            {/* Summary */}
            <div style={{ background: "#f0ede0", padding: "12px 16px", borderTop: "2px solid #2c4a2e" }}>
              <div style={{ fontFamily: "sans-serif", fontSize: 12, fontWeight: 600, color: "#444", marginBottom: 8 }}>Tax Summary Preview — Y/A {taxYear}</div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 8 }}>
                {[
                  ["Assessable Income", cage50],
                  ["Taxable Income", cage120],
                  ["Tax (Progressive Slabs)", cage150],
                  ...(hasFX && totalForeignIncome > 0 ? [["Foreign Income Tax 15%", cage155]] : []),
                  ["Total Tax Payable", cage170],
                  [cage190 > 0 ? "Tax to Pay" : "Refund Claimed", cage190 > 0 ? cage190 : cage200],
                ].map(([lbl, val]) => (
                  <div key={lbl} style={{ background: "#fff", borderRadius: 6, padding: "8px 10px", border: "1px solid #d0cdb0" }}>
                    <div style={{ fontSize: 10, color: "#666", fontFamily: "sans-serif" }}>{lbl}</div>
                    <div style={{ fontSize: 15, fontWeight: 700, fontFamily: "'Courier New', monospace", color: "#2c4a2e" }}>Rs. {fmtInt(val)}</div>
                  </div>
                ))}
              </div>
            </div>

            <div style={{ padding: 16, display: "flex", justifyContent: "center", gap: 12, flexWrap: "wrap" }}>
              <button onClick={() => setStep(2)} style={{ background: "#1a4a8a", color: "#fff", border: "2px solid #4a90d9", padding: "12px 28px", fontSize: 14, fontWeight: 700, cursor: "pointer", borderRadius: 6, letterSpacing: 0.5, fontFamily: "sans-serif" }}>
                📅 Monthly Breakdown
                {hasMonthlyData && <span style={{ marginLeft: 8, background: "#4a90d9", borderRadius: 10, padding: "1px 8px", fontSize: 11 }}>✓ Data entered</span>}
              </button>
              <button onClick={() => setStep(1)} style={{ background: "#2c4a2e", color: "#c8a84b", border: "2px solid #c8a84b", padding: "12px 28px", fontSize: 14, fontWeight: 700, cursor: "pointer", borderRadius: 6, letterSpacing: 0.5, fontFamily: "sans-serif" }}>
                GENERATE TAX RETURN →
              </button>
            </div>
          </div>

          <div style={{ textAlign: "center", color: "#a8c8aa", fontSize: 11, marginTop: 14, fontFamily: "sans-serif" }}>
            {taxYear === "2025/2026"
              ? "Y/A 2025/2026 · Personal Relief Rs. 1,800,000 · Slabs 6%–36% · Foreign Income 15% (Amdt. Act No. 02 of 2025)"
              : "Y/A 2024/2025 · Personal Relief Rs. 1,200,000 · Tax Slabs 6%–36%"}
            {" "}· Due: {cfg.dueDate} · www.ird.gov.lk
          </div>
        </div>
      </div>
    );
  }

  // ── MONTHLY BREAKDOWN PAGE ──
  if (step === 2) {
    const monthTotals = monthlyData.map(m => ({
      empLKR: n(m.empLKR), empFX: n(m.empFX),
      bizLKR: n(m.bizLKR), bizFX: n(m.bizFX),
      invLKR: n(m.invLKR), invFX: n(m.invFX),
      other: n(m.other),
      get totalLKR() { return this.empLKR + this.bizLKR + this.invLKR + this.other; },
      get totalFX()  { return this.empFX + this.bizFX + this.invFX; },
      get total()    { return this.totalLKR + this.totalFX; },
    }));

    const annualTotals = {
      empLKR: monthTotals.reduce((s,m) => s+m.empLKR, 0),
      empFX:  monthTotals.reduce((s,m) => s+m.empFX,  0),
      bizLKR: monthTotals.reduce((s,m) => s+m.bizLKR, 0),
      bizFX:  monthTotals.reduce((s,m) => s+m.bizFX,  0),
      invLKR: monthTotals.reduce((s,m) => s+m.invLKR, 0),
      invFX:  monthTotals.reduce((s,m) => s+m.invFX,  0),
      other:  monthTotals.reduce((s,m) => s+m.other,  0),
      get totalLKR() { return this.empLKR+this.bizLKR+this.invLKR+this.other; },
      get totalFX()  { return this.empFX+this.bizFX+this.invFX; },
      get total()    { return this.totalLKR+this.totalFX; },
    };

    const mnths = taxYear === "2025/2026"
      ? ["Apr 2025","May 2025","Jun 2025","Jul 2025","Aug 2025","Sep 2025","Oct 2025","Nov 2025","Dec 2025","Jan 2026","Feb 2026","Mar 2026"]
      : ["Apr 2024","May 2024","Jun 2024","Jul 2024","Aug 2024","Sep 2024","Oct 2024","Nov 2024","Dec 2024","Jan 2025","Feb 2025","Mar 2025"];

    const MInput = ({ val, onChange }) => (
      <input type="number" min="0" value={val} onChange={e => onChange(e.target.value)}
        style={{ width: "100%", padding: "3px 4px", border: "1px solid #ccc", borderRadius: 3,
          fontFamily: "monospace", fontSize: 11, textAlign: "right", background: "#fffef5", boxSizing: "border-box" }}
        placeholder="0" />
    );

    const colStyle = { border: "1px solid #ddd", padding: "4px 5px", fontSize: 11, textAlign: "right", fontFamily: "monospace" };
    const hdStyle  = { border: "1px solid #aaa", padding: "5px 5px", fontSize: 10, textAlign: "center", background: "#2c4a2e", color: "#fff", fontWeight: 700 };
    const fxHd    = { ...hdStyle, background: "#1a4a8a" };
    const totStyle = { ...colStyle, fontWeight: 700, background: "#f0ede0" };
    const fxColStyle = { ...colStyle, background: "#f0f5ff" };

    return (
      <div style={{ minHeight: "100vh", background: "#e8e4d8", padding: "16px", fontFamily: "Arial, sans-serif" }}>
        {/* Toolbar */}
        <div style={{ maxWidth: 1100, margin: "0 auto 14px", display: "flex", gap: 10, alignItems: "center", background: "#1a4a8a", padding: "10px 16px", borderRadius: 6 }}>
          <button onClick={() => setStep(0)} style={{ background: "transparent", color: "#fff", border: "1px solid #4a90d9", padding: "6px 16px", cursor: "pointer", borderRadius: 4, fontSize: 13, fontFamily: "sans-serif" }}>← Back to Form</button>
          <div style={{ flex: 1, color: "#fff", fontSize: 14, fontFamily: "sans-serif", fontWeight: 600 }}>
            📅 Monthly Income Breakdown — {name || "Taxpayer"} | Y/A {taxYear}
          </div>
          <button onClick={() => { setStep(0); }} style={{ background: "#4a90d9", color: "#fff", border: "none", padding: "8px 18px", cursor: "pointer", borderRadius: 4, fontSize: 13, fontFamily: "sans-serif", fontWeight: 700 }}>
            ✓ Save & Return to Form
          </button>
          <button onClick={() => setStep(1)} style={{ background: "#2c4a2e", color: "#c8a84b", border: "1px solid #c8a84b", padding: "8px 18px", cursor: "pointer", borderRadius: 4, fontSize: 13, fontFamily: "sans-serif", fontWeight: 700 }}>
            Generate Return →
          </button>
        </div>

        <div style={{ maxWidth: 1100, margin: "0 auto" }}>
          {/* Info banner */}
          <div style={{ background: "#ddeeff", border: "1px solid #4a90d9", borderRadius: 6, padding: "10px 14px", marginBottom: 14, fontSize: 12, fontFamily: "sans-serif", lineHeight: 1.6 }}>
            <strong>📌 Monthly Income Breakdown</strong> — Enter your income month by month for Y/A {taxYear} (April → March).
            Annual totals automatically feed into the tax return. <span style={{ color: "#1a4a8a" }}>Blue columns = Foreign Currency income.</span>
            {hasMonthlyData && <span style={{ color: "#2c4a2e", fontWeight: 700 }}> &nbsp;✓ Annual totals are currently being sourced from this monthly breakdown.</span>}
          </div>

          {/* Monthly Entry Table */}
          <div style={{ background: "#fff", borderRadius: 8, overflow: "auto", boxShadow: "0 4px 20px rgba(0,0,0,0.15)", marginBottom: 16 }}>
            <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 900 }}>
              <thead>
                <tr>
                  <th style={{ ...hdStyle, background: "#333", width: 75, textAlign: "left", paddingLeft: 8 }}>Month</th>
                  <th style={hdStyle}>Emp LKR</th>
                  <th style={fxHd}>Emp FX</th>
                  <th style={hdStyle}>Biz LKR</th>
                  <th style={fxHd}>Biz FX</th>
                  <th style={hdStyle}>Invest LKR</th>
                  <th style={fxHd}>Invest FX</th>
                  <th style={hdStyle}>Other</th>
                  <th style={{ ...hdStyle, background: "#555" }}>Total LKR</th>
                  <th style={{ ...fxHd, background: "#003a8a" }}>Total FX</th>
                  <th style={{ ...hdStyle, background: "#111" }}>Month Total</th>
                </tr>
              </thead>
              <tbody>
                {monthlyData.map((m, i) => {
                  const mt = monthTotals[i];
                  const isEven = i % 2 === 0;
                  const rowBg = isEven ? "#fafaf8" : "#fff";
                  return (
                    <tr key={i} style={{ background: rowBg }}>
                      <td style={{ border: "1px solid #ddd", padding: "4px 8px", fontSize: 12, fontWeight: 600, color: "#333", background: isEven ? "#f0ede0" : "#f8f5e8" }}>
                        {mnths[i]}
                      </td>
                      {[
                        ["empLKR", false], ["empFX", true],
                        ["bizLKR", false], ["bizFX", true],
                        ["invLKR", false], ["invFX", true],
                        ["other",  false],
                      ].map(([key, isFx]) => (
                        <td key={key} style={{ border: "1px solid #ddd", padding: "3px 4px", background: isFx ? "#f0f5ff" : rowBg, minWidth: 90 }}>
                          <MInput val={m[key]} onChange={val => updateMonth(i, key, val)} />
                        </td>
                      ))}
                      <td style={{ ...totStyle, background: isEven ? "#e8e4d0" : "#f0ede0", minWidth: 90 }}>{mt.totalLKR > 0 ? fmtInt(mt.totalLKR) : "—"}</td>
                      <td style={{ ...totStyle, background: isEven ? "#d8e4f8" : "#e0ecff", minWidth: 90, color: "#1a4a8a" }}>{mt.totalFX > 0 ? fmtInt(mt.totalFX) : "—"}</td>
                      <td style={{ ...totStyle, background: isEven ? "#d0d8c8" : "#dce8d4", minWidth: 100 }}>{mt.total > 0 ? fmtInt(mt.total) : "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
              {/* Annual totals row */}
              <tfoot>
                <tr style={{ background: "#2c4a2e" }}>
                  <td style={{ border: "1px solid #1a3a1c", padding: "6px 8px", fontSize: 12, fontWeight: 700, color: "#c8a84b" }}>ANNUAL</td>
                  {[
                    [annualTotals.empLKR, false], [annualTotals.empFX, true],
                    [annualTotals.bizLKR, false], [annualTotals.bizFX, true],
                    [annualTotals.invLKR, false], [annualTotals.invFX, true],
                    [annualTotals.other,  false],
                  ].map(([val, isFx], idx) => (
                    <td key={idx} style={{ border: "1px solid #1a3a1c", padding: "6px 4px", fontFamily: "monospace", fontSize: 12, fontWeight: 700, textAlign: "right", color: isFx ? "#a8c8ff" : "#c8a84b" }}>
                      {val > 0 ? fmtInt(val) : "—"}
                    </td>
                  ))}
                  <td style={{ border: "1px solid #1a3a1c", padding: "6px 4px", fontFamily: "monospace", fontSize: 12, fontWeight: 700, textAlign: "right", color: "#c8a84b" }}>{fmtInt(annualTotals.totalLKR)}</td>
                  <td style={{ border: "1px solid #1a3a1c", padding: "6px 4px", fontFamily: "monospace", fontSize: 12, fontWeight: 700, textAlign: "right", color: "#a8c8ff" }}>{fmtInt(annualTotals.totalFX)}</td>
                  <td style={{ border: "1px solid #1a3a1c", padding: "6px 4px", fontFamily: "monospace", fontSize: 13, fontWeight: 700, textAlign: "right", color: "#fff" }}>{fmtInt(annualTotals.total)}</td>
                </tr>
              </tfoot>
            </table>
          </div>

          {/* Summary Cards — links to tax return */}
          <div style={{ background: "#fff", borderRadius: 8, padding: "16px", boxShadow: "0 4px 20px rgba(0,0,0,0.12)", marginBottom: 16 }}>
            <div style={{ fontSize: 14, fontWeight: 700, color: "#2c4a2e", marginBottom: 12, fontFamily: "sans-serif" }}>
              Annual Income Summary → Linked to Tax Return
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 10, marginBottom: 12 }}>
              {[
                { label: "Employment Income", lkr: annualTotals.empLKR, fx: annualTotals.empFX, cage: "Cage 10" },
                { label: "Business Income",   lkr: annualTotals.bizLKR, fx: annualTotals.bizFX, cage: "Cage 20" },
                { label: "Investment Income", lkr: annualTotals.invLKR, fx: annualTotals.invFX, cage: "Cage 30" },
                { label: "Other Income",      lkr: annualTotals.other,  fx: 0,                  cage: "Cage 40" },
              ].map(({ label, lkr, fx, cage }) => (
                <div key={cage} style={{ border: "1px solid #d0d0b8", borderRadius: 6, padding: "10px 12px", background: "#fffef5" }}>
                  <div style={{ fontSize: 10, color: "#888", fontFamily: "sans-serif", marginBottom: 4 }}>{cage} — {label}</div>
                  <div style={{ fontSize: 12, fontFamily: "monospace", color: "#2c4a2e", marginBottom: 2 }}>
                    LKR: <strong>{lkr > 0 ? fmtInt(lkr) : "—"}</strong>
                  </div>
                  {fx > 0 && (
                    <div style={{ fontSize: 12, fontFamily: "monospace", color: "#1a4a8a" }}>
                      FX: <strong>{fmtInt(fx)}</strong>
                    </div>
                  )}
                  <div style={{ borderTop: "1px solid #e0e0c8", marginTop: 6, paddingTop: 4, fontSize: 13, fontFamily: "monospace", fontWeight: 700, color: "#333" }}>
                    {fmtInt(lkr + fx)}
                  </div>
                </div>
              ))}
            </div>

            {/* Tax return linkage summary */}
            <div style={{ background: "#f0ede0", borderRadius: 6, padding: "12px 14px", display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 10 }}>
              {[
                ["Assessable Income (Cage 50)", cage50],
                ["Personal Relief (Cage 80)", cage80],
                ["Taxable Income (Cage 120)", cage120],
                ["Local Tax — Cage 150", cage150],
                ...(fxViaBank ? [["Foreign Tax — Cage 155", cage155]] : []),
                ["Total Tax Payable (Cage 170)", cage170],
                [cage190 > 0 ? "Balance Tax Payable (Cage 190)" : "Refund Claimed (Cage 200)", cage190 > 0 ? cage190 : cage200],
              ].map(([lbl, val]) => (
                <div key={lbl} style={{ background: "#fff", borderRadius: 5, padding: "8px 10px", border: "1px solid #d0cdb0" }}>
                  <div style={{ fontSize: 10, color: "#666", fontFamily: "sans-serif" }}>{lbl}</div>
                  <div style={{ fontSize: 14, fontWeight: 700, fontFamily: "monospace", color: "#2c4a2e" }}>Rs. {fmtInt(val)}</div>
                </div>
              ))}
            </div>
          </div>

          {/* Monthly chart — simple bar visualisation */}
          <div style={{ background: "#fff", borderRadius: 8, padding: "16px", boxShadow: "0 4px 20px rgba(0,0,0,0.12)" }}>
            <div style={{ fontSize: 14, fontWeight: 700, color: "#2c4a2e", marginBottom: 12, fontFamily: "sans-serif" }}>Monthly Income Trend</div>
            {annualTotals.total > 0 ? (
              <div style={{ display: "flex", alignItems: "flex-end", gap: 6, height: 140, padding: "0 4px" }}>
                {monthTotals.map((mt, i) => {
                  const maxMonth = Math.max(...monthTotals.map(m => m.total), 1);
                  const lkrH = (mt.totalLKR / maxMonth) * 120;
                  const fxH  = (mt.totalFX  / maxMonth) * 120;
                  return (
                    <div key={i} style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", gap: 2 }}>
                      <div style={{ fontSize: 9, fontFamily: "monospace", color: "#555", marginBottom: 2 }}>
                        {mt.total > 0 ? (mt.total >= 1000000 ? `${(mt.total/1000000).toFixed(1)}M` : `${(mt.total/1000).toFixed(0)}k`) : ""}
                      </div>
                      <div style={{ width: "100%", display: "flex", flexDirection: "column", justifyContent: "flex-end", height: 120 }}>
                        {fxH > 0 && <div style={{ width: "100%", height: fxH, background: "#4a90d9", borderRadius: "3px 3px 0 0" }} title={`FX: Rs.${fmtInt(mt.totalFX)}`} />}
                        {lkrH > 0 && <div style={{ width: "100%", height: lkrH, background: "#2c4a2e", borderRadius: fxH > 0 ? 0 : "3px 3px 0 0" }} title={`LKR: Rs.${fmtInt(mt.totalLKR)}`} />}
                      </div>
                      <div style={{ fontSize: 9, color: "#555", fontFamily: "sans-serif", textAlign: "center", marginTop: 2 }}>{mnths[i].split(" ")[0]}</div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div style={{ textAlign: "center", color: "#aaa", fontSize: 13, fontFamily: "sans-serif", padding: "40px 0" }}>
                Enter monthly income above to see the trend chart
              </div>
            )}
            <div style={{ display: "flex", gap: 16, justifyContent: "center", marginTop: 10 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11, fontFamily: "sans-serif", color: "#555" }}>
                <div style={{ width: 14, height: 14, background: "#2c4a2e", borderRadius: 2 }} /> LKR Income
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11, fontFamily: "sans-serif", color: "#555" }}>
                <div style={{ width: 14, height: 14, background: "#4a90d9", borderRadius: 2 }} /> Foreign Currency Income
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ── PRINT VIEW ──
  const printDate = declDate ? (() => {
    const d = new Date(declDate);
    return `${String(d.getDate()).padStart(2,"0")} / ${String(d.getMonth()+1).padStart(2,"0")} / ${d.getFullYear()}`;
  })() : "";

  const TC = ({ children, w, bold, right, center, bg, colSpan, shade }) => (
    <td colSpan={colSpan} style={{
      border: "1px solid #ccc", padding: "3px 6px", width: w, fontSize: 12,
      fontWeight: bold ? 700 : 400, textAlign: right ? "right" : center ? "center" : "left",
      background: bg || (shade ? "#e8e8e8" : "transparent"),
      fontFamily: right ? "monospace" : "inherit",
    }}>{children}</td>
  );

  return (
    <div style={{ background: "#e8e4d8", minHeight: "100vh", padding: "20px 16px", fontFamily: "Arial, sans-serif" }}>
      <div style={{ maxWidth: 800, margin: "0 auto 14px", display: "flex", gap: 10, alignItems: "center", background: "#2c4a2e", padding: "10px 16px", borderRadius: 6 }}>
        <button onClick={() => setStep(0)} style={{ background: "transparent", color: "#c8a84b", border: "1px solid #c8a84b", padding: "6px 16px", cursor: "pointer", borderRadius: 4, fontSize: 13, fontFamily: "sans-serif" }}>← Edit</button>
        <div style={{ flex: 1, color: "#fff", fontSize: 14, fontFamily: "sans-serif", fontWeight: 600 }}>Tax Return — {name || "Taxpayer"} | Y/A {taxYear}</div>
        <button onClick={() => window.print()} style={{ background: "#c8a84b", color: "#2c4a2e", border: "none", padding: "8px 20px", cursor: "pointer", borderRadius: 4, fontSize: 13, fontFamily: "sans-serif", fontWeight: 700 }}>🖨 Print / Save PDF</button>
      </div>

      <div style={{ maxWidth: 800, margin: "0 auto", background: "#fff", border: "2px solid #333", padding: "18px 22px", fontFamily: "Arial, sans-serif", fontSize: 12, lineHeight: 1.4 }}>
        {/* Header */}
        <div style={{ border: "2px solid #333", marginBottom: 8, padding: "10px 12px" }}>
          <div style={{ display: "flex", alignItems: "flex-start", gap: 14 }}>
            <div style={{ textAlign: "center", minWidth: 65 }}>
              <div style={{ fontSize: 30 }}>🦁</div>
              <div style={{ fontSize: 8, fontWeight: 700, lineHeight: 1.4 }}>INLAND REVENUE<br />DEPARTMENT</div>
            </div>
            <div style={{ flex: 1 }}>
              <div style={{ fontWeight: 700, fontSize: 15, textAlign: "center" }}>RETURN OF INCOME - INDIVIDUAL</div>
              <div style={{ fontWeight: 700, fontSize: 12, textAlign: "center" }}>YEAR OF ASSESSMENT: {taxYear}</div>
              <div style={{ fontSize: 10, textAlign: "center", marginTop: 3 }}>Form No. — Asmt_IIT_001_E</div>
            </div>
            <div style={{ minWidth: 155, border: "1px solid #333", padding: "6px 8px", fontSize: 10 }}>
              <div style={{ fontWeight: 700, marginBottom: 3 }}>TIN</div>
              <div style={{ border: "1px solid #555", padding: "3px 6px", fontFamily: "monospace", fontSize: 13, letterSpacing: 2, minHeight: 20 }}>{tin}</div>
              <div style={{ marginTop: 5, display: "flex", gap: 10 }}>
                <label style={{ display: "flex", gap: 3, fontSize: 9 }}><input type="checkbox" checked={resident === "resident"} readOnly /> Resident</label>
                <label style={{ display: "flex", gap: 3, fontSize: 9 }}><input type="checkbox" checked={resident === "non-resident"} readOnly /> Non-Resident</label>
              </div>
              <div style={{ marginTop: 3, display: "flex", gap: 6, fontSize: 9 }}>
                <span>Senior Citizen:</span>
                <label style={{ display: "flex", gap: 2 }}><input type="checkbox" checked={seniorCitizen} readOnly /> Yes</label>
                <label style={{ display: "flex", gap: 2 }}><input type="checkbox" checked={!seniorCitizen} readOnly /> No</label>
              </div>
            </div>
          </div>
          <div style={{ marginTop: 8, display: "grid", gridTemplateColumns: "70px 1fr 70px 1fr", gap: 3, fontSize: 10 }}>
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
              <thead>
                <tr style={{ background: "#eee" }}>
                  <th style={{ border: "1px solid #ccc", padding: "3px 6px", width: 44, textAlign: "center", fontSize: 11 }}>Cage</th>
                  <th style={{ border: "1px solid #ccc", padding: "3px 6px", textAlign: "left", fontSize: 11 }}>Description</th>
                  <th style={{ border: "1px solid #ccc", padding: "3px 6px", width: 140, textAlign: "center", fontSize: 11 }}>Rs.</th>
                  <th style={{ border: "1px solid #ccc", padding: "3px 6px", width: 70, textAlign: "center", fontSize: 11 }}>Cents</th>
                </tr>
              </thead>
              <tbody>
                {[
                  ["10", "Employment Income (Schedule 1)", n(empIncomeLKR) + n(empIncomeFX)],
                  ["20", "Business Income (Schedule 2)", n(bizIncomeLKR) + n(bizIncomeFX)],
                  ["30", "Investment Income (Schedule 3)", n(investIncomeLKR) + n(investIncomeFX)],
                  ["40", "Other Income (Schedule 4)", cage40],
                ].map(([cage, label, val]) => (
                  <React.Fragment key={cage}>
                    <tr>
                      <TC center bold w={44}>{cage}</TC><TC>{label}</TC>
                      <TC right w={140}>{val > 0 ? fmtInt(val) : ""}</TC>
                      <TC right w={70}>{val > 0 ? "00" : ""}</TC>
                    </tr>
                    {cage === "10" && fxViaBank && (n(empIncomeLKR) > 0 || n(empIncomeFX) > 0) && <>
                      {n(empIncomeLKR) > 0 && <tr style={{ background: "#fafaf5" }}><TC w={44}></TC><TC><span style={{ paddingLeft: 16, fontSize: 10, color: "#555" }}>Income in LKR</span></TC><TC right style={{ fontSize: 10, color: "#555" }}>{fmtInt(n(empIncomeLKR))}</TC><TC right style={{ fontSize: 10, color: "#555" }}>00</TC></tr>}
                      {n(empIncomeFX) > 0 && <tr style={{ background: "#eef5ff" }}><TC w={44}></TC><TC><span style={{ paddingLeft: 16, fontSize: 10, color: "#1a4a8a" }}>Income in Foreign Currency</span></TC><TC right style={{ fontSize: 10, color: "#1a4a8a" }}>{fmtInt(n(empIncomeFX))}</TC><TC right style={{ fontSize: 10, color: "#1a4a8a" }}>00</TC></tr>}
                    </>}
                    {cage === "20" && fxViaBank && (n(bizIncomeLKR) > 0 || n(bizIncomeFX) > 0) && <>
                      {n(bizIncomeLKR) > 0 && <tr style={{ background: "#fafaf5" }}><TC w={44}></TC><TC><span style={{ paddingLeft: 16, fontSize: 10, color: "#555" }}>Income in LKR</span></TC><TC right style={{ fontSize: 10, color: "#555" }}>{fmtInt(n(bizIncomeLKR))}</TC><TC right style={{ fontSize: 10, color: "#555" }}>00</TC></tr>}
                      {n(bizIncomeFX) > 0 && <tr style={{ background: "#eef5ff" }}><TC w={44}></TC><TC><span style={{ paddingLeft: 16, fontSize: 10, color: "#1a4a8a" }}>Income in Foreign Currency</span></TC><TC right style={{ fontSize: 10, color: "#1a4a8a" }}>{fmtInt(n(bizIncomeFX))}</TC><TC right style={{ fontSize: 10, color: "#1a4a8a" }}>00</TC></tr>}
                    </>}
                    {cage === "30" && fxViaBank && (n(investIncomeLKR) > 0 || n(investIncomeFX) > 0) && <>
                      {n(investIncomeLKR) > 0 && <tr style={{ background: "#fafaf5" }}><TC w={44}></TC><TC><span style={{ paddingLeft: 16, fontSize: 10, color: "#555" }}>Income in LKR</span></TC><TC right style={{ fontSize: 10, color: "#555" }}>{fmtInt(n(investIncomeLKR))}</TC><TC right style={{ fontSize: 10, color: "#555" }}>00</TC></tr>}
                      {n(investIncomeFX) > 0 && <tr style={{ background: "#eef5ff" }}><TC w={44}></TC><TC><span style={{ paddingLeft: 16, fontSize: 10, color: "#1a4a8a" }}>Income in Foreign Currency</span></TC><TC right style={{ fontSize: 10, color: "#1a4a8a" }}>{fmtInt(n(investIncomeFX))}</TC><TC right style={{ fontSize: 10, color: "#1a4a8a" }}>00</TC></tr>}
                    </>}
                  </React.Fragment>
                ))}
                <tr>
                  <TC center bold shade>50</TC><TC bold shade>ASSESSABLE INCOME (10+20+30+40)</TC>
                  <TC right bold shade>{fmtInt(cage50)}</TC><TC right bold shade>00</TC>
                </tr>
              </tbody>
            </table>
          </div>

          {/* Part B */}
          <div style={{ borderBottom: "1px solid #aaa" }}>
            <div style={{ background: "#ddd", fontWeight: 700, padding: "3px 8px", fontSize: 11 }}>PART B – DEDUCTIONS FROM ASSESSABLE INCOME</div>
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <tbody>
                <tr><td colSpan={4} style={{ padding: "2px 8px", fontStyle: "italic", fontSize: 10, background: "#f9f9f9" }}>Reliefs</td></tr>
                {[
                  ["60", "Relief for Rent Income (Schedule 3)", cage60],
                  ["70", "Relief on Resident's Solar Panel (Schedule 5)", cage70],
                  ["80", `Personal Relief (Y/A ${taxYear})`, cage80],
                ].map(([cage, label, val]) => (
                  <tr key={cage}>
                    <TC center bold w={44}>{cage}</TC><TC>{label}</TC>
                    <TC right w={140}>{val > 0 ? fmtInt(val) : ""}</TC><TC right w={70}>{val > 0 ? "00" : ""}</TC>
                  </tr>
                ))}
                <tr><TC center bold shade>90</TC><TC bold shade>Total Reliefs (60+70+80)</TC><TC right bold shade>{fmtInt(cage90)}</TC><TC right bold shade>00</TC></tr>
                <tr>
                  <TC center bold>100</TC><TC>Qualifying Payments (Schedule 5)</TC>
                  <TC right>{cage100 > 0 ? fmtInt(cage100) : ""}</TC><TC right>{cage100 > 0 ? "00" : ""}</TC>
                </tr>
                <tr><TC center bold shade>110</TC><TC bold shade>Total Deductions from Assessable Income (90+100)</TC><TC right bold shade>{fmtInt(cage110)}</TC><TC right bold shade>00</TC></tr>
                <tr><TC center bold bg="#d0d8c8">120</TC><TC bold bg="#d0d8c8">TAXABLE INCOME (50−110)</TC><TC right bold bg="#d0d8c8">{fmtInt(cage120)}</TC><TC right bold bg="#d0d8c8">00</TC></tr>
              </tbody>
            </table>
          </div>

          {/* Part C */}
          <div style={{ borderBottom: "1px solid #aaa" }}>
            <div style={{ background: "#ddd", fontWeight: 700, padding: "3px 8px", fontSize: 11 }}>PART C – CALCULATION OF TAX PAYABLE</div>
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <tbody>
                {[
                  ["130", "Tax on Terminal Benefits (Schedule 8)", cage130],
                  ["140", "Tax on Gain on Realization of Investment Assets (Schedule 8)", cage140],
                  ["150", "Tax on Balance Taxable Income — Progressive Slabs (Schedule 8)", cage150],
                ].map(([cage, label, val]) => (
                  <tr key={cage}>
                    <TC center bold w={44}>{cage}</TC><TC>{label}</TC>
                    <TC right w={140}>{val > 0 ? fmtInt(val) : ""}</TC><TC right w={70}>{val > 0 ? "00" : ""}</TC>
                  </tr>
                ))}
                {hasFX && (
                  <tr>
                    <TC center bold bg="#ddeeff" w={44}>155</TC>
                    <TC bg="#ddeeff">Tax on Foreign Currency Income — capped at 15% (Amdt. Act No. 02 of 2025, taxpayer-beneficial allocation)</TC>
                    <TC right bg="#ddeeff" w={140}>{cage155 > 0 ? fmtInt(cage155) : (totalForeignIncome > 0 && !fxViaBank ? "—" : "")}</TC>
                    <TC right bg="#ddeeff" w={70}>{cage155 > 0 ? "00" : ""}</TC>
                  </tr>
                )}
                <tr>
                  <TC center bold>160</TC><TC>Tax on Final Withholding Payments — WHT not deducted (Schedule 8)</TC>
                  <TC right>{cage160 > 0 ? fmtInt(cage160) : ""}</TC><TC right>{cage160 > 0 ? "00" : ""}</TC>
                </tr>
                <tr><TC center bold shade>170</TC><TC bold shade>Total Tax Payable (130+140+150{hasFX ? "+155" : ""}+160)</TC><TC right bold shade>{fmtInt(cage170)}</TC><TC right bold shade>00</TC></tr>
                <tr>
                  <TC center bold>180</TC><TC>Less: Tax Credits (Schedule 9)</TC>
                  <TC right>{cage180 > 0 ? fmtInt(cage180) : ""}</TC><TC right>{cage180 > 0 ? "00" : ""}</TC>
                </tr>
                <tr>
                  <TC center bold bg={cage190 > 0 ? "#ffe0e0" : "#f5f5f5"}>190</TC>
                  <TC bold bg={cage190 > 0 ? "#ffe0e0" : "#f5f5f5"}>Balance Tax Payable (If 170 &gt; 180, Then 170 – 180)</TC>
                  <TC right bold bg={cage190 > 0 ? "#ffe0e0" : "#f5f5f5"}>{cage190 > 0 ? fmtInt(cage190) : ""}</TC>
                  <TC right bold bg={cage190 > 0 ? "#ffe0e0" : "#f5f5f5"}>{cage190 > 0 ? "00" : ""}</TC>
                </tr>
                <tr>
                  <TC center bold bg={cage200 > 0 ? "#e0f5e0" : "#f5f5f5"}>200</TC>
                  <TC bold bg={cage200 > 0 ? "#e0f5e0" : "#f5f5f5"}>Refund Claimed (If 170 &lt; 180, Then 180 – 170)</TC>
                  <TC right bold bg={cage200 > 0 ? "#e0f5e0" : "#f5f5f5"}>{cage200 > 0 ? fmtInt(cage200) : ""}</TC>
                  <TC right bold bg={cage200 > 0 ? "#e0f5e0" : "#f5f5f5"}>{cage200 > 0 ? "00" : ""}</TC>
                </tr>
              </tbody>
            </table>
          </div>

          {/* Part D */}
          <div>
            <div style={{ background: "#ddd", fontWeight: 700, padding: "3px 8px", fontSize: 11 }}>PART D – EXEMPT INCOME / EXCLUDED INCOME</div>
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <tbody>
                <tr>
                  <TC center bold w={44}>210</TC><TC>Total Exempt / Excluded Income (115+216+317)</TC>
                  <TC right w={140}>{n(exemptIncome) > 0 ? fmtInt(n(exemptIncome)) : ""}</TC>
                  <TC right w={70}>{n(exemptIncome) > 0 ? "00" : ""}</TC>
                </tr>
                <tr>
                  <TC center bold>210A</TC><TC>Foreign Currency Remitted Amounts into Sri Lanka during the year (406.a+406.b+406.c+406.d=406.e)</TC>
                  <TC right>{n(foreignRemittanceAmt) > 0 ? fmtInt(n(foreignRemittanceAmt)) : ""}</TC>
                  <TC right>{n(foreignRemittanceAmt) > 0 ? "00" : ""}</TC>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        {/* Part E */}
        <div style={{ border: "1px solid #333", marginBottom: 8, padding: "5px 10px", fontSize: 10 }}>
          <div style={{ fontWeight: 700, marginBottom: 3 }}>PART E – MANDATORY SCHEDULES</div>
          <div style={{ display: "flex", border: "1px solid #333" }}>
            {["Sch. 1","Sch. 2","Sch. 3","Sch. 4","Sch. 5","Sch. 6","Sch. 7","Sch. 8","Sch. 9","Sch. 10"].map(s => {
              const marked = (s==="Sch. 1"&&cage10>0)||(s==="Sch. 2"&&cage20>0)||(s==="Sch. 3"&&cage30>0)||
                (s==="Sch. 4"&&cage40>0)||(s==="Sch. 5"&&cage100>0)||s==="Sch. 8"||(s==="Sch. 9"&&cage180>0);
              return (
                <div key={s} style={{ flex:1, borderRight:"1px solid #333", padding:"3px 2px", textAlign:"center" }}>
                  <div style={{ fontSize:8 }}>{s}</div><div style={{ fontSize:12, height:16 }}>{marked?"✓":""}</div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Schedule 8 Tax Computation */}
        <div style={{ border: "1px solid #333", marginBottom: 8, padding: "6px 10px", background: "#f9f9f5", fontSize: 11 }}>
          <div style={{ fontWeight: 700, marginBottom: 5 }}>TAX COMPUTATION — SCHEDULE 8 (Local income fills slabs first · Foreign fills remainder then balance @ 15%)</div>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 11 }}>
            <thead>
              <tr style={{ background: "#eee" }}>
                <th style={{ border: "1px solid #ccc", padding: "3px 6px", textAlign: "left" }}>Income Band</th>
                <th style={{ border: "1px solid #ccc", padding: "3px 6px", width: 48, textAlign: "center" }}>Slab %</th>
                {fxViaBank ? <>
                  <th style={{ border: "1px solid #ccc", padding: "3px 6px", width: 105, textAlign: "right" }}>Local (Rs.)</th>
                  <th style={{ border: "1px solid #ccc", padding: "3px 6px", width: 105, textAlign: "right" }}>Local Tax (Rs.)</th>
                  <th style={{ border: "1px solid #ccc", padding: "3px 6px", width: 48, textAlign: "center" }}>FX %</th>
                  <th style={{ border: "1px solid #ccc", padding: "3px 6px", width: 105, textAlign: "right" }}>Foreign (Rs.)</th>
                  <th style={{ border: "1px solid #ccc", padding: "3px 6px", width: 105, textAlign: "right" }}>Foreign Tax (Rs.)</th>
                </> : <>
                  <th style={{ border: "1px solid #ccc", padding: "3px 6px", width: 120, textAlign: "right" }}>Income (Rs.)</th>
                  <th style={{ border: "1px solid #ccc", padding: "3px 6px", width: 120, textAlign: "right" }}>Tax (Rs.)</th>
                </>}
              </tr>
            </thead>
            <tbody>
              {splitBreakdown.map((row, i) => (
                <tr key={i} style={{ background: row.isFlatRow ? "#e8f0ff" : "transparent" }}>
                  <td style={{ border: "1px solid #ccc", padding: "3px 6px", fontStyle: row.isFlatRow ? "italic" : "normal" }}>{row.label}</td>
                  <td style={{ border: "1px solid #ccc", padding: "3px 6px", textAlign: "center" }}>
                    {row.rate != null ? `${(row.rate * 100).toFixed(0)}%` : "—"}
                  </td>
                  {fxViaBank ? <>
                    <td style={{ border: "1px solid #ccc", padding: "3px 6px", textAlign: "right", fontFamily: "monospace" }}>
                      {row.localChunk > 0 ? fmtInt(row.localChunk) : "—"}
                    </td>
                    <td style={{ border: "1px solid #ccc", padding: "3px 6px", textAlign: "right", fontFamily: "monospace" }}>
                      {row.localChunk > 0 ? fmtInt(Math.round(row.localTaxHere)) : "—"}
                    </td>
                    <td style={{ border: "1px solid #ccc", padding: "3px 6px", textAlign: "center", fontSize: 10 }}>
                      {row.foreignChunk > 0
                        ? row.effectiveForeignRate < (row.rate || 1)
                          ? <span style={{ color: "#1a5a1a", fontWeight: 700 }}>15%</span>
                          : `${(row.effectiveForeignRate * 100).toFixed(0)}%`
                        : "—"}
                    </td>
                    <td style={{ border: "1px solid #ccc", padding: "3px 6px", textAlign: "right", fontFamily: "monospace" }}>
                      {row.foreignChunk > 0 ? fmtInt(row.foreignChunk) : "—"}
                    </td>
                    <td style={{ border: "1px solid #ccc", padding: "3px 6px", textAlign: "right", fontFamily: "monospace" }}>
                      {row.foreignChunk > 0 ? fmtInt(Math.round(row.foreignTaxHere)) : "—"}
                    </td>
                  </> : <>
                    <td style={{ border: "1px solid #ccc", padding: "3px 6px", textAlign: "right", fontFamily: "monospace" }}>
                      {fmtInt(row.localChunk)}
                    </td>
                    <td style={{ border: "1px solid #ccc", padding: "3px 6px", textAlign: "right", fontFamily: "monospace" }}>
                      {fmtInt(Math.round(row.localTaxHere))}
                    </td>
                  </>}
                </tr>
              ))}
              {/* Totals row */}
              {fxViaBank ? <>
                <tr style={{ fontWeight: 700, background: "#e4e4e4" }}>
                  <td colSpan={2} style={{ border: "1px solid #ccc", padding: "3px 6px" }}>Tax on Local Income — Progressive Slabs (Cage 150)</td>
                  <td colSpan={2} style={{ border: "1px solid #ccc", padding: "3px 6px", textAlign: "right", fontFamily: "monospace" }}>{fmtInt(cage150)}</td>
                  <td colSpan={3} style={{ border: "1px solid #ccc", padding: "3px 6px" }}></td>
                </tr>
                <tr style={{ fontWeight: 700, background: "#c8deff" }}>
                  <td colSpan={2} style={{ border: "1px solid #ccc", padding: "3px 6px" }}>Tax on Foreign Currency Income — max 15% (Cage 155)</td>
                  <td colSpan={2} style={{ border: "1px solid #ccc", padding: "3px 6px" }}></td>
                  <td colSpan={3} style={{ border: "1px solid #ccc", padding: "3px 6px", textAlign: "right", fontFamily: "monospace" }}>{fmtInt(cage155)}</td>
                </tr>
                <tr style={{ fontWeight: 700, background: "#d0d8c8" }}>
                  <td colSpan={2} style={{ border: "1px solid #ccc", padding: "3px 6px" }}>TOTAL TAX (Cage 150 + Cage 155)</td>
                  <td colSpan={5} style={{ border: "1px solid #ccc", padding: "3px 6px", textAlign: "right", fontFamily: "monospace" }}>{fmtInt(cage150 + cage155)}</td>
                </tr>
              </> : <>
                <tr style={{ fontWeight: 700, background: "#e4e4e4" }}>
                  <td colSpan={2} style={{ border: "1px solid #ccc", padding: "3px 6px" }}>Total Tax on Balance Taxable Income (Cage 150)</td>
                  <td colSpan={2} style={{ border: "1px solid #ccc", padding: "3px 6px", textAlign: "right", fontFamily: "monospace" }}>{fmtInt(cage150)}</td>
                </tr>
              </>}
            </tbody>
          </table>

          {fxViaBank && (
            <div style={{ marginTop: 8, padding: "7px 10px", background: "#ddeeff", border: "1px solid #4a90d9", borderRadius: 4, fontSize: 10, lineHeight: 1.8 }}>
              <strong>Taxpayer-Beneficial Allocation — Amdt. Act No. 02 of 2025 (effective 01.04.2025):</strong><br />
              Local income fills the progressive slabs first at normal rates. Foreign income fills the remaining space
              in the same slab at <strong>min(slab rate, 15%)</strong>. All remaining foreign income beyond that slab
              is taxed at <strong>15% flat (final tax)</strong>. This approach minimises total tax liability.
            </div>
          )}
        </div>

        {/* Assets & Liabilities */}
        <div style={{ border: "1px solid #333", marginBottom: 8, padding: "6px 10px", fontSize: 11 }}>
          <div style={{ fontWeight: 700, marginBottom: 4 }}>STATEMENT OF ASSETS AND LIABILITIES — as at 31.03.{taxYear.split("/")[1]}</div>
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <tbody>
              {[["A. Immovable Properties", immovableProp], ["B. Movable Properties", movableProp], ["D. Total Liabilities", liabilities]].map(([label, val]) => (
                <tr key={label}>
                  <td style={{ border: "1px solid #ccc", padding: "3px 8px", width: "60%" }}>{label}</td>
                  <td style={{ border: "1px solid #ccc", padding: "3px 8px", textAlign: "right", fontFamily: "monospace" }}>{n(val) > 0 ? `Rs. ${fmtInt(n(val))}.00` : ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Section 02 */}
        <div style={{ border: "2px solid #333", padding: "8px 10px", fontSize: 11 }}>
          <div style={{ fontWeight: 700, fontSize: 12, marginBottom: 5 }}>SECTION – 02: DECLARATION</div>
          <div style={{ marginBottom: 5, fontSize: 10 }}>
            Whether the return or part of the return is prepared by an Approved Accountant or any other person for a payment?&nbsp;
            <label style={{ marginRight: 12 }}><input type="checkbox" readOnly /> YES</label>
            <label><input type="checkbox" defaultChecked readOnly /> NO</label>
          </div>
          <div style={{ fontWeight: 700, marginBottom: 4 }}>PART – B: DECLARATION OF THE TAXPAYER</div>
          <div style={{ background: "#f8f5e8", border: "1px solid #ddd", padding: "6px 8px", fontSize: 10, marginBottom: 8, lineHeight: 1.6 }}>
            I declare to the best of my knowledge and belief that all particulars furnished in the Return of Income are true, correct and complete. I am aware that making an incorrect, false, or misleading statement is an offence.
          </div>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 11 }}>
            <tbody>
              <tr>
                <td style={{ padding: "4px 6px", width: "28%" }}>Full Name of the Declarant</td>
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
              <li>Filing of tax returns electronically is mandatory.</li>
              <li>Inland Revenue Act No. 24 of 2017 as amended by Act No. 02 of 2025.</li>
              <li>Declare income for year of assessment ended 31st March {taxYear.split("/")[1]}.</li>
              <li>Submit on or before {cfg.dueDate}. Penalties apply for late / incorrect returns.</li>
            </ul>
            <div style={{ border: "2px dashed #999", padding: 8, textAlign: "center" }}>
              <div style={{ fontWeight: 700, marginBottom: 4 }}>OFFICIAL STAMP</div>
              <div style={{ height: 45 }}></div>
              <div style={{ borderTop: "1px solid #ccc", paddingTop: 4 }}>For IRD Official Use Only</div>
            </div>
          </div>
        </div>

        <div style={{ marginTop: 6, fontSize: 9, color: "#666", textAlign: "center" }}>
          Generated based on IRD Form Asmt_IIT_001_E for Y/A {taxYear} | Inland Revenue (Amendment) Act No. 02 of 2025 incorporated | Verify all figures at www.ird.gov.lk
        </div>
      </div>
    </div>
  );
}

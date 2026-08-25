export type Party = "R" | "D";

export interface PathPoint {
  fy: number;
  value: number;
  partial?: boolean;
  asOf?: string;
}

export interface Term {
  name: string;
  party: Party;
  fyStart: number;
  fyEnd: number | null;
  ongoing: boolean;
  asOfDate: string | null;
  nominalIncreaseT: number | null;
  annualizedT: number | null;
  gdpPctStart: number | null;
  gdpPctEnd: number | null;
  gdpPctDelta: number | null;
  publicIncreaseT: number | null;
  nominalPath: PathPoint[];
}

export interface PanelRow {
  name: string;
  party: Party;
  value: number;
}

export interface Panels {
  red: PanelRow[]; // $T, whole presidency, standard FY, nominal -- unchanging
  blueFork1: PanelRow[]; // $T/yr, standard FY, nominal
  blueFork2: PanelRow[]; // $T/yr, shifted FY, nominal
  blueFork3: PanelRow[]; // pp GDP/yr, shifted FY, %GDP -- final BLUE
}

export interface CrisisDuelEntry {
  party: Party;
  wholeIncludeT: number;
  wholeExcludeT: number;
  wholePctChange: number;
  perYearIncludeT: number;
  perYearExcludeT: number;
}

export interface RealDollarsFootnote {
  baseYear: number;
  trumpRealT: number;
  bidenRealT: number;
}

export interface SpecEntry {
  turn: "whole" | "perYear";
  fy: "standard" | "shifted";
  metric: "nominal" | "pctGdp";
  crisis: "include" | "exclude";
  worst: string;
  worstParty: Party;
  value: number;
  z: number;
}

export interface TrifectaStat {
  years: number[];
  n: number;
  totalT: number;
  perYearT: number | null;
  pctGdpPerYr: number | null;
}

export interface ConfigRow {
  presidentParty: Party;
  congressParty: Party;
  years: number[];
  n: number;
  pctGdpPerYr: number;
}

export interface Trifecta {
  d: TrifectaStat;
  r: TrifectaStat;
  dExCrisis: TrifectaStat;
  rExCrisis: TrifectaStat;
  configBreakdown: ConfigRow[];
}

export interface CrfbSide {
  netTenYearT: number;
  vintage: string;
  source: string;
  exPandemicGrossT: number;
  exPandemicNetT: number;
}

export interface CrfbData {
  trump: CrfbSide & { covidT: number; taxCutT: number; spendingT: number };
  biden: CrfbSide & { grossIncreasingT: number; grossReducingT: number; legislationT: number; executiveActionsT: number; note: string };
  exPandemicNetRatio: number;
  houseBudgetCommitteeRebuttal: string;
}

export interface InterestRow {
  name: string;
  party: Party;
  interestT: number;
  debtIncreaseT: number;
  sharePct: number;
}

export interface CrisisConcentration {
  years: number[];
  totalT: number;
  totalSince1970T: number;
  pctOfTotal: number;
  byPartyT: Record<Party, number>;
  perYear: Record<string, number>;
}

export interface TaxPersistenceRow {
  name: string;
  beforePct: number | null;
  afterPct: number | null;
  persists: boolean | null;
}

export interface EraGapRow {
  label: string;
  gapPp: number | null;
}

export interface BlinderWatson {
  growthUnderD: number;
  growthUnderR: number;
  gapPp: number;
  citation: string;
  attributedToPolicy: boolean;
  note: string;
}

export interface DebtSpinData {
  meta: {
    sources: string[];
    latestReadingAsOf: string;
    fyAttributionNote: string;
    controlTableNote: string;
  };
  terms: Term[];
  debtLevel: PathPoint[];
  panels: Panels;
  crisisDuel: Record<string, CrisisDuelEntry>;
  realDollarsFootnote: RealDollarsFootnote;
  specCurve: { specs: SpecEntry[]; villainCounts: Record<string, number> };
  trifecta: Trifecta;
  crfb: CrfbData;
  interestInherited: InterestRow[];
  crisisConcentration: CrisisConcentration;
  taxCutPersistence: TaxPersistenceRow[];
  eraGaps: EraGapRow[];
  blinderWatson: BlinderWatson;
}

/** Which visual the chart's shared <svg> renders for a given beat. */
export type ChartMode =
  | "singleLine" // beat 1: uncut -> cut-by-president line
  | "twinPanels" // beats 2-4, 6: RED vs BLUE reordering bars
  | "crisisDuel" // beat 5: Trump/Biden include-vs-exclude grouped bars
  | "specCurve" // beat 7: 16-spec curve + choice matrix
  | "trifecta" // beat 8: D vs R trifecta comparison
  | "crfb" // beat 9: CRFB net ten-year bars
  | "interestBars"; // beat 10: interest-on-inherited-debt bars

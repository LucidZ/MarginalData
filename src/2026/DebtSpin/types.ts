export interface PathPoint {
  fy: number;
  value: number;
  partial?: boolean;
  asOf?: string;
}

export interface Term {
  name: string;
  party: "R" | "D";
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
  gdpPath: PathPoint[];
}

export interface DebtSpinData {
  meta: {
    sources: string[];
    latestReadingAsOf: string;
    fyAttributionNote: string;
  };
  terms: Term[];
}

export type Metric = "nominal" | "gdp" | "annualized";
export type Scope = "all" | "duel";

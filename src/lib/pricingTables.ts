import type { TabelaOperacao, TarifaTabela, TipoVeiculo } from '../types/fleet';

export interface TariffBracketRow {
  key: string;
  tabelaOperacao: TabelaOperacao;
  faixaMin: number;
  faixaMax: number;
  label: string;
  vanCliente: number;
  hrCliente: number;
  vucCliente: number;
  medioCliente: number;
  vanRepasse: number;
  hrRepasse: number;
  vucRepasse: number;
  medioRepasse: number;
  customId?: string;
}

export const TABELA_OPERACAO_LABELS: Record<TabelaOperacao, string> = {
  padrao: 'Tabela Padrão (1 a 200 km)',
  first_mile_gru: 'First Mile - Guarulhos II (SP)',
};

export const VEHICLE_PRICING_TYPES: Array<Exclude<TipoVeiculo, ''>> = [
  'Van',
  'HR',
  'VUC',
  'Médio',
];

// Repasse oficial das tabelas de agregados (Van/VN, HR, VUC e Médio enviados pelo operador).
const BASE_REPASSE_BY_BRACKET = [
  { vanRepasse: 250, hrRepasse: 250, vucRepasse: 372, medioRepasse: 509 },
  { vanRepasse: 270, hrRepasse: 270, vucRepasse: 383, medioRepasse: 521 },
  { vanRepasse: 275, hrRepasse: 275, vucRepasse: 400, medioRepasse: 525 },
  { vanRepasse: 307, hrRepasse: 307, vucRepasse: 409, medioRepasse: 558 },
  { vanRepasse: 342, hrRepasse: 342, vucRepasse: 445, medioRepasse: 563 },
  { vanRepasse: 377, hrRepasse: 377, vucRepasse: 489, medioRepasse: 668 },
  { vanRepasse: 487, hrRepasse: 487, vucRepasse: 568, medioRepasse: 843 },
] as const;

export const DEFAULT_TARIFF_ROWS: TariffBracketRow[] = [
  // Tabela Padrão (Cliente -> El Nathan: 1 a 200 km + repasse agregados 1 a 250 km)
  {
    key: 'padrao_1_25',
    tabelaOperacao: 'padrao',
    faixaMin: 1,
    faixaMax: 25,
    label: '1 a 25 km',
    vanCliente: 280,
    hrCliente: 280,
    vucCliente: 332,
    medioCliente: 469,
    ...BASE_REPASSE_BY_BRACKET[0],
  },
  {
    key: 'padrao_26_50',
    tabelaOperacao: 'padrao',
    faixaMin: 26,
    faixaMax: 50,
    label: '26 a 50 km',
    vanCliente: 298,
    hrCliente: 305,
    vucCliente: 343,
    medioCliente: 481,
    ...BASE_REPASSE_BY_BRACKET[1],
  },
  {
    key: 'padrao_51_75',
    tabelaOperacao: 'padrao',
    faixaMin: 51,
    faixaMax: 75,
    label: '51 a 75 km',
    vanCliente: 305,
    hrCliente: 305,
    vucCliente: 369,
    medioCliente: 485,
    ...BASE_REPASSE_BY_BRACKET[2],
  },
  {
    key: 'padrao_76_100',
    tabelaOperacao: 'padrao',
    faixaMin: 76,
    faixaMax: 100,
    label: '76 a 100 km',
    vanCliente: 325,
    hrCliente: 337,
    vucCliente: 369,
    medioCliente: 518,
    ...BASE_REPASSE_BY_BRACKET[3],
  },
  {
    key: 'padrao_101_150',
    tabelaOperacao: 'padrao',
    faixaMin: 101,
    faixaMax: 150,
    label: '101 a 150 km',
    vanCliente: 359,
    hrCliente: 377,
    vucCliente: 405,
    medioCliente: 523,
    ...BASE_REPASSE_BY_BRACKET[4],
  },
  {
    key: 'padrao_151_200',
    tabelaOperacao: 'padrao',
    faixaMin: 151,
    faixaMax: 200,
    label: '151 a 200 km',
    vanCliente: 392,
    hrCliente: 417,
    vucCliente: 449,
    medioCliente: 628,
    ...BASE_REPASSE_BY_BRACKET[5],
  },
  {
    key: 'padrao_201_250',
    tabelaOperacao: 'padrao',
    faixaMin: 201,
    faixaMax: 250,
    label: '201 a 250 km',
    vanCliente: 521,
    hrCliente: 537,
    vucCliente: 538,
    medioCliente: 833,
    ...BASE_REPASSE_BY_BRACKET[6],
  },

  // Operação FIRST MILE - GUARULHOS II (SP): 0_50, 51_100, 101_150, 151_200, 201_250
  {
    key: 'fm_0_25',
    tabelaOperacao: 'first_mile_gru',
    faixaMin: 0,
    faixaMax: 25,
    label: '0 a 25 km (FM 0–50)',
    vanCliente: 298,
    hrCliente: 305,
    vucCliente: 343,
    medioCliente: 481,
    ...BASE_REPASSE_BY_BRACKET[0],
  },
  {
    key: 'fm_26_50',
    tabelaOperacao: 'first_mile_gru',
    faixaMin: 26,
    faixaMax: 50,
    label: '26 a 50 km (FM 0–50)',
    vanCliente: 298,
    hrCliente: 305,
    vucCliente: 343,
    medioCliente: 481,
    ...BASE_REPASSE_BY_BRACKET[1],
  },
  {
    key: 'fm_51_75',
    tabelaOperacao: 'first_mile_gru',
    faixaMin: 51,
    faixaMax: 75,
    label: '51 a 75 km (FM 51–100)',
    vanCliente: 325,
    hrCliente: 337,
    vucCliente: 369,
    medioCliente: 518,
    ...BASE_REPASSE_BY_BRACKET[2],
  },
  {
    key: 'fm_76_100',
    tabelaOperacao: 'first_mile_gru',
    faixaMin: 76,
    faixaMax: 100,
    label: '76 a 100 km (FM 51–100)',
    vanCliente: 325,
    hrCliente: 337,
    vucCliente: 369,
    medioCliente: 518,
    ...BASE_REPASSE_BY_BRACKET[3],
  },
  {
    key: 'fm_101_150',
    tabelaOperacao: 'first_mile_gru',
    faixaMin: 101,
    faixaMax: 150,
    label: '101 a 150 km',
    vanCliente: 359,
    hrCliente: 377,
    vucCliente: 405,
    medioCliente: 523,
    ...BASE_REPASSE_BY_BRACKET[4],
  },
  {
    key: 'fm_151_200',
    tabelaOperacao: 'first_mile_gru',
    faixaMin: 151,
    faixaMax: 200,
    label: '151 a 200 km',
    vanCliente: 392,
    hrCliente: 417,
    vucCliente: 449,
    medioCliente: 628,
    ...BASE_REPASSE_BY_BRACKET[5],
  },
  {
    key: 'fm_201_250',
    tabelaOperacao: 'first_mile_gru',
    faixaMin: 201,
    faixaMax: 250,
    label: '201 a 250 km',
    vanCliente: 521,
    hrCliente: 537,
    vucCliente: 538,
    medioCliente: 833,
    ...BASE_REPASSE_BY_BRACKET[6],
  },
];

export function mergeTariffRows(
  tabelaOperacao: TabelaOperacao,
  customRows: TarifaTabela[] = []
): TariffBracketRow[] {
  const base = DEFAULT_TARIFF_ROWS.filter((r) => r.tabelaOperacao === tabelaOperacao);
  return base.map((row) => {
    const match = customRows.find(
      (c) =>
        c.tabelaOperacao === tabelaOperacao &&
        c.faixaMin === row.faixaMin &&
        c.faixaMax === row.faixaMax
    );
    if (!match) return row;
    return {
      ...row,
      customId: match.id,
      vanCliente: match.vanCliente,
      hrCliente: match.hrCliente,
      vucCliente: match.vucCliente,
      medioCliente: match.medioCliente,
      vanRepasse: match.vanRepasse > 0 ? match.vanRepasse : row.vanRepasse,
      hrRepasse: match.hrRepasse,
      vucRepasse: match.vucRepasse,
      medioRepasse: match.medioRepasse,
    };
  });
}

export function extractVehiclePrices(
  row: TariffBracketRow,
  tipoVeiculo: Exclude<TipoVeiculo, ''>
): { valorCliente: number; valorRepasse: number; lucro: number; margemPercent: number } {
  let valorCliente = 0;
  let valorRepasse = 0;
  if (tipoVeiculo === 'Van') {
    valorCliente = row.vanCliente;
    valorRepasse = row.vanRepasse;
  } else if (tipoVeiculo === 'HR') {
    valorCliente = row.hrCliente;
    valorRepasse = row.hrRepasse;
  } else if (tipoVeiculo === 'VUC') {
    valorCliente = row.vucCliente;
    valorRepasse = row.vucRepasse;
  } else {
    valorCliente = row.medioCliente;
    valorRepasse = row.medioRepasse;
  }
  const lucro = Math.round((valorCliente - valorRepasse) * 100) / 100;
  const margemPercent =
    valorCliente > 0 ? Math.round((lucro / valorCliente) * 1000) / 10 : 0;
  return { valorCliente, valorRepasse, lucro, margemPercent };
}

export interface RoutePricingResult {
  matched: boolean;
  faixaLabel: string;
  valorCliente: number;
  valorRepasse: number;
  lucroEmpresa: number;
  margemPercent: number;
  aboveMaxKm: boolean;
  vanWithoutRepasse: boolean;
}

export function calculateRoutePricing(params: {
  tabelaOperacao: TabelaOperacao;
  kmRodado: number;
  tipoVeiculo: TipoVeiculo;
  customRows?: TarifaTabela[];
}): RoutePricingResult {
  const { tabelaOperacao, kmRodado, tipoVeiculo, customRows = [] } = params;
  if (!tipoVeiculo || !Number.isFinite(kmRodado) || kmRodado <= 0) {
    return {
      matched: false,
      faixaLabel: '—',
      valorCliente: 0,
      valorRepasse: 0,
      lucroEmpresa: 0,
      margemPercent: 0,
      aboveMaxKm: false,
      vanWithoutRepasse: false,
    };
  }

  const rows = mergeTariffRows(tabelaOperacao, customRows);
  const clampedKm = Math.max(0, kmRodado);
  let matchedRow = rows.find((r) => clampedKm >= r.faixaMin && clampedKm <= r.faixaMax);
  let aboveMaxKm = false;

  if (!matchedRow && rows.length > 0) {
    matchedRow = rows[rows.length - 1];
    aboveMaxKm = clampedKm > matchedRow.faixaMax;
  }

  if (!matchedRow) {
    return {
      matched: false,
      faixaLabel: '—',
      valorCliente: 0,
      valorRepasse: 0,
      lucroEmpresa: 0,
      margemPercent: 0,
      aboveMaxKm: false,
      vanWithoutRepasse: false,
    };
  }

  const { valorCliente, valorRepasse, lucro, margemPercent } = extractVehiclePrices(
    matchedRow,
    tipoVeiculo
  );

  return {
    matched: true,
    faixaLabel: matchedRow.label,
    valorCliente,
    valorRepasse,
    lucroEmpresa: lucro,
    margemPercent,
    aboveMaxKm,
    vanWithoutRepasse: tipoVeiculo === 'Van' && valorRepasse === 0,
  };
}

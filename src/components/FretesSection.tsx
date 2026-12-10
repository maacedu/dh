import { useMemo, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Calculator,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  FileDown,
  Pencil,
  Plus,
  Receipt,
  RotateCcw,
  Route,
  TableProperties,
  Trash2,
  TrendingDown,
  TrendingUp,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import type {
  CategoriaFinanceira,
  DiaTrabalhado,
  Frete,
  Motorista,
  Proprietario,
  StatusDiaTrabalhado,
  StatusFinanceiro,
  StatusFrete,
  TabelaOperacao,
  TarifaTabela,
  TipoVeiculo,
  TurnoTrabalho,
  Veiculo,
} from '../types/fleet';
import {
  DEFAULT_CATEGORIAS_FINANCEIRAS,
  exportWorkdaysPdf,
  formatBrl,
  formatDatePtBr,
  getTodayIso,
  STATUS_DIA_LABELS,
  STATUS_FRETE_LABELS,
  TURNO_TRABALHO_LABELS,
} from '../lib/compliance';
import {
  createDiaTrabalhado,
  createLancamentoFinanceiro,
  deleteDiaTrabalhado,
  deleteFrete,
  deleteTarifaTabela,
  saveTarifaTabela,
  updateDiaTrabalhado,
  updateFrete,
} from '../lib/fleetService';
import {
  calculateRoutePricing,
  extractVehiclePrices,
  mergeTariffRows,
  TABELA_OPERACAO_LABELS,
  type TariffBracketRow,
  VEHICLE_PRICING_TYPES,
} from '../lib/pricingTables';
import { EditableCell } from './EditableCell';
import { ScrollableTableCard } from './ScrollableTableCard';

interface FretesSectionProps {
  uid: string;
  diasTrabalhados: DiaTrabalhado[];
  fretes: Frete[];
  proprietarios: Proprietario[];
  motoristas: Motorista[];
  veiculos: Veiculo[];
  categoriasFinanceiras?: CategoriaFinanceira[];
  tarifasTabela?: TarifaTabela[];
  searchQuery: string;
  onNewFrete: () => void;
  onToast: (type: 'success' | 'error', text: string) => void;
}

const statusFreteColorMap: Record<StatusFrete, string> = {
  agendado: 'text-slate-700 dark:text-slate-200',
  em_transito: 'text-blue-700 dark:text-blue-400',
  entregue: 'text-emerald-700 dark:text-emerald-400',
  faturado: 'text-emerald-800 dark:text-emerald-300',
  cancelado: 'text-red-700 dark:text-red-400',
};

const statusDiaColorMap: Record<StatusDiaTrabalhado, string> = {
  trabalhado: 'text-emerald-700 dark:text-emerald-400',
  folga: 'text-slate-600 dark:text-slate-300',
  falta: 'text-red-700 dark:text-red-400',
  feriado: 'text-blue-700 dark:text-blue-400',
};

const inlineSelectCls =
  'w-full rounded-md border border-transparent bg-transparent px-2 py-1 text-xs text-slate-800 dark:text-slate-200 hover:border-slate-300 dark:hover:border-white/[0.12] hover:bg-white dark:hover:bg-[#0B0F17] focus:border-blue-500 focus:bg-white dark:focus:bg-[#0B0F17] focus:outline-none';

const statusSelectCls =
  'rounded-md border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#0B0F17] px-2 py-1 text-[11px] font-medium focus:border-blue-500 focus:outline-none';

const modalInputCls =
  'w-full rounded-lg border border-slate-300 dark:border-white/[0.1] bg-white dark:bg-[#0B0F17] px-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-blue-600 dark:focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20';

const modalLabelCls = 'mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300';

const MONTH_NAMES_PT = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
];

const WEEKDAY_SHORT = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'];

function getDaysInMonth(yearMonth: string): number {
  const [y, m] = yearMonth.split('-').map(Number);
  if (!y || !m) return 30;
  return new Date(y, m, 0).getDate();
}

function getMonthLabel(yearMonth: string): string {
  const [y, m] = yearMonth.split('-').map(Number);
  if (!y || !m || m < 1 || m > 12) return yearMonth;
  return `${MONTH_NAMES_PT[m - 1]} ${y}`;
}

function shiftYearMonth(yearMonth: string, delta: number): string {
  const [y, m] = yearMonth.split('-').map(Number);
  const d = new Date(y, (m || 1) - 1 + delta, 1);
  const yy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  return `${yy}-${mm}`;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function getDiaLucro(d: DiaTrabalhado): number {
  if (d.lucroEmpresa !== undefined) return d.lucroEmpresa;
  if ((d.valorCliente || 0) > 0) {
    return Math.round(((d.valorCliente || 0) - (d.valorDiaria || 0)) * 100) / 100;
  }
  return 0;
}

function getDayCellBadge(reg: DiaTrabalhado): {
  code: string;
  classes: string;
  title: string;
} {
  if (reg.status === 'falta') {
    return {
      code: 'X',
      classes: 'bg-red-500/15 text-red-700 dark:text-red-300 border-red-500/30',
      title: `Falta${reg.rota ? ` · ${reg.rota}` : ''}`,
    };
  }
  if (reg.status === 'folga') {
    return {
      code: 'F',
      classes:
        'bg-slate-200/80 dark:bg-white/[0.08] text-slate-700 dark:text-slate-300 border-slate-300 dark:border-white/[0.12]',
      title: `Folga${reg.rota ? ` · ${reg.rota}` : ''}`,
    };
  }
  if (reg.status === 'feriado') {
    return {
      code: 'H',
      classes: 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-indigo-500/30',
      title: `Feriado${reg.rota ? ` · ${reg.rota}` : ''}`,
    };
  }
  if (reg.turno === 'extra') {
    return {
      code: 'E',
      classes: 'bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/30',
      title: `Diária Extra${reg.rota ? ` · ${reg.rota}` : ''}`,
    };
  }
  if (reg.turno === 'meia_diaria') {
    return {
      code: '½',
      classes: 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30',
      title: `Meia Diária${reg.rota ? ` · ${reg.rota}` : ''}`,
    };
  }
  return {
    code: 'T',
    classes: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
    title: `Trabalhado${reg.rota ? ` · ${reg.rota}` : ''}`,
  };
}

export function FretesSection({
  uid,
  diasTrabalhados,
  fretes,
  proprietarios,
  motoristas,
  veiculos,
  categoriasFinanceiras = [],
  tarifasTabela = [],
  searchQuery,
  onNewFrete,
  onToast,
}: FretesSectionProps) {
  const [subTab, setSubTab] = useState<'dias' | 'fretes' | 'tarifas'>('dias');
  const [selectedMonth, setSelectedMonth] = useState(() => getTodayIso().slice(0, 7));
  const [motoristaFilter, setMotoristaFilter] = useState<string>('todos');
  const [diaStatusFilter, setDiaStatusFilter] = useState<'todos' | StatusDiaTrabalhado>('todos');
  const [freteStatusFilter, setFreteStatusFilter] = useState<'todos' | StatusFrete>('todos');

  // Workday Registration / Edit Modal state
  const [workdayModalOpen, setWorkdayModalOpen] = useState(false);
  const [editingDia, setEditingDia] = useState<DiaTrabalhado | null>(null);
  const [formMotId, setFormMotId] = useState('');
  const [formDates, setFormDates] = useState<string[]>([]);
  const [formSingleDate, setFormSingleDate] = useState(getTodayIso());
  const [formRota, setFormRota] = useState('');
  const [formPlaca, setFormPlaca] = useState('');
  const [formPropId, setFormPropId] = useState('');
  const [formVeiId, setFormVeiId] = useState('');
  const [formTabela, setFormTabela] = useState<TabelaOperacao>('padrao');
  const [formTipoVeiculo, setFormTipoVeiculo] = useState<TipoVeiculo>('');
  const [formKm, setFormKm] = useState('');
  const [formValorCliente, setFormValorCliente] = useState('');
  const [formTurno, setFormTurno] = useState<TurnoTrabalho>('dia_completo');
  const [formValorDiaria, setFormValorDiaria] = useState('');
  const [formStatus, setFormStatus] = useState<StatusDiaTrabalhado>('trabalhado');
  const [formObs, setFormObs] = useState('');
  const [formAutoLaunchFinanceiro, setFormAutoLaunchFinanceiro] = useState(false);
  const [savingDia, setSavingDia] = useState(false);
  const [diaFormError, setDiaFormError] = useState('');

  // Financial Closing Modal state
  const [closingModalOpen, setClosingModalOpen] = useState(false);
  const [closeMotId, setCloseMotId] = useState('');
  const [closePeriod, setClosePeriod] = useState<'mes' | 'quinzena1' | 'quinzena2'>('mes');
  const [closeCategoria, setCloseCategoria] = useState('Pagamento Motorista');
  const [closeStatus, setCloseStatus] = useState<StatusFinanceiro>('pendente');
  const [closeDueDate, setCloseDueDate] = useState(getTodayIso());
  const [closeValorOverride, setCloseValorOverride] = useState('');
  const [closeAlsoLaunchReceita, setCloseAlsoLaunchReceita] = useState(false);
  const [closeObs, setCloseObs] = useState('');
  const [closingBusy, setClosingBusy] = useState(false);
  const [closingError, setClosingError] = useState('');

  // Tariff Table & Profit Simulator state
  const [simTabela, setSimTabela] = useState<TabelaOperacao>('padrao');
  const [simTipoVeiculo, setSimTipoVeiculo] = useState<Exclude<TipoVeiculo, ''>>('HR');
  const [simKm, setSimKm] = useState('45');
  const [editingTariffRow, setEditingTariffRow] = useState<TariffBracketRow | null>(null);
  const [tariffDraft, setTariffDraft] = useState({
    vanCliente: '0',
    vanRepasse: '0',
    hrCliente: '0',
    hrRepasse: '0',
    vucCliente: '0',
    vucRepasse: '0',
    medioCliente: '0',
    medioRepasse: '0',
  });
  const [savingTariff, setSavingTariff] = useState(false);
  const [tariffError, setTariffError] = useState('');

  const propMap = useMemo(() => new Map(proprietarios.map((p) => [p.id, p])), [proprietarios]);
  const motMap = useMemo(() => new Map(motoristas.map((m) => [m.id, m])), [motoristas]);
  const veiMap = useMemo(() => new Map(veiculos.map((v) => [v.id, v])), [veiculos]);

  const motLinkedVehicleMap = useMemo(() => {
    const map = new Map<string, Veiculo>();
    for (const v of veiculos) {
      if (v.motoristaId && !map.has(v.motoristaId)) {
        map.set(v.motoristaId, v);
      }
    }
    return map;
  }, [veiculos]);

  const daysInMonth = useMemo(() => getDaysInMonth(selectedMonth), [selectedMonth]);

  const dayColumns = useMemo(() => {
    const [y, m] = selectedMonth.split('-').map(Number);
    return Array.from({ length: daysInMonth }, (_, idx) => {
      const day = idx + 1;
      const dateStr = `${selectedMonth}-${pad2(day)}`;
      const dow = y && m ? new Date(y, m - 1, day).getDay() : 1;
      return {
        day,
        dateStr,
        weekdayShort: WEEKDAY_SHORT[dow],
        isWeekend: dow === 0 || dow === 6,
      };
    });
  }, [selectedMonth, daysInMonth]);

  const diasNoMes = useMemo(
    () => diasTrabalhados.filter((d) => d.data.startsWith(selectedMonth)),
    [diasTrabalhados, selectedMonth]
  );

  const filteredDias = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return diasNoMes.filter((d) => {
      if (motoristaFilter !== 'todos' && d.motoristaId !== motoristaFilter) return false;
      if (diaStatusFilter !== 'todos' && d.status !== diaStatusFilter) return false;
      if (!q) return true;
      const motName = motMap.get(d.motoristaId)?.nomeCompleto.toLowerCase() || '';
      const propName = propMap.get(d.proprietarioId)?.nomeCompleto.toLowerCase() || '';
      const veiPlaca = (d.placa || veiMap.get(d.veiculoId)?.placa || '').toLowerCase();
      return (
        motName.includes(q) ||
        propName.includes(q) ||
        veiPlaca.includes(q) ||
        d.rota.toLowerCase().includes(q) ||
        (d.tipoVeiculo || '').toLowerCase().includes(q) ||
        d.data.includes(q)
      );
    });
  }, [diasNoMes, motoristaFilter, diaStatusFilter, searchQuery, motMap, propMap, veiMap]);

  const matrixMotoristas = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return motoristas.filter((m) => {
      if (motoristaFilter !== 'todos' && m.id !== motoristaFilter) return false;
      if (!q) return true;
      const propName = propMap.get(m.proprietarioId)?.nomeCompleto.toLowerCase() || '';
      const plate = (m.placa || motLinkedVehicleMap.get(m.id)?.placa || '').toLowerCase();
      return (
        m.nomeCompleto.toLowerCase().includes(q) ||
        m.cpf.toLowerCase().includes(q) ||
        plate.includes(q) ||
        propName.includes(q)
      );
    });
  }, [motoristas, motoristaFilter, searchQuery, propMap, motLinkedVehicleMap]);

  const diaMatrixIndex = useMemo(() => {
    const map = new Map<string, DiaTrabalhado[]>();
    for (const d of diasNoMes) {
      const key = `${d.motoristaId}|${d.data}`;
      const list = map.get(key) || [];
      list.push(d);
      map.set(key, list);
    }
    return map;
  }, [diasNoMes]);

  const monthSummary = useMemo(() => {
    let trabalhados = 0;
    let extras = 0;
    let folgasFaltas = 0;
    let totalDiarias = 0;
    let totalCliente = 0;
    let totalLucroDias = 0;
    const activeDrivers = new Set<string>();

    for (const d of diasNoMes) {
      totalDiarias += d.valorDiaria || 0;
      totalCliente += d.valorCliente || 0;
      totalLucroDias += getDiaLucro(d);
      if (d.status === 'trabalhado') {
        trabalhados += 1;
        activeDrivers.add(d.motoristaId);
        if (d.turno === 'extra') extras += 1;
      } else {
        folgasFaltas += 1;
      }
    }

    let fretesAtivos = 0;
    let fretesBruto = 0;
    let fretesRepasse = 0;
    for (const f of fretes) {
      if (f.status === 'cancelado') continue;
      if (f.status === 'agendado' || f.status === 'em_transito') fretesAtivos += 1;
      fretesBruto += f.valorFrete || 0;
      fretesRepasse += f.valorRepasse || 0;
    }
    const fretesLucro = Math.round((fretesBruto - fretesRepasse) * 100) / 100;
    const margemDiasPercent =
      totalCliente > 0 ? Math.round((totalLucroDias / totalCliente) * 1000) / 10 : 0;

    return {
      trabalhados,
      extras,
      folgasFaltas,
      activeDriversCount: activeDrivers.size,
      totalDiarias: Math.round(totalDiarias * 100) / 100,
      totalCliente: Math.round(totalCliente * 100) / 100,
      totalLucroDias: Math.round(totalLucroDias * 100) / 100,
      margemDiasPercent,
      fretesTotal: fretes.length,
      fretesAtivos,
      fretesBruto: Math.round(fretesBruto * 100) / 100,
      fretesRepasse: Math.round(fretesRepasse * 100) / 100,
      fretesLucro,
    };
  }, [diasNoMes, fretes]);

  const filteredFretes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return fretes.filter((f) => {
      if (freteStatusFilter !== 'todos' && f.status !== freteStatusFilter) return false;
      if (!q) return true;
      const propName = propMap.get(f.proprietarioId)?.nomeCompleto.toLowerCase() || '';
      const motName = motMap.get(f.motoristaId)?.nomeCompleto.toLowerCase() || '';
      const veiPlaca = veiMap.get(f.veiculoId)?.placa.toLowerCase() || '';
      return (
        f.cliente.toLowerCase().includes(q) ||
        f.origem.toLowerCase().includes(q) ||
        f.destino.toLowerCase().includes(q) ||
        propName.includes(q) ||
        motName.includes(q) ||
        veiPlaca.includes(q)
      );
    });
  }, [fretes, freteStatusFilter, searchQuery, propMap, motMap, veiMap]);

  const closingCategories = useMemo(() => {
    const names = new Set<string>(DEFAULT_CATEGORIAS_FINANCEIRAS.map((c) => c.nome));
    for (const c of categoriasFinanceiras) {
      if (c.nome) names.add(c.nome);
    }
    return Array.from(names);
  }, [categoriasFinanceiras]);

  const simPricing = useMemo(() => {
    const kmNum = Number(simKm.replace(',', '.')) || 0;
    return calculateRoutePricing({
      tabelaOperacao: simTabela,
      kmRodado: kmNum,
      tipoVeiculo: simTipoVeiculo,
      customRows: tarifasTabela,
    });
  }, [simTabela, simKm, simTipoVeiculo, tarifasTabela]);

  const currentTariffRows = useMemo(
    () => mergeTariffRows(simTabela, tarifasTabela),
    [simTabela, tarifasTabela]
  );

  function getPeriodDiasForDriver(motId: string, period: 'mes' | 'quinzena1' | 'quinzena2') {
    return diasNoMes.filter((d) => {
      if (d.motoristaId !== motId) return false;
      if (period === 'mes') return true;
      const dayNum = Number(d.data.slice(8, 10));
      if (period === 'quinzena1') return dayNum >= 1 && dayNum <= 15;
      return dayNum >= 16;
    });
  }

  function syncClosingTotal(motId: string, period: 'mes' | 'quinzena1' | 'quinzena2') {
    if (!motId) {
      setCloseValorOverride('0');
      return;
    }
    const items = getPeriodDiasForDriver(motId, period);
    const total = items.reduce((acc, item) => acc + (item.valorDiaria || 0), 0);
    setCloseValorOverride(String(Math.round(total * 100) / 100));
  }

  function openClosingModal(prefillMotId?: string) {
    setClosingError('');
    const targetMotId =
      prefillMotId ||
      (motoristaFilter !== 'todos' ? motoristaFilter : motoristas[0]?.id || '');
    setCloseMotId(targetMotId);
    setClosePeriod('mes');
    setCloseCategoria('Pagamento Motorista');
    setCloseStatus('pendente');
    setCloseDueDate(getTodayIso());
    setCloseAlsoLaunchReceita(false);
    setCloseObs('');
    syncClosingTotal(targetMotId, 'mes');
    setClosingModalOpen(true);
  }

  async function handleConfirmClosing(e: FormEvent) {
    e.preventDefault();
    setClosingError('');
    if (!closeMotId || !motMap.has(closeMotId)) {
      setClosingError('Selecione um motorista cadastrado para gerar o repasse.');
      return;
    }
    const numericVal = Number(closeValorOverride.replace(',', '.'));
    if (!Number.isFinite(numericVal) || numericVal <= 0) {
      setClosingError('O valor total do fechamento deve ser maior que zero.');
      return;
    }

    const driver = motMap.get(closeMotId)!;
    const periodLabel =
      closePeriod === 'mes'
        ? 'Mês Completo'
        : closePeriod === 'quinzena1'
          ? '1ª Quinzena (01–15)'
          : '2ª Quinzena (16–31)';
    const periodDias = getPeriodDiasForDriver(closeMotId, closePeriod);
    const workedDays = periodDias.filter((d) => d.status === 'trabalhado').length;
    const totalCliPeriod =
      Math.round(periodDias.reduce((acc, d) => acc + (d.valorCliente || 0), 0) * 100) / 100;
    const linkedVei = motLinkedVehicleMap.get(closeMotId);
    const safePropId =
      driver.proprietarioId && propMap.has(driver.proprietarioId) ? driver.proprietarioId : '';
    const safeVeiId = linkedVei && veiMap.has(linkedVei.id) ? linkedVei.id : '';

    setClosingBusy(true);
    try {
      await createLancamentoFinanceiro(uid, {
        descricao: `Fechamento Diárias · ${driver.nomeCompleto} (${periodLabel} - ${getMonthLabel(selectedMonth)})`,
        tipo: 'repasse',
        categoria: closeCategoria || 'Pagamento Motorista',
        valor: numericVal,
        dataVencimento: closeDueDate,
        dataPagamento: closeStatus === 'pago' ? closeDueDate || getTodayIso() : '',
        status: closeStatus,
        proprietarioId: safePropId,
        motoristaId: closeMotId,
        veiculoId: safeVeiId,
        observacoes:
          closeObs.trim() ||
          `Gerado automaticamente a partir de ${workedDays} dia(s) trabalhado(s) em ${getMonthLabel(selectedMonth)}.`,
      });

      if (closeAlsoLaunchReceita && totalCliPeriod > 0) {
        await createLancamentoFinanceiro(uid, {
          descricao: `Faturamento Cliente · ${driver.nomeCompleto} (${periodLabel} - ${getMonthLabel(selectedMonth)})`,
          tipo: 'receita',
          categoria: 'Frete / Faturamento',
          valor: totalCliPeriod,
          dataVencimento: closeDueDate,
          dataPagamento: closeStatus === 'pago' ? closeDueDate || getTodayIso() : '',
          status: closeStatus,
          proprietarioId: safePropId,
          motoristaId: closeMotId,
          veiculoId: safeVeiId,
          observacoes: `Faturamento correspondente a ${workedDays} dia(s) trabalhado(s) · Lucro estimado: ${formatBrl(totalCliPeriod - numericVal)}.`,
        });
      }

      onToast(
        'success',
        closeAlsoLaunchReceita && totalCliPeriod > 0
          ? `Repasse de ${formatBrl(numericVal)} e Receita de ${formatBrl(totalCliPeriod)} lançados no Financeiro.`
          : `Repasse de ${formatBrl(numericVal)} para ${driver.nomeCompleto} lançado no Financeiro.`
      );
      setClosingModalOpen(false);
    } catch (err) {
      setClosingError(
        err instanceof Error ? err.message : 'Erro ao lançar fechamento no Financeiro.'
      );
    } finally {
      setClosingBusy(false);
    }
  }

  async function handleDownloadMonthlyPdf(
    driver?: Motorista | null,
    customPeriod?: 'mes' | 'quinzena1' | 'quinzena2'
  ) {
    const period = customPeriod || 'mes';
    const periodLabel =
      period === 'mes'
        ? 'Mês Completo'
        : period === 'quinzena1'
          ? '1ª Quinzena (01–15)'
          : '2ª Quinzena (16–31)';

    const sourceDias = driver
      ? getPeriodDiasForDriver(driver.id, period)
      : diasNoMes.filter((d) => motoristaFilter === 'todos' || d.motoristaId === motoristaFilter);

    try {
      await exportWorkdaysPdf({
        monthLabel: getMonthLabel(selectedMonth),
        yearMonth: selectedMonth,
        periodLabel,
        dias: sourceDias,
        motorista:
          driver || (motoristaFilter !== 'todos' ? motMap.get(motoristaFilter) || null : null),
        motoristas,
        proprietarios,
        veiculos,
      });
      onToast('success', 'Comprovante PDF gerado com sucesso.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Erro ao gerar comprovante PDF.');
    }
  }

  function applyWorkdayAutoPricing(
    nextTabela: TabelaOperacao,
    nextKm: string,
    nextTipo: TipoVeiculo
  ) {
    const kmNum = Number(nextKm.replace(',', '.')) || 0;
    if (!nextTipo || kmNum <= 0) return;
    const pricing = calculateRoutePricing({
      tabelaOperacao: nextTabela,
      kmRodado: kmNum,
      tipoVeiculo: nextTipo,
      customRows: tarifasTabela,
    });
    if (pricing.matched) {
      setFormValorCliente(String(pricing.valorCliente));
      setFormValorDiaria(String(pricing.valorRepasse));
    }
  }

  function applyDriverDefaults(motId: string, currentKm?: string, currentTabela?: TabelaOperacao) {
    setFormMotId(motId);
    const mot = motMap.get(motId);
    if (!mot) return;
    const linkedVei = motLinkedVehicleMap.get(motId);
    const safeProp = mot.proprietarioId && propMap.has(mot.proprietarioId) ? mot.proprietarioId : '';
    setFormPropId(safeProp);
    setFormVeiId(linkedVei ? linkedVei.id : '');
    setFormPlaca((mot.placa || linkedVei?.placa || '').toUpperCase());
    setFormRota(mot.rotaPadrao || '');
    const detectedTipo: TipoVeiculo = linkedVei?.tipoVeiculo || mot.tipoVeiculo || '';
    setFormTipoVeiculo(detectedTipo);

    const driverDefaultKm = mot.kmPadrao && mot.kmPadrao > 0 ? String(mot.kmPadrao) : '';
    const effectiveKmStr = currentKm !== undefined ? currentKm : driverDefaultKm || formKm;
    if (currentKm === undefined && driverDefaultKm) {
      setFormKm(driverDefaultKm);
    }

    const kmNum = Number(effectiveKmStr.replace(',', '.')) || 0;
    if (detectedTipo && kmNum > 0) {
      applyWorkdayAutoPricing(currentTabela ?? formTabela, String(kmNum), detectedTipo);
    } else {
      setFormValorCliente('');
      setFormValorDiaria(mot.valorDiariaPadrao ? String(mot.valorDiariaPadrao) : '');
    }
  }

  function openNewWorkdayModal(prefillMotId?: string, prefillDate?: string) {
    setEditingDia(null);
    setDiaFormError('');
    setFormRota('');
    setFormValorDiaria('');
    setFormValorCliente('');
    setFormKm('');
    setFormTabela('padrao');
    setFormAutoLaunchFinanceiro(false);
    const defaultMotId =
      prefillMotId ||
      (motoristaFilter !== 'todos' ? motoristaFilter : motoristas[0]?.id || '');
    if (defaultMotId) {
      applyDriverDefaults(defaultMotId, undefined, 'padrao');
    } else {
      setFormMotId('');
      setFormPropId('');
      setFormVeiId('');
      setFormPlaca('');
      setFormTipoVeiculo('');
    }
    const today = getTodayIso();
    const initialDate =
      prefillDate || (today.startsWith(selectedMonth) ? today : `${selectedMonth}-01`);
    setFormDates([initialDate]);
    setFormSingleDate(initialDate);
    setFormTurno('dia_completo');
    setFormStatus('trabalhado');
    setFormObs('');
    setWorkdayModalOpen(true);
  }

  function openEditWorkdayModal(reg: DiaTrabalhado) {
    setEditingDia(reg);
    setDiaFormError('');
    setFormMotId(motMap.has(reg.motoristaId) ? reg.motoristaId : motoristas[0]?.id || '');
    setFormSingleDate(reg.data);
    setFormDates([reg.data]);
    setFormRota(reg.rota);
    setFormPlaca(reg.placa);
    setFormPropId(reg.proprietarioId && propMap.has(reg.proprietarioId) ? reg.proprietarioId : '');
    setFormVeiId(reg.veiculoId && veiMap.has(reg.veiculoId) ? reg.veiculoId : '');
    setFormTabela(reg.tabelaOperacao || 'padrao');
    setFormTipoVeiculo(
      reg.tipoVeiculo ||
        (reg.veiculoId ? veiMap.get(reg.veiculoId)?.tipoVeiculo || '' : '') ||
        motMap.get(reg.motoristaId)?.tipoVeiculo ||
        ''
    );
    setFormKm(reg.kmRodado ? String(reg.kmRodado) : '');
    setFormValorCliente(reg.valorCliente ? String(reg.valorCliente) : '');
    setFormTurno(reg.turno);
    setFormValorDiaria(reg.valorDiaria ? String(reg.valorDiaria) : '');
    setFormStatus(reg.status);
    setFormObs(reg.observacoes ?? '');
    setFormAutoLaunchFinanceiro(false);
    setWorkdayModalOpen(true);
  }

  function toggleDateSelection(dateStr: string) {
    setFormDates((prev) =>
      prev.includes(dateStr) ? prev.filter((d) => d !== dateStr) : [...prev, dateStr].sort()
    );
  }

  function selectWeekdayRange(includeSaturday: boolean) {
    const picked: string[] = [];
    const [y, m] = selectedMonth.split('-').map(Number);
    for (let day = 1; day <= daysInMonth; day++) {
      const dow = new Date(y, m - 1, day).getDay();
      if (dow >= 1 && (dow <= 5 || (includeSaturday && dow === 6))) {
        picked.push(`${selectedMonth}-${pad2(day)}`);
      }
    }
    setFormDates(picked);
  }

  const workdayLivePricing = useMemo(() => {
    const kmNum = Number(formKm.replace(',', '.')) || 0;
    return calculateRoutePricing({
      tabelaOperacao: formTabela,
      kmRodado: kmNum,
      tipoVeiculo: formTipoVeiculo,
      customRows: tarifasTabela,
    });
  }, [formTabela, formKm, formTipoVeiculo, tarifasTabela]);

  async function handleSaveWorkday(e: FormEvent) {
    e.preventDefault();
    setDiaFormError('');

    if (!formMotId || !motMap.has(formMotId)) {
      setDiaFormError('Selecione um motorista cadastrado para registrar os dias.');
      return;
    }

    const numericValor = Number(formValorDiaria.replace(',', '.')) || 0;
    const numericCliente = Number(formValorCliente.replace(',', '.')) || 0;
    const numericKm = Number(formKm.replace(',', '.')) || 0;
    const hasClienteOrPricing = numericCliente > 0 || workdayLivePricing.matched;
    const computedLucro = hasClienteOrPricing
      ? Math.round((numericCliente - numericValor) * 100) / 100
      : undefined;

    const safePropId = formPropId && propMap.has(formPropId) ? formPropId : '';
    const safeVeiId = formVeiId && veiMap.has(formVeiId) ? formVeiId : '';
    const resolvedPlaca =
      formPlaca.trim().toUpperCase() ||
      (safeVeiId ? veiMap.get(safeVeiId)?.placa || '' : '') ||
      motMap.get(formMotId)?.placa ||
      '';

    setSavingDia(true);
    try {
      if (editingDia) {
        if (!formSingleDate) {
          setDiaFormError('Informe a data do registro.');
          setSavingDia(false);
          return;
        }
        await updateDiaTrabalhado(editingDia.id, {
          motoristaId: formMotId,
          proprietarioId: safePropId,
          veiculoId: safeVeiId,
          placa: resolvedPlaca,
          data: formSingleDate,
          rota: formRota,
          turno: formTurno,
          valorDiaria: numericValor,
          status: formStatus,
          tabelaOperacao: formTabela,
          kmRodado: numericKm,
          tipoVeiculo: formTipoVeiculo,
          valorCliente: numericCliente,
          ...(computedLucro !== undefined ? { lucroEmpresa: computedLucro } : { lucroEmpresa: 0 }),
          observacoes: formObs,
        });
        onToast('success', 'Dia trabalhado atualizado com sucesso.');
      } else {
        if (formDates.length === 0) {
          setDiaFormError('Selecione ao menos um dia no calendário.');
          setSavingDia(false);
          return;
        }
        for (const dateStr of formDates) {
          await createDiaTrabalhado(uid, {
            motoristaId: formMotId,
            proprietarioId: safePropId,
            veiculoId: safeVeiId,
            placa: resolvedPlaca,
            data: dateStr,
            rota: formRota,
            turno: formTurno,
            valorDiaria: numericValor,
            status: formStatus,
            tabelaOperacao: formTabela,
            ...(numericKm > 0 ? { kmRodado: numericKm } : {}),
            ...(formTipoVeiculo ? { tipoVeiculo: formTipoVeiculo } : {}),
            ...(numericCliente > 0 ? { valorCliente: numericCliente } : {}),
            ...(computedLucro !== undefined ? { lucroEmpresa: computedLucro } : {}),
            observacoes: formObs,
          });
        }

        const motName = motMap.get(formMotId)?.nomeCompleto || 'Motorista';
        const totalRepasseBatch = Math.round(numericValor * formDates.length * 100) / 100;
        if (formAutoLaunchFinanceiro && totalRepasseBatch > 0 && formStatus === 'trabalhado') {
          await createLancamentoFinanceiro(uid, {
            descricao: `Repasse Automático · ${motName} (${formDates.length} dia${formDates.length > 1 ? 's' : ''})`,
            tipo: 'repasse',
            categoria: 'Pagamento Motorista',
            valor: totalRepasseBatch,
            dataVencimento: formDates[formDates.length - 1] || getTodayIso(),
            dataPagamento: '',
            status: 'pendente',
            proprietarioId: safePropId,
            motoristaId: formMotId,
            veiculoId: safeVeiId,
            observacoes: `${formTipoVeiculo ? `${formTipoVeiculo} · ` : ''}${numericKm > 0 ? `${numericKm} km · ` : ''}${formRota || 'Diárias'} · Valor cliente unit.: ${formatBrl(numericCliente)}.`,
          });
          onToast(
            'success',
            `${formDates.length} dia(s) registrado(s) e repasse de ${formatBrl(totalRepasseBatch)} lançado no Financeiro.`
          );
        } else {
          onToast(
            'success',
            `${formDates.length} ${
              formDates.length === 1 ? 'dia registrado' : 'dias registrados'
            } para ${motName}.`
          );
        }
      }
      setWorkdayModalOpen(false);
    } catch (err) {
      setDiaFormError(err instanceof Error ? err.message : 'Erro ao salvar dias trabalhados.');
    } finally {
      setSavingDia(false);
    }
  }

  function openTariffEditor(row: TariffBracketRow) {
    setTariffError('');
    setEditingTariffRow(row);
    setTariffDraft({
      vanCliente: String(row.vanCliente),
      vanRepasse: String(row.vanRepasse),
      hrCliente: String(row.hrCliente),
      hrRepasse: String(row.hrRepasse),
      vucCliente: String(row.vucCliente),
      vucRepasse: String(row.vucRepasse),
      medioCliente: String(row.medioCliente),
      medioRepasse: String(row.medioRepasse),
    });
  }

  async function handleSaveTariffRow(e: FormEvent) {
    e.preventDefault();
    if (!editingTariffRow) return;
    setTariffError('');
    setSavingTariff(true);
    try {
      await saveTarifaTabela(
        uid,
        {
          tabelaOperacao: editingTariffRow.tabelaOperacao,
          faixaMin: editingTariffRow.faixaMin,
          faixaMax: editingTariffRow.faixaMax,
          vanCliente: Number(tariffDraft.vanCliente.replace(',', '.')) || 0,
          vanRepasse: Number(tariffDraft.vanRepasse.replace(',', '.')) || 0,
          hrCliente: Number(tariffDraft.hrCliente.replace(',', '.')) || 0,
          hrRepasse: Number(tariffDraft.hrRepasse.replace(',', '.')) || 0,
          vucCliente: Number(tariffDraft.vucCliente.replace(',', '.')) || 0,
          vucRepasse: Number(tariffDraft.vucRepasse.replace(',', '.')) || 0,
          medioCliente: Number(tariffDraft.medioCliente.replace(',', '.')) || 0,
          medioRepasse: Number(tariffDraft.medioRepasse.replace(',', '.')) || 0,
        },
        editingTariffRow.customId
      );
      onToast('success', `Tarifa da faixa ${editingTariffRow.label} atualizada com sucesso.`);
      setEditingTariffRow(null);
    } catch (err) {
      setTariffError(err instanceof Error ? err.message : 'Erro ao salvar tarifa.');
    } finally {
      setSavingTariff(false);
    }
  }

  const modalCalendarData = useMemo(() => {
    const [y, m] = selectedMonth.split('-').map(Number);
    const firstDow = y && m ? new Date(y, m - 1, 1).getDay() : 0;
    const blanks = Array.from({ length: firstDow }, (_, i) => i);
    return { blanks };
  }, [selectedMonth]);

  return (
    <div className="space-y-6">
      {/* KPI Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#0F1520] p-5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Dias Trabalhados ({getMonthLabel(selectedMonth)})
            </p>
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-500/10 text-blue-600 dark:text-blue-400">
              <CalendarDays className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-2 font-mono text-2xl font-semibold text-slate-900 dark:text-white tabular-nums">
            {monthSummary.trabalhados}
          </p>
          <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400 tabular-nums">
            {monthSummary.activeDriversCount} motorista(s) ativo(s) · {monthSummary.extras} extra(s)
          </p>
        </div>

        <div className="rounded-xl border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#0F1520] p-5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Faturado Cliente (Mês)
            </p>
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-500/10 text-blue-600 dark:text-blue-400">
              <Users className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-2 font-mono text-2xl font-semibold text-slate-900 dark:text-white tabular-nums">
            {formatBrl(monthSummary.totalCliente)}
          </p>
          <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400 tabular-nums">
            {monthSummary.fretesTotal > 0
              ? `+ ${formatBrl(monthSummary.fretesBruto)} em fretes`
              : 'Total pago pelo embarcador'}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#0F1520] p-5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Repasse Motoristas (Mês)
            </p>
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-500/10 text-slate-600 dark:text-slate-300">
              <Wallet className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-2 font-mono text-2xl font-semibold text-slate-900 dark:text-white tabular-nums">
            {formatBrl(monthSummary.totalDiarias)}
          </p>
          <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400 tabular-nums">
            {monthSummary.fretesRepasse > 0
              ? `+ ${formatBrl(monthSummary.fretesRepasse)} repasse fretes`
              : 'Soma de diárias/repasse'}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#0F1520] p-5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Lucro El Nathan (Mês)
            </p>
            <span
              className={`flex h-8 w-8 items-center justify-center rounded-lg ${
                monthSummary.totalLucroDias < 0
                  ? 'bg-red-500/10 text-red-600 dark:text-red-400'
                  : 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
              }`}
            >
              {monthSummary.totalLucroDias < 0 ? (
                <TrendingDown className="h-4 w-4" />
              ) : (
                <TrendingUp className="h-4 w-4" />
              )}
            </span>
          </div>
          <p
            className={`mt-2 font-mono text-2xl font-semibold tabular-nums ${
              monthSummary.totalLucroDias < 0
                ? 'text-red-600 dark:text-red-400'
                : 'text-emerald-700 dark:text-emerald-400'
            }`}
          >
            {formatBrl(monthSummary.totalLucroDias)}
          </p>
          <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400 tabular-nums">
            Margem: {monthSummary.margemDiasPercent}%
            {monthSummary.fretesLucro !== 0
              ? ` · Fretes: ${formatBrl(monthSummary.fretesLucro)}`
              : ''}
          </p>
        </div>
      </div>

      {/* Sub-tabs + Primary Action */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 rounded-xl border border-slate-200/90 dark:border-white/[0.08] bg-slate-100/90 dark:bg-white/[0.03] p-1">
          <button
            type="button"
            onClick={() => setSubTab('dias')}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              subTab === 'dias'
                ? 'bg-white dark:bg-[#182234] text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Dias Trabalhados ({diasNoMes.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('fretes')}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              subTab === 'fretes'
                ? 'bg-white dark:bg-[#182234] text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Fretes e Viagens ({fretes.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('tarifas')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              subTab === 'tarifas'
                ? 'bg-white dark:bg-[#182234] text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <TableProperties className="h-3.5 w-3.5" />
            Tabela de Preços &amp; Lucro
          </button>
        </div>

        {subTab === 'dias' ? (
          <div className="flex flex-wrap items-center gap-2">
            {/* Month Switcher */}
            <div className="inline-flex items-center rounded-lg border border-slate-300/90 dark:border-white/[0.1] bg-white dark:bg-[#0F1520] p-0.5">
              <button
                type="button"
                onClick={() => setSelectedMonth((prev) => shiftYearMonth(prev, -1))}
                className="rounded-md p-1.5 text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-white/[0.06] hover:text-slate-900 dark:hover:text-white"
                aria-label="Mês anterior"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </button>
              <input
                type="month"
                value={selectedMonth}
                onChange={(e) => {
                  if (e.target.value) setSelectedMonth(e.target.value);
                }}
                aria-label="Selecionar mês de referência"
                className="bg-transparent px-2 py-1 text-xs font-semibold text-slate-800 dark:text-white focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setSelectedMonth((prev) => shiftYearMonth(prev, 1))}
                className="rounded-md p-1.5 text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-white/[0.06] hover:text-slate-900 dark:hover:text-white"
                aria-label="Próximo mês"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>

            <select
              value={motoristaFilter}
              onChange={(e) => setMotoristaFilter(e.target.value)}
              className="rounded-lg border border-slate-300/90 dark:border-white/[0.1] bg-white dark:bg-[#0F1520] px-3 py-1.5 text-xs text-slate-700 dark:text-slate-200 focus:border-blue-500 focus:outline-none"
            >
              <option value="todos">Todos os Motoristas</option>
              {motoristas.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.nomeCompleto}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => handleDownloadMonthlyPdf(null)}
              disabled={diasNoMes.length === 0}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300/90 dark:border-white/[0.1] bg-white dark:bg-[#0F1520] px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06] disabled:opacity-45 whitespace-nowrap"
              title="Baixar comprovante mensal em PDF"
            >
              <FileDown className="h-3.5 w-3.5" />
              PDF Folha
            </button>

            <button
              type="button"
              onClick={() => openClosingModal()}
              disabled={motoristas.length === 0}
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-3 py-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20 disabled:opacity-45 whitespace-nowrap"
              title="Fechar diárias e lançar repasse no Financeiro"
            >
              <Receipt className="h-3.5 w-3.5" />
              Gerar Repasse
            </button>

            <button
              type="button"
              onClick={() => openNewWorkdayModal()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white shadow-xs hover:bg-blue-500 whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              Registrar Dias Trabalhados
            </button>
          </div>
        ) : subTab === 'fretes' ? (
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={freteStatusFilter}
              onChange={(e) => setFreteStatusFilter(e.target.value as 'todos' | StatusFrete)}
              className="rounded-lg border border-slate-300/90 dark:border-white/[0.1] bg-white dark:bg-[#0F1520] px-3 py-1.5 text-xs text-slate-700 dark:text-slate-200 focus:border-blue-500 focus:outline-none"
            >
              <option value="todos">Todos os Status</option>
              {(Object.keys(STATUS_FRETE_LABELS) as StatusFrete[]).map((st) => (
                <option key={st} value={st}>
                  {STATUS_FRETE_LABELS[st]}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={onNewFrete}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white shadow-xs hover:bg-blue-500 whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              Novo Frete
            </button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            {(Object.keys(TABELA_OPERACAO_LABELS) as TabelaOperacao[]).map((tb) => (
              <button
                key={tb}
                type="button"
                onClick={() => setSimTabela(tb)}
                className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  simTabela === tb
                    ? 'border-blue-600 bg-blue-600 text-white shadow-xs'
                    : 'border-slate-300/90 dark:border-white/[0.1] bg-white dark:bg-[#0F1520] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06]'
                }`}
              >
                {TABELA_OPERACAO_LABELS[tb]}
              </button>
            ))}
          </div>
        )}
      </div>

      {subTab === 'dias' ? (
        <div className="space-y-6">
          {/* Monthly Workday Matrix (1..31) */}
          <ScrollableTableCard
            header={
              <div>
                <h3 className="text-xs font-semibold text-slate-900 dark:text-white">
                  Folha Mensal de Motoristas — {getMonthLabel(selectedMonth)}
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Clique em qualquer dia da grade para lançar a rota, KM, veículo e calcular cliente, repasse e lucro automaticamente.
                </p>
              </div>
            }
            headerRight={
              <div className="flex flex-wrap items-center gap-2 text-[11px]">
                <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-300">
                  <span className="inline-flex h-4 w-4 items-center justify-center rounded border border-emerald-500/30 bg-emerald-500/15 font-mono text-[10px] font-bold">
                    T
                  </span>
                  Trabalhado
                </span>
                <span className="inline-flex items-center gap-1 text-blue-700 dark:text-blue-300">
                  <span className="inline-flex h-4 w-4 items-center justify-center rounded border border-blue-500/30 bg-blue-500/15 font-mono text-[10px] font-bold">
                    E
                  </span>
                  Extra
                </span>
                <span className="inline-flex items-center gap-1 text-sky-700 dark:text-sky-300">
                  <span className="inline-flex h-4 w-4 items-center justify-center rounded border border-sky-500/30 bg-sky-500/15 font-mono text-[10px] font-bold">
                    ½
                  </span>
                  Meia
                </span>
                <span className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-300">
                  <span className="inline-flex h-4 w-4 items-center justify-center rounded border border-slate-300 dark:border-white/[0.15] bg-slate-200/70 dark:bg-white/[0.07] font-mono text-[10px] font-bold">
                    F
                  </span>
                  Folga
                </span>
                <span className="inline-flex items-center gap-1 text-red-700 dark:text-red-300">
                  <span className="inline-flex h-4 w-4 items-center justify-center rounded border border-red-500/30 bg-red-500/15 font-mono text-[10px] font-bold">
                    X
                  </span>
                  Falta
                </span>
              </div>
            }
          >
            {matrixMotoristas.length === 0 ? (
              <div className="px-4 py-10 text-center text-xs text-slate-500 dark:text-slate-400">
                {motoristas.length === 0
                  ? 'Cadastre motoristas primeiro para montar a escala mensal de dias trabalhados.'
                  : 'Nenhum motorista encontrado para o filtro atual.'}
              </div>
            ) : (
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200/80 dark:border-white/[0.07] bg-slate-50/90 dark:bg-white/[0.025] text-[10px] font-semibold text-slate-600 dark:text-slate-400">
                    <th className="sticky left-0 z-10 min-w-[180px] border-r border-slate-200/80 dark:border-white/[0.07] bg-slate-50 dark:bg-[#111827] px-3.5 py-2.5">
                      Motorista
                    </th>
                    {dayColumns.map((col) => (
                      <th
                        key={col.dateStr}
                        className={`min-w-[32px] px-1 py-2 text-center font-mono ${
                          col.isWeekend
                            ? 'bg-slate-100/80 dark:bg-white/[0.03] text-slate-500 dark:text-slate-400'
                            : ''
                        }`}
                      >
                        <span className="block leading-none">{col.day}</span>
                        <span className="mt-0.5 block text-[9px] font-normal opacity-75">
                          {col.weekdayShort}
                        </span>
                      </th>
                    ))}
                    <th className="border-l border-slate-200/80 dark:border-white/[0.07] px-3 py-2 text-center whitespace-nowrap">
                      Dias
                    </th>
                    <th className="px-3 py-2 text-right whitespace-nowrap">Cliente (R$)</th>
                    <th className="px-3 py-2 text-right whitespace-nowrap">Repasse (R$)</th>
                    <th className="px-3 py-2 text-right whitespace-nowrap">Lucro (R$)</th>
                    <th className="px-3 py-2 text-right whitespace-nowrap">Fechamento</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/75 dark:divide-white/[0.06]">
                  {matrixMotoristas.map((m) => {
                    const isApproved = m.situacaoCadastral === 'aprovado';
                    const isDeclined = m.situacaoCadastral === 'declinio';
                    const driverMonthLogs = diasNoMes.filter((d) => d.motoristaId === m.id);
                    const workedCount = driverMonthLogs.filter(
                      (d) => d.status === 'trabalhado'
                    ).length;
                    const driverTotal = driverMonthLogs.reduce(
                      (acc, d) => acc + (d.valorDiaria || 0),
                      0
                    );
                    const driverCliente = driverMonthLogs.reduce(
                      (acc, d) => acc + (d.valorCliente || 0),
                      0
                    );
                    const driverLucro = driverMonthLogs.reduce(
                      (acc, d) => acc + getDiaLucro(d),
                      0
                    );
                    const hasClientOrProfit =
                      driverCliente > 0 || driverMonthLogs.some((d) => d.lucroEmpresa !== undefined);
                    const linkedVei = motLinkedVehicleMap.get(m.id);
                    const plate = m.placa || linkedVei?.placa || '';
                    const motTipo = m.tipoVeiculo || linkedVei?.tipoVeiculo || '';
                    return (
                      <tr
                        key={m.id}
                        className={
                          isApproved
                            ? 'bg-emerald-50/55 dark:bg-emerald-950/20 hover:bg-emerald-50 dark:hover:bg-emerald-950/35'
                            : isDeclined
                              ? 'bg-red-50/55 dark:bg-red-950/20 hover:bg-red-50 dark:hover:bg-red-950/35'
                              : 'hover:bg-slate-50/80 dark:hover:bg-white/[0.02]'
                        }
                      >
                        <td
                          className={`sticky left-0 z-10 border-r border-slate-200/80 dark:border-white/[0.07] px-3.5 py-2 ${
                            isApproved
                              ? 'bg-emerald-50/95 dark:bg-[#0D1E1B]'
                              : isDeclined
                                ? 'bg-red-50/95 dark:bg-[#240D12]'
                                : 'bg-white dark:bg-[#0F1520]'
                          }`}
                        >
                          <p
                            className={`truncate max-w-[165px] font-medium ${
                              isApproved
                                ? 'text-emerald-900 dark:text-emerald-300'
                                : isDeclined
                                  ? 'text-red-900 dark:text-red-300'
                                  : 'text-slate-900 dark:text-white'
                            }`}
                          >
                            {m.nomeCompleto}
                          </p>
                          {(plate || motTipo || (m.kmPadrao && m.kmPadrao > 0)) && (
                            <p className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
                              {[
                                plate,
                                motTipo,
                                m.kmPadrao && m.kmPadrao > 0 ? `${m.kmPadrao} km` : '',
                              ]
                                .filter(Boolean)
                                .join(' · ')}
                            </p>
                          )}
                        </td>
                        {dayColumns.map((col) => {
                          const entries = diaMatrixIndex.get(`${m.id}|${col.dateStr}`) || [];
                          const first = entries[0];
                          const badge = first ? getDayCellBadge(first) : null;
                          return (
                            <td
                              key={col.dateStr}
                              className={`px-0.5 py-1.5 text-center ${
                                col.isWeekend ? 'bg-slate-50/80 dark:bg-white/[0.015]' : ''
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() =>
                                  first
                                    ? openEditWorkdayModal(first)
                                    : openNewWorkdayModal(m.id, col.dateStr)
                                }
                                title={
                                  badge
                                    ? `${m.nomeCompleto} (${formatDatePtBr(col.dateStr)}): ${badge.title}${
                                        entries.length > 1 ? ` (+${entries.length - 1} registro)` : ''
                                      }`
                                    : `Registrar dia ${formatDatePtBr(col.dateStr)} para ${m.nomeCompleto}`
                                }
                                className={`relative inline-flex h-6 w-6 items-center justify-center rounded border font-mono text-[10px] font-semibold transition-colors ${
                                  badge
                                    ? badge.classes
                                    : 'border-transparent text-slate-300 dark:text-slate-600 hover:border-blue-500/40 hover:bg-blue-500/10 hover:text-blue-600 dark:hover:text-blue-400'
                                }`}
                              >
                                {badge ? badge.code : '·'}
                                {entries.length > 1 && (
                                  <span className="absolute -right-1 -top-1 flex h-3 w-3 items-center justify-center rounded-full bg-blue-600 text-[8px] font-bold text-white">
                                    {entries.length}
                                  </span>
                                )}
                              </button>
                            </td>
                          );
                        })}
                        <td className="border-l border-slate-200/80 dark:border-white/[0.07] px-3 py-2 text-center font-mono font-semibold text-slate-900 dark:text-white tabular-nums">
                          {workedCount}
                        </td>
                        <td className="px-3 py-2 text-right font-mono font-medium text-slate-700 dark:text-slate-300 tabular-nums whitespace-nowrap">
                          {driverCliente > 0 ? formatBrl(driverCliente) : '—'}
                        </td>
                        <td className="px-3 py-2 text-right font-mono font-medium text-slate-900 dark:text-white tabular-nums whitespace-nowrap">
                          {formatBrl(driverTotal)}
                        </td>
                        <td
                          className={`px-3 py-2 text-right font-mono font-semibold tabular-nums whitespace-nowrap ${
                            !hasClientOrProfit
                              ? 'text-slate-400 dark:text-slate-500'
                              : driverLucro < 0
                                ? 'text-red-600 dark:text-red-400'
                                : 'text-emerald-700 dark:text-emerald-400'
                          }`}
                        >
                          {hasClientOrProfit ? formatBrl(driverLucro) : '—'}
                        </td>
                        <td className="px-3 py-2 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleDownloadMonthlyPdf(m)}
                              disabled={driverMonthLogs.length === 0}
                              title={`Baixar PDF de ${m.nomeCompleto}`}
                              aria-label={`Baixar PDF de ${m.nomeCompleto}`}
                              className="rounded-md border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#0B0F17] p-1 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-white/[0.06] disabled:opacity-35"
                            >
                              <FileDown className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => openClosingModal(m.id)}
                              disabled={driverMonthLogs.length === 0}
                              title={`Gerar repasse financeiro de ${m.nomeCompleto}`}
                              className="inline-flex items-center gap-1 rounded-md border border-emerald-500/35 bg-emerald-500/10 px-2 py-1 text-[10px] font-medium text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20 disabled:opacity-35"
                            >
                              <Receipt className="h-3 w-3" />
                              Repasse
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </ScrollableTableCard>

          {/* Detailed Daily Records Table */}
          <ScrollableTableCard
            header={
              <span className="text-xs font-semibold text-slate-800 dark:text-white">
                Registros Detalhados — {getMonthLabel(selectedMonth)} ({filteredDias.length})
              </span>
            }
            headerRight={
              <div className="flex flex-wrap items-center gap-1.5">
                {(['todos', 'trabalhado', 'folga', 'falta', 'feriado'] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setDiaStatusFilter(st)}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors ${
                      diaStatusFilter === st
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200/60 dark:hover:bg-white/[0.06]'
                    }`}
                  >
                    {st === 'todos' ? 'Todos' : STATUS_DIA_LABELS[st]}
                  </button>
                ))}
              </div>
            }
          >
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200/80 dark:border-white/[0.07] bg-slate-50/90 dark:bg-white/[0.025] text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                  <th className="px-3.5 py-3">Data</th>
                  <th className="px-3.5 py-3">Motorista</th>
                  <th className="px-3.5 py-3">Rota / Operação</th>
                  <th className="px-3.5 py-3">KM / Veíc.</th>
                  <th className="px-3.5 py-3">Placa</th>
                  <th className="px-3.5 py-3">Turno</th>
                  <th className="px-3.5 py-3">Cliente (R$)</th>
                  <th className="px-3.5 py-3">Repasse (R$)</th>
                  <th className="px-3.5 py-3 text-right">Lucro (R$)</th>
                  <th className="px-3.5 py-3">Status</th>
                  <th className="px-3.5 py-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/75 dark:divide-white/[0.06]">
                {filteredDias.length === 0 ? (
                  <tr>
                    <td
                      colSpan={11}
                      className="px-4 py-10 text-center text-xs text-slate-500 dark:text-slate-400"
                    >
                      Nenhum dia registrado para {getMonthLabel(selectedMonth)}. Clique em
                      &ldquo;Registrar Dias Trabalhados&rdquo; ou em qualquer célula da grade acima.
                    </td>
                  </tr>
                ) : (
                  filteredDias.map((d) => {
                    const safeMotId = motMap.has(d.motoristaId) ? d.motoristaId : '';
                    const safeVeiId =
                      d.veiculoId && veiMap.has(d.veiculoId) ? d.veiculoId : '';
                    const veicTipo =
                      d.tipoVeiculo || (safeVeiId ? veiMap.get(safeVeiId)?.tipoVeiculo || '' : '');
                    const valCli = d.valorCliente || 0;
                    const valRep = d.valorDiaria || 0;
                    const valLucro = getDiaLucro(d);
                    const hasClientData = valCli > 0 || d.lucroEmpresa !== undefined;

                    const saveDia = async (patch: Partial<DiaTrabalhado>) => {
                      try {
                        await updateDiaTrabalhado(d.id, {
                          ...(d.proprietarioId && !propMap.has(d.proprietarioId)
                            ? { proprietarioId: '' }
                            : {}),
                          ...(d.veiculoId && !veiMap.has(d.veiculoId) ? { veiculoId: '' } : {}),
                          ...patch,
                        });
                      } catch (err) {
                        onToast(
                          'error',
                          err instanceof Error ? err.message : 'Erro ao atualizar dia trabalhado.'
                        );
                      }
                    };
                    return (
                      <tr
                        key={d.id}
                        className="transition-colors hover:bg-slate-50/90 dark:hover:bg-white/[0.025]"
                      >
                        <td className="px-2.5 py-2 min-w-[115px]">
                          <EditableCell
                            value={d.data}
                            type="date"
                            mono
                            displayValue={formatDatePtBr(d.data)}
                            onSave={async (val) => {
                              if (val) await saveDia({ data: val });
                            }}
                          />
                        </td>
                        <td className="px-2.5 py-2 min-w-[160px]">
                          <select
                            value={safeMotId}
                            onChange={async (e) => {
                              if (e.target.value) {
                                await saveDia({ motoristaId: e.target.value });
                              }
                            }}
                            className={inlineSelectCls}
                          >
                            {motoristas.map((m) => (
                              <option key={m.id} value={m.id}>
                                {m.nomeCompleto}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-2.5 py-2 min-w-[160px]">
                          <EditableCell
                            value={d.rota}
                            placeholder="Definir rota"
                            onSave={async (val) => {
                              await saveDia({ rota: val });
                            }}
                          />
                        </td>
                        <td className="px-2.5 py-2 min-w-[130px]">
                          <div className="flex items-center gap-1.5">
                            <EditableCell
                              value={String(d.kmRodado || 0)}
                              mono
                              displayValue={d.kmRodado ? `${d.kmRodado} km` : 'Informar KM'}
                              onSave={async (val) => {
                                const parsed = Number(val.replace(',', '.'));
                                if (Number.isFinite(parsed) && parsed >= 0) {
                                  if (veicTipo && parsed > 0) {
                                    const calc = calculateRoutePricing({
                                      tabelaOperacao: d.tabelaOperacao || 'padrao',
                                      kmRodado: parsed,
                                      tipoVeiculo: veicTipo,
                                      customRows: tarifasTabela,
                                    });
                                    if (calc.matched) {
                                      await saveDia({
                                        kmRodado: parsed,
                                        tipoVeiculo: veicTipo,
                                        valorCliente: calc.valorCliente,
                                        valorDiaria: calc.valorRepasse,
                                        lucroEmpresa: calc.lucroEmpresa,
                                      });
                                      return;
                                    }
                                  }
                                  await saveDia({ kmRodado: parsed });
                                }
                              }}
                            />
                            {veicTipo && (
                              <span className="shrink-0 rounded bg-slate-100 dark:bg-white/[0.07] px-1.5 py-0.5 font-mono text-[10px] text-slate-600 dark:text-slate-300">
                                {veicTipo}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-2.5 py-2 min-w-[95px]">
                          <EditableCell
                            value={d.placa || (safeVeiId ? veiMap.get(safeVeiId)?.placa || '' : '')}
                            mono
                            placeholder="Placa"
                            onSave={async (val) => {
                              await saveDia({ placa: val.toUpperCase() });
                            }}
                          />
                        </td>
                        <td className="px-2.5 py-2 min-w-[120px]">
                          <select
                            value={d.turno}
                            onChange={async (e) => {
                              await saveDia({ turno: e.target.value as TurnoTrabalho });
                            }}
                            className={inlineSelectCls}
                          >
                            {(Object.keys(TURNO_TRABALHO_LABELS) as TurnoTrabalho[]).map((t) => (
                              <option key={t} value={t}>
                                {TURNO_TRABALHO_LABELS[t]}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-2.5 py-2 min-w-[105px]">
                          <EditableCell
                            value={String(valCli)}
                            mono
                            displayValue={valCli > 0 ? formatBrl(valCli) : '—'}
                            onSave={async (val) => {
                              const parsed = Number(val.replace(',', '.'));
                              if (Number.isFinite(parsed) && parsed >= 0) {
                                await saveDia({
                                  valorCliente: parsed,
                                  lucroEmpresa: Math.round((parsed - valRep) * 100) / 100,
                                });
                              }
                            }}
                          />
                        </td>
                        <td className="px-2.5 py-2 min-w-[105px]">
                          <EditableCell
                            value={String(valRep)}
                            mono
                            displayValue={formatBrl(valRep)}
                            onSave={async (val) => {
                              const parsed = Number(val.replace(',', '.'));
                              if (Number.isFinite(parsed) && parsed >= 0) {
                                await saveDia({
                                  valorDiaria: parsed,
                                  ...(hasClientData
                                    ? { lucroEmpresa: Math.round((valCli - parsed) * 100) / 100 }
                                    : {}),
                                });
                              }
                            }}
                          />
                        </td>
                        <td
                          className={`px-3 py-2 text-right font-mono font-semibold tabular-nums whitespace-nowrap ${
                            !hasClientData
                              ? 'text-slate-400 dark:text-slate-500'
                              : valLucro < 0
                                ? 'text-red-600 dark:text-red-400'
                                : 'text-emerald-700 dark:text-emerald-400'
                          }`}
                        >
                          {hasClientData ? formatBrl(valLucro) : '—'}
                        </td>
                        <td className="px-2.5 py-2 min-w-[115px]">
                          <select
                            value={d.status}
                            onChange={async (e) => {
                              await saveDia({ status: e.target.value as StatusDiaTrabalhado });
                            }}
                            className={`${statusSelectCls} ${statusDiaColorMap[d.status]}`}
                          >
                            {(Object.keys(STATUS_DIA_LABELS) as StatusDiaTrabalhado[]).map((st) => (
                              <option key={st} value={st}>
                                {STATUS_DIA_LABELS[st]}
                              </option>
                            ))}
                          </select>
                        </td>
                        <td className="px-3.5 py-2 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openEditWorkdayModal(d)}
                              className="rounded-md p-1.5 text-slate-400 dark:text-slate-500 hover:bg-slate-100 dark:hover:bg-white/[0.06] hover:text-slate-700 dark:hover:text-white"
                              title="Editar registro"
                              aria-label="Editar dia trabalhado"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                try {
                                  await deleteDiaTrabalhado(d.id);
                                  onToast('success', 'Registro de dia trabalhado removido.');
                                } catch (err) {
                                  onToast(
                                    'error',
                                    err instanceof Error
                                      ? err.message
                                      : 'Erro ao excluir dia trabalhado.'
                                  );
                                }
                              }}
                              className="rounded-md p-1.5 text-slate-400 dark:text-slate-500 hover:bg-red-500/10 hover:text-red-600 dark:hover:text-red-400"
                              title="Excluir registro"
                              aria-label="Excluir dia trabalhado"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </ScrollableTableCard>
        </div>
      ) : subTab === 'fretes' ? (
        /* FRETES E VIAGENS SUB-TAB */
        <ScrollableTableCard header="Controle operacional de fretes e viagens com apuração automática de repasse e lucro por KM e veículo.">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200/80 dark:border-white/[0.07] bg-slate-50/90 dark:bg-white/[0.025] text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                <th className="px-3.5 py-3">Cliente</th>
                <th className="px-3.5 py-3">Origem</th>
                <th className="px-3.5 py-3">Destino</th>
                <th className="px-3.5 py-3">Saída</th>
                <th className="px-3.5 py-3">KM / Veíc.</th>
                <th className="px-3.5 py-3">Motorista</th>
                <th className="px-3.5 py-3">Veículo</th>
                <th className="px-3.5 py-3">Cliente (R$)</th>
                <th className="px-3.5 py-3">Repasse (R$)</th>
                <th className="px-3.5 py-3 text-right">Lucro (R$)</th>
                <th className="px-3.5 py-3">Status</th>
                <th className="px-3.5 py-3 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/75 dark:divide-white/[0.06]">
              {filteredFretes.length === 0 ? (
                <tr>
                  <td
                    colSpan={12}
                    className="px-4 py-12 text-center text-xs text-slate-500 dark:text-slate-400"
                  >
                    Nenhum frete registrado ainda.
                  </td>
                </tr>
              ) : (
                filteredFretes.map((f) => {
                  const freteLucro = Math.round(((f.valorFrete || 0) - (f.valorRepasse || 0)) * 100) / 100;
                  const tipoVeic =
                    f.tipoVeiculo || (f.veiculoId ? veiMap.get(f.veiculoId)?.tipoVeiculo || '' : '');
                  return (
                    <tr
                      key={f.id}
                      className="transition-colors hover:bg-slate-50/90 dark:hover:bg-white/[0.025]"
                    >
                      <td className="px-2.5 py-2 min-w-[155px]">
                        <EditableCell
                          value={f.cliente}
                          onSave={async (val) => {
                            await updateFrete(f.id, { cliente: val });
                          }}
                        />
                      </td>
                      <td className="px-2.5 py-2 min-w-[115px]">
                        <EditableCell
                          value={f.origem}
                          onSave={async (val) => {
                            await updateFrete(f.id, { origem: val });
                          }}
                        />
                      </td>
                      <td className="px-2.5 py-2 min-w-[115px]">
                        <EditableCell
                          value={f.destino}
                          onSave={async (val) => {
                            await updateFrete(f.id, { destino: val });
                          }}
                        />
                      </td>
                      <td className="px-2.5 py-2 min-w-[115px]">
                        <EditableCell
                          value={f.dataSaida}
                          type="date"
                          mono
                          displayValue={f.dataSaida ? formatDatePtBr(f.dataSaida) : '—'}
                          onSave={async (val) => {
                            await updateFrete(f.id, { dataSaida: val });
                          }}
                        />
                      </td>
                      <td className="px-3 py-2 min-w-[105px] font-mono text-[11px] text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {f.kmRodado || tipoVeic
                          ? `${f.kmRodado ? `${f.kmRodado} km` : '—'}${tipoVeic ? ` · ${tipoVeic}` : ''}`
                          : '—'}
                      </td>
                      <td className="px-2.5 py-2 min-w-[140px]">
                        <select
                          value={f.motoristaId}
                          onChange={async (e) => {
                            await updateFrete(f.id, { motoristaId: e.target.value });
                          }}
                          className={inlineSelectCls}
                        >
                          <option value="">Sem vínculo</option>
                          {motoristas.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.nomeCompleto}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-2.5 py-2 min-w-[110px]">
                        <select
                          value={f.veiculoId}
                          onChange={async (e) => {
                            await updateFrete(f.id, { veiculoId: e.target.value });
                          }}
                          className={inlineSelectCls}
                        >
                          <option value="">Sem vínculo</option>
                          {veiculos.map((v) => (
                            <option key={v.id} value={v.id}>
                              {v.placa}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-2.5 py-2 min-w-[110px]">
                        <EditableCell
                          value={String(f.valorFrete)}
                          mono
                          displayValue={formatBrl(f.valorFrete)}
                          onSave={async (val) => {
                            const parsed = Number(val.replace(',', '.'));
                            if (Number.isFinite(parsed) && parsed >= 0) {
                              await updateFrete(f.id, { valorFrete: parsed });
                            }
                          }}
                        />
                      </td>
                      <td className="px-2.5 py-2 min-w-[110px]">
                        <EditableCell
                          value={String(f.valorRepasse)}
                          mono
                          displayValue={formatBrl(f.valorRepasse)}
                          onSave={async (val) => {
                            const parsed = Number(val.replace(',', '.'));
                            if (Number.isFinite(parsed) && parsed >= 0) {
                              await updateFrete(f.id, { valorRepasse: parsed });
                            }
                          }}
                        />
                      </td>
                      <td
                        className={`px-3 py-2 text-right font-mono font-semibold tabular-nums whitespace-nowrap ${
                          freteLucro < 0
                            ? 'text-red-600 dark:text-red-400'
                            : 'text-emerald-700 dark:text-emerald-400'
                        }`}
                      >
                        {formatBrl(freteLucro)}
                      </td>
                      <td className="px-2.5 py-2 min-w-[120px]">
                        <select
                          value={f.status}
                          onChange={async (e) => {
                            await updateFrete(f.id, { status: e.target.value as StatusFrete });
                          }}
                          className={`${statusSelectCls} ${statusFreteColorMap[f.status]}`}
                        >
                          {(Object.keys(STATUS_FRETE_LABELS) as StatusFrete[]).map((st) => (
                            <option key={st} value={st}>
                              {STATUS_FRETE_LABELS[st]}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-3.5 py-2 text-right">
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await deleteFrete(f.id);
                              onToast('success', 'Frete removido.');
                            } catch (err) {
                              onToast(
                                'error',
                                err instanceof Error ? err.message : 'Erro ao excluir frete.'
                              );
                            }
                          }}
                          className="rounded-md p-1.5 text-slate-400 dark:text-slate-500 hover:bg-red-500/10 hover:text-red-600 dark:hover:text-red-400"
                          title="Excluir frete"
                          aria-label={`Excluir frete ${f.cliente}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </ScrollableTableCard>
      ) : (
        /* TABELA DE PRECOS & SIMULADOR DE LUCRO SUB-TAB */
        <div className="space-y-6">
          {/* Interactive Profit Simulator */}
          <div className="rounded-xl border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#0F1520] p-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 dark:border-white/[0.07] pb-4">
              <div className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-500/10 text-blue-600 dark:text-blue-400">
                  <Calculator className="h-4 w-4" />
                </span>
                <div>
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                    Simulador de Lucro &amp; Repasse por KM e Veículo
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Informe a operação, categoria do veículo e KM final para visualizar instantaneamente o valor do cliente, repasse e lucro da empresa.
                  </p>
                </div>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3">
              <div>
                <label className={modalLabelCls}>Operação / Tabela Cliente</label>
                <select
                  value={simTabela}
                  onChange={(e) => setSimTabela(e.target.value as TabelaOperacao)}
                  className={modalInputCls}
                >
                  {(Object.keys(TABELA_OPERACAO_LABELS) as TabelaOperacao[]).map((tb) => (
                    <option key={tb} value={tb}>
                      {TABELA_OPERACAO_LABELS[tb]}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className={modalLabelCls}>Tipo de Veículo</label>
                <select
                  value={simTipoVeiculo}
                  onChange={(e) =>
                    setSimTipoVeiculo(e.target.value as Exclude<TipoVeiculo, ''>)
                  }
                  className={modalInputCls}
                >
                  {VEHICLE_PRICING_TYPES.map((tp) => (
                    <option key={tp} value={tp}>
                      {tp}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className={modalLabelCls}>KM Final da Rota</label>
                <input
                  type="number"
                  step="1"
                  min="0"
                  value={simKm}
                  onChange={(e) => setSimKm(e.target.value)}
                  placeholder="Ex.: 45"
                  className={`${modalInputCls} font-mono`}
                />
              </div>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-4">
              <div className="rounded-lg border border-slate-200/80 dark:border-white/[0.08] bg-slate-50/80 dark:bg-[#0B0F17] px-4 py-3">
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Faixa Aplicada
                </p>
                <p className="mt-1 text-sm font-semibold text-slate-900 dark:text-white">
                  {simPricing.matched ? simPricing.faixaLabel : 'Informe o KM'}
                </p>
              </div>
              <div className="rounded-lg border border-slate-200/80 dark:border-white/[0.08] bg-slate-50/80 dark:bg-[#0B0F17] px-4 py-3">
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Cliente Paga (El Nathan)
                </p>
                <p className="mt-1 font-mono text-base font-bold text-slate-900 dark:text-white tabular-nums">
                  {formatBrl(simPricing.valorCliente)}
                </p>
              </div>
              <div className="rounded-lg border border-slate-200/80 dark:border-white/[0.08] bg-slate-50/80 dark:bg-[#0B0F17] px-4 py-3">
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Repasse Motorista ({simTipoVeiculo})
                </p>
                <p className="mt-1 font-mono text-base font-bold text-blue-700 dark:text-blue-400 tabular-nums">
                  {formatBrl(simPricing.valorRepasse)}
                </p>
              </div>
              <div
                className={`rounded-lg border px-4 py-3 ${
                  simPricing.lucroEmpresa < 0
                    ? 'border-red-500/35 bg-red-500/10'
                    : 'border-emerald-500/35 bg-emerald-500/10'
                }`}
              >
                <p
                  className={`text-[11px] font-medium ${
                    simPricing.lucroEmpresa < 0
                      ? 'text-red-700 dark:text-red-300'
                      : 'text-emerald-800 dark:text-emerald-300'
                  }`}
                >
                  Lucro Líquido El Nathan
                </p>
                <p
                  className={`mt-1 font-mono text-base font-bold tabular-nums ${
                    simPricing.lucroEmpresa < 0
                      ? 'text-red-700 dark:text-red-300'
                      : 'text-emerald-700 dark:text-emerald-300'
                  }`}
                >
                  {simPricing.lucroEmpresa > 0 ? '+' : ''}
                  {formatBrl(simPricing.lucroEmpresa)}{' '}
                  <span className="text-xs font-semibold">({simPricing.margemPercent}%)</span>
                </p>
              </div>
            </div>

            {simPricing.vanWithoutRepasse && (
              <div className="mt-3 flex items-center gap-2 rounded-lg border border-blue-500/30 bg-blue-500/10 px-3.5 py-2 text-xs text-blue-800 dark:text-blue-300">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>
                  O repasse de motorista para <strong>Van</strong> ainda está zerado (R$ 0,00). Clique em &ldquo;Editar&rdquo; na tabela abaixo para definir o valor pago ao agregado de Van.
                </span>
              </div>
            )}

            {simPricing.matched && simPricing.lucroEmpresa < 0 && (
              <div className="mt-3 flex items-center gap-2 rounded-lg border border-red-500/35 bg-red-500/10 px-3.5 py-2 text-xs text-red-800 dark:text-red-300">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>
                  Atenção: nesta faixa ({simPricing.faixaLabel} · {simTipoVeiculo}), o repasse cadastrado para o motorista excede o valor pago pelo cliente em{' '}
                  <strong>{formatBrl(Math.abs(simPricing.lucroEmpresa))}</strong>. Ajuste o valor na tabela abaixo se necessário.
                </span>
              </div>
            )}
          </div>

          {/* Alert summary about negative margin brackets from flyers */}
          <div className="rounded-xl border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#0F1520] px-5 py-4 text-xs text-slate-600 dark:text-slate-300">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p>
                <strong className="text-slate-900 dark:text-white">Diagnóstico das Tabelas Cadastradas:</strong>{' '}
                <span className="text-emerald-700 dark:text-emerald-400 font-medium">Van e HR</span> possuem margem positiva em todas as faixas (Van: +R$ 15 a +R$ 50; HR: +R$ 30 a +R$ 62).{' '}
                <span className="text-red-600 dark:text-red-400 font-medium">VUC e Médio</span> nas tabelas enviadas de repasse estão acima da tabela do cliente (prejuízo em vermelho). Clique em <strong>Editar</strong> em qualquer faixa para ajustar.
              </p>
            </div>
          </div>

          {/* Comparative Matrix Table */}
          <ScrollableTableCard
            header={
              <div>
                <h3 className="text-xs font-semibold text-slate-900 dark:text-white">
                  Comparativo Cliente × Repasse Motorista × Lucro — {TABELA_OPERACAO_LABELS[simTabela]}
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Em cada categoria, visualize: Valor Pago pelo Cliente / Repasse ao Motorista / Lucro Líquido El Nathan.
                </p>
              </div>
            }
          >
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200/80 dark:border-white/[0.07] bg-slate-50/90 dark:bg-white/[0.025] text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                  <th className="px-4 py-3 whitespace-nowrap">Faixa KM</th>
                  {VEHICLE_PRICING_TYPES.map((tp) => (
                    <th key={tp} className="px-4 py-3 whitespace-nowrap">
                      {tp} (Cliente / Repasse / Lucro)
                    </th>
                  ))}
                  <th className="px-4 py-3 text-right whitespace-nowrap">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200/75 dark:divide-white/[0.06]">
                {currentTariffRows.map((row) => (
                  <tr
                    key={row.key}
                    className="transition-colors hover:bg-slate-50/80 dark:hover:bg-white/[0.02]"
                  >
                    <td className="px-4 py-3 font-mono font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                      <span>{row.label}</span>
                      {row.customId && (
                        <span className="ml-2 rounded border border-blue-500/30 bg-blue-500/10 px-1.5 py-0.5 text-[9px] font-medium text-blue-700 dark:text-blue-300">
                          Editado
                        </span>
                      )}
                    </td>
                    {VEHICLE_PRICING_TYPES.map((tp) => {
                      const p = extractVehiclePrices(row, tp);
                      const isVanUnconfigured = tp === 'Van' && p.valorRepasse === 0;
                      const isNegative = p.lucro < 0;
                      return (
                        <td key={tp} className="px-4 py-3 whitespace-nowrap">
                          <div className="space-y-0.5 font-mono text-[11px] tabular-nums">
                            <div className="flex items-center justify-between gap-3">
                              <span className="text-slate-500 dark:text-slate-400">Cli:</span>
                              <span className="font-medium text-slate-900 dark:text-white">
                                {formatBrl(p.valorCliente)}
                              </span>
                            </div>
                            <div className="flex items-center justify-between gap-3">
                              <span className="text-slate-500 dark:text-slate-400">Rep:</span>
                              <span className="text-blue-700 dark:text-blue-400">
                                {isVanUnconfigured ? 'Definir' : formatBrl(p.valorRepasse)}
                              </span>
                            </div>
                            <div className="flex items-center justify-between gap-3 border-t border-slate-200/70 dark:border-white/[0.06] pt-0.5">
                              <span className="text-slate-500 dark:text-slate-400">Lucro:</span>
                              <span
                                className={`font-bold ${
                                  isVanUnconfigured
                                    ? 'text-slate-400 dark:text-slate-500'
                                    : isNegative
                                      ? 'text-red-600 dark:text-red-400'
                                      : 'text-emerald-700 dark:text-emerald-400'
                                }`}
                              >
                                {isVanUnconfigured
                                  ? '—'
                                  : `${p.lucro > 0 ? '+' : ''}${formatBrl(p.lucro)}`}
                              </span>
                            </div>
                          </div>
                        </td>
                      );
                    })}
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openTariffEditor(row)}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#0B0F17] px-2.5 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06]"
                        >
                          <Pencil className="h-3 w-3" />
                          Editar
                        </button>
                        {row.customId && (
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                await deleteTarifaTabela(row.customId!);
                                onToast('success', `Faixa ${row.label} restaurada para o padrão.`);
                              } catch (err) {
                                onToast(
                                  'error',
                                  err instanceof Error ? err.message : 'Erro ao restaurar faixa.'
                                );
                              }
                            }}
                            title="Restaurar valores originais da tabela"
                            className="inline-flex items-center gap-1 rounded-md border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#0B0F17] p-1.5 text-slate-500 hover:text-red-600 dark:hover:text-red-400"
                          >
                            <RotateCcw className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </ScrollableTableCard>
        </div>
      )}

      {/* Modal de Registro / Edição de Dias Trabalhados */}
      {workdayModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs">
          <div className="flex max-h-[92vh] w-full max-w-2xl flex-col rounded-xl border border-slate-200/90 dark:border-white/[0.09] bg-white dark:bg-[#0F1520] shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200/80 dark:border-white/[0.07] px-6 py-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                  {editingDia
                    ? 'Editar Dia Trabalhado'
                    : `Registrar Dias Trabalhados — ${getMonthLabel(selectedMonth)}`}
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Selecione o motorista, tipo de veículo e KM final para calcular repasse e lucro automaticamente.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setWorkdayModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-white/[0.06] hover:text-slate-700 dark:hover:text-white"
                aria-label="Fechar janela"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveWorkday} className="flex-1 space-y-4 overflow-y-auto p-6">
              {diaFormError && (
                <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/50 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-300">
                  {diaFormError}
                </div>
              )}

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label className={modalLabelCls}>Motorista *</label>
                  {motoristas.length === 0 ? (
                    <div className="rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#0B0F17] px-3.5 py-2.5 text-xs text-slate-600 dark:text-slate-400">
                      Nenhum motorista cadastrado ainda. Cadastre um motorista na aba Motoristas para lançar os dias trabalhados.
                    </div>
                  ) : (
                    <select
                      value={formMotId}
                      onChange={(e) => applyDriverDefaults(e.target.value)}
                      className={modalInputCls}
                      required
                    >
                      <option value="">Selecionar motorista...</option>
                      {motoristas.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.nomeCompleto} {m.placa ? `(${m.placa})` : ''}
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                {editingDia ? (
                  <div>
                    <label className={modalLabelCls}>Data *</label>
                    <input
                      type="date"
                      value={formSingleDate}
                      onChange={(e) => setFormSingleDate(e.target.value)}
                      className={`${modalInputCls} font-mono`}
                      required
                    />
                  </div>
                ) : (
                  <div className="sm:col-span-2 rounded-xl border border-slate-200/90 dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#0B0F17] p-4">
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-800 dark:text-white">
                        Selecione os dias ({formDates.length} selecionado{formDates.length === 1 ? '' : 's'})
                      </span>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => selectWeekdayRange(false)}
                          className="rounded-md border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#0F1520] px-2.5 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06]"
                        >
                          Seg a Sex
                        </button>
                        <button
                          type="button"
                          onClick={() => selectWeekdayRange(true)}
                          className="rounded-md border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#0F1520] px-2.5 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06]"
                        >
                          Seg a Sáb
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const today = getTodayIso();
                            const todayMonth = today.slice(0, 7);
                            if (selectedMonth !== todayMonth) {
                              setSelectedMonth(todayMonth);
                            }
                            setFormDates([today]);
                          }}
                          className="rounded-md border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#0F1520] px-2.5 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06]"
                        >
                          Hoje
                        </button>
                        <button
                          type="button"
                          onClick={() => setFormDates([])}
                          className="rounded-md border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#0F1520] px-2.5 py-1 text-[11px] font-medium text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                        >
                          Limpar
                        </button>
                      </div>
                    </div>

                    <div className="mb-1.5 grid grid-cols-7 gap-1 text-center text-[10px] font-semibold text-slate-400 dark:text-slate-500">
                      <span>Dom</span>
                      <span>Seg</span>
                      <span>Ter</span>
                      <span>Qua</span>
                      <span>Qui</span>
                      <span>Sex</span>
                      <span>Sáb</span>
                    </div>
                    <div className="grid grid-cols-7 gap-1.5">
                      {modalCalendarData.blanks.map((b) => (
                        <div key={`blank-${b}`} />
                      ))}
                      {dayColumns.map((col) => {
                        const selected = formDates.includes(col.dateStr);
                        const hasExisting =
                          formMotId &&
                          (diaMatrixIndex.get(`${formMotId}|${col.dateStr}`)?.length || 0) > 0;
                        return (
                          <button
                            key={col.dateStr}
                            type="button"
                            onClick={() => toggleDateSelection(col.dateStr)}
                            className={`relative flex h-9 flex-col items-center justify-center rounded-lg border font-mono text-xs font-medium transition-colors ${
                              selected
                                ? 'border-blue-600 bg-blue-600 text-white shadow-xs'
                                : col.isWeekend
                                  ? 'border-slate-200/80 dark:border-white/[0.06] bg-slate-100/70 dark:bg-white/[0.02] text-slate-500 dark:text-slate-400 hover:border-blue-400'
                                  : 'border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0F1520] text-slate-700 dark:text-slate-200 hover:border-blue-400'
                            }`}
                          >
                            <span>{col.day}</span>
                            {hasExisting && (
                              <span
                                className={`h-1 w-1 rounded-full ${
                                  selected ? 'bg-white' : 'bg-emerald-500'
                                }`}
                              />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Cálculo Automático por Tabela KM e Tipo de Veículo */}
                <div className="sm:col-span-2 rounded-xl border border-slate-200/90 dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#0B0F17] p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-800 dark:text-white">
                      Cálculo Automático (Tabela KM &amp; Tipo de Veículo)
                    </span>
                    {workdayLivePricing.matched && (
                      <span className="font-mono text-[11px] font-medium text-blue-700 dark:text-blue-400">
                        Faixa: {workdayLivePricing.faixaLabel}
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <div>
                      <label className={modalLabelCls}>Tabela / Operação</label>
                      <select
                        value={formTabela}
                        onChange={(e) => {
                          const nextTabela = e.target.value as TabelaOperacao;
                          setFormTabela(nextTabela);
                          applyWorkdayAutoPricing(nextTabela, formKm, formTipoVeiculo);
                        }}
                        className={modalInputCls}
                      >
                        {(Object.keys(TABELA_OPERACAO_LABELS) as TabelaOperacao[]).map((tb) => (
                          <option key={tb} value={tb}>
                            {TABELA_OPERACAO_LABELS[tb]}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className={modalLabelCls}>Tipo de Veículo</label>
                      <select
                        value={formTipoVeiculo}
                        onChange={(e) => {
                          const nextTipo = e.target.value as TipoVeiculo;
                          setFormTipoVeiculo(nextTipo);
                          applyWorkdayAutoPricing(formTabela, formKm, nextTipo);
                        }}
                        className={modalInputCls}
                      >
                        <option value="">Selecionar...</option>
                        {VEHICLE_PRICING_TYPES.map((tp) => (
                          <option key={tp} value={tp}>
                            {tp}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className={modalLabelCls}>KM Final da Rota</label>
                      <input
                        type="number"
                        step="1"
                        min="0"
                        value={formKm}
                        onChange={(e) => {
                          const nextKm = e.target.value;
                          setFormKm(nextKm);
                          applyWorkdayAutoPricing(formTabela, nextKm, formTipoVeiculo);
                        }}
                        placeholder="Ex.: 45"
                        className={`${modalInputCls} font-mono`}
                      />
                    </div>
                  </div>

                  {(() => {
                    const vCli = Number(formValorCliente.replace(',', '.')) || 0;
                    const vRep = Number(formValorDiaria.replace(',', '.')) || 0;
                    if (!workdayLivePricing.matched && vCli === 0 && vRep === 0) return null;
                    const lucroDia = Math.round((vCli - vRep) * 100) / 100;
                    const margemDia = vCli > 0 ? Math.round((lucroDia / vCli) * 1000) / 10 : 0;
                    const diasCount = editingDia ? 1 : Math.max(1, formDates.length);
                    return (
                      <div
                        className={`rounded-lg border px-3.5 py-2.5 text-xs ${
                          lucroDia < 0
                            ? 'border-red-500/35 bg-red-500/10 text-red-800 dark:text-red-300'
                            : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-900 dark:text-emerald-200'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span>
                            Cliente: <strong>{formatBrl(vCli)}</strong> · Repasse:{' '}
                            <strong>{formatBrl(vRep)}</strong>
                          </span>
                          <span className="font-mono font-bold">
                            Lucro/dia: {lucroDia > 0 ? '+' : ''}
                            {formatBrl(lucroDia)} ({margemDia}%)
                            {diasCount > 1 && ` · Total (${diasCount}d): ${formatBrl(lucroDia * diasCount)}`}
                          </span>
                        </div>
                        {workdayLivePricing.vanWithoutRepasse && (
                          <p className="mt-1 text-[11px] opacity-90">
                            Repasse padrão de Van está zerado — digite o repasse desejado abaixo ou configure na aba Tabela de Preços.
                          </p>
                        )}
                      </div>
                    );
                  })()}
                </div>

                <div>
                  <label className={modalLabelCls}>Valor Pago pelo Cliente (R$)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={formValorCliente}
                    onChange={(e) => setFormValorCliente(e.target.value)}
                    placeholder="0,00"
                    className={`${modalInputCls} font-mono`}
                  />
                </div>

                <div>
                  <label className={modalLabelCls}>Repasse Motorista / Diária (R$)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={formValorDiaria}
                    onChange={(e) => setFormValorDiaria(e.target.value)}
                    placeholder="0,00"
                    className={`${modalInputCls} font-mono`}
                  />
                </div>

                <div>
                  <label className={modalLabelCls}>Rota / Operação</label>
                  <input
                    type="text"
                    value={formRota}
                    onChange={(e) => setFormRota(e.target.value)}
                    placeholder="Ex.: DHL Cajamar · Rota Grande SP"
                    className={modalInputCls}
                  />
                </div>

                <div>
                  <label className={modalLabelCls}>Placa</label>
                  <input
                    type="text"
                    list="workday-placas"
                    value={formPlaca}
                    onChange={(e) => setFormPlaca(e.target.value.toUpperCase())}
                    placeholder="ABC1D23"
                    className={`${modalInputCls} font-mono uppercase`}
                  />
                  <datalist id="workday-placas">
                    {veiculos.map((v) => (
                      <option key={v.id} value={v.placa}>
                        {v.modelo ? `${v.placa} · ${v.modelo}` : v.placa}
                      </option>
                    ))}
                  </datalist>
                </div>

                <div>
                  <label className={modalLabelCls}>Turno</label>
                  <select
                    value={formTurno}
                    onChange={(e) => setFormTurno(e.target.value as TurnoTrabalho)}
                    className={modalInputCls}
                  >
                    {(Object.keys(TURNO_TRABALHO_LABELS) as TurnoTrabalho[]).map((t) => (
                      <option key={t} value={t}>
                        {TURNO_TRABALHO_LABELS[t]}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className={modalLabelCls}>Status</label>
                  <select
                    value={formStatus}
                    onChange={(e) => setFormStatus(e.target.value as StatusDiaTrabalhado)}
                    className={modalInputCls}
                  >
                    {(Object.keys(STATUS_DIA_LABELS) as StatusDiaTrabalhado[]).map((st) => (
                      <option key={st} value={st}>
                        {STATUS_DIA_LABELS[st]}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className={modalLabelCls}>Proprietário (Opcional)</label>
                  <select
                    value={formPropId}
                    onChange={(e) => setFormPropId(e.target.value)}
                    className={modalInputCls}
                  >
                    <option value="">Sem vínculo</option>
                    {proprietarios.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.nomeCompleto}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className={modalLabelCls}>Observações</label>
                  <input
                    type="text"
                    value={formObs}
                    onChange={(e) => setFormObs(e.target.value)}
                    placeholder="Anotações da diária ou rota (opcional)"
                    className={modalInputCls}
                  />
                </div>

                {!editingDia && formStatus === 'trabalhado' && (
                  <div className="sm:col-span-2">
                    <label className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/80 dark:bg-[#0B0F17] px-3.5 py-2.5 text-xs text-slate-700 dark:text-slate-200">
                      <input
                        type="checkbox"
                        checked={formAutoLaunchFinanceiro}
                        onChange={(e) => setFormAutoLaunchFinanceiro(e.target.checked)}
                        className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                      />
                      <span>
                        Lançar repasse automático no <strong>Financeiro</strong> agora (
                        {formatBrl((Number(formValorDiaria.replace(',', '.')) || 0) * (formDates.length || 0))}
                        )
                      </span>
                    </label>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200/80 dark:border-white/[0.07] pt-4">
                <div>
                  {editingDia && (
                    <button
                      type="button"
                      disabled={savingDia}
                      onClick={async () => {
                        setSavingDia(true);
                        setDiaFormError('');
                        try {
                          await deleteDiaTrabalhado(editingDia.id);
                          onToast('success', 'Registro de dia trabalhado removido.');
                          setWorkdayModalOpen(false);
                        } catch (err) {
                          setDiaFormError(
                            err instanceof Error
                              ? err.message
                              : 'Erro ao excluir registro de dia trabalhado.'
                          );
                        } finally {
                          setSavingDia(false);
                        }
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 px-3.5 py-2 text-xs font-medium text-red-700 dark:text-red-300 hover:bg-red-100 dark:hover:bg-red-950/70 whitespace-nowrap"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Excluir Dia
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setWorkdayModalOpen(false)}
                    className="rounded-lg border border-slate-300 dark:border-white/[0.1] bg-white dark:bg-white/[0.04] px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.08] whitespace-nowrap"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={savingDia || motoristas.length === 0}
                    className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white shadow-xs hover:bg-blue-500 disabled:opacity-50 whitespace-nowrap"
                  >
                    {savingDia
                      ? 'Salvando...'
                      : editingDia
                        ? 'Salvar Alterações'
                        : `Registrar ${formDates.length || 0} Dia(s)`}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal de Fechamento Automático para o Financeiro */}
      {closingModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs">
          <div className="flex max-h-[92vh] w-full max-w-lg flex-col rounded-xl border border-slate-200/90 dark:border-white/[0.09] bg-white dark:bg-[#0F1520] shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200/80 dark:border-white/[0.07] px-6 py-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                  Fechamento de Diárias para o Financeiro
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Apura faturamento cliente, repasse e lucro em {getMonthLabel(selectedMonth)}.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setClosingModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-white/[0.06] hover:text-slate-700 dark:hover:text-white"
                aria-label="Fechar fechamento"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleConfirmClosing} className="flex-1 space-y-4 overflow-y-auto p-6">
              {closingError && (
                <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/50 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-300">
                  {closingError}
                </div>
              )}

              <div>
                <label className={modalLabelCls}>Motorista *</label>
                <select
                  value={closeMotId}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setCloseMotId(nextId);
                    syncClosingTotal(nextId, closePeriod);
                  }}
                  className={modalInputCls}
                  required
                >
                  <option value="">Selecionar motorista...</option>
                  {motoristas.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.nomeCompleto} {m.placa ? `(${m.placa})` : ''}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className={modalLabelCls}>Período de Apuração</label>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { id: 'mes', label: 'Mês Completo' },
                      { id: 'quinzena1', label: '1ª Quinzena (01–15)' },
                      { id: 'quinzena2', label: '2ª Quinzena (16–31)' },
                    ] as const
                  ).map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        setClosePeriod(p.id);
                        syncClosingTotal(closeMotId, p.id);
                      }}
                      className={`rounded-lg border px-2 py-2 text-[11px] font-medium transition-colors ${
                        closePeriod === p.id
                          ? 'border-blue-600 bg-blue-600/15 text-blue-700 dark:text-blue-300'
                          : 'border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#0B0F17] text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>

              {(() => {
                const items = closeMotId ? getPeriodDiasForDriver(closeMotId, closePeriod) : [];
                const worked = items.filter((d) => d.status === 'trabalhado').length;
                const extras = items.filter(
                  (d) => d.status === 'trabalhado' && d.turno === 'extra'
                ).length;
                const calcTotal = items.reduce((acc, d) => acc + (d.valorDiaria || 0), 0);
                const calcCliente = items.reduce((acc, d) => acc + (d.valorCliente || 0), 0);
                const calcLucro = items.reduce((acc, d) => acc + getDiaLucro(d), 0);
                return (
                  <div className="space-y-2 rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-4 py-3 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-medium text-emerald-800 dark:text-emerald-300">
                        {worked} dia(s) trabalhado(s) · {extras} extra(s) · {items.length} registro(s)
                      </span>
                      <span className="font-mono font-bold text-emerald-800 dark:text-emerald-200">
                        Repasse: {formatBrl(calcTotal)}
                      </span>
                    </div>
                    {calcCliente > 0 && (
                      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-emerald-500/20 pt-1.5 font-mono text-[11px]">
                        <span className="text-slate-700 dark:text-slate-300">
                          Cliente: {formatBrl(calcCliente)}
                        </span>
                        <span
                          className={`font-bold ${
                            calcLucro < 0
                              ? 'text-red-700 dark:text-red-300'
                              : 'text-emerald-800 dark:text-emerald-200'
                          }`}
                        >
                          Lucro El Nathan: {formatBrl(calcLucro)}
                        </span>
                      </div>
                    )}
                  </div>
                );
              })()}

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className={modalLabelCls}>Valor do Repasse (R$) *</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={closeValorOverride}
                    onChange={(e) => setCloseValorOverride(e.target.value)}
                    className={`${modalInputCls} font-mono`}
                    required
                  />
                </div>
                <div>
                  <label className={modalLabelCls}>Categoria Financeira</label>
                  <select
                    value={closeCategoria}
                    onChange={(e) => setCloseCategoria(e.target.value)}
                    className={modalInputCls}
                  >
                    {closingCategories.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={modalLabelCls}>Vencimento / Pagamento</label>
                  <input
                    type="date"
                    value={closeDueDate}
                    onChange={(e) => setCloseDueDate(e.target.value)}
                    className={`${modalInputCls} font-mono`}
                  />
                </div>
                <div>
                  <label className={modalLabelCls}>Status no Financeiro</label>
                  <select
                    value={closeStatus}
                    onChange={(e) => setCloseStatus(e.target.value as StatusFinanceiro)}
                    className={modalInputCls}
                  >
                    <option value="pendente">Em Aberto</option>
                    <option value="pago">Pago</option>
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <label className={modalLabelCls}>Observações (Opcional)</label>
                  <input
                    type="text"
                    value={closeObs}
                    onChange={(e) => setCloseObs(e.target.value)}
                    placeholder="Ex.: Fechamento referente à rota DHL"
                    className={modalInputCls}
                  />
                </div>
                {closeMotId &&
                  getPeriodDiasForDriver(closeMotId, closePeriod).some(
                    (d) => (d.valorCliente || 0) > 0
                  ) && (
                    <div className="sm:col-span-2">
                      <label className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/80 dark:bg-[#0B0F17] px-3.5 py-2.5 text-xs text-slate-700 dark:text-slate-200">
                        <input
                          type="checkbox"
                          checked={closeAlsoLaunchReceita}
                          onChange={(e) => setCloseAlsoLaunchReceita(e.target.checked)}
                          className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                        />
                        <span>
                          Lançar também a <strong>Receita do Cliente</strong> no módulo Financeiro
                        </span>
                      </label>
                    </div>
                  )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/80 dark:border-white/[0.07] pt-4">
                <button
                  type="button"
                  disabled={!closeMotId}
                  onClick={() => {
                    const mot = motMap.get(closeMotId);
                    if (mot) handleDownloadMonthlyPdf(mot, closePeriod);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-white/[0.1] bg-white dark:bg-[#0B0F17] px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06] disabled:opacity-45 whitespace-nowrap"
                >
                  <FileDown className="h-3.5 w-3.5" />
                  Comprovante PDF
                </button>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setClosingModalOpen(false)}
                    className="rounded-lg border border-slate-300 dark:border-white/[0.1] bg-white dark:bg-white/[0.04] px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.08] whitespace-nowrap"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={closingBusy || !closeMotId}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-medium text-white shadow-xs hover:bg-emerald-500 disabled:opacity-50 whitespace-nowrap"
                  >
                    <Receipt className="h-3.5 w-3.5" />
                    {closingBusy ? 'Lançando...' : 'Lançar no Financeiro'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal de Edição de Faixa de Preços (Cliente / Repasse) */}
      {editingTariffRow && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs">
          <div className="flex max-h-[92vh] w-full max-w-2xl flex-col rounded-xl border border-slate-200/90 dark:border-white/[0.09] bg-white dark:bg-[#0F1520] shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200/80 dark:border-white/[0.07] px-6 py-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                  Editar Valores — {editingTariffRow.label}
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  {TABELA_OPERACAO_LABELS[editingTariffRow.tabelaOperacao]} · Ajuste o valor pago pelo cliente e o repasse do motorista.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingTariffRow(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-white/[0.06] hover:text-slate-700 dark:hover:text-white"
                aria-label="Fechar edição de tarifa"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveTariffRow} className="flex-1 space-y-4 overflow-y-auto p-6">
              {tariffError && (
                <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/50 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-300">
                  {tariffError}
                </div>
              )}

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                {(
                  [
                    { label: 'Van', cliKey: 'vanCliente', repKey: 'vanRepasse' },
                    { label: 'HR', cliKey: 'hrCliente', repKey: 'hrRepasse' },
                    { label: 'VUC', cliKey: 'vucCliente', repKey: 'vucRepasse' },
                    { label: 'Médio', cliKey: 'medioCliente', repKey: 'medioRepasse' },
                  ] as const
                ).map((item) => {
                  const cliVal = Number(tariffDraft[item.cliKey].replace(',', '.')) || 0;
                  const repVal = Number(tariffDraft[item.repKey].replace(',', '.')) || 0;
                  const diff = Math.round((cliVal - repVal) * 100) / 100;
                  return (
                    <div
                      key={item.label}
                      className="rounded-xl border border-slate-200/90 dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#0B0F17] p-4 space-y-3"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-slate-900 dark:text-white">
                          {item.label}
                        </span>
                        <span
                          className={`font-mono text-xs font-bold ${
                            diff < 0
                              ? 'text-red-600 dark:text-red-400'
                              : 'text-emerald-700 dark:text-emerald-400'
                          }`}
                        >
                          Lucro: {diff > 0 ? '+' : ''}
                          {formatBrl(diff)}
                        </span>
                      </div>
                      <div>
                        <label className={modalLabelCls}>Cliente Paga (R$)</label>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={tariffDraft[item.cliKey]}
                          onChange={(e) =>
                            setTariffDraft((prev) => ({
                              ...prev,
                              [item.cliKey]: e.target.value,
                            }))
                          }
                          className={`${modalInputCls} font-mono`}
                        />
                      </div>
                      <div>
                        <label className={modalLabelCls}>Repasse Motorista (R$)</label>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={tariffDraft[item.repKey]}
                          onChange={(e) =>
                            setTariffDraft((prev) => ({
                              ...prev,
                              [item.repKey]: e.target.value,
                            }))
                          }
                          className={`${modalInputCls} font-mono`}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="flex items-center justify-end gap-2.5 border-t border-slate-200/80 dark:border-white/[0.07] pt-4">
                <button
                  type="button"
                  onClick={() => setEditingTariffRow(null)}
                  className="rounded-lg border border-slate-300 dark:border-white/[0.1] bg-white dark:bg-white/[0.04] px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.08]"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingTariff}
                  className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white shadow-xs hover:bg-blue-500 disabled:opacity-50"
                >
                  {savingTariff ? 'Salvando...' : 'Salvar Faixa'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

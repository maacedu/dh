import { useMemo, useState, type FormEvent } from 'react';
import {
  ArrowDownCircle,
  ArrowUpCircle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Eye,
  EyeOff,
  FileDown,
  Fuel,
  KeyRound,
  LogOut,
  Moon,
  Pencil,
  Plus,
  Route,
  ShieldCheck,
  Sun,
  Trash2,
  Wallet,
  Wrench,
  X,
} from 'lucide-react';
import type {
  MotoristaAcesso,
  MotoristaExtrato,
  MotoristaFinanca,
  StatusDiaTrabalhado,
  StatusFrete,
  TipoFinancaMotorista,
} from '../types/fleet';
import {
  exportDriverExtratoPdf,
  formatBrl,
  formatDatePtBr,
  getTodayIso,
  STATUS_DIA_LABELS,
  STATUS_FRETE_LABELS,
  TURNO_TRABALHO_LABELS,
} from '../lib/compliance';
import {
  changeDriverSelfPassword,
  createMotoristaFinanca,
  deleteMotoristaFinanca,
  updateMotoristaFinanca,
} from '../lib/driverPortalService';
import { ScrollableTableCard } from './ScrollableTableCard';

interface DriverPortalViewProps {
  mode: 'driver' | 'preview';
  access: Pick<MotoristaAcesso, 'motoristaId' | 'motoristaNome' | 'portalLogin' | 'driverUid'>;
  extratos: MotoristaExtrato[];
  financas: MotoristaFinanca[];
  theme?: 'dark' | 'light';
  onToggleTheme?: () => void;
  onLogout?: () => void;
  onClosePreview?: () => void;
  onToast?: (type: 'success' | 'error', text: string) => void;
}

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

const QUICK_CATEGORIES_DESPESA = [
  'Combustível',
  'Manutenção / Oficina',
  'Pedágio',
  'Alimentação',
  'Parcela / Seguro',
  'Lavagem',
  'Outros',
];

const QUICK_CATEGORIES_ENTRADA = ['Frete Particular', 'Bônus / Caixinha', 'Reembolso', 'Outros'];

const inputCls =
  'w-full rounded-lg border border-slate-300 dark:border-white/[0.1] bg-white dark:bg-[#0B0F17] px-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-blue-600 dark:focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20';

const labelCls = 'mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300';

function getMonthLabel(yearMonth: string): string {
  const [y, m] = yearMonth.split('-').map(Number);
  if (!y || !m || m < 1 || m > 12) return yearMonth;
  return `${MONTH_NAMES_PT[m - 1]} ${y}`;
}

function shiftYearMonth(yearMonth: string, delta: number): string {
  const [y, m] = yearMonth.split('-').map(Number);
  const d = new Date(y, (m || 1) - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function getStatusLabel(status: string): string {
  if (status in STATUS_DIA_LABELS) {
    return STATUS_DIA_LABELS[status as StatusDiaTrabalhado];
  }
  if (status in STATUS_FRETE_LABELS) {
    return STATUS_FRETE_LABELS[status as StatusFrete];
  }
  return status;
}

export function DriverPortalView({
  mode,
  access,
  extratos,
  financas,
  theme = 'dark',
  onToggleTheme,
  onLogout,
  onClosePreview,
  onToast,
}: DriverPortalViewProps) {
  const [activeTab, setActiveTab] = useState<'resumo' | 'repasses' | 'financas'>(
    mode === 'preview' ? 'repasses' : 'resumo'
  );
  const [selectedMonth, setSelectedMonth] = useState(() => getTodayIso().slice(0, 7));
  const [period, setPeriod] = useState<'mes' | 'quinzena1' | 'quinzena2'>('mes');

  // Personal finance modal state (driver mode only)
  const [finModalOpen, setFinModalOpen] = useState(false);
  const [editingFin, setEditingFin] = useState<MotoristaFinanca | null>(null);
  const [finTipo, setFinTipo] = useState<TipoFinancaMotorista>('despesa');
  const [finCategoria, setFinCategoria] = useState('Combustível');
  const [finDescricao, setFinDescricao] = useState('');
  const [finValor, setFinValor] = useState('');
  const [finData, setFinData] = useState(getTodayIso());
  const [finPago, setFinPago] = useState(true);
  const [finObs, setFinObs] = useState('');
  const [finSaving, setFinSaving] = useState(false);
  const [finError, setFinError] = useState('');

  // Self-service password change modal (driver mode only)
  const [pwModalOpen, setPwModalOpen] = useState(false);
  const [pwCurrent, setPwCurrent] = useState('');
  const [pwNew, setPwNew] = useState('');
  const [pwConfirm, setPwConfirm] = useState('');
  const [pwShow, setPwShow] = useState(false);
  const [pwSaving, setPwSaving] = useState(false);
  const [pwError, setPwError] = useState('');

  const periodLabel =
    period === 'mes'
      ? 'Mês Completo'
      : period === 'quinzena1'
        ? '1ª Quinzena (01–15)'
        : '2ª Quinzena (16–31)';

  const matchesPeriod = (dateStr: string) => {
    if (!dateStr.startsWith(selectedMonth)) return false;
    if (period === 'mes') return true;
    const dayNum = Number(dateStr.slice(8, 10));
    if (period === 'quinzena1') return dayNum >= 1 && dayNum <= 15;
    return dayNum >= 16;
  };

  const filteredExtratos = useMemo(
    () =>
      extratos
        .filter((e) => matchesPeriod(e.data || ''))
        .sort((a, b) => (b.data || '').localeCompare(a.data || '')),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [extratos, selectedMonth, period]
  );

  const filteredFinancas = useMemo(
    () =>
      financas
        .filter((f) => matchesPeriod(f.data || ''))
        .sort((a, b) => (b.data || '').localeCompare(a.data || '')),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [financas, selectedMonth, period]
  );

  const summary = useMemo(() => {
    let totalRepasses = 0;
    let diasTrabalhados = 0;
    let kmTotal = 0;

    for (const e of filteredExtratos) {
      if (e.status === 'cancelado') continue;
      totalRepasses += e.valorRepasse || 0;
      kmTotal += e.kmRodado || 0;
      if (e.origemTipo === 'diaria' && e.status === 'trabalhado') {
        diasTrabalhados += 1;
      } else if (e.origemTipo === 'frete') {
        diasTrabalhados += 1;
      }
    }

    let totalDespesas = 0;
    let totalDespesasPendentes = 0;
    let totalExtras = 0;
    const byCategory = new Map<string, number>();

    for (const f of filteredFinancas) {
      if (f.tipo === 'despesa') {
        totalDespesas += f.valor || 0;
        if (!f.pago) totalDespesasPendentes += f.valor || 0;
        byCategory.set(f.categoria, (byCategory.get(f.categoria) || 0) + (f.valor || 0));
      } else {
        totalExtras += f.valor || 0;
      }
    }

    const totalEntradas = Math.round((totalRepasses + totalExtras) * 100) / 100;
    const saldoLiquido = Math.round((totalEntradas - totalDespesas) * 100) / 100;
    const categoriesSorted = Array.from(byCategory.entries())
      .map(([name, value]) => ({ name, value: Math.round(value * 100) / 100 }))
      .sort((a, b) => b.value - a.value);

    return {
      totalRepasses: Math.round(totalRepasses * 100) / 100,
      diasTrabalhados,
      kmTotal: Math.round(kmTotal * 10) / 10,
      totalDespesas: Math.round(totalDespesas * 100) / 100,
      totalDespesasPendentes: Math.round(totalDespesasPendentes * 100) / 100,
      totalExtras: Math.round(totalExtras * 100) / 100,
      totalEntradas,
      saldoLiquido,
      categoriesSorted,
    };
  }, [filteredExtratos, filteredFinancas]);

  function openNewFinModal(defaultTipo: TipoFinancaMotorista = 'despesa', defaultCat?: string) {
    setEditingFin(null);
    setFinError('');
    setFinTipo(defaultTipo);
    setFinCategoria(
      defaultCat || (defaultTipo === 'despesa' ? 'Combustível' : 'Frete Particular')
    );
    setFinDescricao('');
    setFinValor('');
    setFinData(getTodayIso());
    setFinPago(true);
    setFinObs('');
    setFinModalOpen(true);
  }

  function openEditFinModal(item: MotoristaFinanca) {
    setEditingFin(item);
    setFinError('');
    setFinTipo(item.tipo);
    setFinCategoria(item.categoria);
    setFinDescricao(item.descricao);
    setFinValor(String(item.valor));
    setFinData(item.data);
    setFinPago(item.pago);
    setFinObs(item.observacoes || '');
    setFinModalOpen(true);
  }

  async function handleSaveFinanca(e: FormEvent) {
    e.preventDefault();
    if (mode !== 'driver') return;
    setFinError('');
    const numVal = Number(finValor.replace(',', '.'));
    if (!Number.isFinite(numVal) || numVal <= 0) {
      setFinError('Informe um valor maior que zero.');
      return;
    }
    const finalDesc = finDescricao.trim() || finCategoria;

    setFinSaving(true);
    try {
      if (editingFin) {
        await updateMotoristaFinanca(editingFin.id, {
          descricao: finalDesc,
          tipo: finTipo,
          categoria: finCategoria,
          valor: numVal,
          data: finData,
          pago: finPago,
          observacoes: finObs,
        });
        onToast?.('success', 'Lançamento atualizado.');
      } else {
        await createMotoristaFinanca(access.driverUid, access.motoristaId, {
          descricao: finalDesc,
          tipo: finTipo,
          categoria: finCategoria,
          valor: numVal,
          data: finData,
          pago: finPago,
          observacoes: finObs,
        });
        onToast?.(
          'success',
          finTipo === 'despesa' ? 'Gasto registrado no seu controle.' : 'Entrada extra registrada.'
        );
      }
      setFinModalOpen(false);
    } catch (err) {
      setFinError(err instanceof Error ? err.message : 'Erro ao salvar lançamento.');
    } finally {
      setFinSaving(false);
    }
  }

  async function handleDownloadPdf() {
    try {
      await exportDriverExtratoPdf({
        motoristaNome: access.motoristaNome,
        monthLabel: getMonthLabel(selectedMonth),
        yearMonth: selectedMonth,
        periodLabel,
        extratos: filteredExtratos,
        despesasTotal: mode === 'driver' ? summary.totalDespesas : 0,
        extrasTotal: mode === 'driver' ? summary.totalExtras : 0,
      });
      onToast?.('success', 'Extrato PDF gerado com sucesso.');
    } catch (err) {
      onToast?.('error', err instanceof Error ? err.message : 'Erro ao gerar extrato PDF.');
    }
  }

  function openPasswordModal() {
    setPwCurrent('');
    setPwNew('');
    setPwConfirm('');
    setPwShow(false);
    setPwError('');
    setPwModalOpen(true);
  }

  async function handleSaveOwnPassword(e: FormEvent) {
    e.preventDefault();
    if (mode !== 'driver') return;
    setPwError('');
    if (pwNew.trim().length < 6) {
      setPwError('A nova senha deve ter no mínimo 6 caracteres.');
      return;
    }
    if (pwNew.trim() !== pwConfirm.trim()) {
      setPwError('A confirmação da nova senha não confere.');
      return;
    }

    setPwSaving(true);
    try {
      await changeDriverSelfPassword(pwCurrent, pwNew);
      setPwModalOpen(false);
      onToast?.('success', 'Sua senha de acesso foi alterada com sucesso.');
    } catch (err) {
      setPwError(err instanceof Error ? err.message : 'Erro ao alterar senha.');
    } finally {
      setPwSaving(false);
    }
  }

  const content = (
    <div className="space-y-5">
      {/* Top Banner / Period Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#0F1520] px-4 py-3.5">
        <div>
          <div className="flex items-center gap-2">
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-blue-600/15 text-blue-600 dark:text-blue-400">
              <ShieldCheck className="h-4 w-4" />
            </span>
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                {access.motoristaNome}
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Login: <span className="font-mono">{access.portalLogin}</span> ·{' '}
                {mode === 'preview'
                  ? 'Pré-visualização do extrato visível ao motorista'
                  : 'Portal Exclusivo do Motorista'}
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center rounded-lg border border-slate-300/90 dark:border-white/[0.1] bg-slate-50 dark:bg-[#0B0F17] p-0.5">
            <button
              type="button"
              onClick={() => setSelectedMonth((p) => shiftYearMonth(p, -1))}
              className="rounded-md p-1.5 text-slate-500 dark:text-slate-400 hover:bg-white dark:hover:bg-white/[0.06]"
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
              aria-label="Selecionar mês"
              className="bg-transparent px-2 py-1 text-xs font-semibold text-slate-800 dark:text-white focus:outline-none"
            />
            <button
              type="button"
              onClick={() => setSelectedMonth((p) => shiftYearMonth(p, 1))}
              className="rounded-md p-1.5 text-slate-500 dark:text-slate-400 hover:bg-white dark:hover:bg-white/[0.06]"
              aria-label="Próximo mês"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="inline-flex items-center rounded-lg border border-slate-200/90 dark:border-white/[0.08] bg-slate-100/80 dark:bg-white/[0.03] p-0.5 text-[11px]">
            {(
              [
                { id: 'mes', label: 'Mês' },
                { id: 'quinzena1', label: '1ª Quinz.' },
                { id: 'quinzena2', label: '2ª Quinz.' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setPeriod(opt.id)}
                className={`rounded-md px-2.5 py-1 font-medium transition-colors whitespace-nowrap ${
                  period === opt.id
                    ? 'bg-white dark:bg-[#182234] text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleDownloadPdf}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300/90 dark:border-white/[0.1] bg-white dark:bg-[#0B0F17] px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06] whitespace-nowrap"
          >
            <FileDown className="h-3.5 w-3.5" />
            PDF Extrato
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div
        className={`grid grid-cols-1 gap-4 ${
          mode === 'driver' ? 'sm:grid-cols-3' : 'sm:grid-cols-2'
        }`}
      >
        <div className="rounded-xl border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#0F1520] p-5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Meus Repasses ({period === 'mes' ? getMonthLabel(selectedMonth) : periodLabel})
            </p>
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-500/10 text-blue-600 dark:text-blue-400">
              <ArrowUpCircle className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-2 font-mono text-2xl font-bold text-slate-900 dark:text-white tabular-nums">
            {formatBrl(summary.totalRepasses)}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {summary.diasTrabalhados} dia(s)/rota(s) · {summary.kmTotal} km registrados
          </p>
        </div>

        {mode === 'driver' ? (
          <>
            <div className="rounded-xl border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#0F1520] p-5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  Meus Gastos Pessoais
                </p>
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-red-500/10 text-red-600 dark:text-red-400">
                  <ArrowDownCircle className="h-4 w-4" />
                </span>
              </div>
              <p className="mt-2 font-mono text-2xl font-bold text-red-600 dark:text-red-400 tabular-nums">
                {formatBrl(summary.totalDespesas)}
              </p>
              <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {summary.totalDespesasPendentes > 0
                  ? `${formatBrl(summary.totalDespesasPendentes)} em aberto`
                  : 'Combustível, oficina, pedágio e outros'}
              </p>
            </div>

            <div
              className={`rounded-xl border p-5 ${
                summary.saldoLiquido < 0
                  ? 'border-red-500/35 bg-red-50/70 dark:bg-red-950/25'
                  : 'border-emerald-500/35 bg-emerald-50/70 dark:bg-emerald-950/25'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <p
                  className={`text-xs font-semibold ${
                    summary.saldoLiquido < 0
                      ? 'text-red-800 dark:text-red-300'
                      : 'text-emerald-800 dark:text-emerald-300'
                  }`}
                >
                  Saldo Líquido no Bolso
                </p>
                <span
                  className={`flex h-8 w-8 items-center justify-center rounded-lg ${
                    summary.saldoLiquido < 0
                      ? 'bg-red-500/15 text-red-700 dark:text-red-300'
                      : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                  }`}
                >
                  <Wallet className="h-4 w-4" />
                </span>
              </div>
              <p
                className={`mt-2 font-mono text-2xl font-bold tabular-nums ${
                  summary.saldoLiquido < 0
                    ? 'text-red-700 dark:text-red-300'
                    : 'text-emerald-700 dark:text-emerald-300'
                }`}
              >
                {formatBrl(summary.saldoLiquido)}
              </p>
              <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-300 tabular-nums">
                {summary.totalExtras > 0
                  ? `Inclui ${formatBrl(summary.totalExtras)} em extras`
                  : 'Repasses menos seus gastos lançados'}
              </p>
            </div>
          </>
        ) : (
          <div className="rounded-xl border border-emerald-500/30 bg-emerald-50/60 dark:bg-emerald-950/20 p-5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                Privacidade Garantida
              </p>
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                <ShieldCheck className="h-4 w-4" />
              </span>
            </div>
            <p className="mt-2 text-sm font-semibold text-emerald-900 dark:text-emerald-200">
              Somente valor de repasse visível
            </p>
            <p className="mt-1 text-xs text-emerald-800/80 dark:text-emerald-300/80">
              Valores cobrados do cliente, lucro da El Nathan e tabelas de preço nunca ficam acessíveis para este usuário.
            </p>
          </div>
        )}
      </div>

      {/* Navigation Tabs + Quick Action */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 rounded-xl border border-slate-200/90 dark:border-white/[0.08] bg-slate-100/90 dark:bg-white/[0.03] p-1">
          {mode === 'driver' && (
            <button
              type="button"
              onClick={() => setActiveTab('resumo')}
              className={`rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                activeTab === 'resumo'
                  ? 'bg-white dark:bg-[#182234] text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Resumo &amp; Carteira
            </button>
          )}
          <button
            type="button"
            onClick={() => setActiveTab('repasses')}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              activeTab === 'repasses'
                ? 'bg-white dark:bg-[#182234] text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Meus Repasses ({filteredExtratos.length})
          </button>
          {mode === 'driver' && (
            <button
              type="button"
              onClick={() => setActiveTab('financas')}
              className={`rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                activeTab === 'financas'
                  ? 'bg-white dark:bg-[#182234] text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Minhas Finanças ({filteredFinancas.length})
            </button>
          )}
        </div>

        {mode === 'driver' && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => openNewFinModal('despesa', 'Combustível')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-white/[0.1] bg-white dark:bg-[#0F1520] px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06] whitespace-nowrap"
            >
              <Fuel className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
              Combustível
            </button>
            <button
              type="button"
              onClick={() => openNewFinModal('despesa', 'Manutenção / Oficina')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-white/[0.1] bg-white dark:bg-[#0F1520] px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06] whitespace-nowrap"
            >
              <Wrench className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" />
              Oficina
            </button>
            <button
              type="button"
              onClick={() => openNewFinModal('despesa')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white shadow-xs hover:bg-blue-500 whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              Lançar Gasto / Extra
            </button>
          </div>
        )}
      </div>

      {/* TAB 1: RESUMO & CARTEIRA (Driver Mode) */}
      {activeTab === 'resumo' && mode === 'driver' && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <div className="rounded-xl border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#0F1520] p-5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Para onde foi meu dinheiro ({periodLabel})
            </h3>
            {summary.categoriesSorted.length === 0 ? (
              <div className="mt-6 rounded-lg border border-dashed border-slate-200 dark:border-white/[0.08] p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                Você ainda não lançou nenhum gasto neste período. Use os botões acima para controlar combustível, manutenção, pedágios e parcelas.
              </div>
            ) : (
              <div className="mt-4 space-y-3">
                {summary.categoriesSorted.map((cat) => {
                  const pct =
                    summary.totalDespesas > 0
                      ? Math.round((cat.value / summary.totalDespesas) * 100)
                      : 0;
                  return (
                    <div key={cat.name} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-slate-700 dark:text-slate-200">
                          {cat.name}
                        </span>
                        <span className="font-mono font-semibold text-slate-900 dark:text-white tabular-nums">
                          {formatBrl(cat.value)} ({pct}%)
                        </span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-white/[0.06]">
                        <div
                          className="h-full rounded-full bg-blue-600 dark:bg-blue-500"
                          style={{ width: `${Math.min(100, pct)}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="rounded-xl border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#0F1520] p-5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Últimos Repasses Lançados
              </h3>
              <button
                type="button"
                onClick={() => setActiveTab('repasses')}
                className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
              >
                Ver todos
              </button>
            </div>
            {filteredExtratos.length === 0 ? (
              <div className="mt-6 rounded-lg border border-dashed border-slate-200 dark:border-white/[0.08] p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                Nenhum repasse lançado neste período até o momento.
              </div>
            ) : (
              <div className="mt-4 divide-y divide-slate-200/75 dark:divide-white/[0.06]">
                {filteredExtratos.slice(0, 6).map((item) => (
                  <div key={item.id} className="flex items-center justify-between gap-3 py-2.5">
                    <div className="min-w-0">
                      <p className="truncate text-xs font-medium text-slate-900 dark:text-white">
                        {item.rota || 'Diária / Rota'}
                      </p>
                      <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                        {formatDatePtBr(item.data)}
                        {item.kmRodado > 0 ? ` · ${item.kmRodado} km` : ''}
                        {item.placa ? ` · ${item.placa}` : ''}
                      </p>
                    </div>
                    <span className="shrink-0 font-mono text-xs font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                      {formatBrl(item.valorRepasse)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: MEUS REPASSES */}
      {activeTab === 'repasses' && (
        <ScrollableTableCard
          header={`Extrato de Repasses — ${getMonthLabel(selectedMonth)} (${periodLabel})`}
        >
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200/80 dark:border-white/[0.07] bg-slate-50/90 dark:bg-white/[0.025] text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                <th className="px-3.5 py-3">Data</th>
                <th className="px-3.5 py-3">Tipo</th>
                <th className="px-3.5 py-3">Rota / Operação</th>
                <th className="px-3.5 py-3">Placa</th>
                <th className="px-3.5 py-3">KM / Veíc.</th>
                <th className="px-3.5 py-3">Turno</th>
                <th className="px-3.5 py-3">Status</th>
                <th className="px-3.5 py-3 text-right">Meu Repasse (R$)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/75 dark:divide-white/[0.06]">
              {filteredExtratos.length === 0 ? (
                <tr>
                  <td
                    colSpan={8}
                    className="px-4 py-12 text-center text-xs text-slate-500 dark:text-slate-400"
                  >
                    Nenhum repasse registrado para este período.
                  </td>
                </tr>
              ) : (
                filteredExtratos.map((item) => (
                  <tr
                    key={item.id}
                    className="transition-colors hover:bg-slate-50/90 dark:hover:bg-white/[0.025]"
                  >
                    <td className="px-3.5 py-2.5 font-mono text-slate-800 dark:text-slate-200 whitespace-nowrap">
                      {formatDatePtBr(item.data)}
                    </td>
                    <td className="px-3.5 py-2.5 whitespace-nowrap">
                      <span className="inline-flex items-center gap-1 rounded bg-slate-100 dark:bg-white/[0.06] px-2 py-0.5 text-[10px] font-medium text-slate-700 dark:text-slate-300">
                        <Route className="h-3 w-3" />
                        {item.origemTipo === 'diaria' ? 'Diária' : 'Frete'}
                      </span>
                    </td>
                    <td className="px-3.5 py-2.5 min-w-[170px] text-slate-900 dark:text-white font-medium">
                      {item.rota || '—'}
                      {item.observacoes && (
                        <span className="block text-[10px] font-normal text-slate-400 dark:text-slate-500">
                          {item.observacoes}
                        </span>
                      )}
                    </td>
                    <td className="px-3.5 py-2.5 font-mono text-slate-700 dark:text-slate-300 whitespace-nowrap">
                      {item.placa || '—'}
                    </td>
                    <td className="px-3.5 py-2.5 font-mono text-[11px] text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      {item.kmRodado || item.tipoVeiculo
                        ? `${item.kmRodado ? `${item.kmRodado} km` : '—'}${
                            item.tipoVeiculo ? ` · ${item.tipoVeiculo}` : ''
                          }`
                        : '—'}
                    </td>
                    <td className="px-3.5 py-2.5 text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      {item.turno ? TURNO_TRABALHO_LABELS[item.turno] : '—'}
                    </td>
                    <td className="px-3.5 py-2.5 whitespace-nowrap">
                      <span
                        className={`text-[11px] font-medium ${
                          item.status === 'falta' || item.status === 'cancelado'
                            ? 'text-red-700 dark:text-red-400'
                            : item.status === 'trabalhado' ||
                                item.status === 'entregue' ||
                                item.status === 'faturado'
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {getStatusLabel(item.status)}
                      </span>
                    </td>
                    <td className="px-3.5 py-2.5 text-right font-mono font-bold text-emerald-700 dark:text-emerald-400 tabular-nums whitespace-nowrap">
                      {formatBrl(item.valorRepasse)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </ScrollableTableCard>
      )}

      {/* TAB 3: MINHAS FINANCAS (Driver Mode) */}
      {activeTab === 'financas' && mode === 'driver' && (
        <ScrollableTableCard
          header={`Controle Financeiro Pessoal — ${getMonthLabel(selectedMonth)} (${periodLabel})`}
        >
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200/80 dark:border-white/[0.07] bg-slate-50/90 dark:bg-white/[0.025] text-[11px] font-semibold text-slate-600 dark:text-slate-400">
                <th className="px-3.5 py-3">Data</th>
                <th className="px-3.5 py-3">Tipo</th>
                <th className="px-3.5 py-3">Categoria</th>
                <th className="px-3.5 py-3">Descrição</th>
                <th className="px-3.5 py-3">Situação</th>
                <th className="px-3.5 py-3 text-right">Valor (R$)</th>
                <th className="px-3.5 py-3 text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200/75 dark:divide-white/[0.06]">
              {filteredFinancas.length === 0 ? (
                <tr>
                  <td
                    colSpan={7}
                    className="px-4 py-12 text-center text-xs text-slate-500 dark:text-slate-400"
                  >
                    Nenhum gasto ou entrada extra lançado neste período. Clique em &ldquo;Lançar Gasto / Extra&rdquo; acima para começar.
                  </td>
                </tr>
              ) : (
                filteredFinancas.map((f) => (
                  <tr
                    key={f.id}
                    className="transition-colors hover:bg-slate-50/90 dark:hover:bg-white/[0.025]"
                  >
                    <td className="px-3.5 py-2.5 font-mono text-slate-800 dark:text-slate-200 whitespace-nowrap">
                      {formatDatePtBr(f.data)}
                    </td>
                    <td className="px-3.5 py-2.5 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[10px] font-semibold ${
                          f.tipo === 'despesa'
                            ? 'bg-red-500/10 text-red-700 dark:text-red-400'
                            : 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
                        }`}
                      >
                        {f.tipo === 'despesa' ? 'Gasto' : 'Entrada Extra'}
                      </span>
                    </td>
                    <td className="px-3.5 py-2.5 text-slate-700 dark:text-slate-300 whitespace-nowrap">
                      {f.categoria}
                    </td>
                    <td className="px-3.5 py-2.5 min-w-[170px] font-medium text-slate-900 dark:text-white">
                      {f.descricao}
                      {f.observacoes && (
                        <span className="block text-[10px] font-normal text-slate-400 dark:text-slate-500">
                          {f.observacoes}
                        </span>
                      )}
                    </td>
                    <td className="px-3.5 py-2.5 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await updateMotoristaFinanca(f.id, { pago: !f.pago });
                          } catch (err) {
                            onToast?.(
                              'error',
                              err instanceof Error ? err.message : 'Erro ao atualizar status.'
                            );
                          }
                        }}
                        className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium ${
                          f.pago
                            ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                            : 'border-slate-300 dark:border-white/[0.12] bg-slate-100 dark:bg-white/[0.05] text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {f.pago ? (
                          <>
                            <CheckCircle2 className="h-3 w-3" /> Pago
                          </>
                        ) : (
                          <>
                            <Clock className="h-3 w-3" /> Em aberto
                          </>
                        )}
                      </button>
                    </td>
                    <td
                      className={`px-3.5 py-2.5 text-right font-mono font-bold tabular-nums whitespace-nowrap ${
                        f.tipo === 'despesa'
                          ? 'text-red-600 dark:text-red-400'
                          : 'text-emerald-700 dark:text-emerald-400'
                      }`}
                    >
                      {f.tipo === 'despesa' ? '-' : '+'}
                      {formatBrl(f.valor)}
                    </td>
                    <td className="px-3.5 py-2.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEditFinModal(f)}
                          className="rounded-md p-1.5 text-slate-400 dark:text-slate-500 hover:bg-slate-100 dark:hover:bg-white/[0.06] hover:text-slate-700 dark:hover:text-white"
                          title="Editar lançamento"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await deleteMotoristaFinanca(f.id);
                              onToast?.('success', 'Lançamento removido.');
                            } catch (err) {
                              onToast?.(
                                'error',
                                err instanceof Error ? err.message : 'Erro ao excluir.'
                              );
                            }
                          }}
                          className="rounded-md p-1.5 text-slate-400 dark:text-slate-500 hover:bg-red-500/10 hover:text-red-600 dark:hover:text-red-400"
                          title="Excluir lançamento"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </ScrollableTableCard>
      )}

      {/* Modal: Lançar / Editar Gasto Pessoal do Motorista */}
      {finModalOpen && mode === 'driver' && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs">
          <div className="flex max-h-[92vh] w-full max-w-md flex-col rounded-xl border border-slate-200/90 dark:border-white/[0.09] bg-white dark:bg-[#0F1520] shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200/80 dark:border-white/[0.07] px-6 py-4">
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                {editingFin ? 'Editar Lançamento' : 'Novo Lançamento Financeiro'}
              </h2>
              <button
                type="button"
                onClick={() => setFinModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-white/[0.06] hover:text-slate-700 dark:hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveFinanca} className="flex-1 space-y-4 overflow-y-auto p-6">
              {finError && (
                <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/50 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-300">
                  {finError}
                </div>
              )}

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setFinTipo('despesa');
                    if (!QUICK_CATEGORIES_DESPESA.includes(finCategoria)) {
                      setFinCategoria('Combustível');
                    }
                  }}
                  className={`rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${
                    finTipo === 'despesa'
                      ? 'border-red-600 bg-red-600/15 text-red-700 dark:text-red-300'
                      : 'border-slate-200 dark:border-white/[0.1] text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Gasto / Despesa (-)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setFinTipo('entrada_extra');
                    if (!QUICK_CATEGORIES_ENTRADA.includes(finCategoria)) {
                      setFinCategoria('Frete Particular');
                    }
                  }}
                  className={`rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${
                    finTipo === 'entrada_extra'
                      ? 'border-emerald-600 bg-emerald-600/15 text-emerald-700 dark:text-emerald-300'
                      : 'border-slate-200 dark:border-white/[0.1] text-slate-600 dark:text-slate-400'
                  }`}
                >
                  Entrada Extra (+)
                </button>
              </div>

              <div>
                <label className={labelCls}>Categoria Rápida</label>
                <div className="flex flex-wrap gap-1.5">
                  {(finTipo === 'despesa'
                    ? QUICK_CATEGORIES_DESPESA
                    : QUICK_CATEGORIES_ENTRADA
                  ).map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setFinCategoria(cat)}
                      className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors ${
                        finCategoria === cat
                          ? 'border-blue-600 bg-blue-600 text-white'
                          : 'border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-[#0B0F17] text-slate-700 dark:text-slate-300 hover:border-blue-400'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className={labelCls}>Valor (R$) *</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    value={finValor}
                    onChange={(e) => setFinValor(e.target.value)}
                    placeholder="0,00"
                    className={`${inputCls} font-mono`}
                    required
                    autoFocus
                  />
                </div>
                <div>
                  <label className={labelCls}>Data *</label>
                  <input
                    type="date"
                    value={finData}
                    onChange={(e) => setFinData(e.target.value)}
                    className={`${inputCls} font-mono`}
                    required
                  />
                </div>
              </div>

              <div>
                <label className={labelCls}>Descrição</label>
                <input
                  type="text"
                  value={finDescricao}
                  onChange={(e) => setFinDescricao(e.target.value)}
                  placeholder={`Ex.: ${finCategoria} (opcional)`}
                  className={inputCls}
                />
              </div>

              <label className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#0B0F17] px-3.5 py-2.5 text-xs text-slate-700 dark:text-slate-200">
                <input
                  type="checkbox"
                  checked={finPago}
                  onChange={(e) => setFinPago(e.target.checked)}
                  className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                />
                <span>Já está pago / quitado</span>
              </label>

              <div>
                <label className={labelCls}>Observações (Opcional)</label>
                <input
                  type="text"
                  value={finObs}
                  onChange={(e) => setFinObs(e.target.value)}
                  placeholder="Posto, oficina ou anotação"
                  className={inputCls}
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 border-t border-slate-200/80 dark:border-white/[0.07] pt-4">
                <button
                  type="button"
                  onClick={() => setFinModalOpen(false)}
                  className="rounded-lg border border-slate-300 dark:border-white/[0.1] bg-white dark:bg-white/[0.04] px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.08]"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={finSaving}
                  className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white shadow-xs hover:bg-blue-500 disabled:opacity-50"
                >
                  {finSaving ? 'Salvando...' : editingFin ? 'Salvar Alterações' : 'Salvar Lançamento'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Alterar Própria Senha */}
      {pwModalOpen && mode === 'driver' && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs">
          <div className="flex max-h-[92vh] w-full max-w-md flex-col rounded-xl border border-slate-200/90 dark:border-white/[0.09] bg-white dark:bg-[#0F1520] shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200/80 dark:border-white/[0.07] px-6 py-4">
              <div className="flex items-center gap-2">
                <KeyRound className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                  Alterar Minha Senha
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setPwModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-white/[0.06] hover:text-slate-700 dark:hover:text-white"
                aria-label="Fechar"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveOwnPassword} className="space-y-4 p-6">
              {pwError && (
                <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/50 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-300">
                  {pwError}
                </div>
              )}

              <div>
                <label className={labelCls}>Senha Atual *</label>
                <input
                  type={pwShow ? 'text' : 'password'}
                  required
                  autoFocus
                  value={pwCurrent}
                  onChange={(e) => setPwCurrent(e.target.value)}
                  placeholder="Digite sua senha atual"
                  className={`${inputCls} font-mono`}
                />
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    Nova Senha (mín. 6 caracteres) *
                  </label>
                  <button
                    type="button"
                    onClick={() => setPwShow((p) => !p)}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white"
                  >
                    {pwShow ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                    {pwShow ? 'Ocultar' : 'Mostrar'}
                  </button>
                </div>
                <input
                  type={pwShow ? 'text' : 'password'}
                  required
                  value={pwNew}
                  onChange={(e) => setPwNew(e.target.value)}
                  placeholder="Nova senha"
                  className={`${inputCls} font-mono`}
                />
              </div>

              <div>
                <label className={labelCls}>Confirmar Nova Senha *</label>
                <input
                  type={pwShow ? 'text' : 'password'}
                  required
                  value={pwConfirm}
                  onChange={(e) => setPwConfirm(e.target.value)}
                  placeholder="Repita a nova senha"
                  className={`${inputCls} font-mono`}
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 border-t border-slate-200/80 dark:border-white/[0.07] pt-4">
                <button
                  type="button"
                  onClick={() => setPwModalOpen(false)}
                  className="rounded-lg border border-slate-300 dark:border-white/[0.1] bg-white dark:bg-white/[0.04] px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.08]"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={pwSaving}
                  className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white shadow-xs hover:bg-blue-500 disabled:opacity-50"
                >
                  {pwSaving ? 'Salvando...' : 'Atualizar Senha'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );

  if (mode === 'preview') {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs">
        <div className="flex max-h-[92vh] w-full max-w-5xl flex-col rounded-xl border border-slate-200/90 dark:border-white/[0.09] bg-[#F4F6FA] dark:bg-[#07090E] shadow-2xl">
          <div className="flex items-center justify-between border-b border-slate-200/80 dark:border-white/[0.07] bg-white dark:bg-[#0B0F17] px-6 py-4 rounded-t-xl">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              Pré-visualização do Portal — O que {access.motoristaNome} enxerga
            </h2>
            <button
              type="button"
              onClick={onClosePreview}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-white/[0.06] hover:text-slate-700 dark:hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="flex-1 overflow-y-auto p-5">{content}</div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F4F6FA] dark:bg-[#07090E] text-slate-900 dark:text-slate-100">
      <header className="sticky top-0 z-20 border-b border-slate-200/90 dark:border-white/[0.07] bg-white/95 dark:bg-[#0B0F17]/95 backdrop-blur-xs">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-600 text-white font-bold text-sm shadow-xs">
              EN
            </div>
            <div>
              <p className="text-sm font-bold leading-tight text-slate-900 dark:text-white">
                El Nathan Transportes
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Portal do Motorista · Repasses &amp; Finanças
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={openPasswordModal}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300/90 dark:border-white/[0.1] bg-white dark:bg-[#0F1520] px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06]"
              title="Alterar sua senha de acesso"
            >
              <KeyRound className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Alterar Senha</span>
            </button>
            {onToggleTheme && (
              <button
                type="button"
                onClick={onToggleTheme}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300/90 dark:border-white/[0.1] bg-white dark:bg-[#0F1520] px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06]"
              >
                {theme === 'dark' ? (
                  <>
                    <Sun className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Claro</span>
                  </>
                ) : (
                  <>
                    <Moon className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Escuro</span>
                  </>
                )}
              </button>
            )}
            {onLogout && (
              <button
                type="button"
                onClick={onLogout}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300/90 dark:border-white/[0.1] bg-white dark:bg-[#0F1520] px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06]"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sair
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6">{content}</main>
    </div>
  );
}

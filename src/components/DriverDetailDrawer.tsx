import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CalendarDays,
  Check,
  Copy,
  ExternalLink,
  FileCheck2,
  KeyRound,
  Landmark,
  MapPin,
  MessageCircle,
  Pencil,
  PhoneCall,
  ShieldAlert,
  Truck,
  Upload,
  X,
} from 'lucide-react';
import type {
  DiaTrabalhado,
  Documento,
  Frete,
  Motorista,
  MotoristaAcesso,
  Proprietario,
  SituacaoCadastral,
  Veiculo,
} from '../types/fleet';
import {
  buildDriverWhatsappUrl,
  DECLINIO_PRESETS,
  formatBrl,
  formatDatePtBr,
  formatIsoDateTimePtBr,
  getTodayIso,
  isValidBrazilianCpf,
  normalizeDigitsOnly,
  normalizePlateOnly,
  SITUACAO_LABELS,
  STATUS_DIA_LABELS,
  STATUS_FRETE_LABELS,
} from '../lib/compliance';
import { updateMotorista } from '../lib/fleetService';
import { DocStatusIndicator, SituacaoIndicator } from './StatusTag';

interface DriverDetailDrawerProps {
  motorista: Motorista;
  proprietarios: Proprietario[];
  veiculos: Veiculo[];
  documentos: Documento[];
  diasTrabalhados: DiaTrabalhado[];
  fretes: Frete[];
  access: MotoristaAcesso | null;
  onClose: () => void;
  onEdit: () => void;
  onOpenAccessModal: () => void;
  onOpenUploadModal: () => void;
  onToast: (type: 'success' | 'error', text: string) => void;
}

export function DriverDetailDrawer({
  motorista,
  proprietarios,
  veiculos,
  documentos,
  diasTrabalhados,
  fretes,
  access,
  onClose,
  onEdit,
  onOpenAccessModal,
  onOpenUploadModal,
  onToast,
}: DriverDetailDrawerProps) {
  const [busyStatus, setBusyStatus] = useState(false);
  const [copiedPix, setCopiedPix] = useState(false);
  const [declinioOpen, setDeclinioOpen] = useState(false);
  const [declinioMotivo, setDeclinioMotivo] = useState(motorista.motivoDeclinio || '');

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const currentMonth = getTodayIso().slice(0, 7);

  const owner = useMemo(
    () => proprietarios.find((p) => p.id === motorista.proprietarioId) || null,
    [proprietarios, motorista.proprietarioId]
  );

  const linkedVeiculos = useMemo(() => {
    const motPlate = normalizePlateOnly(motorista.placa);
    return veiculos.filter(
      (v) =>
        v.motoristaId === motorista.id ||
        (motPlate.length >= 7 && normalizePlateOnly(v.placa) === motPlate)
    );
  }, [veiculos, motorista.id, motorista.placa]);

  const linkedVehicleIds = useMemo(
    () => new Set(linkedVeiculos.map((v) => v.id)),
    [linkedVeiculos]
  );

  const driverDocs = useMemo(
    () =>
      documentos.filter(
        (d) =>
          (d.entidadeTipo === 'motorista' && d.entidadeId === motorista.id) ||
          (d.entidadeTipo === 'veiculo' && linkedVehicleIds.has(d.entidadeId))
      ),
    [documentos, motorista.id, linkedVehicleIds]
  );

  const hasCnhDocWithFile = driverDocs.some(
    (d) => d.tipoDocumento === 'CNH' && Boolean(d.arquivoUrl)
  );
  const hasCrlvDocWithFile = driverDocs.some(
    (d) => d.tipoDocumento === 'CRLV' && Boolean(d.arquivoUrl)
  );

  const monthStats = useMemo(() => {
    const diasMes = diasTrabalhados.filter(
      (d) => d.motoristaId === motorista.id && (d.data || '').startsWith(currentMonth)
    );
    const fretesMes = fretes.filter(
      (f) =>
        f.motoristaId === motorista.id &&
        (f.dataSaida || '').startsWith(currentMonth) &&
        f.status !== 'cancelado'
    );
    const trabalhados = diasMes.filter((d) => d.status === 'trabalhado').length;
    const kmTotal =
      diasMes.reduce((acc, d) => acc + (d.kmRodado || 0), 0) +
      fretesMes.reduce((acc, f) => acc + (f.kmRodado || 0), 0);
    const repasseTotal =
      diasMes.reduce((acc, d) => acc + (d.valorDiaria || 0), 0) +
      fretesMes.reduce((acc, f) => acc + (f.valorRepasse || 0), 0);

    return {
      trabalhados,
      fretesCount: fretesMes.length,
      kmTotal: Math.round(kmTotal * 10) / 10,
      repasseTotal: Math.round(repasseTotal * 100) / 100,
    };
  }, [diasTrabalhados, fretes, motorista.id, currentMonth]);

  const recentActivity = useMemo(() => {
    const items: Array<{
      id: string;
      data: string;
      titulo: string;
      detalhe: string;
      valor: number;
      statusLabel: string;
    }> = [];

    for (const d of diasTrabalhados) {
      if (d.motoristaId !== motorista.id) continue;
      items.push({
        id: `dia-${d.id}`,
        data: d.data || '',
        titulo: d.rota || 'Diária registrada',
        detalhe: `${d.kmRodado ? `${d.kmRodado} km` : 'Diária'}${d.placa ? ` · ${d.placa}` : ''}`,
        valor: d.valorDiaria || 0,
        statusLabel: STATUS_DIA_LABELS[d.status] || d.status,
      });
    }
    for (const f of fretes) {
      if (f.motoristaId !== motorista.id) continue;
      items.push({
        id: `frete-${f.id}`,
        data: f.dataSaida || '',
        titulo: `${f.cliente}${f.destino ? ` → ${f.destino}` : ''}`,
        detalhe: `${f.kmRodado ? `${f.kmRodado} km` : 'Frete'}`,
        valor: f.valorRepasse || 0,
        statusLabel: STATUS_FRETE_LABELS[f.status] || f.status,
      });
    }

    return items.sort((a, b) => b.data.localeCompare(a.data)).slice(0, 6);
  }, [diasTrabalhados, fretes, motorista.id]);

  const whatsappDirectUrl = buildDriverWhatsappUrl(
    motorista.telefone,
    `Olá ${motorista.nomeCompleto}, aqui é da El Nathan Transportes.`
  );

  const missingAlerts: string[] = [...(motorista.camposPendentes || [])];
  if (!hasCnhDocWithFile) missingAlerts.push('Arquivo da CNH');
  if ((motorista.placa || linkedVeiculos.length > 0) && !hasCrlvDocWithFile) {
    missingAlerts.push('Arquivo do CRLV');
  }
  if (!motorista.chavePix?.trim()) missingAlerts.push('Chave PIX');

  const whatsappPendenciasUrl = buildDriverWhatsappUrl(
    motorista.telefone,
    `Olá ${motorista.nomeCompleto}, aqui é da El Nathan Transportes. Para finalizarmos a liberação do seu cadastro, por favor nos envie: ${
      missingAlerts.length > 0
        ? missingAlerts.join(', ')
        : 'os documentos atualizados (CNH / CRLV)'
    }.`
  );

  const emergencyWhatsappUrl = buildDriverWhatsappUrl(motorista.contatoEmergenciaTelefone);

  const cpfDigits = normalizeDigitsOnly(motorista.cpf);
  const cpfValido = cpfDigits.length === 11 ? isValidBrazilianCpf(cpfDigits) : null;

  async function handleCopyPix() {
    if (!motorista.chavePix) return;
    try {
      await navigator.clipboard.writeText(motorista.chavePix);
      setCopiedPix(true);
      onToast('success', 'Chave PIX copiada para a área de transferência.');
      setTimeout(() => setCopiedPix(false), 2200);
    } catch {
      onToast('error', 'Não foi possível copiar a chave PIX automaticamente.');
    }
  }

  async function handleQuickStatus(nextSit: SituacaoCadastral, motivo?: string) {
    setBusyStatus(true);
    try {
      await updateMotorista(motorista.id, motorista, {
        situacaoCadastral: nextSit,
        motivoDeclinio: nextSit === 'declinio' ? (motivo ?? declinioMotivo) : '',
      });
      setDeclinioOpen(false);
      onToast(
        'success',
        `Situação de ${motorista.nomeCompleto} atualizada para ${SITUACAO_LABELS[nextSit]}.`
      );
    } catch (err) {
      onToast(
        'error',
        err instanceof Error ? err.message : 'Erro ao atualizar situação do motorista.'
      );
    } finally {
      setBusyStatus(false);
    }
  }

  const effectivePlaca =
    motorista.placa || linkedVeiculos[0]?.placa || '—';
  const effectiveTipo =
    motorista.tipoVeiculo || linkedVeiculos[0]?.tipoVeiculo || 'Sem categoria';

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/75 backdrop-blur-xs"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`Ficha de ${motorista.nomeCompleto}`}
    >
      <div
        className="flex h-full w-full max-w-2xl flex-col border-l border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#0F1520] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-200/80 dark:border-white/[0.07] px-6 py-5">
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Ficha Completa do Motorista
            </p>
            <h2 className="mt-0.5 truncate text-lg font-semibold text-slate-900 dark:text-white">
              {motorista.nomeCompleto}
            </h2>
            <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
              <span className="font-medium text-slate-800 dark:text-slate-200">
                {effectiveTipo}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono uppercase tabular-nums">
                Placa: {effectivePlaca}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                CPF: {motorista.cpf || '—'}
                {cpfValido === false ? ' (inválido)' : ''}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">CNH: {motorista.cnh || '—'}</span>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2.5">
              <SituacaoIndicator situacao={motorista.situacaoCadastral} />
              {motorista.statusAtualizadoEm && (
                <span className="font-mono text-[11px] text-slate-400 dark:text-slate-500">
                  Atualizado em {formatIsoDateTimePtBr(motorista.statusAtualizadoEm)}
                </span>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-white/[0.06] hover:text-slate-700 dark:hover:text-white"
            aria-label="Fechar ficha do motorista"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-6 overflow-y-auto p-6">
          {/* Declinio Banner */}
          {motorista.situacaoCadastral === 'declinio' && (
            <div className="rounded-xl border border-red-300/80 dark:border-red-800/70 bg-red-50/90 dark:bg-red-950/35 px-4 py-3 text-xs text-red-800 dark:text-red-200">
              <p className="font-semibold flex items-center gap-1.5">
                <ShieldAlert className="h-4 w-4 shrink-0 text-red-600 dark:text-red-400" />
                Cadastro em Declínio
              </p>
              <p className="mt-1">
                Motivo: {motorista.motivoDeclinio?.trim() || 'Não especificado'}
              </p>
            </div>
          )}

          {/* Action Strip & Quick Status */}
          <section className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              {whatsappDirectUrl && (
                <a
                  href={whatsappDirectUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white shadow-xs hover:bg-emerald-500"
                >
                  <MessageCircle className="h-3.5 w-3.5" />
                  WhatsApp
                </a>
              )}
              {whatsappPendenciasUrl && missingAlerts.length > 0 && (
                <a
                  href={whatsappPendenciasUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20"
                >
                  <MessageCircle className="h-3.5 w-3.5" />
                  Cobrar Pendências ({missingAlerts.length})
                </a>
              )}
              <button
                type="button"
                onClick={onEdit}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-white/[0.1] bg-white dark:bg-[#0B0F17] px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06]"
              >
                <Pencil className="h-3.5 w-3.5" />
                Editar Cadastro
              </button>
              <button
                type="button"
                onClick={onOpenAccessModal}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-white/[0.1] bg-white dark:bg-[#0B0F17] px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06]"
              >
                <KeyRound className="h-3.5 w-3.5" />
                {access ? 'Configurar Portal' : 'Liberar Portal'}
              </button>
              <button
                type="button"
                onClick={onOpenUploadModal}
                className="inline-flex items-center gap-1.5 rounded-lg border border-blue-500/35 bg-blue-500/10 px-3 py-1.5 text-xs font-medium text-blue-700 dark:text-blue-300 hover:bg-blue-500/20"
              >
                <Upload className="h-3.5 w-3.5" />
                Anexar Documento
              </button>
            </div>

            {/* Quick Status Switcher */}
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200/90 dark:border-white/[0.08] bg-slate-50/80 dark:bg-[#0B0F17] px-3.5 py-2.5">
              <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mr-1">
                Ação rápida de status:
              </span>
              <button
                type="button"
                disabled={busyStatus || motorista.situacaoCadastral === 'aprovado'}
                onClick={() => handleQuickStatus('aprovado')}
                className="rounded-md border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20 disabled:opacity-45"
              >
                Aprovar
              </button>
              <button
                type="button"
                disabled={busyStatus || motorista.situacaoCadastral === 'em_analise'}
                onClick={() => handleQuickStatus('em_analise')}
                className="rounded-md border border-blue-500/40 bg-blue-500/10 px-2.5 py-1 text-[11px] font-semibold text-blue-700 dark:text-blue-300 hover:bg-blue-500/20 disabled:opacity-45"
              >
                Em Análise
              </button>
              <button
                type="button"
                disabled={busyStatus}
                onClick={() => {
                  setDeclinioMotivo(motorista.motivoDeclinio || '');
                  setDeclinioOpen((prev) => !prev);
                }}
                className="rounded-md border border-red-500/40 bg-red-500/10 px-2.5 py-1 text-[11px] font-semibold text-red-700 dark:text-red-300 hover:bg-red-500/20 disabled:opacity-45"
              >
                Declínio
              </button>
            </div>

            {declinioOpen && (
              <div className="space-y-2.5 rounded-xl border border-red-300/80 dark:border-red-800/70 bg-red-50/70 dark:bg-red-950/30 p-3.5">
                <p className="text-xs font-semibold text-red-800 dark:text-red-200">
                  Informe o motivo do declínio:
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {DECLINIO_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setDeclinioMotivo(preset)}
                      className={`rounded-md border px-2 py-1 text-[11px] transition-colors ${
                        declinioMotivo === preset
                          ? 'border-red-600 bg-red-600 text-white'
                          : 'border-red-200 dark:border-red-800/60 bg-white dark:bg-[#0F1520] text-red-800 dark:text-red-200 hover:bg-red-100/60 dark:hover:bg-red-950/50'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={declinioMotivo}
                    onChange={(e) => setDeclinioMotivo(e.target.value)}
                    placeholder="Ou digite um motivo personalizado..."
                    className="min-w-[200px] flex-1 rounded-lg border border-red-300 dark:border-red-800/70 bg-white dark:bg-[#0B0F17] px-3 py-1.5 text-xs text-slate-900 dark:text-white focus:border-red-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={busyStatus}
                    onClick={() => handleQuickStatus('declinio', declinioMotivo)}
                    className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-500 disabled:opacity-50"
                  >
                    Confirmar Declínio
                  </button>
                </div>
              </div>
            )}
          </section>

          {/* Monthly Summary Strip */}
          <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-slate-200/90 dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#0B0F17] p-3.5">
              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Operação no Mês
              </p>
              <p className="mt-1 font-mono text-base font-semibold text-slate-900 dark:text-white tabular-nums">
                {monthStats.trabalhados} dia(s)
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                {monthStats.fretesCount} frete(s)
              </p>
            </div>
            <div className="rounded-xl border border-slate-200/90 dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#0B0F17] p-3.5">
              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                KM no Mês
              </p>
              <p className="mt-1 font-mono text-base font-semibold text-slate-900 dark:text-white tabular-nums">
                {monthStats.kmTotal} km
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                Padrão: {motorista.kmPadrao || 0} km
              </p>
            </div>
            <div className="rounded-xl border border-slate-200/90 dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#0B0F17] p-3.5">
              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Repasse no Mês
              </p>
              <p className="mt-1 font-mono text-base font-semibold text-emerald-700 dark:text-emerald-300 tabular-nums">
                {formatBrl(monthStats.repasseTotal)}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                Diária: {motorista.valorDiariaPadrao ? formatBrl(motorista.valorDiariaPadrao) : '—'}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200/90 dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#0B0F17] p-3.5">
              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Portal do Motorista
              </p>
              <p
                className={`mt-1 text-sm font-semibold ${
                  !access
                    ? 'text-slate-600 dark:text-slate-300'
                    : access.ativo
                      ? 'text-emerald-700 dark:text-emerald-300'
                      : 'text-red-700 dark:text-red-300'
                }`}
              >
                {!access ? 'Aguardando 1º acesso' : access.ativo ? 'Ativo' : 'Bloqueado'}
              </p>
              <p className="truncate font-mono text-[11px] text-slate-500 dark:text-slate-400">
                {access?.portalLogin || motorista.telefone || 'Sem login'}
              </p>
            </div>
          </section>

          {/* Dados Bancários / PIX */}
          <section className="space-y-2.5">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
              <Landmark className="h-4 w-4 text-blue-600 dark:text-blue-400" />
              Dados Bancários e Chave PIX
            </h3>
            <div className="rounded-xl border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#0B0F17] p-4">
              {motorista.chavePix ? (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="space-y-1 text-xs">
                    <p className="font-mono text-sm font-semibold text-slate-900 dark:text-white break-all">
                      {motorista.chavePix}
                    </p>
                    <p className="text-slate-500 dark:text-slate-400">
                      Banco: {motorista.bancoNome || 'Não informado'} · Titular:{' '}
                      {motorista.pixTitular || motorista.nomeCompleto}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleCopyPix}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-blue-500/35 bg-blue-500/10 px-3 py-1.5 text-xs font-medium text-blue-700 dark:text-blue-300 hover:bg-blue-500/20 whitespace-nowrap"
                  >
                    {copiedPix ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    {copiedPix ? 'PIX Copiado' : 'Copiar PIX'}
                  </button>
                </div>
              ) : (
                <div className="flex items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400">
                  <span>Nenhuma chave PIX cadastrada para este motorista.</span>
                  <button
                    type="button"
                    onClick={onEdit}
                    className="font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap"
                  >
                    Cadastrar PIX
                  </button>
                </div>
              )}
            </div>
          </section>

          {/* Endereço e Contato de Emergência */}
          <section className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                <MapPin className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                Endereço Residencial
              </h3>
              <div className="rounded-xl border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#0B0F17] p-4 text-xs">
                {motorista.endereco || motorista.cep || motorista.cidadeUf ? (
                  <div className="space-y-1">
                    <p className="font-medium text-slate-900 dark:text-white">
                      {motorista.endereco || 'Logradouro não informado'}
                    </p>
                    <p className="text-slate-500 dark:text-slate-400">
                      {motorista.cidadeUf || 'Cidade/UF não informada'}
                      {motorista.cep ? (
                        <span className="ml-2 font-mono">· CEP {motorista.cep}</span>
                      ) : null}
                    </p>
                  </div>
                ) : (
                  <p className="text-slate-500 dark:text-slate-400">Endereço não informado.</p>
                )}
              </div>
            </div>

            <div className="space-y-2">
              <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                <PhoneCall className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                Contato de Emergência
              </h3>
              <div className="rounded-xl border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#0B0F17] p-4 text-xs">
                {motorista.contatoEmergenciaNome || motorista.contatoEmergenciaTelefone ? (
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="font-medium text-slate-900 dark:text-white">
                        {motorista.contatoEmergenciaNome || 'Familiar / Contato'}
                      </p>
                      <p className="mt-0.5 font-mono text-slate-500 dark:text-slate-400">
                        {motorista.contatoEmergenciaTelefone || 'Telefone não informado'}
                      </p>
                    </div>
                    {emergencyWhatsappUrl && (
                      <a
                        href={emergencyWhatsappUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-md border border-emerald-500/35 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20"
                      >
                        <MessageCircle className="h-3 w-3" />
                        Acionar
                      </a>
                    )}
                  </div>
                ) : (
                  <p className="text-slate-500 dark:text-slate-400">
                    Contato de emergência não informado.
                  </p>
                )}
              </div>
            </div>
          </section>

          {/* Vínculos: Proprietário e Veículos */}
          <section className="space-y-2.5">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
              <Truck className="h-4 w-4 text-blue-600 dark:text-blue-400" />
              Veículo & Proprietário Vinculados
            </h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#0B0F17] p-4 text-xs">
                <p className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  <Building2 className="h-3.5 w-3.5" />
                  Proprietário
                </p>
                {owner ? (
                  <div className="mt-1 space-y-0.5">
                    <p className="font-semibold text-slate-900 dark:text-white">
                      {owner.nomeCompleto}
                    </p>
                    <p className="font-mono text-slate-500 dark:text-slate-400">
                      {owner.cpfCnpj || 'CPF/CNPJ —'} · {owner.contato || 'Sem contato'}
                    </p>
                  </div>
                ) : (
                  <p className="mt-1 text-slate-500 dark:text-slate-400">
                    Motorista autônomo / sem proprietário vinculado.
                  </p>
                )}
              </div>

              <div className="rounded-xl border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#0B0F17] p-4 text-xs">
                <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  Veículo(s) em Frota ({linkedVeiculos.length})
                </p>
                {linkedVeiculos.length > 0 ? (
                  <div className="mt-1 space-y-1.5">
                    {linkedVeiculos.map((v) => (
                      <div key={v.id} className="flex items-center justify-between gap-2">
                        <span className="font-medium text-slate-900 dark:text-white">
                          <span className="font-mono">{v.placa}</span>
                          {v.modelo ? ` · ${v.modelo}` : ''}
                        </span>
                        <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                          CRLV: {formatDatePtBr(v.validadeCrlv)}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="mt-1 text-slate-500 dark:text-slate-400">
                    {motorista.placa
                      ? `Placa informada: ${motorista.placa} (${motorista.tipoVeiculo || 'Sem categoria'})`
                      : 'Nenhum veículo vinculado.'}
                  </p>
                )}
              </div>
            </div>
          </section>

          {/* Documentação do Motorista */}
          <section className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
                <FileCheck2 className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                Documentação ({driverDocs.length})
              </h3>
              {(!hasCnhDocWithFile || (!hasCrlvDocWithFile && Boolean(effectivePlaca !== '—'))) && (
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-red-700 dark:text-red-400">
                  <AlertTriangle className="h-3.5 w-3.5" />
                  {!hasCnhDocWithFile && !hasCrlvDocWithFile
                    ? 'Falta CNH e CRLV anexados'
                    : !hasCnhDocWithFile
                      ? 'Falta CNH anexada'
                      : 'Falta CRLV anexado'}
                </span>
              )}
            </div>

            {driverDocs.length === 0 ? (
              <div className="flex items-center justify-between gap-3 rounded-xl border border-dashed border-slate-200 dark:border-white/[0.1] px-4 py-3 text-xs text-slate-500 dark:text-slate-400">
                <span>Nenhum documento anexado para este motorista.</span>
                <button
                  type="button"
                  onClick={onOpenUploadModal}
                  className="font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap"
                >
                  Enviar agora
                </button>
              </div>
            ) : (
              <div className="divide-y divide-slate-200/80 dark:divide-white/[0.06] overflow-hidden rounded-xl border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#0B0F17]">
                {driverDocs.map((d) => (
                  <div
                    key={d.id}
                    className="flex items-center justify-between gap-3 px-4 py-3 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium text-slate-900 dark:text-white">
                        {d.tipoDocumento} · {d.nomeArquivo}
                      </p>
                      <p className="mt-0.5 text-slate-500 dark:text-slate-400">
                        Validade:{' '}
                        <span className="font-mono tabular-nums">
                          {formatDatePtBr(d.dataValidade)}
                        </span>
                        {!d.arquivoUrl && (
                          <span className="ml-2 text-red-700 dark:text-red-400">
                            · Sem anexo na nuvem
                          </span>
                        )}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {d.arquivoUrl && (
                        <a
                          href={d.arquivoUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 dark:border-white/[0.1] px-2 py-1 text-[11px] font-medium text-blue-700 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/40"
                        >
                          <ExternalLink className="h-3 w-3" />
                          Abrir
                        </a>
                      )}
                      <DocStatusIndicator status={d.statusDocumento} />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Últimos Registros Operacionais */}
          <section className="space-y-2.5">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
              <CalendarDays className="h-4 w-4 text-blue-600 dark:text-blue-400" />
              Últimos Registros de Diárias & Fretes
            </h3>
            {recentActivity.length === 0 ? (
              <p className="rounded-xl border border-dashed border-slate-200 dark:border-white/[0.1] px-4 py-3 text-xs text-slate-500 dark:text-slate-400">
                Nenhuma diária ou frete lançado para este motorista até o momento.
              </p>
            ) : (
              <div className="divide-y divide-slate-200/80 dark:divide-white/[0.06] overflow-hidden rounded-xl border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#0B0F17]">
                {recentActivity.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-3 px-4 py-2.5 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium text-slate-900 dark:text-white">
                        {item.titulo}
                      </p>
                      <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                        <span className="font-mono">{formatDatePtBr(item.data)}</span> · {item.detalhe} ·{' '}
                        {item.statusLabel}
                      </p>
                    </div>
                    <span className="font-mono font-semibold text-slate-900 dark:text-white tabular-nums shrink-0">
                      {formatBrl(item.valor)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>

          {motorista.observacoes && (
            <section className="rounded-xl border border-slate-200/90 dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#0B0F17] p-4 text-xs">
              <p className="font-semibold text-slate-700 dark:text-slate-200">Observações</p>
              <p className="mt-1 text-slate-600 dark:text-slate-400">{motorista.observacoes}</p>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}

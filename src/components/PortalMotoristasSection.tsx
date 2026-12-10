import { useMemo, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Eye,
  KeyRound,
  Lock,
  MessageCircle,
  Phone,
  RefreshCw,
  ShieldCheck,
  Unlock,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type {
  DiaTrabalhado,
  Frete,
  Motorista,
  MotoristaAcesso,
  MotoristaExtrato,
  MotoristaRecuperacao,
  MotoristaSolicitacao,
  Veiculo,
} from '../types/fleet';
import { formatBrl, getTodayIso } from '../lib/compliance';
import {
  approveMotoristaSolicitacao,
  dismissDriverPasswordRecovery,
  formatBrazilianPhone,
  generateEasyDriverPin,
  rejectMotoristaSolicitacao,
  resolveDriverPasswordRecovery,
  syncAllMotoristaConvites,
  syncMotoristaExtratosForDriver,
  syncPortalConfig,
  toggleMotoristaAcessoAtivo,
} from '../lib/driverPortalService';
import { ScrollableTableCard } from './ScrollableTableCard';
import { DriverAccessModal } from './DriverAccessModal';
import { DriverPortalView } from './DriverPortalView';

interface PortalMotoristasSectionProps {
  ownerUid: string;
  motoristas: Motorista[];
  motoristaAcessos: MotoristaAcesso[];
  motoristaExtratos: MotoristaExtrato[];
  motoristaSolicitacoes: MotoristaSolicitacao[];
  motoristaRecuperacoes: MotoristaRecuperacao[];
  diasTrabalhados: DiaTrabalhado[];
  fretes: Frete[];
  veiculos: Veiculo[];
  searchQuery: string;
  sessionToken?: string;
  onToast: (type: 'success' | 'error', text: string) => void;
}

export function PortalMotoristasSection({
  ownerUid,
  motoristas,
  motoristaAcessos,
  motoristaExtratos,
  motoristaSolicitacoes,
  motoristaRecuperacoes,
  diasTrabalhados,
  fretes,
  veiculos,
  searchQuery,
  sessionToken,
  onToast,
}: PortalMotoristasSectionProps) {
  const [configuringMot, setConfiguringMot] = useState<Motorista | null>(null);
  const [previewMot, setPreviewMot] = useState<{
    motorista: Motorista;
    access: MotoristaAcesso | null;
  } | null>(null);
  const [syncingAll, setSyncingAll] = useState(false);
  const [busyRecoveryId, setBusyRecoveryId] = useState<string | null>(null);
  const [busySolicitacaoId, setBusySolicitacaoId] = useState<string | null>(null);
  const [customPins, setCustomPins] = useState<Record<string, string>>({});
  const [recoveryResult, setRecoveryResult] = useState<{
    motoristaNome: string;
    telefone: string;
    pin: string;
    whatsappUrl: string;
    mensagem: string;
    sentAutomatically: boolean;
  } | null>(null);
  const [copiedMsg, setCopiedMsg] = useState(false);

  const currentMonth = getTodayIso().slice(0, 7);

  const accessMap = useMemo(
    () => new Map(motoristaAcessos.map((a) => [a.motoristaId, a])),
    [motoristaAcessos]
  );

  const pendingRecuperacoes = useMemo(
    () => motoristaRecuperacoes.filter((r) => r.status === 'pendente'),
    [motoristaRecuperacoes]
  );

  const pendingSolicitacoes = useMemo(
    () => motoristaSolicitacoes.filter((s) => s.status === 'pendente'),
    [motoristaSolicitacoes]
  );

  const extratoStatsByMot = useMemo(() => {
    const map = new Map<string, { count: number; totalMes: number }>();
    for (const ex of motoristaExtratos) {
      const prev = map.get(ex.motoristaId) || { count: 0, totalMes: 0 };
      prev.count += 1;
      if ((ex.data || '').startsWith(currentMonth) && ex.status !== 'cancelado') {
        prev.totalMes += ex.valorRepasse || 0;
      }
      map.set(ex.motoristaId, prev);
    }
    return map;
  }, [motoristaExtratos, currentMonth]);

  const filteredMotoristas = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return motoristas;
    return motoristas.filter((m) => {
      const acc = accessMap.get(m.id);
      return (
        m.nomeCompleto.toLowerCase().includes(q) ||
        m.cpf.toLowerCase().includes(q) ||
        (m.telefone || '').toLowerCase().includes(q) ||
        (m.placa || '').toLowerCase().includes(q) ||
        (acc?.portalLogin || '').toLowerCase().includes(q)
      );
    });
  }, [motoristas, searchQuery, accessMap]);

  const summary = useMemo(() => {
    const ativos = motoristaAcessos.filter((a) => a.ativo).length;
    let totalRepasseMes = 0;
    for (const ex of motoristaExtratos) {
      if ((ex.data || '').startsWith(currentMonth) && ex.status !== 'cancelado') {
        totalRepasseMes += ex.valorRepasse || 0;
      }
    }
    return {
      ativos,
      configurados: motoristaAcessos.length,
      extratosTotal: motoristaExtratos.length,
      totalRepasseMes: Math.round(totalRepasseMes * 100) / 100,
    };
  }, [motoristaAcessos, motoristaExtratos, currentMonth]);

  async function handleSyncAllExtratos() {
    setSyncingAll(true);
    try {
      await syncPortalConfig(ownerUid);
      const convitesSynced = await syncAllMotoristaConvites(
        ownerUid,
        motoristas,
        motoristaAcessos
      );
      let synced = 0;
      for (const m of motoristas) {
        const acc = accessMap.get(m.id);
        synced += await syncMotoristaExtratosForDriver({
          ownerUid,
          motoristaId: m.id,
          driverUid: acc?.driverUid || '',
          diasTrabalhados,
          fretes,
          veiculos,
        });
      }
      onToast(
        'success',
        `Sincronização concluída: ${synced} extrato(s) e ${convitesSynced} convite(s) de 1º acesso atualizados.`
      );
    } catch (err) {
      onToast(
        'error',
        err instanceof Error ? err.message : 'Erro ao sincronizar extratos dos motoristas.'
      );
    } finally {
      setSyncingAll(false);
    }
  }

  async function handleResolveRecovery(rec: MotoristaRecuperacao) {
    const pin = (customPins[rec.id] || '').trim() || generateEasyDriverPin();
    if (pin.length < 6) {
      onToast('error', 'A nova senha deve ter pelo menos 6 dígitos/caracteres.');
      return;
    }

    setBusyRecoveryId(rec.id);
    try {
      const res = await resolveDriverPasswordRecovery({
        ownerUid,
        recuperacao: rec,
        newPin: pin,
        diasTrabalhados,
        fretes,
        veiculos,
        sessionToken,
      });

      setCustomPins((prev) => {
        const next = { ...prev };
        delete next[rec.id];
        return next;
      });

      setRecoveryResult({
        motoristaNome: rec.motoristaNome,
        telefone: rec.telefone,
        pin,
        whatsappUrl: res.whatsappUrl,
        mensagem: res.mensagem,
        sentAutomatically: res.sentAutomatically,
      });

      onToast(
        'success',
        res.sentAutomatically
          ? `Nova senha enviada automaticamente para ${rec.motoristaNome} (${rec.telefone}).`
          : `Nova senha gerada para ${rec.motoristaNome}. Clique em "Abrir WhatsApp" para enviar no celular.`
      );
    } catch (err) {
      onToast(
        'error',
        err instanceof Error ? err.message : 'Erro ao gerar nova senha para o motorista.'
      );
    } finally {
      setBusyRecoveryId(null);
    }
  }

  async function handleDismissRecovery(recId: string) {
    setBusyRecoveryId(recId);
    try {
      await dismissDriverPasswordRecovery(recId);
      onToast('success', 'Solicitação de recuperação dispensada.');
    } catch (err) {
      onToast(
        'error',
        err instanceof Error ? err.message : 'Erro ao dispensar solicitação.'
      );
    } finally {
      setBusyRecoveryId(null);
    }
  }

  async function handleApproveSolicitacao(sol: MotoristaSolicitacao) {
    setBusySolicitacaoId(sol.id);
    try {
      await approveMotoristaSolicitacao({ ownerUid, solicitacao: sol });
      onToast(
        'success',
        `${sol.nomeCompleto} aprovado! Ele já foi cadastrado em Motoristas e liberado no Portal.`
      );
    } catch (err) {
      onToast(
        'error',
        err instanceof Error ? err.message : 'Erro ao aprovar cadastro do motorista.'
      );
    } finally {
      setBusySolicitacaoId(null);
    }
  }

  async function handleRejectSolicitacao(sol: MotoristaSolicitacao) {
    setBusySolicitacaoId(sol.id);
    try {
      await rejectMotoristaSolicitacao(sol.id);
      onToast('success', `Solicitação de ${sol.nomeCompleto} recusada.`);
    } catch (err) {
      onToast(
        'error',
        err instanceof Error ? err.message : 'Erro ao recusar solicitação.'
      );
    } finally {
      setBusySolicitacaoId(null);
    }
  }

  return (
    <div className="space-y-6">
      {/* KPI Strip */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#0F1520] p-5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Motoristas com Portal Ativo
            </p>
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
              <Users className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-2 font-mono text-2xl font-semibold text-slate-900 dark:text-white tabular-nums">
            {summary.ativos}{' '}
            <span className="text-sm font-normal text-slate-400">/ {motoristas.length}</span>
          </p>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
            {summary.configurados} login(s) configurado(s)
          </p>
        </div>

        <div className="rounded-xl border border-slate-200/90 dark:border-white/[0.08] bg-white dark:bg-[#0F1520] p-5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Repasses Visíveis no Mês
            </p>
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-500/10 text-blue-600 dark:text-blue-400">
              <CheckCircle2 className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-2 font-mono text-2xl font-semibold text-slate-900 dark:text-white tabular-nums">
            {formatBrl(summary.totalRepasseMes)}
          </p>
          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
            {summary.extratosTotal} lançamento(s) sincronizado(s)
          </p>
        </div>

        <div className="rounded-xl border border-emerald-500/30 bg-emerald-50/70 dark:bg-emerald-950/25 p-5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-emerald-800 dark:text-emerald-300">
              Isolamento Total de Lucro
            </p>
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
              <ShieldCheck className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-2 text-xs leading-relaxed text-emerald-900 dark:text-emerald-200">
            Cada motorista pode fazer o próprio cadastro e entrar com{' '}
            <strong>telefone e senha</strong>, enxergando apenas os seus repasses e gastos.
          </p>
        </div>
      </div>

      {/* Resultado de Recuperação de Senha (1-clique WhatsApp) */}
      {recoveryResult && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-50/85 dark:bg-emerald-950/35 p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                <h3 className="text-sm font-semibold text-emerald-900 dark:text-emerald-100">
                  Nova senha gerada para {recoveryResult.motoristaNome}
                </h3>
              </div>
              <p className="text-xs text-emerald-800 dark:text-emerald-200">
                Celular cadastrado: <strong className="font-mono">{recoveryResult.telefone}</strong> ·
                Nova senha: <strong className="font-mono">{recoveryResult.pin}</strong>
                {recoveryResult.sentAutomatically
                  ? ' · Disparo automático realizado pelo servidor.'
                  : ' · Envie pelo WhatsApp abaixo ou copie a mensagem.'}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {recoveryResult.whatsappUrl && (
                <a
                  href={recoveryResult.whatsappUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-medium text-white shadow-xs hover:bg-emerald-500"
                >
                  <MessageCircle className="h-3.5 w-3.5" />
                  Abrir WhatsApp do Motorista
                </a>
              )}
              <button
                type="button"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(recoveryResult.mensagem);
                    setCopiedMsg(true);
                    setTimeout(() => setCopiedMsg(false), 2500);
                  } catch {
                    // ignore clipboard restrictions
                  }
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-600/30 bg-white dark:bg-[#0F1520] px-3 py-2 text-xs font-medium text-emerald-800 dark:text-emerald-200 hover:bg-emerald-50 dark:hover:bg-white/[0.06]"
              >
                {copiedMsg ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copiedMsg ? 'Copiado!' : 'Copiar'}
              </button>
              <button
                type="button"
                onClick={() => setRecoveryResult(null)}
                className="rounded-lg p-1.5 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/15"
                aria-label="Fechar"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Pedidos de Recuperação de Senha ("Esqueci minha senha") */}
      {pendingRecuperacoes.length > 0 && (
        <div className="rounded-xl border border-blue-500/35 bg-blue-50/75 dark:bg-blue-950/25 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-600 text-white">
                <Phone className="h-4 w-4" />
              </span>
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                  Pedidos de "Esqueci minha senha" ({pendingRecuperacoes.length})
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  Motoristas que validaram CPF + Celular e pediram nova senha para o celular cadastrado.
                </p>
              </div>
            </div>
          </div>

          <div className="mt-4 space-y-2.5">
            {pendingRecuperacoes.map((rec) => {
              const pinVal = customPins[rec.id] ?? '';
              const busy = busyRecoveryId === rec.id;
              return (
                <div
                  key={rec.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-blue-200/80 dark:border-blue-800/50 bg-white dark:bg-[#0F1520] px-4 py-3"
                >
                  <div>
                    <p className="text-xs font-semibold text-slate-900 dark:text-white">
                      {rec.motoristaNome}
                    </p>
                    <p className="mt-0.5 text-[11px] font-mono text-slate-600 dark:text-slate-400">
                      Celular cadastrado: {rec.telefone}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      type="text"
                      value={pinVal}
                      onChange={(e) =>
                        setCustomPins((prev) => ({ ...prev, [rec.id]: e.target.value }))
                      }
                      placeholder="PIN auto (6 dígitos)"
                      className="w-36 rounded-lg border border-slate-300 dark:border-white/[0.1] bg-slate-50 dark:bg-[#0B0F17] px-2.5 py-1.5 font-mono text-xs text-slate-900 dark:text-white placeholder:font-sans placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
                    />
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleResolveRecovery(rec)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white shadow-xs hover:bg-blue-500 disabled:opacity-50"
                    >
                      <MessageCircle className="h-3.5 w-3.5" />
                      {busy ? 'Gerando...' : 'Gerar Senha & Enviar no Celular'}
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleDismissRecovery(rec.id)}
                      className="rounded-lg border border-slate-200 dark:border-white/[0.1] px-2.5 py-1.5 text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/[0.06]"
                    >
                      Dispensar
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Solicitações de Autocadastro (Novos Motoristas) */}
      {pendingSolicitacoes.length > 0 && (
        <div className="rounded-xl border border-emerald-500/35 bg-emerald-50/60 dark:bg-emerald-950/20 p-5">
          <div className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-600 text-white">
              <UserPlus className="h-4 w-4" />
            </span>
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                Novos Motoristas Aguardando Aprovação ({pendingSolicitacoes.length})
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                Motoristas que se cadastraram no Portal e ainda não estavam na lista da El Nathan.
              </p>
            </div>
          </div>

          <div className="mt-4 space-y-2.5">
            {pendingSolicitacoes.map((sol) => {
              const busy = busySolicitacaoId === sol.id;
              return (
                <div
                  key={sol.id}
                  className="flex flex-wrap items-start justify-between gap-3 rounded-lg border border-emerald-200/80 dark:border-emerald-800/50 bg-white dark:bg-[#0F1520] px-4 py-3"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="text-xs font-semibold text-slate-900 dark:text-white">
                      {sol.nomeCompleto}
                    </p>
                    <p className="text-[11px] font-mono text-slate-600 dark:text-slate-400">
                      Celular: {sol.telefone} · CPF: {sol.cpf}
                      {sol.cnh ? ` · CNH: ${sol.cnh}` : ''}
                      {sol.placa ? ` · Placa: ${sol.placa}` : ''}
                      {sol.tipoVeiculo ? ` (${sol.tipoVeiculo})` : ''}
                    </p>
                    {sol.chavePix && (
                      <p className="text-[11px] text-slate-600 dark:text-slate-300">
                        <span className="font-medium">PIX:</span>{' '}
                        <span className="font-mono">{sol.chavePix}</span>
                        {sol.bancoNome ? ` · ${sol.bancoNome}` : ''}
                        {sol.pixTitular ? ` (${sol.pixTitular})` : ''}
                      </p>
                    )}
                    {(sol.endereco || sol.cidadeUf || sol.cep) && (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Endereço: {[sol.endereco, sol.cidadeUf, sol.cep ? `CEP ${sol.cep}` : ''].filter(Boolean).join(' · ')}
                      </p>
                    )}
                    {(sol.contatoEmergenciaNome || sol.contatoEmergenciaTelefone) && (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Emergência: {sol.contatoEmergenciaNome || 'Contato'}
                        {sol.contatoEmergenciaTelefone ? ` (${sol.contatoEmergenciaTelefone})` : ''}
                      </p>
                    )}
                    {sol.recoveryEmail && (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        E-mail: {sol.recoveryEmail}
                      </p>
                    )}
                    {(sol.cnhArquivoUrl || sol.crlvArquivoUrl) && (
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        {sol.cnhArquivoUrl && (
                          <a
                            href={sol.cnhArquivoUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 rounded-md border border-blue-500/35 bg-blue-500/10 px-2 py-0.5 text-[11px] font-medium text-blue-700 dark:text-blue-300 hover:bg-blue-500/20"
                          >
                            <ExternalLink className="h-3 w-3" />
                            Ver CNH anexada
                          </a>
                        )}
                        {sol.crlvArquivoUrl && (
                          <a
                            href={sol.crlvArquivoUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 rounded-md border border-blue-500/35 bg-blue-500/10 px-2 py-0.5 text-[11px] font-medium text-blue-700 dark:text-blue-300 hover:bg-blue-500/20"
                          >
                            <ExternalLink className="h-3 w-3" />
                            Ver CRLV anexado
                          </a>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleApproveSolicitacao(sol)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white shadow-xs hover:bg-emerald-500 disabled:opacity-50"
                    >
                      <UserCheck className="h-3.5 w-3.5" />
                      {busy ? 'Aprovando...' : 'Aprovar e Cadastrar'}
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleRejectSolicitacao(sol)}
                      className="rounded-lg border border-red-200 dark:border-red-900/60 px-2.5 py-1.5 text-xs font-medium text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/40 disabled:opacity-50"
                    >
                      Recusar
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Motoristas cadastrados com CPF + Telefone podem criar a própria senha direto pelo Portal, ou você pode definir abaixo.
        </p>
        <button
          type="button"
          onClick={handleSyncAllExtratos}
          disabled={syncingAll || motoristas.length === 0}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-white/[0.1] bg-white dark:bg-[#0F1520] px-3.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06] disabled:opacity-45 whitespace-nowrap"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${syncingAll ? 'animate-spin' : ''}`} />
          {syncingAll ? 'Sincronizando...' : 'Sincronizar Extratos e Convites'}
        </button>
      </div>

      {/* Drivers Access Table */}
      <ScrollableTableCard header="Acessos individuais ao Portal do Motorista">
        <table className="w-full border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-slate-200/80 dark:border-white/[0.07] bg-slate-50/90 dark:bg-white/[0.025] text-[11px] font-semibold text-slate-600 dark:text-slate-400">
              <th className="px-3.5 py-3">Motorista</th>
              <th className="px-3.5 py-3">CPF</th>
              <th className="px-3.5 py-3">Telefone / Placa</th>
              <th className="px-3.5 py-3">Login no Portal</th>
              <th className="px-3.5 py-3">Status do Acesso</th>
              <th className="px-3.5 py-3 text-right">Repasse Mês</th>
              <th className="px-3.5 py-3 text-right">Ações</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200/75 dark:divide-white/[0.06]">
            {filteredMotoristas.length === 0 ? (
              <tr>
                <td
                  colSpan={7}
                  className="px-4 py-12 text-center text-xs text-slate-500 dark:text-slate-400"
                >
                  Nenhum motorista encontrado.
                </td>
              </tr>
            ) : (
              filteredMotoristas.map((m) => {
                const acc = accessMap.get(m.id) || null;
                const stats = extratoStatsByMot.get(m.id) || { count: 0, totalMes: 0 };
                const loginDisplay = acc
                  ? acc.telefoneContato || formatBrazilianPhone(acc.portalLogin) || acc.portalLogin
                  : '';
                return (
                  <tr
                    key={m.id}
                    className="transition-colors hover:bg-slate-50/90 dark:hover:bg-white/[0.025]"
                  >
                    <td className="px-3.5 py-2.5 font-medium text-slate-900 dark:text-white">
                      {m.nomeCompleto}
                    </td>
                    <td className="px-3.5 py-2.5 font-mono text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      {m.cpf || '—'}
                    </td>
                    <td className="px-3.5 py-2.5 font-mono text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      {m.telefone || '—'}
                      {m.placa ? ` · ${m.placa}` : ''}
                      {m.tipoVeiculo ? ` (${m.tipoVeiculo})` : ''}
                    </td>
                    <td className="px-3.5 py-2.5 font-mono text-slate-800 dark:text-slate-200 whitespace-nowrap">
                      {acc ? (
                        <span>
                          {loginDisplay}
                          {acc.selfRegistered ? (
                            <span className="ml-1.5 rounded bg-blue-500/10 px-1.5 py-0.5 font-sans text-[10px] font-medium text-blue-600 dark:text-blue-400">
                              Autocadastro
                            </span>
                          ) : null}
                        </span>
                      ) : (
                        <span className="text-slate-400">Aguardando 1º acesso</span>
                      )}
                    </td>
                    <td className="px-3.5 py-2.5 whitespace-nowrap">
                      {!acc ? (
                        <span className="inline-flex items-center gap-1 rounded bg-slate-100 dark:bg-white/[0.06] px-2 py-0.5 text-[11px] text-slate-600 dark:text-slate-400">
                          {m.cpf && m.telefone ? 'Convite pronto' : 'Sem CPF/Tel'}
                        </span>
                      ) : acc.ativo ? (
                        <span className="inline-flex items-center gap-1 rounded bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                          <CheckCircle2 className="h-3 w-3" />
                          Ativo
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded bg-red-500/15 px-2 py-0.5 text-[11px] font-semibold text-red-700 dark:text-red-300">
                          <Lock className="h-3 w-3" />
                          Bloqueado
                        </span>
                      )}
                    </td>
                    <td className="px-3.5 py-2.5 text-right font-mono font-semibold text-slate-900 dark:text-white tabular-nums whitespace-nowrap">
                      {formatBrl(stats.totalMes)}{' '}
                      <span className="text-[10px] font-normal text-slate-400">
                        ({stats.count})
                      </span>
                    </td>
                    <td className="px-3.5 py-2.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setConfiguringMot(m)}
                          className="inline-flex items-center gap-1 rounded-md border border-blue-500/35 bg-blue-500/10 px-2.5 py-1 text-[11px] font-medium text-blue-700 dark:text-blue-300 hover:bg-blue-500/20"
                        >
                          <KeyRound className="h-3 w-3" />
                          {acc ? 'Editar Senha' : 'Criar Login'}
                        </button>
                        {acc && (
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                await toggleMotoristaAcessoAtivo(m.id, !acc.ativo, m);
                                onToast(
                                  'success',
                                  !acc.ativo
                                    ? `Acesso de ${m.nomeCompleto} ativado.`
                                    : `Acesso de ${m.nomeCompleto} bloqueado.`
                                );
                              } catch (err) {
                                onToast(
                                  'error',
                                  err instanceof Error ? err.message : 'Erro ao alterar acesso.'
                                );
                              }
                            }}
                            className="rounded-md border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#0B0F17] p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-white/[0.06]"
                            title={acc.ativo ? 'Bloquear acesso' : 'Reativar acesso'}
                          >
                            {acc.ativo ? (
                              <Lock className="h-3.5 w-3.5" />
                            ) : (
                              <Unlock className="h-3.5 w-3.5" />
                            )}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setPreviewMot({ motorista: m, access: acc || null })}
                          className="inline-flex items-center gap-1 rounded-md border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#0B0F17] px-2.5 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-white/[0.06]"
                          title="Visualizar extrato sanitizado do motorista"
                        >
                          <Eye className="h-3 w-3" />
                          Ver Extrato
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

      {configuringMot && (
        <DriverAccessModal
          ownerUid={ownerUid}
          motorista={configuringMot}
          existingAccess={accessMap.get(configuringMot.id) || null}
          diasTrabalhados={diasTrabalhados}
          fretes={fretes}
          veiculos={veiculos}
          onClose={() => setConfiguringMot(null)}
          onSaved={(msg) => onToast('success', msg)}
        />
      )}

      {previewMot && (
        <DriverPortalView
          mode="preview"
          access={{
            motoristaId: previewMot.motorista.id,
            motoristaNome: previewMot.motorista.nomeCompleto,
            portalLogin: previewMot.access?.portalLogin || 'Pré-visualização',
            driverUid: previewMot.access?.driverUid || '',
          }}
          extratos={motoristaExtratos.filter((ex) => ex.motoristaId === previewMot.motorista.id)}
          financas={[]}
          onClosePreview={() => setPreviewMot(null)}
          onToast={onToast}
        />
      )}
    </div>
  );
}
